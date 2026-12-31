import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('migrations enforce ownership, invitations and private avatar access', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  // Supabase infrastructure simulated locally; actual Postgres executes all app SQL/RLS.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
    GRANT USAGE ON SCHEMA auth, storage, public TO anon, authenticated, service_role;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
    CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
      $$ SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1)-1] $$;
    CREATE PUBLICATION supabase_realtime;
  `);
  const directory = new URL('../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(directory).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, directory), 'utf8'));
  }
  await db.exec(readFileSync(new URL('20261230180000_recipe_child_visibility.sql', directory), 'utf8'));
  await db.exec(readFileSync(new URL('20261230183000_recipe_data_integrity.sql', directory), 'utf8'));
  await db.exec(readFileSync(new URL('20261226223000_recipe_import_source_times.sql', directory), 'utf8'));
  assert.equal((await db.query(`
    SELECT is_nullable
    FROM information_schema.columns
    WHERE table_schema='public' AND table_name='recipe_import_runs' AND column_name='imported_by'
  `)).rows[0].is_nullable, 'YES');
  const childTriggerFunction = (await db.query(`
    SELECT prosecdef AS security_definer, proconfig
    FROM pg_catalog.pg_proc
    WHERE oid='public.invalidate_recipe_token_before_child_write()'::regprocedure
  `)).rows[0];
  assert.equal(childTriggerFunction.security_definer, true);
  assert.ok(childTriggerFunction.proconfig.includes('search_path=pg_catalog, pg_temp'));
  assert.equal((await db.query(`
    SELECT has_function_privilege(
      'authenticated',
      'public.invalidate_recipe_token_before_child_write()',
      'EXECUTE'
    ) AS can_execute
  `)).rows[0].can_execute, false);
  const fixtureSql = execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/prepare-recipe-import.mjs', import.meta.url)),
    fileURLToPath(new URL('./fixtures/recipe-import-v2.json', import.meta.url)),
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  await db.exec(`
    CREATE TEMP TABLE recipe_token_import_snapshots(recipe_id uuid, edit_token uuid);
    CREATE FUNCTION public.capture_recipe_token_before_import_children() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
    BEGIN
      INSERT INTO pg_temp.recipe_token_import_snapshots VALUES (NEW.id, NEW.edit_token);
      RETURN NEW;
    END $$;
    CREATE TRIGGER capture_recipe_token_before_import_children
      AFTER INSERT ON public.recipes
      FOR EACH ROW EXECUTE FUNCTION public.capture_recipe_token_before_import_children();
    CREATE FUNCTION public.fail_test_import() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.slug = 'receita-de-teste-dois' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_test_import BEFORE INSERT ON public.recipes FOR EACH ROW EXECUTE FUNCTION public.fail_test_import();
  `);
  await assert.rejects(db.exec(fixtureSql), /fixture failure/);
  await db.exec(`
    ROLLBACK;
    DROP TRIGGER fail_test_import ON public.recipes;
    DROP FUNCTION public.fail_test_import();
  `);
  assert.equal((await db.query(
    'SELECT count(*)::int AS total FROM pg_temp.recipe_token_import_snapshots',
  )).rows[0].total, 0);
  assert.equal((await db.query("SELECT count(*)::int AS total FROM public.recipes WHERE slug LIKE 'receita-de-teste-%'")).rows[0].total, 0);
  assert.equal((await db.query("SELECT count(*)::int AS total FROM public.recipe_sources WHERE name='Smart Cart — lote fornecido pelo usuário'")).rows[0].total, 0);
  assert.equal((await db.query("SELECT count(*)::int AS total FROM public.ingredients WHERE canonical_name='Ingrediente de teste'")).rows[0].total, 0);
  assert.equal((await db.query("SELECT count(*)::int AS total FROM public.recipe_references WHERE locator LIKE 'https://example.test/%'")).rows[0].total, 0);
  await db.exec(fixtureSql);
  const imported = (await db.query("SELECT slug,status,verification_status FROM public.recipes WHERE slug LIKE 'receita-de-teste-%' ORDER BY slug")).rows;
  assert.deepEqual(imported.map(row => [row.status, row.verification_status]), [['draft', 'pending'], ['draft', 'pending']]);
  const firstAudit = (await db.query(`
    SELECT file_name,file_hash,dry_run,total_recipes,imported_recipes,skipped_recipes,error_count
    FROM public.recipe_import_runs
  `)).rows[0];
  assert.deepEqual({
    ...firstAudit,
    file_hash: /^[0-9a-f]{64}$/.test(firstAudit.file_hash),
  }, {
    file_name: 'recipe-import-v2.json', file_hash: true, dry_run: false,
    total_recipes: 2, imported_recipes: 2, skipped_recipes: 0, error_count: 0,
  });
  assert.deepEqual((await db.query(`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE snapshots.edit_token <> recipes.edit_token)::int AS rotated
    FROM pg_temp.recipe_token_import_snapshots AS snapshots
    JOIN public.recipes ON recipes.id = snapshots.recipe_id
  `)).rows[0], { total: 2, rotated: 2 });
  await db.exec(`
    DROP TRIGGER capture_recipe_token_before_import_children ON public.recipes;
    DROP FUNCTION public.capture_recipe_token_before_import_children();
  `);
  const firstImport = (await db.query(`
    SELECT id, preparation_time, cooking_time, total_time, estimated_total_minutes, time_note, tips, source_id
    FROM public.recipes WHERE slug='receita-de-teste-um'
  `)).rows[0];
  assert.deepEqual(
    [firstImport.preparation_time, firstImport.cooking_time, firstImport.total_time, firstImport.estimated_total_minutes, firstImport.time_note, firstImport.tips],
    [10, 0, 10, 15, 'Tempo estimado de teste.', null],
  );
  assert.deepEqual((await db.query(`
    SELECT r.slug, ri.quantity::text AS quantity FROM public.recipe_ingredients ri
    JOIN public.recipes r ON r.id=ri.recipe_id
    WHERE r.slug LIKE 'receita-de-teste-%' ORDER BY r.slug
  `)).rows, [
    { slug: 'receita-de-teste-dois', quantity: '99999999999.999' },
    { slug: 'receita-de-teste-um', quantity: '0.001' },
  ]);
  const refs = (await db.query(`
    SELECT locator, source_id, sort_order FROM public.recipe_references
    WHERE recipe_id=$1 ORDER BY sort_order
  `, [firstImport.id])).rows;
  assert.deepEqual(refs.map(row => [row.locator, row.sort_order]), [
    ['https://example.test/receita-um', 1], ['http://example.test/outra-referencia', 2],
  ]);
  assert.ok(refs.every(row => row.source_id === firstImport.source_id));
  assert.deepEqual((await db.query(
    'SELECT source_url,license_type,attribution,permanent_storage_allowed FROM public.recipe_sources WHERE id=$1',
    [firstImport.source_id],
  )).rows[0], { source_url: null, license_type: 'A confirmar', attribution: null, permanent_storage_allowed: false });
  assert.deepEqual((await db.query(
    "SELECT estimated_total_minutes,time_note FROM public.recipes WHERE slug='torta-de-frango-smart-cart'",
  )).rows[0], { estimated_total_minutes: null, time_note: null });
  // Editorial changes must survive reimport. A different slug also tests SQL title normalization.
  await db.query(`
    UPDATE public.recipes SET slug='receita-existente', title='RECEITA DE TESTE UM ñ', tips='Dica editorial',
      estimated_total_minutes=17, time_note='Nota editorial' WHERE id=$1
  `, [firstImport.id]);
  await db.query("UPDATE public.recipe_references SET note='Nota da referência' WHERE recipe_id=$1 AND sort_order=1", [firstImport.id]);
  const notices = [];
  await db.exec(fixtureSql, { onNotice: notice => notices.push(notice.message) });
  assert.equal(notices.filter(message => message.includes('RECIPE_IMPORT_SKIPPED')).length, 2);
  assert.deepEqual((await db.query(`
    SELECT total_recipes,imported_recipes,skipped_recipes,error_count
    FROM public.recipe_import_runs ORDER BY imported_recipes DESC
  `)).rows, [
    { total_recipes: 2, imported_recipes: 2, skipped_recipes: 0, error_count: 0 },
    { total_recipes: 2, imported_recipes: 0, skipped_recipes: 2, error_count: 0 },
  ]);
  assert.ok(notices.some(message => message.includes('index=0') && message.includes('receita-de-teste-um')));
  assert.deepEqual((await db.query(
    'SELECT tips,estimated_total_minutes,time_note FROM public.recipes WHERE id=$1', [firstImport.id],
  )).rows[0], { tips: 'Dica editorial', estimated_total_minutes: 17, time_note: 'Nota editorial' });
  assert.equal((await db.query(
    "SELECT note FROM public.recipe_references WHERE recipe_id=$1 AND sort_order=1", [firstImport.id],
  )).rows[0].note, 'Nota da referência');
  assert.equal((await db.query(
    'SELECT count(*)::int AS total FROM public.recipe_references WHERE recipe_id=$1', [firstImport.id],
  )).rows[0].total, 2);
  await db.query('DELETE FROM public.recipes WHERE id=$1', [firstImport.id]);
  await db.exec("DELETE FROM public.recipes WHERE slug LIKE 'receita-de-teste-%'");
  if (process.env.SMART_RECIPES_TEST_JSON) {
    // Optional, explicitly provided v2 input; make no assumptions about its contents.
    const sql = execFileSync(process.execPath, [
      fileURLToPath(new URL('../scripts/prepare-recipe-import.mjs', import.meta.url)),
      process.env.SMART_RECIPES_TEST_JSON,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const before = (await db.query('SELECT id FROM public.recipes')).rows;
    const existingIds = new Set(before.map(row => row.id));
    await db.exec(sql);
    const once = (await db.query('SELECT * FROM public.recipes ORDER BY id')).rows;
    const newIds = once.filter(row => !existingIds.has(row.id)).map(row => row.id);
    assert.ok(once.filter(row => newIds.includes(row.id))
      .every(row => row.status === 'draft' && row.verification_status === 'pending'));
    await db.exec(sql);
    assert.deepEqual((await db.query('SELECT * FROM public.recipes ORDER BY id')).rows, once);
    if (newIds.length) await db.query('DELETE FROM public.recipes WHERE id=ANY($1::uuid[])', [newIds]);
  }
  const alice = '00000000-0000-4000-8000-000000000001';
  const bob = '00000000-0000-4000-8000-000000000002';
  const space = '00000000-0000-4000-8000-000000000003';
  const bobSpace = '00000000-0000-4000-8000-000000000004';
  await db.query('INSERT INTO auth.users(id,email) VALUES ($1,$2),($3,$4)', [alice, 'alice@example.test', bob, 'bob@example.test']);
  async function asUser(uid, role = 'authenticated') {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
    await db.exec(`SET ROLE ${role}`);
  }
  await asUser(alice);
  const [catalogRecipe] = (await db.query("SELECT public.search_recipes(search_term => 'frango', max_minutes => 70) AS recipe")).rows;
  assert.match(catalogRecipe.recipe.title, /frango/i);
  assert.deepEqual((await db.query("SELECT public.search_recipes(max_minutes => 10)")).rows, []);
  await db.query('INSERT INTO public.recipe_favorites(recipe_id) VALUES ($1)', [catalogRecipe.recipe.id]);
  await db.query('INSERT INTO public.recipe_views(recipe_id) VALUES ($1)', [catalogRecipe.recipe.id]);
  for (const mode of ['favorites', 'recent']) {
    assert.equal((await db.query("SELECT public.search_recipes(discovery_mode => $1, category_slug => 'tortas')", [mode])).rows.length, 1);
  }
  assert.equal((await db.query('SELECT * FROM public.user_data')).rows.length, 1);
  await db.query("UPDATE public.user_data SET budget = 100 WHERE user_id = $1", [alice]);
  const previousVersion = (await db.query('SELECT updated_at::text AS version FROM public.user_data WHERE user_id=$1', [alice])).rows[0].version;
  assert.equal((await db.query('UPDATE public.user_data SET budget=101 WHERE user_id=$1 AND updated_at=$2::timestamptz RETURNING user_id', [alice, previousVersion])).rows.length, 1);
  assert.equal((await db.query('UPDATE public.user_data SET budget=102 WHERE user_id=$1 AND updated_at=$2::timestamptz RETURNING user_id', [alice, previousVersion])).rows.length, 0);
  assert.equal((await db.query('UPDATE public.user_data SET budget = 999 WHERE user_id = $1 RETURNING user_id', [bob])).rows.length, 0);
  await assert.rejects(db.query('UPDATE public.user_data SET user_id = $1 WHERE user_id = $2', [bob, alice]), /row-level security/);
  await db.query("INSERT INTO public.spaces(id,owner_id,name) VALUES ($1,$2,'Alice')", [space, alice]);
  await db.query("INSERT INTO public.space_invites(token,space_id,created_by) VALUES ('valid-token',$1,$2)", [space, alice]);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('avatars',$1)", [`${alice}/avatar.png`]);
  await asUser(bob);
  for (const mode of ['favorites', 'recent']) {
    assert.deepEqual((await db.query("SELECT public.search_recipes(discovery_mode => $1)", [mode])).rows, []);
  }
  await assert.rejects(
    db.query("UPDATE public.recipes SET status='archived' WHERE id=$1 RETURNING id", [catalogRecipe.recipe.id]),
    /permission denied/,
  );
  assert.equal((await db.query('SELECT * FROM public.spaces')).rows.length, 0);
  assert.equal((await db.query('SELECT * FROM storage.objects')).rows.length, 0);
  assert.equal((await db.query('SELECT public.is_space_member($1,$2) AS member', [space, alice])).rows[0].member, false);
  await assert.rejects(db.query('INSERT INTO public.space_members(space_id,user_id) VALUES ($1,$2)', [space, bob]), /row-level security/);
  await assert.rejects(db.query("SELECT public.accept_space_invite('invalid')"), /invalid invite/);
  await db.query("INSERT INTO public.spaces(id,owner_id,name) VALUES ($1,$2,'Bob')", [bobSpace, bob]);
  const message = (await db.query("INSERT INTO public.space_messages(space_id,user_id,content) VALUES ($1,$2,'test') RETURNING id", [bobSpace, bob])).rows[0].id;
  await assert.rejects(db.query('UPDATE public.space_messages SET space_id=$1 WHERE id=$2', [space, message]), /row-level security/);
  await db.query("SELECT public.accept_space_invite('valid-token')");
  assert.equal((await db.query('SELECT * FROM public.spaces')).rows.length, 2);
  assert.equal((await db.query('SELECT * FROM storage.objects')).rows.length, 1);
  assert.equal((await db.query("UPDATE storage.objects SET name=$1 RETURNING id", [`${bob}/stolen.png`])).rows.length, 0);
  assert.equal((await db.query('SELECT name FROM storage.objects')).rows[0].name, `${alice}/avatar.png`);
  await asUser(null, 'anon');
  await assert.rejects(db.query('SELECT * FROM public.user_data'), /permission denied/);
  await assert.rejects(db.query("SELECT public.accept_space_invite('valid-token')"), /permission denied/);
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ app_metadata: { role: 'admin' } })]);
  await asUser(alice);
  const draftInput = {
    slug: 'atomic-draft', title: 'Rascunho atômico', description: null, image_url: null,
    preparation_time: 10, cooking_time: 20, original_servings: 2, difficulty: 'Fácil', tips: null,
  };
  const ingredients = [{ name: 'Tomate', quantity: 2, unit: 'un', note: 'maduro' }];
  const steps = ['Corte o tomate.'];
  const savedDraft = (await db.query(
    'SELECT * FROM public.save_recipe_draft(NULL, $1::jsonb, $2::jsonb, $3::jsonb)',
    [JSON.stringify(draftInput), JSON.stringify(ingredients), JSON.stringify(steps)],
  )).rows[0];
  assert.equal(savedDraft.slug, 'atomic-draft');
  await db.exec('RESET ROLE');
  await db.query(
    "INSERT INTO public.recipes(id,slug,title,original_servings,difficulty,status,verification_status) VALUES ($1,'meal-plan-visibility-fixture','Meal plan fixture',1,'Fácil','published','verified')",
    ['00000000-0000-4000-8000-000000000099'],
  );
  await asUser(alice);
  const mealPlan = (await db.query(
    "INSERT INTO public.meal_plans(user_id,title) VALUES ($1,'Recipe visibility test') RETURNING id",
    [alice],
  )).rows[0];
  const publicMealItem = (await db.query(`
    INSERT INTO public.meal_plan_items(plan_id,recipe_id,day_number,meal_type,servings)
    VALUES ($1,$2,1,'dinner',1) RETURNING id
  `, [mealPlan.id, '00000000-0000-4000-8000-000000000099'])).rows[0];
  await db.exec('RESET ROLE');
  await db.query(
    "UPDATE public.recipes SET status='archived' WHERE id=$1",
    ['00000000-0000-4000-8000-000000000099'],
  );
  await asUser(alice);
  await assert.rejects(db.query(`
    INSERT INTO public.meal_plan_items(plan_id,recipe_id,day_number,meal_type,servings)
    VALUES ($1,$2,2,'dinner',1)
  `, [mealPlan.id, savedDraft.id]), /row-level security/);
  await assert.rejects(db.query(
    'UPDATE public.meal_plan_items SET recipe_id=$1 WHERE id=$2',
    [savedDraft.id, publicMealItem.id],
  ), /row-level security/);
  await db.query(
    'DELETE FROM public.meal_plan_items WHERE id=$1', [publicMealItem.id],
  );
  await db.query(
    'DELETE FROM public.meal_plans WHERE id=$1', [mealPlan.id],
  );
  await db.exec('RESET ROLE');
  await db.query(
    'DELETE FROM public.recipes WHERE id=$1', ['00000000-0000-4000-8000-000000000099'],
  );
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({})]);
  await asUser(alice);
  assert.deepEqual((await db.query(`
    SELECT
      (SELECT count(*)::int FROM public.recipe_ingredients WHERE recipe_id=$1) AS ingredients,
      (SELECT count(*)::int FROM public.recipe_steps WHERE recipe_id=$1) AS steps
  `, [savedDraft.id])).rows[0], { ingredients: 1, steps: 1 });
  await asUser(bob);
  assert.deepEqual((await db.query(`
    SELECT
      (SELECT count(*)::int FROM public.recipe_ingredients WHERE recipe_id=$1) AS ingredients,
      (SELECT count(*)::int FROM public.recipe_steps WHERE recipe_id=$1) AS steps,
      (SELECT count(*)::int FROM public.recipe_category_links WHERE recipe_id=$1) AS categories
  `, [savedDraft.id])).rows[0], { ingredients: 0, steps: 0, categories: 0 });
  const [publicRecipe] = (await db.query(
    "SELECT id FROM public.recipes WHERE slug='torta-de-frango-smart-cart'",
  )).rows;
  assert.ok((await db.query(
    'SELECT id FROM public.recipe_ingredients WHERE recipe_id=$1', [publicRecipe.id],
  )).rows.length > 0);
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ app_metadata: { role: 'admin' } }),
  ]);
  await asUser(alice);
  await db.exec('RESET ROLE');
  await db.query(`
    UPDATE public.recipe_ingredients
    SET original_description='2 tomates maduros', optional=true, scaling_rule='fixed'
    WHERE recipe_id=$1
  `, [savedDraft.id]);
  await db.query(`
    UPDATE public.recipe_steps
    SET duration=5, image_url='https://example.test/step.png'
    WHERE recipe_id=$1
  `, [savedDraft.id]);
  await asUser(alice);
  const draftVersion = (await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [savedDraft.id],
  )).rows[0].edit_token;
  const originalChildren = await db.query(`
    SELECT
      (SELECT count(*)::int FROM public.recipe_ingredients WHERE recipe_id=$1) AS ingredients,
      (SELECT count(*)::int FROM public.recipe_steps WHERE recipe_id=$1) AS steps
  `, [savedDraft.id]);
  assert.deepEqual(originalChildren.rows[0], { ingredients: 1, steps: 1 });
  const originalIngredientId = (await db.query(
    'SELECT id FROM public.recipe_ingredients WHERE recipe_id=$1', [savedDraft.id],
  )).rows[0].id;
  const originalStepId = (await db.query(
    'SELECT id FROM public.recipe_steps WHERE recipe_id=$1', [savedDraft.id],
  )).rows[0].id;
  const updatedDraft = (await db.query(
    'SELECT * FROM public.save_recipe_draft_v2($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
    [savedDraft.id, draftVersion, JSON.stringify({ ...draftInput, title: 'Rascunho editado' }),
      JSON.stringify([{ id: originalIngredientId, name: 'Tomate', quantity: 3, unit: 'un', note: 'picado' }]),
      JSON.stringify([{ id: originalStepId, instruction: 'Pique o tomate.' }])],
  )).rows[0];
  assert.equal(updatedDraft.id, savedDraft.id);
  assert.notEqual(updatedDraft.edit_token, draftVersion);
  assert.deepEqual((await db.query(
    'SELECT status,verification_status,title FROM public.recipes WHERE id=$1', [savedDraft.id],
  )).rows[0], { status: 'draft', verification_status: 'pending', title: 'Rascunho editado' });
  assert.deepEqual((await db.query(`
    SELECT id,quantity::float8 AS quantity,preparation_note,original_description,optional,scaling_rule
    FROM public.recipe_ingredients WHERE recipe_id=$1
  `, [savedDraft.id])).rows[0], {
    id: originalIngredientId, quantity: 3, preparation_note: 'picado',
    original_description: '2 tomates maduros', optional: true, scaling_rule: 'fixed',
  });
  assert.deepEqual((await db.query(`
    SELECT id,instruction,duration,image_url FROM public.recipe_steps WHERE recipe_id=$1
  `, [savedDraft.id])).rows[0], {
    id: originalStepId, instruction: 'Pique o tomate.', duration: 5,
    image_url: 'https://example.test/step.png',
  });
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft_v2($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
    [savedDraft.id, draftVersion, JSON.stringify({ ...draftInput, title: 'Edição obsoleta' }),
      JSON.stringify([{ id: originalIngredientId, name: 'Tomate', quantity: 4, unit: 'un', note: '' }]),
      JSON.stringify([{ id: originalStepId, instruction: 'Edição obsoleta.' }])],
  ), /alterada por outra sessão/);
  assert.equal((await db.query('SELECT title FROM public.recipes WHERE id=$1', [savedDraft.id])).rows[0].title, 'Rascunho editado');
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft_v2($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
    [savedDraft.id, updatedDraft.edit_token, JSON.stringify({ ...draftInput, title: 'Alteração parcial' }),
      JSON.stringify([{ id: originalIngredientId, name: 'Tomate', quantity: 2, unit: 'unidade-inexistente', note: '' }]),
      JSON.stringify([{ id: originalStepId, instruction: 'Etapa nova.' }])],
  ), /Unidade não cadastrada/);
  assert.deepEqual((await db.query(`
    SELECT id,quantity::float8 AS quantity,preparation_note,original_description,optional,scaling_rule
    FROM public.recipe_ingredients WHERE recipe_id=$1
  `, [savedDraft.id])).rows[0], {
    id: originalIngredientId, quantity: 3, preparation_note: 'picado',
    original_description: '2 tomates maduros', optional: true, scaling_rule: 'fixed',
  });
  const preservedDraft = (await db.query('SELECT title,status,verification_status,edit_token FROM public.recipes WHERE id=$1', [savedDraft.id])).rows[0];
  assert.deepEqual(preservedDraft, {
    title: 'Rascunho editado', status: 'draft', verification_status: 'pending',
    edit_token: updatedDraft.edit_token,
  });
  const preservedChildren = await db.query(`
    SELECT
      (SELECT count(*)::int FROM public.recipe_ingredients WHERE recipe_id=$1) AS ingredients,
      (SELECT count(*)::int FROM public.recipe_steps WHERE recipe_id=$1) AS steps
  `, [savedDraft.id]);
  assert.deepEqual(preservedChildren.rows[0], { ingredients: 1, steps: 1 });
  assert.deepEqual((await db.query(
    'SELECT status,verification_status FROM public.recipes WHERE id=$1', [savedDraft.id],
  )).rows[0], { status: 'draft', verification_status: 'pending' });
  const publishResult = (await db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3) AS result',
    [savedDraft.id, 'publish', updatedDraft.edit_token],
  )).rows[0].result;
  const publishedVersion = publishResult.edit_token;
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft_v2($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
    [savedDraft.id, publishedVersion, JSON.stringify({ ...draftInput, title: 'Não publicar edição' }),
      JSON.stringify([{ id: originalIngredientId, name: 'Tomate', quantity: 2, unit: 'un', note: '' }]),
      JSON.stringify([{ id: originalStepId, instruction: 'Não publicar.' }])],
  ), /Arquive a receita antes de editar/);
  assert.deepEqual((await db.query(
    'SELECT title,status,verification_status FROM public.recipes WHERE id=$1', [savedDraft.id],
  )).rows[0], { title: 'Rascunho editado', status: 'published', verification_status: 'verified' });
  await db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3)',
    [savedDraft.id, 'archive', publishedVersion],
  );
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft($1,$2::jsonb,$3::jsonb,$4::jsonb)',
    [savedDraft.id, JSON.stringify({ ...draftInput, title: 'Cliente antigo' }),
      JSON.stringify(ingredients), JSON.stringify(steps)],
  ), /Atualização segura requer uma versão/);

  const directWriteToken = (await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [savedDraft.id],
  )).rows[0].edit_token;
  async function readRecipeToken(recipeId) {
    return (await db.query(
      'SELECT edit_token FROM public.recipes WHERE id=$1', [recipeId],
    )).rows[0]?.edit_token;
  }
  async function assertTokenRotated(recipeId, previousToken) {
    const nextToken = await readRecipeToken(recipeId);
    assert.ok(nextToken);
    assert.notEqual(nextToken, previousToken);
    return nextToken;
  }
  await assert.rejects(db.query(
    'UPDATE public.recipe_steps SET instruction=$1 WHERE id=$2',
    ['Sem permissão direta', originalStepId],
  ), /permission denied/);
  await db.exec('RESET ROLE');
  const sampleIngredient = (await db.query(
    'SELECT ingredient_id,unit_id FROM public.recipe_ingredients WHERE id=$1', [originalIngredientId],
  )).rows[0];
  let directToken = directWriteToken;
  const directIngredient = (await db.query(`
    INSERT INTO public.recipe_ingredients(recipe_id,ingredient_id,quantity,unit_id,sort_order)
    VALUES ($1,$2,1,$3,2) RETURNING id
  `, [savedDraft.id, sampleIngredient.ingredient_id, sampleIngredient.unit_id])).rows[0];
  directToken = await assertTokenRotated(savedDraft.id, directToken);
  await db.query(
    'UPDATE public.recipe_ingredients SET quantity=2 WHERE id=$1', [directIngredient.id],
  );
  directToken = await assertTokenRotated(savedDraft.id, directToken);
  await db.query('DELETE FROM public.recipe_ingredients WHERE id=$1', [directIngredient.id]);
  directToken = await assertTokenRotated(savedDraft.id, directToken);

  const directStep = (await db.query(`
    INSERT INTO public.recipe_steps(recipe_id,step_number,instruction)
    VALUES ($1,2,'Etapa de teste direta') RETURNING id
  `, [savedDraft.id])).rows[0];
  directToken = await assertTokenRotated(savedDraft.id, directToken);
  await db.query(
    'UPDATE public.recipe_steps SET instruction=$1 WHERE id=$2',
    ['Etapa direta atualizada', directStep.id],
  );
  directToken = await assertTokenRotated(savedDraft.id, directToken);
  await db.query('DELETE FROM public.recipe_steps WHERE id=$1', [directStep.id]);
  directToken = await assertTokenRotated(savedDraft.id, directToken);

  await asUser(alice);
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft_v2($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
    [savedDraft.id, directWriteToken, JSON.stringify({ ...draftInput, title: 'Confirmação obsoleta' }),
      JSON.stringify([{ id: originalIngredientId, name: 'Tomate', quantity: 3, unit: 'un', note: '' }]),
      JSON.stringify([{ id: originalStepId, instruction: 'Pique o tomate.' }])],
  ), /alterada por outra sessão/);
  await assert.rejects(db.query(
    'UPDATE public.recipes SET verification_status=$1 WHERE id=$2 AND edit_token=$3 RETURNING id',
    ['verified', savedDraft.id, directWriteToken],
  ), /permission denied/);
  await db.exec('RESET ROLE');
  await db.query('DELETE FROM public.recipes WHERE id=$1', [savedDraft.id]);
  assert.deepEqual((await db.query(`
    SELECT
      (SELECT count(*)::int FROM public.recipe_ingredients WHERE recipe_id=$1) AS ingredients,
      (SELECT count(*)::int FROM public.recipe_steps WHERE recipe_id=$1) AS steps,
      (SELECT count(*)::int FROM public.recipes WHERE id=$1) AS recipes
  `, [savedDraft.id])).rows[0], { ingredients: 0, steps: 0, recipes: 0 });
  await asUser(alice);

  const primarySource = (await db.query(
    "SELECT id FROM public.recipe_sources WHERE name='Smart Cart — receitas próprias'",
  )).rows[0];
  assert.equal((await db.query(`
    SELECT count(*)::int AS count
    FROM public.recipe_references rr
    JOIN public.recipes r ON r.id=rr.recipe_id AND r.source_id=rr.source_id
    WHERE r.slug='torta-de-frango-smart-cart'
  `)).rows[0].count, 1);
  await db.exec('RESET ROLE');
  const secondarySource = (await db.query(`
    INSERT INTO public.recipe_sources(name,license_type,attribution,permanent_storage_allowed)
    VALUES ('Editorial fixture source','Editorial','Atribuição fixture',false)
    RETURNING id
  `)).rows[0];
  await asUser(alice);
  const categories = (await db.query(
    'SELECT id FROM public.recipe_categories ORDER BY slug LIMIT 3',
  )).rows;
  assert.equal(categories.length, 3);

  // Exercise all four child tables against dedicated parents, in both UUID
  // directions. The audit trigger records the parent-update order.
  await db.exec('RESET ROLE');
  const reparentA = '00000000-0000-4000-8000-000000000101';
  const reparentB = '00000000-0000-4000-8000-000000000102';
  const untouchedParent = '00000000-0000-4000-8000-000000000103';
  await db.query(`
    INSERT INTO public.recipes(id,slug,title,original_servings,difficulty)
    VALUES ($1,'reparent-fixture-a','Fixture A',1,'Fácil'),
           ($2,'reparent-fixture-b','Fixture B',1,'Fácil'),
           ($3,'reparent-fixture-c','Fixture C',1,'Fácil')
  `, [reparentA, reparentB, untouchedParent]);
  const moveIngredient = (await db.query(`
    INSERT INTO public.recipe_ingredients(
      recipe_id,ingredient_id,unit_id,quantity,sort_order,original_description,optional,scaling_rule
    ) VALUES ($1,$2,$3,2,1,'Descrição preservada',true,'fixed') RETURNING id
  `, [reparentA, sampleIngredient.ingredient_id, sampleIngredient.unit_id])).rows[0].id;
  const moveStep = (await db.query(`
    INSERT INTO public.recipe_steps(recipe_id,step_number,instruction,duration,image_url)
    VALUES ($1,1,'Etapa preservada',7,'https://example.test/reparent.png') RETURNING id
  `, [reparentA])).rows[0].id;
  const moveReference = (await db.query(`
    INSERT INTO public.recipe_references(recipe_id,source_id,sort_order,locator,note)
    VALUES ($1,$2,1,'Local preservado','Nota preservada') RETURNING id
  `, [reparentA, primarySource.id])).rows[0].id;
  await db.query(
    'INSERT INTO public.recipe_category_links(recipe_id,category_id) VALUES ($1,$2)',
    [reparentA, categories[0].id],
  );
  await db.exec(`
    CREATE TEMP TABLE recipe_parent_update_audit(
      sequence_id bigint GENERATED ALWAYS AS IDENTITY, parent_id uuid NOT NULL
    );
    CREATE FUNCTION public.capture_reparent_parent_update() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
    BEGIN
      INSERT INTO pg_temp.recipe_parent_update_audit(parent_id) VALUES (NEW.id);
      RETURN NEW;
    END $$;
    CREATE TRIGGER capture_reparent_parent_update
      BEFORE UPDATE ON public.recipes
      FOR EACH ROW EXECUTE FUNCTION public.capture_reparent_parent_update();
  `);
  const reparentChildren = [
    { table: 'recipe_ingredients', key: 'id', id: moveIngredient },
    { table: 'recipe_steps', key: 'id', id: moveStep },
    { table: 'recipe_references', key: 'id', id: moveReference },
    { table: 'recipe_category_links', key: 'category_id', id: categories[0].id },
  ];
  async function parentTokens() {
    return (await db.query(`
      SELECT id,edit_token FROM public.recipes
      WHERE id=ANY($1::uuid[]) ORDER BY id
    `, [[reparentA, reparentB, untouchedParent]])).rows;
  }
  async function childSnapshot(child, parent) {
    return (await db.query(`
      SELECT to_jsonb(child) - 'recipe_id' AS data FROM public.${child.table} AS child
      WHERE child.${child.key}=$1 AND child.recipe_id=$2
    `, [child.id, parent])).rows;
  }
  async function moveChild(child, from, to) {
    return db.query(`
      UPDATE public.${child.table} SET recipe_id=$1
      WHERE ${child.key}=$2 AND recipe_id=$3 RETURNING recipe_id
    `, [to, child.id, from]);
  }
  for (const child of reparentChildren) {
    const snapshot = await childSnapshot(child, reparentA);
    assert.equal(snapshot.length, 1, child.table);
    for (const [from, to] of [[reparentA, reparentB], [reparentB, reparentA]]) {
      const before = await parentTokens();
      await db.exec('TRUNCATE pg_temp.recipe_parent_update_audit');
      assert.equal((await moveChild(child, from, to)).rows.length, 1, child.table);
      const after = await parentTokens();
      assert.notEqual(after[0].edit_token, before[0].edit_token, child.table);
      assert.notEqual(after[1].edit_token, before[1].edit_token, child.table);
      assert.equal(after[2].edit_token, before[2].edit_token, child.table);
      assert.deepEqual((await db.query(
        'SELECT parent_id FROM pg_temp.recipe_parent_update_audit ORDER BY sequence_id',
      )).rows.map(row => row.parent_id), [reparentA, reparentB], child.table);
      assert.deepEqual(await childSnapshot(child, to), snapshot, child.table);
      assert.deepEqual(await childSnapshot(child, from), [], child.table);
      for (const previous of before.slice(0, 2)) {
        assert.equal((await db.query(`
          UPDATE public.recipes SET updated_at=now()
          WHERE id=$1 AND edit_token=$2 RETURNING id
        `, [previous.id, previous.edit_token])).rows.length, 0, child.table);
      }
    }

    // A transaction rollback restores both tokens and the child, even after
    // the move and trigger completed successfully.
    const beforeRollback = await parentTokens();
    await db.exec('BEGIN');
    assert.equal((await moveChild(child, reparentA, reparentB)).rows.length, 1);
    assert.notEqual((await parentTokens())[0].edit_token, beforeRollback[0].edit_token);
    assert.notEqual((await parentTokens())[1].edit_token, beforeRollback[1].edit_token);
    await db.exec('ROLLBACK');
    assert.deepEqual(await parentTokens(), beforeRollback, child.table);
    assert.deepEqual(await childSnapshot(child, reparentA), snapshot, child.table);
    assert.deepEqual(await childSnapshot(child, reparentB), [], child.table);
  }
  // Same-parent UPDATE invalidates once, not once for OLD and again for NEW.
  await db.exec('TRUNCATE pg_temp.recipe_parent_update_audit');
  const beforeSameParent = await parentTokens();
  assert.equal((await moveChild(reparentChildren[0], reparentA, reparentA)).rows.length, 1);
  assert.deepEqual((await db.query(
    'SELECT parent_id FROM pg_temp.recipe_parent_update_audit ORDER BY sequence_id',
  )).rows.map(row => row.parent_id), [reparentA]);
  const afterSameParent = await parentTokens();
  assert.notEqual(afterSameParent[0].edit_token, beforeSameParent[0].edit_token);
  assert.equal(afterSameParent[1].edit_token, beforeSameParent[1].edit_token);
  assert.equal(afterSameParent[2].edit_token, beforeSameParent[2].edit_token);

  // Constraint failures occur after the BEFORE trigger; both token changes
  // must roll back along with each rejected move.
  await db.query(`
    INSERT INTO public.recipe_ingredients(recipe_id,ingredient_id,unit_id,quantity,sort_order)
    SELECT $1,ingredient_id,unit_id,quantity,sort_order FROM public.recipe_ingredients WHERE id=$2
  `, [reparentB, moveIngredient]);
  await db.query(`
    INSERT INTO public.recipe_steps(recipe_id,step_number,instruction)
    SELECT $1,step_number,instruction FROM public.recipe_steps WHERE id=$2
  `, [reparentB, moveStep]);
  await db.query(`
    INSERT INTO public.recipe_references(recipe_id,source_id,sort_order)
    SELECT $1,source_id,sort_order FROM public.recipe_references WHERE id=$2
  `, [reparentB, moveReference]);
  await db.query(
    'INSERT INTO public.recipe_category_links(recipe_id,category_id) VALUES ($1,$2)',
    [reparentB, categories[0].id],
  );
  for (const child of reparentChildren) {
    const before = await parentTokens();
    const snapshot = await childSnapshot(child, reparentA);
    await assert.rejects(moveChild(child, reparentA, reparentB), { code: '23505' });
    assert.deepEqual(await parentTokens(), before, child.table);
    assert.deepEqual(await childSnapshot(child, reparentA), snapshot, child.table);
  }
  const beforeMissingParent = await parentTokens();
  await assert.rejects(
    moveChild(reparentChildren[0], reparentA, '00000000-0000-4000-8000-000000000199'),
    { code: '23503' },
  );
  assert.deepEqual(await parentTokens(), beforeMissingParent);
  assert.equal((await childSnapshot(reparentChildren[0], reparentA)).length, 1);

  // Cascading all four child types must not touch the surviving parent's token
  // or its child rows.
  const survivorToken = await readRecipeToken(reparentB);
  await db.query('DELETE FROM public.recipes WHERE id=$1', [reparentA]);
  assert.equal(await readRecipeToken(reparentB), survivorToken);
  for (const child of reparentChildren) {
    assert.deepEqual(await childSnapshot(child, reparentA), [], child.table);
    const count = (await db.query(
      `SELECT count(*)::int AS total FROM public.${child.table} WHERE recipe_id=$1`,
      [reparentB],
    )).rows[0].total;
    assert.equal(count, 1, child.table);
  }
  await db.exec(`
    DROP TRIGGER capture_reparent_parent_update ON public.recipes;
    DROP FUNCTION public.capture_reparent_parent_update();
  `);
  await db.query('DELETE FROM public.recipes WHERE id=ANY($1::uuid[])', [[reparentB, untouchedParent]]);
  await asUser(alice);

  async function saveV4(id, token, recipe, ingredientItems, stepItems) {
    return (await db.query(
      'SELECT * FROM public.save_recipe_draft_v4($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
      [id, token, JSON.stringify(recipe), JSON.stringify(ingredientItems), JSON.stringify(stepItems)],
    )).rows[0];
  }
  const v4Created = await saveV4(null, null, {
    slug: 'v4-fixture', title: 'V4 fixture', original_servings: 2, difficulty: 'Fácil',
    source_id: primarySource.id, category_ids: [categories[0].id],
    references: [{ source_id: primarySource.id, locator: '  locator  ', note: '', sort_order: 7 }],
  }, [
    { name: 'Tomate', quantity: 2, unit: 'un', sort_order: 3, note: '  nota  ' },
    { name: 'Ovo', quantity: null, unit: 'un', sort_order: 9, original_description: '' },
  ], [
    { instruction: '  primeira  ', step_number: 4, duration: 5, image_url: '' },
    { instruction: 'segunda', step_number: 12 },
  ]);
  assert.equal(v4Created.edit_token, await readRecipeToken(v4Created.id));
  assert.equal(v4Created.slug, 'v4-fixture');
  await db.exec('RESET ROLE');
  await db.query(`
    UPDATE public.recipes SET slug='  Slug Legado Á /  ',title='  Título Legado  ',
      description='  ',tips='',image_url=NULL,status='archived',verification_status='rejected',
      cuisine_id=(SELECT id FROM public.cuisines WHERE slug='brasileira'),
      language='es',estimated_total_minutes=17,time_note='  observação  '
    WHERE id=$1
  `, [v4Created.id]);
  // Trimming the legacy slug would collide, and normalizing the displayed
  // ingredient name would resolve to a different catalog row.
  const collidingRecipe = (await db.query(`
    INSERT INTO public.recipes(slug,title,original_servings,difficulty)
    VALUES ('Slug Legado Á /','Slug distinto',1,'Fácil') RETURNING id
  `)).rows[0].id;
  const legacyIngredient = (await db.query(`
    INSERT INTO public.ingredients(canonical_name,normalized_name)
    VALUES ('Tomate','v4-legacy-tomate') RETURNING id
  `)).rows[0].id;
  await db.query(`
    UPDATE public.recipe_ingredients SET ingredient_id=$1 WHERE recipe_id=$2 AND sort_order=3
  `, [legacyIngredient, v4Created.id]);
  // An existing blank instruction is legal legacy data and must not be
  // revalidated or rewritten when its field is omitted.
  await db.query("UPDATE public.recipe_steps SET instruction='' WHERE recipe_id=$1 AND step_number=12", [v4Created.id]);
  const v4Original = (await db.query(`
    SELECT slug,title,description,tips,image_url,source_id,status,verification_status,edit_token,
      cuisine_id,language,estimated_total_minutes,time_note,preparation_time,original_servings,difficulty
    FROM public.recipes WHERE id=$1
  `, [v4Created.id])).rows[0];
  assert.ok(v4Original.cuisine_id);
  const v4Ingredients = (await db.query(`
    SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY sort_order
  `, [v4Created.id])).rows;
  assert.equal(v4Ingredients[0].ingredient_id, legacyIngredient);
  assert.notEqual(legacyIngredient, sampleIngredient.ingredient_id);
  const v4Steps = (await db.query(`
    SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY step_number
  `, [v4Created.id])).rows;
  const v4References = (await db.query(`
    SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order
  `, [v4Created.id])).rows;
  await asUser(alice);
  const v4Preserved = await saveV4(v4Created.id, v4Original.edit_token, {
    cooking_time: 8, references: [{ id: v4References[0].id }],
  }, [{ id: v4Ingredients[1].id }, { id: v4Ingredients[0].id }],
  [{ id: v4Steps[1].id }, { id: v4Steps[0].id }]);
  assert.equal(v4Preserved.slug, v4Original.slug);
  assert.equal(v4Preserved.edit_token, await readRecipeToken(v4Created.id));
  assert.notEqual(v4Preserved.edit_token, v4Original.edit_token);
  assert.deepEqual((await db.query(`
    SELECT slug,title,description,tips,image_url,source_id,status,verification_status,edit_token,
      cuisine_id,language,estimated_total_minutes,time_note,preparation_time,original_servings,difficulty
    FROM public.recipes WHERE id=$1
  `, [v4Created.id])).rows[0], { ...v4Original, edit_token: v4Preserved.edit_token });
  assert.deepEqual((await db.query(
    'SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY sort_order', [v4Created.id],
  )).rows, v4Ingredients);
  assert.deepEqual((await db.query(
    'SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY step_number', [v4Created.id],
  )).rows, v4Steps);
  assert.deepEqual((await db.query(
    'SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order', [v4Created.id],
  )).rows, v4References);
  assert.deepEqual((await db.query(
    'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1', [v4Created.id],
  )).rows, [{ category_id: categories[0].id }]);

  // Even an explicitly supplied unchanged canonical name must not rebind a
  // legacy ingredient whose normalized key differs from that canonical name.
  const v4WithLegacyName = await saveV4(v4Created.id, v4Preserved.edit_token, {}, [
    { id: v4Ingredients[0].id, name: 'Tomate' }, { id: v4Ingredients[1].id },
  ], null);
  assert.equal((await db.query(
    'SELECT ingredient_id FROM public.recipe_ingredients WHERE id=$1', [v4Ingredients[0].id],
  )).rows[0].ingredient_id, legacyIngredient);
  assert.equal(v4WithLegacyName.edit_token, await readRecipeToken(v4Created.id));

  const v4Edited = await saveV4(v4Created.id, v4WithLegacyName.edit_token, {
    slug: '  slug alterado  ', title: '  Título alterado  ', description: null, tips: '   ', image_url: '',
    references: [{ id: v4References[0].id, locator: '', note: null }],
  }, [
    { id: v4Ingredients[0].id, sort_order: 9, note: '', original_description: '  ', quantity: null },
    { id: v4Ingredients[1].id, sort_order: 3 },
  ], [
    { id: v4Steps[0].id, step_number: 12, instruction: '  instrução alterada  ', duration: null },
    { id: v4Steps[1].id, step_number: 4 },
  ]);
  assert.equal(v4Edited.slug, '  slug alterado  ');
  assert.equal(v4Edited.edit_token, await readRecipeToken(v4Created.id));
  assert.deepEqual((await db.query(
    'SELECT slug,title,description,tips,image_url FROM public.recipes WHERE id=$1', [v4Created.id],
  )).rows[0], {
    slug: '  slug alterado  ', title: '  Título alterado  ', description: null, tips: '   ', image_url: '',
  });
  assert.deepEqual((await db.query(`
    SELECT id,ingredient_id,sort_order,quantity,preparation_note,original_description
    FROM public.recipe_ingredients WHERE id=$1
  `, [v4Ingredients[0].id])).rows[0], {
    id: v4Ingredients[0].id, ingredient_id: v4Ingredients[0].ingredient_id,
    sort_order: 9, quantity: null, preparation_note: '', original_description: '  ',
  });
  assert.deepEqual((await db.query(
    'SELECT id,step_number,instruction,duration,image_url FROM public.recipe_steps WHERE id=$1', [v4Steps[0].id],
  )).rows[0], {
    id: v4Steps[0].id, step_number: 12, instruction: '  instrução alterada  ', duration: null, image_url: '',
  });
  assert.deepEqual((await db.query(
    'SELECT source_id,sort_order,locator,note FROM public.recipe_references WHERE id=$1', [v4References[0].id],
  )).rows[0], { source_id: primarySource.id, sort_order: 7, locator: '', note: null });
  await assert.rejects(saveV4(v4Created.id, v4Preserved.edit_token, { title: 'Obsoleto' }, null, null), {
    code: '40001',
  });
  await assert.rejects(saveV4(v4Created.id, null, {}, null, null), { code: '40001' });

  const beforeV4Failure = {
    parent: (await db.query('SELECT * FROM public.recipes WHERE id=$1', [v4Created.id])).rows[0],
    ingredients: (await db.query('SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows,
    steps: (await db.query('SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows,
    references: (await db.query('SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows,
  };

  // Names are preserved byte-for-byte; normalized keys only identify exact
  // catalog matches, never authorize adopting a different canonical name.
  const nameFixture = await saveV4(null, null, {
    slug: 'v4-exact-ingredient-name', title: 'Nomes exatos', original_servings: 1, difficulty: 'Fácil',
    category_ids: [categories[0].id],
    references: [{ source_id: primarySource.id, locator: 'Referência original', sort_order: 1 }],
  }, [
    { name: '  V4 Hortelã  ', quantity: 1, unit: 'un', sort_order: 1 },
    { name: 'V4 Açúcar', quantity: 1, unit: 'un', sort_order: 2 },
  ], [{ instruction: 'Etapa original', step_number: 1 }]);
  const initialNames = (await db.query(`
    SELECT ri.id,ri.ingredient_id,ri.sort_order,i.canonical_name,i.normalized_name
    FROM public.recipe_ingredients ri JOIN public.ingredients i ON i.id=ri.ingredient_id
    WHERE ri.recipe_id=$1 ORDER BY ri.sort_order
  `, [nameFixture.id])).rows;
  assert.deepEqual(initialNames.map(row => row.canonical_name), ['  V4 Hortelã  ', 'V4 Açúcar']);
  for (const row of initialNames) {
    assert.equal((await db.query(
      'SELECT public.recipe_normalize($1) AS normalized', [row.canonical_name],
    )).rows[0].normalized, row.normalized_name);
  }
  const renamedFixture = await saveV4(nameFixture.id, nameFixture.edit_token, {}, [
    { id: initialNames[0].id, name: '  V4 Maçã  ' },
    { id: initialNames[1].id },
  ], null);
  const renamedNames = (await db.query(`
    SELECT ri.id,ri.ingredient_id,ri.sort_order,i.canonical_name,i.normalized_name
    FROM public.recipe_ingredients ri JOIN public.ingredients i ON i.id=ri.ingredient_id
    WHERE ri.recipe_id=$1 ORDER BY ri.sort_order
  `, [nameFixture.id])).rows;
  assert.equal(renamedNames[0].canonical_name, '  V4 Maçã  ');
  assert.equal(renamedNames[0].normalized_name, (await db.query(
    'SELECT public.recipe_normalize($1) AS normalized', ['  V4 Maçã  '],
  )).rows[0].normalized);
  assert.notEqual(renamedNames[0].ingredient_id, initialNames[0].ingredient_id);
  assert.deepEqual(renamedNames[1], initialNames[1]);
  assert.deepEqual((await db.query(
    'SELECT canonical_name,normalized_name FROM public.ingredients WHERE id=$1',
    [initialNames[0].ingredient_id],
  )).rows[0], {
    canonical_name: initialNames[0].canonical_name, normalized_name: initialNames[0].normalized_name,
  });
  assert.equal(renamedFixture.edit_token, await readRecipeToken(nameFixture.id));

  // Exact reuse of a shared canonical name is allowed and keeps its ID.
  const exactReuse = await saveV4(null, null, {
    slug: 'v4-exact-name-reuse', title: 'Reuso exato', original_servings: 1, difficulty: 'Fácil',
  }, [{ name: '  V4 Maçã  ', quantity: 1, unit: 'un', sort_order: 1 }],
  [{ instruction: 'Etapa', step_number: 1 }]);
  assert.equal((await db.query(
    'SELECT ingredient_id FROM public.recipe_ingredients WHERE recipe_id=$1', [exactReuse.id],
  )).rows[0].ingredient_id, renamedNames[0].ingredient_id);

  const beforeNameConflict = {
    parent: (await db.query('SELECT * FROM public.recipes WHERE id=$1', [nameFixture.id])).rows[0],
    ingredients: (await db.query('SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY id', [nameFixture.id])).rows,
    steps: (await db.query('SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY id', [nameFixture.id])).rows,
    references: (await db.query('SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY id', [nameFixture.id])).rows,
    catalog: (await db.query(
      'SELECT * FROM public.ingredients WHERE id=ANY($1::uuid[]) ORDER BY id',
      [[initialNames[0].ingredient_id, initialNames[1].ingredient_id, renamedNames[0].ingredient_id]],
    )).rows,
  };
  const nameReference = beforeNameConflict.references[0];
  const expectNameConflict = error => {
    assert.equal(error.code, '22023');
    assert.match(error.message, /Nome de ingrediente conflita com nome canônico cadastrado: V4 Açúcar/);
    return true;
  };
  for (const conflictingName of ['v4 acucar', 'V4 Acucar', 'v4 açúcar']) {
    assert.equal((await db.query(`
      SELECT public.recipe_normalize($1) = public.recipe_normalize($2) AS equal_keys
    `, [conflictingName, 'V4 Açúcar'])).rows[0].equal_keys, true);
    await assert.rejects(saveV4(nameFixture.id, renamedFixture.edit_token, {
      title: 'Não salvar', category_ids: [categories[1].id],
      references: [{ id: nameReference.id, locator: 'Não salvar' }],
    }, [
      { id: initialNames[0].id, name: 'V4 provisório para rollback', sort_order: 2 },
      { id: initialNames[1].id, name: conflictingName, sort_order: 1 },
    ], [{ id: beforeNameConflict.steps[0].id, instruction: 'Não salvar' }]), expectNameConflict);
    assert.deepEqual((await db.query('SELECT * FROM public.recipes WHERE id=$1', [nameFixture.id])).rows[0], beforeNameConflict.parent);
    assert.deepEqual((await db.query('SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY id', [nameFixture.id])).rows, beforeNameConflict.ingredients);
    assert.deepEqual((await db.query('SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY id', [nameFixture.id])).rows, beforeNameConflict.steps);
    assert.deepEqual((await db.query('SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY id', [nameFixture.id])).rows, beforeNameConflict.references);
    assert.deepEqual((await db.query(
      'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1', [nameFixture.id],
    )).rows, [{ category_id: categories[0].id }]);
    assert.deepEqual((await db.query(
      'SELECT * FROM public.ingredients WHERE id=ANY($1::uuid[]) ORDER BY id',
      [[initialNames[0].ingredient_id, initialNames[1].ingredient_id, renamedNames[0].ingredient_id]],
    )).rows, beforeNameConflict.catalog);
    assert.equal((await db.query(`
      SELECT count(*)::int AS total FROM public.ingredients
      WHERE normalized_name=public.recipe_normalize('V4 provisório para rollback')
    `)).rows[0].total, 0);

    await assert.rejects(saveV4(null, null, {
      slug: 'v4-conflicting-name-create', title: 'Não criar', original_servings: 1, difficulty: 'Fácil',
    }, [
      { name: 'V4 provisório para rollback', quantity: 1, unit: 'un', sort_order: 1 },
      { name: conflictingName, quantity: 1, unit: 'un', sort_order: 2 },
    ], [{ instruction: 'Etapa', step_number: 1 }]), expectNameConflict);
    assert.equal((await db.query(
      "SELECT count(*)::int AS total FROM public.recipes WHERE slug='v4-conflicting-name-create'",
    )).rows[0].total, 0);
    assert.equal((await db.query(`
      SELECT count(*)::int AS total FROM public.ingredients
      WHERE normalized_name=public.recipe_normalize('V4 provisório para rollback')
    `)).rows[0].total, 0);
  }
  await assert.rejects(saveV4(nameFixture.id, renamedFixture.edit_token, {}, [
    { id: initialNames[0].id, name: ' \t\n' }, { id: initialNames[1].id },
  ], null), { code: '22023' });
  assert.equal(await readRecipeToken(nameFixture.id), renamedFixture.edit_token);

  // Pass decimal tokens as raw JSON so JavaScript Number cannot round them
  // before PostgreSQL validates the actual numeric value.
  async function saveV4RawIngredients(id, token, recipe, ingredientJson) {
    return (await db.query(
      'SELECT * FROM public.save_recipe_draft_v4($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
      [id, token, JSON.stringify(recipe), ingredientJson, id ? 'null' : '[{"instruction":"Etapa","step_number":1}]'],
    )).rows[0];
  }
  const numericFixture = await saveV4RawIngredients(null, null, {
    slug: 'v4-exact-quantity', title: 'Quantidade exata', original_servings: 1, difficulty: 'Fácil',
  }, `[
    {"name":"Tomate","unit":"un","quantity":0.001,"sort_order":1},
    {"name":"Tomate","unit":"un","quantity":99999999999.999,"sort_order":2},
    {"name":"Tomate","unit":"un","quantity":1.2300,"sort_order":3},
    {"name":"Tomate","unit":"un","quantity":1e-3,"sort_order":4},
    {"name":"Tomate","unit":"un","quantity":99999999999.9990,"sort_order":5},
    {"name":"Tomate","unit":"un","quantity":null,"sort_order":6}
  ]`);
  const numericChildren = (await db.query(`
    SELECT id,sort_order,quantity::text AS quantity FROM public.recipe_ingredients
    WHERE recipe_id=$1 ORDER BY sort_order
  `, [numericFixture.id])).rows;
  assert.deepEqual(numericChildren.map(row => row.quantity), [
    '0.001', '99999999999.999', '1.230', '0.001', '99999999999.999', null,
  ]);
  const numericUpdate = await saveV4RawIngredients(numericFixture.id, numericFixture.edit_token, {}, `[
    {"id":${JSON.stringify(numericChildren[0].id)},"quantity":1e-3},
    {"id":${JSON.stringify(numericChildren[1].id)},"quantity":99999999999.9990},
    {"id":${JSON.stringify(numericChildren[2].id)},"quantity":1.2300},
    {"id":${JSON.stringify(numericChildren[3].id)},"quantity":null},
    {"id":${JSON.stringify(numericChildren[4].id)}},
    {"id":${JSON.stringify(numericChildren[5].id)},"quantity":0.001}
  ]`);
  assert.equal(numericUpdate.edit_token, await readRecipeToken(numericFixture.id));
  assert.deepEqual((await db.query(`
    SELECT quantity::text AS quantity FROM public.recipe_ingredients
    WHERE recipe_id=$1 ORDER BY sort_order
  `, [numericFixture.id])).rows.map(row => row.quantity), [
    '0.001', '99999999999.999', '1.230', null, '99999999999.999', '0.001',
  ]);

  for (const invalid of ['0.0004', '1.2345', '99999999999.9994', '99999999999.9995', '1e11', '1e-4', '0', '-0.001']) {
    await assert.rejects(saveV4RawIngredients(v4Created.id, v4Edited.edit_token, {
      title: 'Rollback decimal', category_ids: [categories[1].id],
      references: [{ id: v4References[0].id, locator: 'Não salvar' }],
    }, `[
      {"id":${JSON.stringify(v4Ingredients[1].id)},"sort_order":9,"name":"Decimal rollback fixture","quantity":1.5},
      {"id":${JSON.stringify(v4Ingredients[0].id)},"sort_order":3,"quantity":${invalid}}
    ]`), { code: '22023' }, invalid);
    assert.deepEqual((await db.query('SELECT * FROM public.recipes WHERE id=$1', [v4Created.id])).rows[0], beforeV4Failure.parent, invalid);
    assert.deepEqual((await db.query('SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows, beforeV4Failure.ingredients, invalid);
    assert.deepEqual((await db.query('SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows, beforeV4Failure.steps, invalid);
    assert.deepEqual((await db.query('SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows, beforeV4Failure.references, invalid);
    assert.deepEqual((await db.query(
      'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1', [v4Created.id],
    )).rows, [{ category_id: categories[0].id }], invalid);
    assert.equal((await db.query(
      "SELECT count(*)::int AS total FROM public.ingredients WHERE normalized_name='decimal rollback fixture'",
    )).rows[0].total, 0, invalid);

    await assert.rejects(saveV4RawIngredients(null, null, {
      slug: 'v4-invalid-quantity', title: 'Não criar', original_servings: 1, difficulty: 'Fácil',
      category_ids: [categories[1].id],
    }, `[{"name":"Decimal criação rejeitada","unit":"un","quantity":${invalid},"sort_order":1}]`),
    { code: '22023' }, invalid);
    assert.equal((await db.query(
      "SELECT count(*)::int AS total FROM public.recipes WHERE slug='v4-invalid-quantity'",
    )).rows[0].total, 0, invalid);
    assert.equal((await db.query(
      "SELECT count(*)::int AS total FROM public.ingredients WHERE normalized_name='decimal criacao rejeitada'",
    )).rows[0].total, 0, invalid);
  }

  // An omitted quantity on an existing row must preserve even legacy values
  // that are no longer valid for an explicit write.
  await db.exec('RESET ROLE');
  await db.query('UPDATE public.recipe_ingredients SET quantity=0 WHERE id=$1', [numericChildren[0].id]);
  const legacyNumericToken = await readRecipeToken(numericFixture.id);
  await asUser(alice);
  const legacyNumericSave = await saveV4(numericFixture.id, legacyNumericToken, {
    title: 'Quantidade legada preservada',
  }, numericChildren.map(child => ({ id: child.id })), null);
  assert.equal(legacyNumericSave.edit_token, await readRecipeToken(numericFixture.id));
  assert.equal((await db.query(
    'SELECT quantity::text AS quantity FROM public.recipe_ingredients WHERE id=$1', [numericChildren[0].id],
  )).rows[0].quantity, '0.000');

  // Existing blank catalog names are legacy data: an exact unchanged name
  // preserves its ID, while blank names on new or changed items are rejected.
  await db.exec('RESET ROLE');
  const legacyBlankIngredient = (await db.query(`
    INSERT INTO public.ingredients(canonical_name,normalized_name)
    VALUES ('  ',public.recipe_normalize('  ')) RETURNING id
  `)).rows[0].id;
  await db.query(
    'UPDATE public.recipe_ingredients SET ingredient_id=$1 WHERE id=$2',
    [legacyBlankIngredient, numericChildren[0].id],
  );
  const legacyBlankToken = await readRecipeToken(numericFixture.id);
  await asUser(alice);
  const legacyBlankSave = await saveV4(numericFixture.id, legacyBlankToken, {}, numericChildren.map((child, index) => (
    index === 0 ? { id: child.id, name: '  ' } : { id: child.id }
  )), null);
  assert.equal(legacyBlankSave.edit_token, await readRecipeToken(numericFixture.id));
  assert.equal((await db.query(
    'SELECT ingredient_id FROM public.recipe_ingredients WHERE id=$1', [numericChildren[0].id],
  )).rows[0].ingredient_id, legacyBlankIngredient);
  await assert.rejects(saveV4(null, null, {
    slug: 'v4-blank-new-name', title: 'Não criar', original_servings: 1, difficulty: 'Fácil',
  }, [{ name: '  ', quantity: 1, unit: 'un', sort_order: 1 }],
  [{ instruction: 'Etapa', step_number: 1 }]), { code: '22023' });

  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {
    title: 'Não salvar', category_ids: [categories[1].id],
  }, [{ id: v4Ingredients[0].id, note: 'Não salvar' }, { id: v4Ingredients[1].id }],
  [{ id: v4Steps[0].id, instruction: '   ' }, { id: v4Steps[1].id }]), { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {},
    [{ id: v4Ingredients[0].id, sort_order: 3 }, { id: v4Ingredients[1].id }], null), { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {}, [{ name: 'Tomate', unit: 'un', sort_order: 2 }], null),
    { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {}, null, [{ step_number: 2 }]), { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, { references: [{ sort_order: 1 }] }, null, null),
    { code: '22023' });
  await db.exec('RESET ROLE');
  const foreignIngredient = (await db.query(
    'SELECT id FROM public.recipe_ingredients WHERE recipe_id=$1 LIMIT 1', [catalogRecipe.recipe.id],
  )).rows[0].id;
  const foreignStep = (await db.query(
    'SELECT id FROM public.recipe_steps WHERE recipe_id=$1 LIMIT 1', [catalogRecipe.recipe.id],
  )).rows[0].id;
  const foreignReference = (await db.query(
    'SELECT id FROM public.recipe_references WHERE recipe_id=$1 LIMIT 1', [catalogRecipe.recipe.id],
  )).rows[0].id;
  await asUser(alice);
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {}, [{ id: foreignIngredient }], null), { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {}, null, [{ id: foreignStep }]), { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token,
    { references: [{ id: foreignReference }] }, null, null), { code: '22023' });
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {},
    [{ id: v4Ingredients[0].id }, { id: v4Ingredients[0].id }], null), { code: '22023' });
  assert.deepEqual((await db.query('SELECT * FROM public.recipes WHERE id=$1', [v4Created.id])).rows[0], beforeV4Failure.parent);
  assert.deepEqual((await db.query('SELECT * FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows, beforeV4Failure.ingredients);
  assert.deepEqual((await db.query('SELECT * FROM public.recipe_steps WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows, beforeV4Failure.steps);
  assert.deepEqual((await db.query('SELECT * FROM public.recipe_references WHERE recipe_id=$1 ORDER BY id', [v4Created.id])).rows, beforeV4Failure.references);
  assert.deepEqual((await db.query(
    'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1', [v4Created.id],
  )).rows, [{ category_id: categories[0].id }]);
  await db.query("SELECT set_config('request.jwt.claims', '{}', false)");
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {}, null, null), { code: '42501' });
  await asUser(null, 'anon');
  await assert.rejects(saveV4(v4Created.id, v4Edited.edit_token, {}, null, null), { code: '42501' });
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ app_metadata: { role: 'admin' } })]);
  await asUser(alice);
  assert.deepEqual((await db.query(
    'SELECT status,verification_status FROM public.recipes WHERE id=$1', [v4Created.id],
  )).rows[0], { status: 'archived', verification_status: 'rejected' });
  const transitionDraft = await saveV4(null, null, {
    slug: 'v4-transition-fixture', title: 'Rascunho para transição', original_servings: 1,
    difficulty: 'Fácil', category_ids: [categories[0].id],
  }, [{ name: 'Tomate', quantity: 1, unit: 'un', sort_order: 1 }],
  [{ instruction: 'Teste de publicação.', step_number: 1 }]);
  const v4DraftToken = transitionDraft.edit_token;
  const v4Published = (await db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3) AS result',
    [transitionDraft.id, 'publish', v4DraftToken],
  )).rows[0].result;
  const v4PublishedToken = v4Published.edit_token;
  await assert.rejects(saveV4(transitionDraft.id, v4PublishedToken, { title: 'Não alterar' }, null, null), { code: '55000' });
  assert.equal(await readRecipeToken(transitionDraft.id), v4PublishedToken);
  await db.exec('RESET ROLE');
  await db.query('DELETE FROM public.recipes WHERE id=$1', [transitionDraft.id]);
  await db.query('DELETE FROM public.recipes WHERE id=$1', [v4Created.id]);
  await db.query('DELETE FROM public.recipes WHERE id=$1', [numericFixture.id]);
  await db.query('DELETE FROM public.recipes WHERE id=ANY($1::uuid[])', [[nameFixture.id, exactReuse.id]]);
  await db.query('DELETE FROM public.ingredients WHERE id=ANY($1::uuid[])',
    [[initialNames[0].ingredient_id, initialNames[1].ingredient_id, renamedNames[0].ingredient_id, legacyBlankIngredient]]);
  await db.query('DELETE FROM public.recipes WHERE id=$1', [collidingRecipe]);
  await db.query('DELETE FROM public.ingredients WHERE id=$1', [legacyIngredient]);
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ app_metadata: { role: 'admin' } })]);
  await asUser(alice);

  async function saveEditorialDraft(id, token, recipe, recipeIngredients, recipeSteps) {
    return (await db.query(
      'SELECT * FROM public.save_recipe_draft_v3($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)',
      [id, token, JSON.stringify(recipe), JSON.stringify(recipeIngredients), JSON.stringify(recipeSteps)],
    )).rows[0];
  }
  const editorialRecipeInput = {
    ...draftInput,
    slug: 'editorial-references-draft',
    title: 'Rascunho com referências',
    source_id: primarySource.id,
    category_ids: [categories[0].id, categories[1].id],
    references: [
      { source_id: primarySource.id, locator: 'Capítulo 1', note: 'Fonte principal' },
      { source_id: secondarySource.id, locator: 'Página 5' },
    ],
  };
  const editorialDraft = await saveEditorialDraft(
    null, null, editorialRecipeInput, ingredients, [{ instruction: steps[0] }],
  );
  const editorialRows = (await db.query(`
    SELECT id,source_id,locator,note,sort_order
    FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order
  `, [editorialDraft.id])).rows;
  assert.equal(editorialRows.length, 2);
  const editorialIngredientId = (await db.query(
    'SELECT id FROM public.recipe_ingredients WHERE recipe_id=$1', [editorialDraft.id],
  )).rows[0].id;
  const editorialStepId = (await db.query(
    'SELECT id FROM public.recipe_steps WHERE recipe_id=$1', [editorialDraft.id],
  )).rows[0].id;
  const metadataOmitted = await saveEditorialDraft(
    editorialDraft.id,
    editorialDraft.edit_token,
    { ...draftInput, slug: editorialRecipeInput.slug, title: 'Campos editoriais omitidos' },
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 2, unit: 'un', note: 'maduro' }],
    [{ id: editorialStepId, instruction: steps[0] }],
  );
  assert.equal((await db.query(
    'SELECT source_id FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].source_id, primarySource.id);
  assert.deepEqual((await db.query(
    'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1 ORDER BY category_id',
    [editorialDraft.id],
  )).rows.map(row => row.category_id), [categories[0].id, categories[1].id].sort());
  assert.deepEqual((await db.query(`
    SELECT id,source_id,locator,note,sort_order
    FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order
  `, [editorialDraft.id])).rows, editorialRows);

  const rollbackRecipe = {
    ...draftInput,
    slug: editorialRecipeInput.slug,
    title: 'Não confirmar alteração parcial',
    source_id: secondarySource.id,
    category_ids: [categories[2].id],
    references: [{ id: editorialRows[0].id, source_id: secondarySource.id, locator: 'Alterada' }],
  };
  await assert.rejects(saveEditorialDraft(
    editorialDraft.id,
    metadataOmitted.edit_token,
    rollbackRecipe,
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 8, unit: 'un', note: 'não salvar' }],
    [{ id: editorialStepId, instruction: '   ' }],
  ), /Instrução de preparo obrigatória/);
  await assert.rejects(saveEditorialDraft(
    editorialDraft.id,
    metadataOmitted.edit_token,
    rollbackRecipe,
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 8, unit: 'unidade-inexistente', note: 'não salvar' }],
    [{ id: editorialStepId, instruction: steps[0] }],
  ), /Unidade não cadastrada/);
  await assert.rejects(saveEditorialDraft(
    editorialDraft.id,
    metadataOmitted.edit_token,
    {
      ...rollbackRecipe,
      references: [{ source_id: '00000000-0000-4000-8000-000000000099' }],
    },
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 8, unit: 'un', note: 'não salvar' }],
    [{ id: editorialStepId, instruction: 'Etapa válida.' }],
  ), /Fonte editorial da referência não encontrada/);
  assert.equal((await db.query(
    'SELECT title,source_id,edit_token FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].title, 'Campos editoriais omitidos');
  assert.equal((await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].edit_token, metadataOmitted.edit_token);
  assert.deepEqual((await db.query(
    'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1 ORDER BY category_id',
    [editorialDraft.id],
  )).rows.map(row => row.category_id), [categories[0].id, categories[1].id].sort());
  assert.deepEqual((await db.query(`
    SELECT id,source_id,locator,note,sort_order
    FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order
  `, [editorialDraft.id])).rows, editorialRows);
  assert.equal((await db.query(
    'SELECT quantity::float8 AS quantity FROM public.recipe_ingredients WHERE id=$1',
    [editorialIngredientId],
  )).rows[0].quantity, 2);

  const replacedEditorial = await saveEditorialDraft(
    editorialDraft.id,
    metadataOmitted.edit_token,
    {
      ...draftInput,
      slug: editorialRecipeInput.slug,
      title: 'Referências substituídas',
      source_id: secondarySource.id,
      category_ids: [categories[2].id],
      references: [
        { id: editorialRows[0].id, source_id: secondarySource.id, locator: 'Página 10', note: 'Atualizada' },
        { source_id: primarySource.id, locator: 'Página 20' },
      ],
    },
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 3, unit: 'un', note: 'picado' }],
    [{ id: editorialStepId, instruction: 'Pique o tomate.' }],
  );
  assert.equal((await db.query(
    'SELECT source_id FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].source_id, secondarySource.id);
  assert.deepEqual((await db.query(
    'SELECT category_id FROM public.recipe_category_links WHERE recipe_id=$1 ORDER BY category_id',
    [editorialDraft.id],
  )).rows.map(row => row.category_id), [categories[2].id]);
  const replacedReferences = (await db.query(`
    SELECT id,source_id,locator,note,sort_order
    FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order
  `, [editorialDraft.id])).rows;
  assert.equal(replacedReferences.length, 2);
  assert.equal(replacedReferences[0].id, editorialRows[0].id);
  assert.equal(replacedReferences[0].source_id, secondarySource.id);
  assert.equal(replacedReferences[0].locator, 'Página 10');
  assert.ok(!replacedReferences.some(row => row.id === editorialRows[1].id));
  assert.equal(await readRecipeToken(editorialDraft.id), replacedEditorial.edit_token);

  await db.exec('RESET ROLE');
  await db.query(
    'UPDATE public.recipe_references SET note=$1 WHERE id=$2',
    ['Atualização editorial externa', replacedReferences[0].id],
  );
  const tokenAfterReferenceWrite = (await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].edit_token;
  assert.notEqual(tokenAfterReferenceWrite, replacedEditorial.edit_token);
  await db.query(
    'INSERT INTO public.recipe_category_links(recipe_id,category_id) VALUES ($1,$2)',
    [editorialDraft.id, categories[0].id],
  );
  const tokenAfterCategoryInsert = (await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].edit_token;
  assert.notEqual(tokenAfterCategoryInsert, tokenAfterReferenceWrite);
  await db.query(
    'DELETE FROM public.recipe_category_links WHERE recipe_id=$1 AND category_id=$2',
    [editorialDraft.id, categories[0].id],
  );
  const tokenAfterCategoryDelete = (await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0].edit_token;
  assert.notEqual(tokenAfterCategoryDelete, tokenAfterCategoryInsert);
  await asUser(alice);
  await assert.rejects(saveEditorialDraft(
    editorialDraft.id,
    replacedEditorial.edit_token,
    { ...draftInput, slug: editorialRecipeInput.slug, title: 'Versão obsoleta' },
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 3, unit: 'un', note: 'picado' }],
    [{ id: editorialStepId, instruction: 'Pique o tomate.' }],
  ), /alterada por outra sessão/);

  const clearedEditorial = await saveEditorialDraft(
    editorialDraft.id,
    tokenAfterCategoryDelete,
    {
      ...draftInput,
      slug: editorialRecipeInput.slug,
      title: 'Metadados limpos explicitamente',
      source_id: null,
      category_ids: [],
      references: [],
    },
    [{ id: editorialIngredientId, name: 'Tomate', quantity: 3, unit: 'un', note: 'picado' }],
    [{ id: editorialStepId, instruction: 'Pique o tomate.' }],
  );
  assert.deepEqual((await db.query(`
    SELECT source_id FROM public.recipes WHERE id=$1
  `, [editorialDraft.id])).rows[0], { source_id: null });
  assert.equal((await db.query(
    'SELECT count(*)::int AS count FROM public.recipe_category_links WHERE recipe_id=$1',
    [editorialDraft.id],
  )).rows[0].count, 0);
  assert.equal((await db.query(
    'SELECT count(*)::int AS count FROM public.recipe_references WHERE recipe_id=$1',
    [editorialDraft.id],
  )).rows[0].count, 0);

  const reviewToken = clearedEditorial.edit_token;
  const approved = (await db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3) AS result',
    [editorialDraft.id, 'publish', reviewToken],
  )).rows[0].result;
  assert.equal(approved.status, 'published');
  assert.equal(approved.verification_status, 'verified');
  await assert.rejects(db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3)',
    [editorialDraft.id, 'archive', reviewToken],
  ), /mudou desde que a revisão foi aberta/);
  assert.deepEqual((await db.query(
    'SELECT status,verification_status FROM public.recipes WHERE id=$1', [editorialDraft.id],
  )).rows[0], { status: 'published', verification_status: 'verified' });
  await assert.rejects(db.query(`
    INSERT INTO public.recipe_references(recipe_id,source_id,sort_order)
    VALUES ($1,$2,1)
  `, [editorialDraft.id, primarySource.id]), /permission denied/);
  await assert.rejects(db.query(`
    INSERT INTO public.recipe_category_links(recipe_id,category_id)
    VALUES ($1,$2)
  `, [editorialDraft.id, categories[0].id]), /permission denied/);

  await db.query("SELECT set_config('request.jwt.claims', '{}', false)");
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft_v3(NULL,NULL,$1::jsonb,$2::jsonb,$3::jsonb)',
    [JSON.stringify({ ...draftInput, slug: 'unauthorized-draft' }), JSON.stringify(ingredients),
      JSON.stringify([{ instruction: steps[0] }])],
  ), /Apenas administradores podem salvar receitas/);
  await asUser(null, 'anon');
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft_v3(NULL,NULL,$1::jsonb,$2::jsonb,$3::jsonb)',
    [JSON.stringify({ ...draftInput, slug: 'anon-draft' }), JSON.stringify(ingredients),
      JSON.stringify([{ instruction: steps[0] }])],
  ), /permission denied/);
  await assert.rejects(db.query(
    'SELECT * FROM public.save_recipe_draft(NULL,$1::jsonb,$2::jsonb,$3::jsonb)',
    [JSON.stringify({ ...draftInput, slug: 'anon-legacy-draft' }), JSON.stringify(ingredients),
      JSON.stringify(steps)],
  ), /permission denied/);
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ app_metadata: { role: 'admin' } })]);
  await asUser(alice);
  await db.exec('BEGIN');
  const seedToken = (await db.query(
    'SELECT edit_token FROM public.recipes WHERE id=$1', [catalogRecipe.recipe.id],
  )).rows[0].edit_token;
  const authorized = await db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3) AS result',
    [catalogRecipe.recipe.id, 'archive', seedToken],
  );
  assert.equal(authorized.rows[0].result.status, 'archived');
  await db.exec('ROLLBACK; RESET ROLE');
  const tables = await db.query("SELECT relname FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace WHERE n.nspname='public' AND relkind='r' AND NOT relrowsecurity");
  assert.deepEqual(tables.rows, []);
  assert.equal((await db.query("SELECT public FROM storage.buckets WHERE id='avatars'")).rows[0].public, false);
});
