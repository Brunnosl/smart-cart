import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('shared recipe generations enforce membership, origins and durable idempotency', async t => {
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
  const owner = '00000000-0000-0000-0000-000000000001';
  const member = '00000000-0000-0000-0000-000000000002';
  const outsider = '00000000-0000-0000-0000-000000000003';
  const space = '10000000-0000-0000-0000-000000000001';
  const otherSpace = '10000000-0000-0000-0000-000000000002';
  const ref = '20000000-0000-0000-0000-000000000001';
  const ref2 = '20000000-0000-0000-0000-000000000002';
  const invalidRef = '20000000-0000-0000-0000-000000000003';
  await db.query('INSERT INTO auth.users(id) VALUES ($1),($2),($3)', [owner, member, outsider]);
  await db.query("INSERT INTO public.spaces(id,owner_id,name) VALUES($1,$2,'A'),($3,$4,'B')", [space, owner, otherSpace, outsider]);
  await db.query("INSERT INTO public.space_members(space_id,user_id) VALUES($1,$2)", [space, member]);
  const recipe = (await db.query(`
    SELECT r.id,r.title,ri.id AS ingredient_id
    FROM public.recipes r JOIN public.recipe_ingredients ri ON ri.recipe_id=r.id
    WHERE r.slug='torta-de-frango-smart-cart' ORDER BY ri.sort_order LIMIT 1
  `)).rows[0];
  const secondIngredient = (await db.query(`
    SELECT id FROM public.recipe_ingredients WHERE recipe_id=$1 AND id<>$2 ORDER BY sort_order LIMIT 1
  `, [recipe.id, recipe.ingredient_id])).rows[0].id;
  const draft = (await db.query(`
    INSERT INTO public.recipes(slug,title,original_servings,difficulty)
    VALUES('space-generation-draft','Draft',1,'Fácil') RETURNING id
  `)).rows[0].id;
  const draftIngredient = (await db.query(`
    INSERT INTO public.recipe_ingredients(recipe_id,ingredient_id,unit_id,sort_order)
    SELECT $1,ingredient_id,unit_id,1 FROM public.recipe_ingredients WHERE id=$2 RETURNING id
  `, [draft, recipe.ingredient_id])).rows[0].id;
  const origin = { recipeId: recipe.id, recipeIngredientId: recipe.ingredient_id, requiredQuantity: 125.5, unit: 'g' };
  const item = { name: 'Compra gerada', quantity: 1, unit: 'pacote', category: null, recipeOrigins: [origin] };
  const items = [item, { ...item, name: 'Segunda compra' }];
  const call = (reference, payload = items, target = space) => db.query(
    'SELECT public.add_recipe_items_to_space($1,$2,$3::jsonb) AS result',
    [target, reference, JSON.stringify(payload)],
  );
  const act = async id => db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${id}',false);`);
  assert.equal((await db.query("SELECT has_function_privilege('anon','public.add_recipe_items_to_space(uuid,uuid,jsonb)','EXECUTE') AS allowed")).rows[0].allowed, false);
  await act(outsider);
  await assert.rejects(call(ref), /Space membership required/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_generations')).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_item_origins')).rows[0].n, 0);
  await act(owner);
  await db.query("INSERT INTO public.space_items(space_id,name,added_by) VALUES($1,'Manual',$2)", [space, owner]);
  const invalid = [item, { ...item, recipeOrigins: [{ ...origin, recipeIngredientId: '00000000-0000-0000-0000-000000000099' }] }];
  await assert.rejects(call(invalidRef, invalid), /Origin recipe or ingredient unavailable/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_generations')).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_items WHERE space_id=$1', [space])).rows[0].n, 1);
  await assert.rejects(call(invalidRef, [{ ...item, quantity: 0 }]), /Invalid item quantity/);
  await assert.rejects(call(invalidRef, [{ ...item, recipeOrigins: [{ ...origin, recipeId: '00000000-0000-0000-0000-000000000099' }] }]), /Origin recipe or ingredient unavailable/);
  await assert.rejects(call(invalidRef, [{ ...item, recipeOrigins: [{ ...origin, recipeId: draft }] }]), /Origin recipe or ingredient unavailable/);
  await assert.rejects(call(invalidRef, [{ ...item, recipeOrigins: [{ ...origin, recipeId: draft, recipeIngredientId: draftIngredient }] }]), /Origin recipe or ingredient unavailable/);
  await assert.rejects(call(invalidRef, [{ ...item, recipeOrigins: [origin, { ...origin, recipeIngredientId: secondIngredient }] }]), /different ingredients/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_generations')).rows[0].n, 0);
  const result = (await call(ref)).rows[0].result;
  assert.equal(result.created, true);
  assert.equal(result.item_ids.length, 2);
  assert.deepEqual((await db.query(`
    SELECT recipe_id,recipe_ingredient_id,recipe_id_snapshot,recipe_ingredient_id_snapshot,recipe_title,required_quantity::text,unit
    FROM public.space_recipe_item_origins WHERE item_id=$1
  `, [result.item_ids[0]])).rows[0], {
    recipe_id: recipe.id, recipe_ingredient_id: recipe.ingredient_id,
    recipe_id_snapshot: recipe.id, recipe_ingredient_id_snapshot: recipe.ingredient_id,
    recipe_title: recipe.title, required_quantity: '125.5', unit: 'g',
  });
  await assert.rejects(db.query("UPDATE public.space_recipe_generations SET item_ids='{}'"), /permission denied/);
  await assert.rejects(db.query("DELETE FROM public.space_recipe_item_origins"), /permission denied/);
  await act(member);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_item_origins')).rows[0].n, 2);
  await db.query("UPDATE public.space_items SET name='Editado manualmente' WHERE id=$1", [result.item_ids[0]]);
  await db.query('DELETE FROM public.space_items WHERE id=$1', [result.item_ids[1]]);
  await db.exec('RESET ROLE');
  await db.query("UPDATE public.recipes SET verification_status='pending' WHERE id=$1", [recipe.id]);
  await act(member);
  assert.deepEqual((await call(ref, [{ ...item, name: 'Ignored retry payload' }])).rows[0].result, { created: false, item_ids: result.item_ids });
  assert.deepEqual((await db.query('SELECT name FROM public.space_items WHERE id=$1', [result.item_ids[0]])).rows[0], { name: 'Editado manualmente' });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_items WHERE id=$1', [result.item_ids[1]])).rows[0].n, 0);
  await assert.rejects(call(ref2), /Origin recipe or ingredient unavailable/);
  await db.exec('RESET ROLE');
  await db.query("UPDATE public.recipes SET verification_status='verified' WHERE id=$1", [recipe.id]);
  await act(member);
  assert.equal((await call(ref2)).rows[0].result.created, true);
  await db.exec('RESET ROLE');
  await db.query('DELETE FROM public.space_members WHERE space_id=$1 AND user_id=$2', [space, member]);
  await act(member);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_generations')).rows[0].n, 0);
  await assert.rejects(call(ref), /Space membership required/);
  await db.exec('RESET ROLE');
  await db.query('INSERT INTO public.space_members(space_id,user_id) VALUES($1,$2)', [space, member]);
  await act(outsider);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_generations')).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_item_origins')).rows[0].n, 0);
  await assert.rejects(call(ref), /Space membership required/);
  // Later deletion of the source does not destroy origin snapshots.
  await db.exec('RESET ROLE');
  await db.query('DELETE FROM public.recipes WHERE id=$1', [recipe.id]);
  await act(member);
  const snapshot = (await db.query('SELECT recipe_id,recipe_ingredient_id,recipe_id_snapshot,recipe_ingredient_id_snapshot FROM public.space_recipe_item_origins WHERE item_id=$1', [result.item_ids[0]])).rows[0];
  assert.deepEqual(snapshot, { recipe_id: null, recipe_ingredient_id: null, recipe_id_snapshot: recipe.id, recipe_ingredient_id_snapshot: recipe.ingredient_id });
  // Existing space-item moves remain allowed; origin visibility follows the
  // current parent space rather than leaking through the original receipt.
  await db.exec('RESET ROLE');
  await db.query('INSERT INTO public.space_members(space_id,user_id) VALUES($1,$2)', [otherSpace, member]);
  await act(member);
  await db.query('UPDATE public.space_items SET space_id=$1 WHERE id=$2', [otherSpace, result.item_ids[0]]);
  await act(outsider);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_item_origins WHERE item_id=$1', [result.item_ids[0]])).rows[0].n, 1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.space_recipe_generations')).rows[0].n, 0);
});
