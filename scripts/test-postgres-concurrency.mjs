import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const migrations = new URL("../supabase/migrations/", import.meta.url);
const image = "postgres:16";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const literal = value => `'${String(value).replaceAll("'", "''")}'`;
const json = value => `${literal(JSON.stringify(value))}::jsonb`;

// Never honor an endpoint supplied by the caller or a Docker context. An
// explicit, platform-local endpoint is passed to every Docker invocation.
export function localDockerHost(args, env, platform) {
  if (args.length !== 1 || args[0] !== "--disposable-docker") {
    throw new Error("Explicit --disposable-docker opt-in is required; no other arguments are accepted.");
  }
  for (const key of ["DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH"]) {
    if (env[key]) throw new Error(`${key} is not permitted.`);
  }
  if (platform === "win32") return "npipe:////./pipe/docker_engine";
  if (platform === "linux" || platform === "darwin") return "unix:///var/run/docker.sock";
  throw new Error("Unsupported platform: no approved local Docker endpoint.");
}

function dockerEnvironment() {
  const env = { ...process.env };
  for (const key of ["DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH"]) delete env[key];
  return env;
}

function docker(host, args, options = {}) {
  const result = spawnSync("docker", ["--host", host, ...args], {
    encoding: "utf8", env: dockerEnvironment(), timeout: 60_000,
    maxBuffer: 8 * 1024 * 1024, ...options,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Docker ${args[0]} failed: ${result.error?.message || result.stderr?.trim() || `exit ${result.status}`}`);
  }
  return result.stdout.trim();
}

export class Session {
  constructor(host, id, spawnProcess = spawn) {
    this.child = spawnProcess("docker", ["--host", host, "exec", "-i", id,
      "psql", "-X", "-q", "-A", "-t", "-P", "pager=off",
      "-h", "/var/run/postgresql", "-U", "postgres", "-d", "postgres"], {
      env: dockerEnvironment(), stdio: ["pipe", "pipe", "pipe"],
    });
    this.buffer = "";
    this.errors = "";
    this.pending = null;
    this.failure = null;
    this.child.stdout.setEncoding("utf8");
    this.child.stderr.setEncoding("utf8");
    this.child.stdout.on("data", data => {
      this.buffer += data;
      this.consume();
    });
    this.child.stderr.on("data", data => { this.errors = (this.errors + data).slice(-16_384); });
    this.child.stdin.on("error", err => this.fail(err));
    this.child.on("error", err => this.fail(err));
    this.child.on("exit", (code, signal) => this.fail(new Error(`psql exited: ${code ?? signal}`)));
  }
  fail(error) {
    this.failure = error;
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(error);
      this.pending = null;
    }
  }
  consume() {
    if (!this.pending) return;
    const { marker } = this.pending;
    const match = this.buffer.match(new RegExp(`(?:^|\\n)${marker} ([0-9A-Z]{5})\\r?\\n`));
    if (!match) return;
    const pending = this.pending;
    this.pending = null;
    clearTimeout(pending.timer);
    const output = this.buffer.slice(0, match.index).trim();
    this.buffer = this.buffer.slice(match.index + match[0].length);
    pending.resolve({ code: match[1], output });
  }
  command(sql) {
    if (this.failure) return Promise.reject(this.failure);
    if (this.pending) return Promise.reject(new Error("Session already has an outstanding command."));
    const marker = `END_${randomUUID().replaceAll("-", "")}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new Error(`psql command timed out; recent stderr: ${this.errors}`));
      }, 20_000);
      this.pending = { marker, resolve, reject, timer };
      this.child.stdin.write(`${sql}\n\\echo ${marker} :SQLSTATE\n`, err => {
        if (err) this.fail(err);
      });
    });
  }
  async ok(sql) {
    const result = await this.command(sql);
    assert.equal(result.code, "00000", `SQL failed (${result.code}): ${this.errors}`);
    return result.output;
  }
  async value(sql) {
    return JSON.parse(await this.ok(sql));
  }
  close() {
    this.child.stdin.end();
    this.child.kill();
  }
}

export const bootstrap = `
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
`;

function sqlFile(host, id, sql) {
  docker(host, ["exec", "-i", id, "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1",
    "-h", "/var/run/postgresql", "-U", "postgres", "-d", "postgres"],
  { input: sql, timeout: 120_000 });
}

async function setupSession(session, user) {
  await session.ok("SET statement_timeout = '15s';");
  await session.ok("SET lock_timeout = '12s';");
  await session.ok("SET deadlock_timeout = '100ms';");
  await session.ok(`SELECT set_config('request.jwt.claim.sub', ${literal(user)}, false);`);
  await session.ok(`SELECT set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);`);
  await session.ok("SET ROLE authenticated;");
}

async function blockedBy(observer, waitingPid, blockerPid) {
  const end = Date.now() + 8_000;
  while (Date.now() < end) {
    const blocked = await observer.value(`SELECT to_json(${blockerPid} = ANY(pg_blocking_pids(${waitingPid})));`);
    if (blocked) return;
    await delay(50);
  }
  throw new Error(`Barrier timed out: backend ${waitingPid} did not wait for ${blockerPid}.`);
}

export async function fixture(a, kind) {
  const id = randomUUID();
  const step = randomUUID();
  const ingredient = randomUUID();
  const slug = `concurrency-${kind}-${id}`;
  await a.ok("RESET ROLE;");
  await a.ok(`INSERT INTO public.recipes(id,slug,title,original_servings,difficulty)
    VALUES (${literal(id)},${literal(slug)},'base',2,'Fácil');`);
  await a.ok(`INSERT INTO public.recipe_ingredients(id,recipe_id,ingredient_id,unit_id,quantity,sort_order)
    SELECT ${literal(ingredient)},${literal(id)},i.id,u.id,1,1
    FROM public.ingredients i CROSS JOIN public.measurement_units u
    WHERE i.normalized_name='ovo' AND u.code='un';`);
  await a.ok(`INSERT INTO public.recipe_steps(id,recipe_id,step_number,instruction)
    VALUES (${literal(step)},${literal(id)},1,'base-step');`);
  await a.ok("SET ROLE authenticated;");
  return { id, step, ingredient, slug };
}

export async function snapshot(session, f) {
  return session.value(`SELECT json_build_object(
    'title',r.title,'token',r.edit_token,'status',r.status,
    'step',(SELECT instruction FROM public.recipe_steps WHERE id=${literal(f.step)}),
    'ingredientCount',(SELECT count(*) FROM public.recipe_ingredients WHERE recipe_id=r.id),
    'stepCount',(SELECT count(*) FROM public.recipe_steps WHERE recipe_id=r.id))
    FROM public.recipes r WHERE r.id=${literal(f.id)};`);
}

export function save(f, version, token, title, stepText) {
  const recipe = version === 3
    ? { slug: f.slug, title, original_servings: 2, difficulty: "Fácil" }
    : { title };
  const ingredients = version === 3
    ? json([{ id: f.ingredient, name: "Ovo", quantity: 1, unit: "un" }]) : "NULL";
  const steps = stepText === null && version === 4 ? "NULL"
    : json([{ id: f.step, instruction: stepText }]);
  return `SELECT row_to_json(s) FROM public.save_recipe_draft_v${version}(
    ${literal(f.id)},${literal(token)},${json(recipe)},${ingredients},${steps}) s;`;
}

async function testCas(a, b, version, pidA, pidB) {
  const f = await fixture(a, `cas-v${version}`);
  const before = await snapshot(a, f);
  await a.ok("BEGIN;");
  await b.ok("BEGIN;");
  assert.equal((await snapshot(b, f)).token, before.token);
  const won = JSON.parse(await a.ok(save(f, version, before.token, "winner", "winner-step")));
  const pending = b.command(save(f, version, before.token, "loser", "loser-step"));
  pending.catch(() => {});
  await blockedBy(a, pidB, pidA);
  await a.ok("COMMIT;");
  const lost = await pending;
  assert.equal(lost.code, "40001");
  await b.ok("ROLLBACK;");
  const after = await snapshot(a, f);
  assert.deepEqual(after, { ...before, title: "winner", token: won.edit_token, step: "winner-step" });
  assert.notEqual(after.token, before.token);
  console.log(`PASS concurrent CAS v${version}: blocked writer rejected with 40001`);
}

async function testRls(a, b, userA) {
  const f = await fixture(a, "rls");
  await a.ok("RESET ROLE;");
  await a.ok(`UPDATE public.recipes SET created_by=${literal(userA)} WHERE id=${literal(f.id)};`);
  await a.ok("SET ROLE authenticated;");
  await a.ok("SELECT set_config('request.jwt.claims', '{}', false);");
  await b.ok("SELECT set_config('request.jwt.claims', '{}', false);");
  const visibility = `SELECT json_build_object(
    'recipes',(SELECT count(*) FROM public.recipes WHERE id=${literal(f.id)}),
    'steps',(SELECT count(*) FROM public.recipe_steps WHERE id=${literal(f.step)}));`;
  assert.deepEqual(await a.value(visibility), { recipes: 1, steps: 1 });
  assert.deepEqual(await b.value(visibility), { recipes: 0, steps: 0 });
  const forbidden = await b.command(save(f, 4, randomUUID(), "forbidden", null));
  assert.equal(forbidden.code, "42501");
  await a.ok(`SELECT set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);`);
  await b.ok(`SELECT set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);`);
  console.log("PASS owner isolation and non-admin RPC denial under RLS");
}

async function testDeadlock(a, b, pidA, pidB) {
  const f = await fixture(a, "deadlock");
  const before = await snapshot(a, f);
  await b.ok("RESET ROLE;");
  await b.ok("SET ROLE service_role;");
  await a.ok("BEGIN;");
  await b.ok("BEGIN;");
  await a.ok("UPDATE public.concurrency_test_markers SET value=1 WHERE actor='a';");
  await b.ok("UPDATE public.concurrency_test_markers SET value=1 WHERE actor='b';");
  await a.ok(`SELECT id FROM public.recipes WHERE id=${literal(f.id)} FOR UPDATE;`);
  await b.ok(`SELECT id FROM public.recipe_steps WHERE id=${literal(f.step)} FOR UPDATE;`);
  const pendingA = a.command(save(f, 4, before.token, "A-title", "A-step"));
  pendingA.catch(() => {});
  await blockedBy(b, pidA, pidB);
  const pendingB = b.command(`UPDATE public.recipe_steps SET instruction='B-step' WHERE id=${literal(f.step)};`);
  const [resultA, resultB] = await Promise.all([pendingA, pendingB]);
  assert.ok(
    (resultA.code === "40P01" && resultB.code === "00000") ||
    (resultB.code === "40P01" && resultA.code === "00000"),
    `Expected one deadlock victim, got A=${resultA.code}, B=${resultB.code}`,
  );
  const victim = resultA.code === "40P01" ? "a" : "b";
  if (victim === "a") {
    await a.ok("ROLLBACK;");
    await b.ok("COMMIT;");
  } else {
    await b.ok("ROLLBACK;");
    await a.ok("COMMIT;");
  }
  const winner = await snapshot(a, f);
  assert.notEqual(winner.token, before.token);
  assert.deepEqual({ ...winner, token: before.token }, {
    ...before, title: victim === "a" ? "base" : "A-title",
    step: victim === "a" ? "B-step" : "A-step",
  });
  const markers = await a.value("SELECT json_object_agg(actor,value) FROM public.concurrency_test_markers;");
  assert.deepEqual(markers, victim === "a" ? { a: 0, b: 1 } : { a: 1, b: 0 });

  // A stale token must not silently overwrite the winner. The following
  // resolution is an explicit test-fixture decision, not a generic retry.
  await a.ok("BEGIN;");
  const stale = await a.command(save(f, 4, before.token, "stale", null));
  assert.equal(stale.code, "40001");
  await a.ok("ROLLBACK;");
  assert.deepEqual(await snapshot(a, f), winner);
  if (victim === "a") {
    await a.ok("BEGIN;");
    const fresh = await snapshot(a, f);
    assert.deepEqual(fresh, winner);
    await a.ok(save(f, 4, fresh.token, "A-title", null));
    await a.ok("UPDATE public.concurrency_test_markers SET value=2 WHERE actor='a';");
    await a.ok("COMMIT;");
  } else {
    await b.ok("BEGIN;");
    await b.ok(`SELECT id FROM public.recipes WHERE id=${literal(f.id)} FOR UPDATE;`);
    const fresh = await snapshot(b, f);
    assert.deepEqual(fresh, winner);
    await b.ok(`UPDATE public.recipe_steps SET instruction='B-step' WHERE id=${literal(f.step)};`);
    await b.ok("UPDATE public.concurrency_test_markers SET value=2 WHERE actor='b';");
    await b.ok("COMMIT;");
  }
  const reconciled = await snapshot(a, f);
  assert.deepEqual({ ...reconciled, token: before.token }, { ...before, title: "A-title", step: "B-step" });
  assert.notEqual(reconciled.token, winner.token);
  const finalMarkers = await a.value("SELECT json_object_agg(actor,value) FROM public.concurrency_test_markers;");
  assert.deepEqual(finalMarkers, victim === "a" ? { a: 2, b: 1 } : { a: 1, b: 2 });
  console.log(`PASS deadlock 40P01, rollback and explicit reconciliation (victim ${victim.toUpperCase()})`);
}

async function run(host) {
  let id;
  let a;
  let b;
  let cleanupError;
  let interrupted;
  const onSignal = signal => {
    interrupted = signal;
    a?.close();
    b?.close();
  };
  const onInterrupt = () => onSignal("SIGINT");
  const onTerminate = () => onSignal("SIGTERM");
  process.on("SIGINT", onInterrupt);
  process.on("SIGTERM", onTerminate);
  const name = `smart-cart-concurrency-${randomUUID()}`;
  try {
    // A tmpfs masks the image's data volume. No port, bind mount, or
    // externally supplied container/database is ever used.
    id = docker(host, ["create", "--pull", "never", "--name", name,
      "--network", "none", "--tmpfs", "/var/lib/postgresql/data:rw",
      "-e", "POSTGRES_HOST_AUTH_METHOD=trust", image, "-c", "listen_addresses="]);
    assert.match(id, /^[0-9a-f]{64}$/);
    docker(host, ["start", id]);
    let ready = false;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      try {
        // The image briefly starts a temporary server during initialization.
        // Wait for the final postgres process to become PID 1 before probing.
        docker(host, ["exec", id, "sh", "-c", 'test "$(cat /proc/1/comm)" = postgres'], { timeout: 5_000 });
        docker(host, ["exec", id, "pg_isready", "-h", "/var/run/postgresql", "-U", "postgres", "-d", "postgres"], { timeout: 5_000 });
        ready = true;
        break;
      } catch {
        await delay(250);
      }
    }
    if (!ready) throw new Error("Disposable PostgreSQL did not become ready.");
    sqlFile(host, id, bootstrap);
    const files = readdirSync(migrations).filter(file => file.endsWith(".sql")).sort();
    for (const file of files) sqlFile(host, id, readFileSync(new URL(file, migrations), "utf8"));
    a = new Session(host, id);
    b = new Session(host, id);
    const userA = randomUUID();
    const userB = randomUUID();
    await a.ok(`INSERT INTO auth.users(id,email) VALUES
      (${literal(userA)},'a@example.test'),(${literal(userB)},'b@example.test');`);
    await a.ok("CREATE TABLE public.concurrency_test_markers(actor text PRIMARY KEY,value integer NOT NULL);");
    await a.ok("INSERT INTO public.concurrency_test_markers VALUES ('a',0),('b',0);");
    await a.ok("GRANT SELECT,UPDATE ON public.concurrency_test_markers TO authenticated,service_role;");
    const migrationState = `SELECT json_build_object(
      'triggers',(SELECT json_agg(json_build_array(c.relname,t.tgname,pg_get_triggerdef(t.oid)) ORDER BY c.relname)
        FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
        JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND NOT t.tgisinternal AND t.tgname IN
          ('recipe_category_links_rotate_edit_token','recipe_references_rotate_edit_token',
           'recipe_ingredients_rotate_edit_token','recipe_steps_rotate_edit_token')),
      'v4',pg_get_functiondef('public.save_recipe_draft_v4(uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure),
      'child',pg_get_functiondef('public.invalidate_recipe_token_before_child_write()'::regprocedure));`;
    const initial = await a.value(migrationState);
    assert.equal(initial.triggers.length, 4);
    for (const prefix of ["20261226223100_", "20261226223200_"]) {
      const file = files.find(item => item.startsWith(prefix));
      assert.ok(file, `Missing migration ${prefix}`);
      sqlFile(host, id, readFileSync(new URL(file, migrations), "utf8"));
    }
    assert.deepEqual(await a.value(migrationState), initial);
    console.log("PASS selected child-token and v4 migrations reapplied unchanged");
    await setupSession(a, userA);
    await setupSession(b, userB);
    const pidA = Number(await a.ok("SELECT pg_backend_pid();"));
    const pidB = Number(await b.ok("SELECT pg_backend_pid();"));
    assert.ok(Number.isInteger(pidA) && Number.isInteger(pidB) && pidA !== pidB);
    await testCas(a, b, 3, pidA, pidB);
    await testCas(a, b, 4, pidA, pidB);
    await testRls(a, b, userA);
    await testDeadlock(a, b, pidA, pidB);
    if (interrupted) throw new Error(`Interrupted by ${interrupted}.`);
  } finally {
    a?.close();
    b?.close();
    if (id && /^[0-9a-f]{64}$/.test(id)) {
      // -v removes only anonymous volumes attached to this exact container.
      try { docker(host, ["rm", "-f", "-v", id]); }
      catch (error) { cleanupError = error; }
    }
    process.off("SIGINT", onInterrupt);
    process.off("SIGTERM", onTerminate);
    if (cleanupError) throw new Error(`Specific disposable container cleanup failed: ${cleanupError.message}`);
  }
}

export async function main(args = process.argv.slice(2)) {
  const host = localDockerHost(args, process.env, process.platform);
  await run(host);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(error => {
    console.error(`FAIL: ${error.message}`);
    process.exitCode = 1;
  });
}
