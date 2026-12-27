import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(
  new URL('../supabase/migrations/20261226223300_private_snapshot_archive.sql', import.meta.url),
  'utf8',
);
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const operation = '10000000-0000-4000-8000-000000000001';
const rollbackOperation = '10000000-0000-4000-8000-000000000002';
const limitOperation = '10000000-0000-4000-8000-000000000003';
const badOperation = '10000000-0000-4000-8000-000000000004';
const base64 = value => Buffer.from(value, 'utf16le').toString('base64');

test('private snapshots are reversible, isolated, immutable and idempotent', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  // Supabase's verified JWT subject and infrastructure are simulated locally.
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  `);
  await db.query('INSERT INTO auth.users(id) VALUES ($1), ($2)', [alice, bob]);
  await db.exec(migration);

  let actingUser = null;
  const generations = new Map([[alice, 0], [bob, 0]]);
  async function asUser(uid, role = 'authenticated') {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
    await db.exec(`SET ROLE ${role}`);
    actingUser = uid;
  }
  async function archive(id, payload, owner = actingUser, generation = generations.get(actingUser) ?? 0) {
    return (await db.query(
      'SELECT * FROM public.archive_private_snapshot($1, $2, $3, $4)', [owner, generation, id, payload],
    )).rows[0];
  }
  async function remove(id, payload, owner = actingUser, generation = generations.get(actingUser) ?? 0) {
    return (await db.query(
      'SELECT public.delete_private_snapshot($1, $2, $3, $4) AS deleted', [owner, generation, id, payload],
    )).rows[0].deleted;
  }
  const hasCode = code => error => error.code === code;

  const proc = (await db.query(`
    SELECT prosecdef, proconfig
    FROM pg_catalog.pg_proc WHERE oid='public.archive_private_snapshot(uuid,bigint,uuid,text)'::regprocedure
  `)).rows[0];
  assert.equal(proc.prosecdef, true);
  assert.ok(proc.proconfig.includes('search_path=pg_catalog, pg_temp'));
  const deleteProc = (await db.query(`
    SELECT prosecdef, proconfig
    FROM pg_catalog.pg_proc WHERE oid='public.delete_private_snapshot(uuid,bigint,uuid,text)'::regprocedure
  `)).rows[0];
  assert.equal(deleteProc.prosecdef, true);
  assert.ok(deleteProc.proconfig.includes('search_path=pg_catalog, pg_temp'));
  const privileges = (await db.query(`
    SELECT
      has_function_privilege('authenticated', 'public.archive_private_snapshot(uuid,bigint,uuid,text)', 'EXECUTE') AS auth_exec,
      has_function_privilege('anon', 'public.archive_private_snapshot(uuid,bigint,uuid,text)', 'EXECUTE') AS anon_exec,
      has_function_privilege('service_role', 'public.archive_private_snapshot(uuid,bigint,uuid,text)', 'EXECUTE') AS service_exec,
      has_function_privilege('authenticated', 'public.delete_private_snapshot(uuid,bigint,uuid,text)', 'EXECUTE') AS auth_delete_exec,
      has_function_privilege('anon', 'public.delete_private_snapshot(uuid,bigint,uuid,text)', 'EXECUTE') AS anon_delete_exec,
      has_table_privilege('authenticated', 'public.private_snapshot_archives', 'SELECT') AS auth_read,
      has_table_privilege('authenticated', 'public.private_snapshot_archives', 'INSERT') AS auth_insert,
      has_table_privilege('authenticated', 'public.private_snapshot_archives', 'UPDATE') AS auth_update,
      has_table_privilege('authenticated', 'public.private_snapshot_archives', 'DELETE') AS auth_delete,
      has_table_privilege('authenticated', 'public.private_snapshot_archive_usage', 'SELECT') AS auth_usage,
      has_table_privilege('anon', 'public.private_snapshot_archives', 'SELECT') AS anon_read
  `)).rows[0];
  assert.deepEqual(privileges, {
    auth_exec: true, anon_exec: false, service_exec: false, auth_delete_exec: true, anon_delete_exec: false, auth_read: true,
    auth_insert: false, auth_update: false, auth_delete: false, auth_usage: true, anon_read: false,
  });

  // An envelope may explicitly distinguish missing keys, null and strings.
  // Opaque strings themselves include NUL, lone high/low surrogates and pairs.
  const extreme = '\u0000\ud800x\udc00\ud83d\ude00\u00e9';
  const envelope = JSON.stringify({ version: 1, entries: [
    { key: 'missing', state: 'absent' },
    { key: 'null', state: 'null' },
    { key: 'string', state: 'string', value: extreme },
    { key: 'empty', state: 'string', value: '' },
  ] });
  const payload = base64(envelope);
  await asUser(alice);
  const first = await archive(operation, payload);
  assert.equal(first.receipt_operation_id, operation);
  assert.deepEqual(await archive(operation, payload), first);
  await assert.rejects(archive(operation, base64('different')), hasCode('23505'));
  let rows = (await db.query('SELECT * FROM public.private_snapshot_archives')).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, alice);
  assert.equal(rows[0].payload_base64, payload);
  assert.equal(Buffer.from(rows[0].payload_base64, 'base64').toString('utf16le'), envelope);
  assert.deepEqual(JSON.parse(Buffer.from(rows[0].payload_base64, 'base64').toString('utf16le')), JSON.parse(envelope));

  // Also exercise a raw UTF-16LE payload, without JSON escaping lone surrogates.
  const rawOperation = '10000000-0000-4000-8000-000000000005';
  await archive(rawOperation, base64(extreme));
  const raw = (await db.query(
    'SELECT payload_base64 FROM public.private_snapshot_archives WHERE operation_id=$1', [rawOperation],
  )).rows[0].payload_base64;
  assert.equal(Buffer.from(raw, 'base64').toString('utf16le'), extreme);
  await assert.rejects(remove(rawOperation, base64('different')), hasCode('22023'));
  const usageBeforeRollback = (await db.query('SELECT * FROM public.private_snapshot_archive_usage')).rows[0];
  await db.exec('BEGIN');
  assert.equal(await remove(rawOperation, raw), true);
  await db.exec('ROLLBACK');
  assert.deepEqual((await db.query('SELECT * FROM public.private_snapshot_archive_usage')).rows[0], usageBeforeRollback);
  assert.equal((await db.query(
    'SELECT payload_base64 FROM public.private_snapshot_archives WHERE operation_id=$1', [rawOperation],
  )).rows[0].payload_base64, raw);

  await assert.rejects(db.query(
    'INSERT INTO public.private_snapshot_archives(user_id,operation_id,payload_base64) VALUES ($1,$2,$3)',
    [bob, badOperation, payload],
  ), hasCode('42501'));
  await assert.rejects(db.query(
    'INSERT INTO public.private_snapshot_archives(user_id,operation_id,payload_base64) VALUES ($1,$2,$3)',
    [alice, badOperation, payload],
  ), hasCode('42501'));
  await assert.rejects(db.query(
    'SELECT * FROM public.archive_private_snapshot($1, $2, $3)', [badOperation, payload, bob],
  ), hasCode('42883'));
  await assert.rejects(db.query(
    'UPDATE public.private_snapshot_archives SET user_id=$1 WHERE operation_id=$2', [bob, operation],
  ), hasCode('42501'));
  await assert.rejects(db.query('DELETE FROM public.private_snapshot_archives'), hasCode('42501'));

  await asUser(bob);
  assert.deepEqual((await db.query('SELECT * FROM public.private_snapshot_archives')).rows, []);
  assert.deepEqual((await db.query('SELECT * FROM public.private_snapshot_archives WHERE user_id=$1', [alice])).rows, []);
  assert.deepEqual((await db.query('SELECT * FROM public.private_snapshot_archive_usage WHERE user_id=$1', [alice])).rows, []);
  await assert.rejects(archive(badOperation, payload, alice), hasCode('42501'));
  await assert.rejects(remove(rawOperation, raw, alice), hasCode('42501'));
  assert.equal(await remove(rawOperation, raw), false);
  // The same operation ID belongs independently to each authenticated user.
  const bobPayload = base64('Bob');
  await archive(operation, bobPayload);
  rows = (await db.query('SELECT * FROM public.private_snapshot_archives')).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, bob);
  assert.equal(rows[0].payload_base64, bobPayload);
  await assert.rejects(db.query(
    'INSERT INTO public.private_snapshot_archives(user_id,operation_id,payload_base64) VALUES ($1,$2,$3)',
    [alice, badOperation, payload],
  ), hasCode('42501'));

  await asUser(alice, 'anon');
  await assert.rejects(db.query('SELECT * FROM public.private_snapshot_archives'), hasCode('42501'));
  await assert.rejects(archive(badOperation, payload), hasCode('42501'));
  await assert.rejects(remove(operation, payload), hasCode('42501'));
  await asUser(null);
  assert.deepEqual((await db.query('SELECT * FROM public.private_snapshot_archives')).rows, []);
  await assert.rejects(archive(badOperation, payload), hasCode('42501'));

  await asUser(alice);
  await assert.rejects(archive(null, payload), hasCode('22023'));
  await assert.rejects(archive(badOperation, null), hasCode('22023'));
  for (const invalid of ['?', 'AB==', 'AAA', 'YQ==', 'AA==\n', base64('a'.repeat(131073)), base64('a'.repeat(131075))]) {
    await assert.rejects(archive(badOperation, invalid), hasCode('22023'));
  }
  assert.equal((await db.query(
    'SELECT count(*)::int AS count FROM public.private_snapshot_archives WHERE operation_id=$1', [badOperation],
  )).rows[0].count, 0);

  const atLimit = base64('a'.repeat(131072));
  await archive(limitOperation, atLimit);
  assert.equal((await db.query(
    'SELECT payload_base64 FROM public.private_snapshot_archives WHERE operation_id=$1', [limitOperation],
  )).rows[0].payload_base64, atLimit);

  // A later failure in the caller's transaction rolls the archive and receipt back.
  await db.exec('BEGIN');
  await archive(rollbackOperation, base64('not committed'));
  await assert.rejects(archive(rollbackOperation, base64('conflict')), hasCode('23505'));
  await db.exec('ROLLBACK');
  assert.equal((await db.query(
    'SELECT count(*)::int AS count FROM public.private_snapshot_archives WHERE operation_id=$1', [rollbackOperation],
  )).rows[0].count, 0);
  await archive(rollbackOperation, base64('retry'));

  // Reapplication preserves both rows and original receipt.
  await db.exec('RESET ROLE');
  await db.exec(migration);
  await asUser(alice);
  assert.deepEqual(await archive(operation, payload), first);
  assert.equal((await db.query(
    'SELECT payload_base64 FROM public.private_snapshot_archives WHERE operation_id=$1', [operation],
  )).rows[0].payload_base64, payload);
  await asUser(bob);
  assert.equal((await db.query('SELECT * FROM public.private_snapshot_archives')).rows.length, 1);
  for (let i = 0; i < 99; i++) {
    const id = `20000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    await archive(id, base64(''));
  }
  await assert.rejects(archive(badOperation, base64('over quota')), hasCode('54000'));
  assert.equal((await db.query('SELECT count(*)::int AS count FROM public.private_snapshot_archives')).rows[0].count, 100);
  assert.equal((await archive(operation, bobPayload)).receipt_operation_id, operation);
  assert.equal(await remove(operation, bobPayload), true);
  await assert.rejects(archive(operation, bobPayload, bob, 0), hasCode('22023'));
  await assert.rejects(remove(operation, bobPayload, bob, 0), hasCode('22023'));
  generations.set(bob, 1);
  assert.equal(await remove(operation, bobPayload), false);
  await archive(badOperation, base64('after removal'));
  assert.equal((await db.query('SELECT count(*)::int AS count FROM public.private_snapshot_archives')).rows[0].count, 100);

  await db.exec('RESET ROLE');
  await db.query('UPDATE public.private_snapshot_archive_usage SET encoded_bytes=$1 WHERE user_id=$2', [16777212, alice]);
  await asUser(alice);
  const byteLimitOperation = '30000000-0000-4000-8000-000000000001';
  await archive(byteLimitOperation, base64('a'));
  await assert.rejects(archive(badOperation, base64('b')), hasCode('54000'));
  assert.equal((await archive(byteLimitOperation, base64('a'))).receipt_operation_id, byteLimitOperation);
  await db.exec('RESET ROLE');
  assert.equal((await db.query(
    'SELECT encoded_bytes::int AS bytes FROM public.private_snapshot_archive_usage WHERE user_id=$1', [alice],
  )).rows[0].bytes, 16777216);
  await db.exec(migration);
  await asUser(bob);
  const usageAfterReapply = (await db.query(
    'SELECT snapshot_count, generation::int AS generation FROM public.private_snapshot_archive_usage',
  )).rows[0];
  assert.deepEqual(usageAfterReapply, { snapshot_count: 100, generation: 1 });
});

test('upgrades intermediate archive schemas without exposing legacy RPCs or losing snapshots', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    CREATE TABLE public.private_snapshot_archives (
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      operation_id uuid NOT NULL,
      payload_base64 text NOT NULL,
      archived_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT private_snapshot_archives_pkey PRIMARY KEY (user_id, operation_id)
    );
    CREATE TABLE public.private_snapshot_archive_usage (
      user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      snapshot_count integer NOT NULL DEFAULT 0,
      encoded_bytes bigint NOT NULL DEFAULT 0
    );
    CREATE FUNCTION public.archive_private_snapshot(uuid, text) RETURNS text
      LANGUAGE sql SECURITY DEFINER AS $$ SELECT 'legacy'::text $$;
    CREATE FUNCTION public.delete_private_snapshot(uuid, text) RETURNS boolean
      LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
    GRANT EXECUTE ON FUNCTION public.archive_private_snapshot(uuid, text),
      public.delete_private_snapshot(uuid, text) TO anon, authenticated, service_role;
  `);
  await db.query('INSERT INTO auth.users(id) VALUES ($1)', [alice]);
  const payload = base64('preserve\u0000\ud800');
  await db.query(
    'INSERT INTO public.private_snapshot_archives(user_id, operation_id, payload_base64) VALUES ($1,$2,$3)',
    [alice, operation, payload],
  );
  await db.query('INSERT INTO public.private_snapshot_archive_usage(user_id) VALUES ($1)', [alice]);
  await db.exec(migration);
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [alice]);
  await db.exec('SET ROLE authenticated');
  const usage = (await db.query(
    'SELECT snapshot_count, encoded_bytes::int AS bytes, generation::int AS generation FROM public.private_snapshot_archive_usage',
  )).rows[0];
  assert.deepEqual(usage, { snapshot_count: 1, bytes: payload.length, generation: 0 });
  assert.equal((await db.query('SELECT payload_base64 FROM public.private_snapshot_archives')).rows[0].payload_base64, payload);
  assert.equal((await db.query(
    'SELECT * FROM public.archive_private_snapshot($1, 0, $2, $3)', [alice, operation, payload],
  )).rows[0].receipt_operation_id, operation);
  await assert.rejects(db.query('SELECT public.archive_private_snapshot($1, $2)', [operation, payload]), error => error.code === '42501');
  await assert.rejects(db.query('SELECT public.delete_private_snapshot($1, $2)', [operation, payload]), error => error.code === '42501');
  await db.exec('RESET ROLE');
  await db.exec(migration);
  assert.equal((await db.query('SELECT count(*)::int AS total FROM public.private_snapshot_archives')).rows[0].total, 1);
});
