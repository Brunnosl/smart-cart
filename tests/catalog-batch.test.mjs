import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('catalog import and review are atomic, admin-only, traceable and retry-safe', async t => {
  const db = new PGlite();
  t.after(() => db.close());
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
  for (const file of [
    '20261230210000_api_privilege_hardening.sql',
    '20261230211000_recipe_review_transitions.sql',
    '20261230212000_recipe_import_consistency.sql',
  ]) {
    await db.exec(readFileSync(new URL(file, directory), 'utf8'));
  }
  assert.deepEqual((await db.query(
    "SELECT has_table_privilege('anon','public.spaces','SELECT') AS can_read, has_table_privilege('anon','public.spaces','TRUNCATE') AS can_truncate",
  )).rows[0], { can_read: false, can_truncate: false });
  assert.equal((await db.query(
    "SELECT has_table_privilege('authenticated','public.spaces','TRUNCATE') AS can_truncate",
  )).rows[0].can_truncate, false);
  assert.equal((await db.query(
    "SELECT has_table_privilege('authenticated','public.spaces','SELECT') AS can_read",
  )).rows[0].can_read, true);
  await db.exec('CREATE TABLE public.privilege_default_probe(id integer)');
  assert.deepEqual((await db.query(
    "SELECT has_table_privilege('anon','public.privilege_default_probe','SELECT') AS can_read, has_table_privilege('authenticated','public.privilege_default_probe','TRUNCATE') AS can_truncate",
  )).rows[0], { can_read: false, can_truncate: false });
  await db.exec('DROP TABLE public.privilege_default_probe');
  const admin = '00000000-0000-0000-0000-000000000001';
  const other = '00000000-0000-0000-0000-000000000002';
  await db.query('INSERT INTO auth.users(id) VALUES ($1),($2)', [admin, other]);
  const recipe = (id, slug) => ({
    external_id: id, slug, title: slug, cuisine: 'Brasil', category: 'Testes',
    language: 'pt-BR', status: 'draft', verification_status: 'pending_culinary_review',
    original_servings: 2, estimated_total_minutes: 15, time_note: null, image_url: null,
    difficulty: 'fácil', reference_ids: ['src'], reference_urls: ['https://example.test/recipe'],
    ingredients: [{ name: 'Ingrediente de catálogo', quantity: null, unit: null,
      sort_order: 1, optional: false, purchase_default: false, requires_quantity_confirmation: true,
      scaling_rule: 'to_taste', quantity_text: 'a gosto', note: null }],
    steps: [{ step_number: 1, instruction: 'Misture.' }],
  });
  const catalog = {
    catalog: 'Test catalog', schema_version: '1.0', recipe_count: 2,
    sources: [{ id: 'src', title: 'Reference', url: 'https://example.test/recipe' }],
    recipes: [recipe('one', 'catalog-test-one'), recipe('two', 'catalog-test-two')],
  };
  const hash = 'a'.repeat(64);
  const importBatch = input => db.query('SELECT public.admin_import_recipe_batch($1::jsonb,$2,$3) AS result', [JSON.stringify(input), 'catalog.json', hash]);
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${other}',false); SELECT set_config('request.jwt.claims','{}',false);`);
  await assert.rejects(importBatch(catalog), /Admin required/);
  await db.exec(`SELECT set_config('request.jwt.claim.sub','${admin}',false); SELECT set_config('request.jwt.claims','{"app_metadata":{"role":"admin"}}',false);`);
  const broken = structuredClone(catalog);
  broken.recipes[1].reference_ids[0] = 'not-a-source';
  await assert.rejects(importBatch(broken), /Unknown or mismatched reference/);
  const missingUnit = structuredClone(catalog);
  Object.assign(missingUnit.recipes[0].ingredients[0], {
    quantity: 1, unit: null, quantity_text: '1', purchase_default: true,
    requires_quantity_confirmation: false, scaling_rule: 'linear',
  });
  await assert.rejects(importBatch(missingUnit), /Invalid quantified ingredient/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.recipe_catalog_batches')).rows[0].n, 0);
  const result = (await importBatch(catalog)).rows[0].result;
  assert.deepEqual((await db.query('SELECT catalog FROM public.recipe_catalog_batches WHERE run_id=$1', [result.run_id])).rows[0].catalog, catalog);
  assert.equal(result.total_recipes, 2);
  assert.equal(result.imported_recipes + result.skipped_recipes, 2);
  assert.ok(result.imported_recipes > 0);
  const rows = (await db.query(`
    SELECT r.id,r.edit_token,r.preparation_time,r.cooking_time,r.total_time,r.estimated_total_minutes,
      r.status,r.verification_status,bi.external_id
    FROM public.recipe_catalog_batch_items bi JOIN public.recipes r ON r.id=bi.recipe_id
    WHERE bi.run_id=$1 ORDER BY bi.external_id`, [result.run_id])).rows;
  assert.equal(rows.length, result.imported_recipes);
  for (const row of rows) {
    const original = catalog.recipes.find(recipe => recipe.external_id === row.external_id);
    assert.deepEqual([row.preparation_time, row.cooking_time, row.total_time, row.estimated_total_minutes, row.status, row.verification_status],
      [null, null, null, original.estimated_total_minutes, 'draft', 'pending']);
    const refs = (await db.query('SELECT locator FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order', [row.id])).rows.map(x => x.locator);
    assert.deepEqual(refs, original.reference_urls);
    const ingredients = (await db.query('SELECT purchase_default,requires_quantity_confirmation,quantity FROM public.recipe_ingredients WHERE recipe_id=$1', [row.id])).rows;
    assert.deepEqual(ingredients, [{ purchase_default: false, requires_quantity_confirmation: true, quantity: null }]);
  }
  const retry = (await importBatch(catalog)).rows[0].result;
  assert.equal(retry.imported_recipes, 0);
  assert.equal(retry.skipped_recipes, 2);
  const actualPath = new URL('../data/imports/Smart_Cart_100_Receitas.json', import.meta.url);
  if (existsSync(actualPath)) {
    const actual = JSON.parse(readFileSync(actualPath, 'utf8'));
    const tortaBefore = (await db.query(`
      SELECT id,slug,title,status,verification_status,estimated_total_minutes
      FROM public.recipes WHERE slug='torta-de-frango-smart-cart'
    `)).rows[0];
    assert.ok(tortaBefore, 'the existing chicken pie seed must be present');
    const actualResult = (await importBatch(actual)).rows[0].result;
    assert.equal(actualResult.total_recipes, actual.recipe_count);
    assert.equal(actualResult.imported_recipes + actualResult.skipped_recipes, actual.recipe_count);
    assert.equal(actualResult.imported_recipes, 99);
    assert.equal(actualResult.skipped_recipes, 1);
    const skippedSeed = (await db.query(`
      SELECT external_id,skip_reason,recipe_id
      FROM public.recipe_catalog_batch_items
      WHERE run_id=$1 AND external_id='SC-R021'
    `, [actualResult.run_id])).rows[0];
    assert.deepEqual(skippedSeed, {
      external_id: 'SC-R021', skip_reason: 'duplicate_title', recipe_id: null,
    });
    const actualRows = (await db.query(`
      SELECT r.id,r.estimated_total_minutes,r.preparation_time,r.cooking_time,r.image_url,bi.external_id
      FROM public.recipe_catalog_batch_items bi JOIN public.recipes r ON r.id=bi.recipe_id
      WHERE bi.run_id=$1`, [actualResult.run_id])).rows;
    for (const row of actualRows) {
      const original = actual.recipes.find(entry => entry.external_id === row.external_id);
      assert.deepEqual([row.preparation_time, row.cooking_time, row.estimated_total_minutes, row.image_url], [
        null, null, original.estimated_total_minutes,
        original.external_id === 'SC-R100' ? '/images/recipes/arroz-doce-cremoso.webp' : null,
      ]);
      assert.deepEqual((await db.query('SELECT locator FROM public.recipe_references WHERE recipe_id=$1 ORDER BY sort_order', [row.id])).rows.map(x => x.locator), original.reference_urls);
      const ingredients = (await db.query('SELECT sort_order,purchase_default,requires_quantity_confirmation FROM public.recipe_ingredients WHERE recipe_id=$1 ORDER BY sort_order', [row.id])).rows;
      assert.deepEqual(ingredients, original.ingredients.map(i => ({
        sort_order: i.sort_order,
        purchase_default: i.purchase_default,
        requires_quantity_confirmation: i.requires_quantity_confirmation,
      })).sort((a, b) => a.sort_order - b.sort_order));
    }
    const expectedTasteIngredients = actual.recipes
      .filter(recipe => recipe.external_id !== 'SC-R021')
      .flatMap(recipe => recipe.ingredients)
      .filter(item => item.quantity === null && item.quantity_text === 'a gosto').length;
    assert.equal((await db.query(`
      SELECT count(*)::int AS count
      FROM public.recipe_catalog_batch_items bi
      JOIN public.recipe_ingredients ri ON ri.recipe_id=bi.recipe_id
      JOIN public.measurement_units u ON u.id=ri.unit_id
      WHERE bi.run_id=$1 AND bi.disposition='imported'
        AND ri.quantity IS NULL AND ri.original_description='a gosto' AND u.code='a_gosto'
    `, [actualResult.run_id])).rows[0].count, expectedTasteIngredients);

    const invalidDuplicateReference = structuredClone(actual);
    invalidDuplicateReference.recipes.find(recipe => recipe.external_id === 'SC-R021')
      .reference_ids[0] = 'missing-source';
    await assert.rejects(importBatch(invalidDuplicateReference), /Unknown or mismatched reference/);

    const invalidDuplicateTaste = structuredClone(actual);
    const duplicateTasteRecipe = invalidDuplicateTaste.recipes
      .find(recipe => recipe.external_id !== 'SC-R021' &&
        recipe.ingredients.some(item => item.quantity === null));
    assert.ok(duplicateTasteRecipe);
    const tasteIngredient = duplicateTasteRecipe.ingredients.find(item => item.quantity === null);
    assert.ok(tasteIngredient);
    tasteIngredient.purchase_default = true;
    await assert.rejects(importBatch(invalidDuplicateTaste), /Inconsistent a gosto ingredient/);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.recipe_import_runs')).rows[0].n, 3);

    const recipeCountAfterImport = (await db.query('SELECT count(*)::int AS n FROM public.recipes')).rows[0].n;
    const actualRetry = (await importBatch(actual)).rows[0].result;
    assert.equal(actualRetry.imported_recipes, 0);
    assert.equal(actualRetry.skipped_recipes, actual.recipe_count);
    assert.equal(actualRetry.skipped_items.filter(item => item.reason === 'already_imported').length, 99);
    assert.equal(actualRetry.skipped_items.filter(item => item.reason === 'duplicate_title').length, 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.recipes')).rows[0].n, recipeCountAfterImport);
    assert.deepEqual((await db.query(`
      SELECT id,slug,title,status,verification_status,estimated_total_minutes
      FROM public.recipes WHERE slug='torta-de-frango-smart-cart'
    `)).rows[0], tortaBefore);
  }
  const review = (items, decision = 'verified', run = result.run_id) =>
    db.query('SELECT public.admin_review_recipe_batch($1,$2,$3::jsonb) AS result', [run, decision, JSON.stringify(items)]);
  const items = rows.slice(0, 2).map(row => ({ recipe_id: row.id, edit_token: row.edit_token }));
  items.sort((a, b) => a.recipe_id.localeCompare(b.recipe_id));
  await assert.rejects(review([items[0], { ...items[1], edit_token: '00000000-0000-0000-0000-000000000000' }]), /Review conflict/);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.recipe_catalog_reviews")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.recipes WHERE id = ANY($1::uuid[]) AND verification_status='pending'", [items.map(i => i.recipe_id)])).rows[0].n, 2);
  assert.equal((await review(items)).rows[0].result.reviewed, 2);
  await assert.rejects(review(items), /Review conflict/);

  const publishTarget = (await db.query(
    'SELECT id,edit_token FROM public.recipes WHERE id=$1', [items[0].recipe_id],
  )).rows[0];
  await assert.rejects(db.query(
    "UPDATE public.recipes SET verification_status='verified' WHERE id=$1",
    [publishTarget.id],
  ), /permission denied/);
  const transition = (id, action, editToken) => db.query(
    'SELECT public.admin_transition_recipe($1,$2,$3) AS result',
    [id, action, editToken],
  );
  await db.query("SELECT set_config('request.jwt.claims','{}',false)");
  await assert.rejects(transition(publishTarget.id, 'publish', publishTarget.edit_token), /Admin required/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.recipe_review_events')).rows[0].n, 0);
  await db.query("SELECT set_config('request.jwt.claims','{\"app_metadata\":{\"role\":\"admin\"}}',false)");
  const published = (await transition(publishTarget.id, 'publish', publishTarget.edit_token)).rows[0].result;
  assert.deepEqual((await db.query(
    'SELECT status,verification_status FROM public.recipes WHERE id=$1', [publishTarget.id],
  )).rows[0], { status: 'published', verification_status: 'verified' });
  await assert.rejects(transition(publishTarget.id, 'archive', publishTarget.edit_token), /mudou desde que a revisão foi aberta/);
  const archived = (await transition(publishTarget.id, 'archive', published.edit_token)).rows[0].result;
  assert.deepEqual((await db.query(
    'SELECT status,verification_status FROM public.recipes WHERE id=$1', [publishTarget.id],
  )).rows[0], { status: 'archived', verification_status: 'verified' });
  assert.equal((await db.query(
    'SELECT count(*)::int AS n FROM public.recipe_review_events WHERE recipe_id=$1', [publishTarget.id],
  )).rows[0].n, 2);
  assert.equal(archived.status, 'archived');

  await db.exec(`SELECT set_config('request.jwt.claim.sub','${other}',false); SELECT set_config('request.jwt.claims','{}',false);`);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.recipe_catalog_batches')).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.recipe_catalog_batch_items')).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.recipe_sources WHERE source_url='https://example.test/recipe'")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.recipe_references WHERE locator='https://example.test/recipe'")).rows[0].n, 0);
  await assert.rejects(review(items), /Admin required/);
  await assert.rejects(db.query('INSERT INTO public.recipe_catalog_batches(run_id,catalog_name,catalog) VALUES($1,$2,$3)', [result.run_id, 'x', '{}']), /permission denied/);

  // Owners and admins can see draft references; other users see only a
  // published and verified parent's references, never pending locators.
  await db.exec('RESET ROLE');
  await db.query(`
    INSERT INTO public.recipes(id,slug,title,original_servings,difficulty,status,verification_status,created_by)
    VALUES ('10000000-0000-0000-0000-000000000001','rls-own-draft','Own draft',1,'Fácil','draft','pending',$1),
           ('10000000-0000-0000-0000-000000000002','rls-public','Public',1,'Fácil','published','verified',$1),
           ('10000000-0000-0000-0000-000000000003','rls-pending','Pending',1,'Fácil','published','pending',$1)`, [other]);
  await db.exec(`
    INSERT INTO public.recipe_sources(id,name,license_type) VALUES ('20000000-0000-0000-0000-000000000001','RLS source','A confirmar');
    INSERT INTO public.recipe_references(recipe_id,source_id,locator,sort_order)
    SELECT id,'20000000-0000-0000-0000-000000000001',slug,1 FROM public.recipes WHERE slug LIKE 'rls-%';
    SET ROLE authenticated;
  `);
  const visible = async () => (await db.query("SELECT locator FROM public.recipe_references WHERE locator LIKE 'rls-%' ORDER BY locator")).rows.map(x => x.locator);
  assert.deepEqual(await visible(), ['rls-own-draft', 'rls-pending', 'rls-public']);
  await db.exec(`SELECT set_config('request.jwt.claim.sub','${admin}',false)`);
  assert.deepEqual(await visible(), ['rls-public']);
  await db.exec(`SELECT set_config('request.jwt.claims','{"app_metadata":{"role":"admin"}}',false)`);
  assert.deepEqual(await visible(), ['rls-own-draft', 'rls-pending', 'rls-public']);
});
