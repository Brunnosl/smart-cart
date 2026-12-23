import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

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
  const tables = await db.query("SELECT relname FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace WHERE n.nspname='public' AND relkind='r' AND NOT relrowsecurity");
  assert.deepEqual(tables.rows, []);
  assert.equal((await db.query("SELECT public FROM storage.buckets WHERE id='avatars'")).rows[0].public, false);
});
