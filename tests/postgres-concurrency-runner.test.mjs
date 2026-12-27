import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, fixture, localDockerHost, save, Session, snapshot } from "../scripts/test-postgres-concurrency.mjs";

test("disposable PostgreSQL runner requires exactly one explicit opt-in", () => {
  for (const args of [[], ["--help"], ["--disposable-docker", "postgres://remote/db"]]) {
    assert.throws(() => localDockerHost(args, {}, "win32"), /opt-in/);
  }
  assert.equal(localDockerHost(["--disposable-docker"], {}, "win32"), "npipe:////./pipe/docker_engine");
  assert.equal(localDockerHost(["--disposable-docker"], {}, "linux"), "unix:///var/run/docker.sock");
  assert.equal(localDockerHost(["--disposable-docker"], {}, "darwin"), "unix:///var/run/docker.sock");
  assert.throws(() => localDockerHost(["--disposable-docker"], {}, "other"), /Unsupported/);
});

test("disposable PostgreSQL runner rejects Docker endpoint and TLS overrides", () => {
  for (const key of ["DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH"]) {
    assert.throws(
      () => localDockerHost(["--disposable-docker"], { [key]: "configured" }, "linux"),
      new RegExp(key),
    );
  }
});

test("runner exits before attempting Docker without explicit opt-in", () => {
  const script = fileURLToPath(new URL("../scripts/test-postgres-concurrency.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 5000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Explicit --disposable-docker opt-in is required/);
  assert.doesNotMatch(result.stderr, /Docker create/);
});

test("runner rejects a remote Docker environment before attempting Docker", () => {
  const script = fileURLToPath(new URL("../scripts/test-postgres-concurrency.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "--disposable-docker"], {
    encoding: "utf8", timeout: 5000,
    env: { ...process.env, DOCKER_HOST: "tcp://example.invalid:2375" },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DOCKER_HOST is not permitted/);
  assert.doesNotMatch(result.stderr, /Docker create/);
});

test("session framing handles split output, SQLSTATE and concurrent-command rejection", async () => {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => true;
  const session = new Session("local", "owned-id", () => child);
  const writes = [];
  child.stdin.on("data", data => writes.push(data.toString()));
  const first = session.command("SELECT 1;");
  await assert.rejects(session.command("SELECT 2;"), /outstanding/);
  const marker = writes[0].match(/END_[a-f0-9]+/)[0];
  child.stdout.write(`1\n${marker.slice(0, 10)}`);
  child.stdout.write(`${marker.slice(10)} 00000\n`);
  assert.deepEqual(await first, { code: "00000", output: "1" });
  const second = session.command("SELECT bad;");
  const next = writes[1].match(/END_[a-f0-9]+/)[0];
  child.stderr.write("database error\n");
  child.stdout.write(`${next} 40001\n`);
  assert.deepEqual(await second, { code: "40001", output: "" });
  session.close();
});

test("runner fixture and v3/v4 SQL work sequentially in PGlite", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(bootstrap);
  const directory = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(new URL(file, directory), "utf8"));
  }
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ app_metadata: { role: "admin" } }),
  ]);
  await db.exec("SET ROLE authenticated");
  const adapter = {
    async ok(sql) {
      const { rows } = await db.query(sql);
      if (!rows.length) return "";
      const value = Object.values(rows[0])[0];
      return typeof value === "object" ? JSON.stringify(value) : String(value);
    },
    async value(sql) {
      return JSON.parse(await this.ok(sql));
    },
  };
  const f = await fixture(adapter, "smoke");
  const before = await snapshot(adapter, f);
  assert.equal(before.ingredientCount, 1);
  assert.equal(before.stepCount, 1);
  const v3 = JSON.parse(await adapter.ok(save(f, 3, before.token, "v3-title", "v3-step")));
  await assert.rejects(db.query(save(f, 4, before.token, "stale", null)), { code: "40001" });
  const v4 = JSON.parse(await adapter.ok(save(f, 4, v3.edit_token, "v4-title", null)));
  const after = await snapshot(adapter, f);
  assert.deepEqual(after, { ...before, title: "v4-title", step: "v3-step", token: v4.edit_token });
  assert.notEqual(after.token, before.token);
});
