import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const script = fileURLToPath(new URL('../scripts/prepare-recipe-import.mjs', import.meta.url));
const fixture = new URL('./fixtures/recipe-import-v2.json', import.meta.url);

test('parameterized SELECT models sequential import under RLS without writing', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'smart-cart-recipe-report-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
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
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  await db.exec(`
    INSERT INTO public.recipes(slug,title,original_servings,difficulty,status,verification_status)
    VALUES ('db-a','PERSISTIDO ẽ',2,'Fácil','draft','pending'),
           ('db-b','Outro persistido',2,'Fácil','draft','pending');
  `);

  const template = JSON.parse(readFileSync(fixture, 'utf8')).recipes[0];
  const definitions = [
    ['Alpha', 'alpha'],
    ['ALPHA', 'beta'],
    ['Gamma', 'beta'],
    ['Gamma', 'delta'],
    ['Persistido ẽ', 'data-e'],
    ['Outra nova', 'data-e'],
    ['Persistido ẽ', 'beta'],
    ["X'); DROP TABLE public.recipes; --", 'sql-safety'],
    ['Persistido ẽ', 'db-b'],
  ];
  const input = {
    schema_version: 2,
    recipes: definitions.map(([title, slug]) => ({ ...template, title, slug })),
  };
  const file = join(directory, 'input.json');
  writeFileSync(file, JSON.stringify(input));
  const request = JSON.parse(execFileSync(process.execPath, [
    script, file, '--dry-run', '--report-sql',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  assert.equal(request.databaseQueried, false);
  assert.equal(request.visibility, 'unknown');
  assert.doesNotMatch(request.query, /DROP TABLE/);
  assert.match(request.params[0], /DROP TABLE/);

  const snapshotSql = `
    SELECT
      (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.recipes r) AS recipes,
      (SELECT jsonb_agg(to_jsonb(rr) ORDER BY rr.id) FROM public.recipe_references rr) AS refs,
      (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM public.ingredients i) AS ingredients,
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM public.recipe_import_runs a) AS audits
  `;
  const before = (await db.query(snapshotSql)).rows;
  await db.exec('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  assert.equal((await db.query("SELECT current_setting('transaction_read_only') AS readonly")).rows[0].readonly, 'on');
  const full = (await db.query(request.query, request.params)).rows;
  await db.exec('COMMIT');
  assert.deepEqual((await db.query(snapshotSql)).rows, before);
  assert.deepEqual(full.map(row => row.classification_if_visibility_complete), [
    'candidate', 'duplicate_input', 'candidate', 'duplicate_input', 'existing_match',
    'candidate', 'conflict', 'candidate', 'conflict',
  ]);
  assert.deepEqual(full[1].prior_accepted_matches_if_visibility_complete, [0]);
  // Index 1 is skipped, so its unique slug does not block index 2.
  assert.deepEqual(full[2].prior_accepted_matches_if_visibility_complete, []);
  // Index 4 is skipped by the database and must not block index 5.
  assert.deepEqual(full[5].prior_accepted_matches_if_visibility_complete, []);
  assert.deepEqual(full[6].prior_accepted_matches_if_visibility_complete, [2]);
  assert.equal(full[8].database_matches.length, 2);
  assert.equal(full[7].title, definitions[7][0]);
  assert.ok(full.every(row => row.visibility === 'unknown' && /RLS/.test(row.limitation)));

  await db.exec('BEGIN READ ONLY');
  await assert.rejects(db.exec("UPDATE public.recipes SET tips='proibido'"), /read-only transaction/);
  await db.exec('ROLLBACK');
  assert.deepEqual((await db.query(snapshotSql)).rows, before);

  await db.exec('SET ROLE authenticated');
  await db.exec('BEGIN READ ONLY');
  const restricted = (await db.query(request.query, request.params)).rows;
  await db.exec('COMMIT; RESET ROLE');
  // Hidden drafts change the simulated chain, so a restricted result is conditional.
  assert.equal(restricted[4].database_matches.length, 0);
  assert.equal(restricted[4].classification_if_visibility_complete, 'candidate');
  assert.equal(restricted[5].classification_if_visibility_complete, 'duplicate_input');
  assert.equal(restricted[5].visibility, 'unknown');
  assert.deepEqual((await db.query(snapshotSql)).rows, before);

  await db.exec('SET ROLE anon; BEGIN READ ONLY');
  await assert.rejects(db.query(request.query, request.params), /permission denied/);
  await db.exec('ROLLBACK; RESET ROLE');
  assert.deepEqual((await db.query(snapshotSql)).rows, before);

  await db.exec('SET ROLE authenticated');
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ app_metadata: { role: 'admin' } }),
  ]);
  await db.exec('BEGIN READ ONLY');
  const editorial = (await db.query(request.query, request.params)).rows;
  await db.exec("COMMIT; SELECT set_config('request.jwt.claims', '', false); RESET ROLE");
  assert.deepEqual(editorial, full);
  assert.ok(editorial.every(row => row.visibility === 'unknown'));

  // Compare predictions with the actual importer against the same complete snapshot.
  const importSql = execFileSync(process.execPath, [script, file], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  const notices = [];
  await db.exec(importSql, { onNotice: notice => notices.push(notice.message) });
  const skipped = notices
    .filter(message => message.includes('RECIPE_IMPORT_SKIPPED'))
    .map(message => Number(/index=(\d+)/.exec(message)[1]));
  assert.deepEqual(skipped, full.filter(row =>
    row.predicted_action_if_visibility_complete === 'skip').map(row => row.input_index));
  const insertedSlugs = (await db.query(`
    SELECT slug FROM public.recipes WHERE slug IN ('alpha','beta','delta','data-e','sql-safety')
    ORDER BY slug
  `)).rows.map(row => row.slug);
  assert.deepEqual(insertedSlugs, ['alpha', 'beta', 'data-e', 'sql-safety']);

  // A later insert changes the import outcome; the report did not reserve anything.
  writeFileSync(file, JSON.stringify({
    schema_version: 2, recipes: [{ ...template, title: 'Receita tardia', slug: 'receita-tardia' }],
  }));
  const lateRequest = JSON.parse(execFileSync(process.execPath, [
    script, file, '--dry-run', '--report-sql',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  await db.exec('BEGIN READ ONLY');
  assert.equal((await db.query(lateRequest.query, lateRequest.params)).rows[0]
    .predicted_action_if_visibility_complete, 'candidate');
  await db.exec('COMMIT');
  await db.exec(`
    INSERT INTO public.recipes(slug,title,original_servings,difficulty)
    VALUES ('receita-tardia','Receita concorrente',2,'Fácil')
  `);
  const lateNotices = [];
  await db.exec(execFileSync(process.execPath, [script, file], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }), { onNotice: notice => lateNotices.push(notice.message) });
  assert.ok(lateNotices.some(message => message.includes('RECIPE_IMPORT_SKIPPED index=0')));
});
