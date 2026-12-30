import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/prepare-recipe-import.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/recipe-import-v2.json', import.meta.url));
const legacy = fileURLToPath(new URL('./fixtures/recipe-import-v1.json', import.meta.url));
const suppliedCatalog = fileURLToPath(new URL('../data/imports/Smart_Cart_100_Receitas.json', import.meta.url));

function harness(t) {
  const directory = mkdtempSync(join(tmpdir(), 'smart-cart-recipe-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'input.json');
  const input = JSON.parse(readFileSync(fixture, 'utf8'));
  function run(value, flags = ['--dry-run']) {
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    const result = spawnSync(process.execPath, [script, file, ...flags], { encoding: 'utf8' });
    return { ...result, report: result.stderr ? JSON.parse(result.stderr) : null };
  }
  return { input, run };
}

test('v2 dry-run reports exact duplicates, mismatch and does not consult the database', t => {
  const { input, run } = harness(t);
  input.recipes.push({ ...input.recipes[0], title: 'Outra receita', slug: input.recipes[0].slug });
  const result = run(input);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /SIMULACAO_OK/);
  assert.doesNotMatch(result.stdout, /INSERT|BEGIN/);
  assert.equal(result.report.schemaVersion, 2);
  assert.equal(result.report.duplicates.length, 1);
  assert.equal(result.report.warnings[0].index, 0);
  assert.equal(result.report.databaseDuplicatesChecked, false);

  const old = spawnSync(process.execPath, [script, legacy, '--dry-run'], { encoding: 'utf8' });
  assert.equal(old.status, 1);
  assert.match(old.stderr, /Versão 1 não é aceita/);
  assert.equal(old.stdout, '');

  delete input.recipes[0].preparation_time;
  delete input.recipes[0].cooking_time;
  input.recipes[0].original_servings = 0;
  input.recipes[0].ingredients[0].unit = 'invalid';
  const invalid = run(input);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
  const errors = invalid.report.errors;
  assert.ok(errors.some(error => error.params?.missingProperty === 'preparation_time'));
  assert.ok(errors.some(error => error.params?.missingProperty === 'cooking_time'));
  assert.ok(errors.some(error => error.path === '/recipes/0/original_servings'));
  assert.ok(errors.some(error => error.path === '/recipes/0/ingredients/0/unit'));
});

test('supplied catalog v1.0 dry-run preserves all source counts and pending status', () => {
  const input = JSON.parse(readFileSync(suppliedCatalog, 'utf8'));
  const result = spawnSync(process.execPath, [script, suppliedCatalog, '--dry-run'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /INSERT|BEGIN/);

  const report = JSON.parse(result.stderr);
  const recipes = input.recipes;
  const ingredients = recipes.flatMap(recipe => recipe.ingredients);
  assert.equal(report.schemaVersion, '1.0');
  assert.equal(report.total, 100);
  assert.equal(report.candidates, 100);
  assert.equal(report.duplicates.length, 0);
  assert.equal(report.databaseDuplicatesChecked, false);
  assert.equal(ingredients.length, 824);
  assert.equal(recipes.reduce((count, recipe) => count + recipe.steps.length, 0), 488);
  assert.equal(ingredients.filter(item => item.quantity === null && item.quantity_text === 'a gosto' &&
    item.scaling_rule === 'to_taste' && item.purchase_default === false &&
    item.requires_quantity_confirmation === true).length, 116);
  assert.ok(recipes.every(recipe => recipe.status === 'draft' &&
    recipe.verification_status === 'pending_culinary_review'));
});

test('exact int32 values and generated total are checked before SQL generation', t => {
  const { input, run } = harness(t);
  input.recipes = [input.recipes[0]];
  const recipe = input.recipes[0];
  recipe.preparation_time = 2147483647;
  recipe.cooking_time = 0;
  recipe.estimated_total_minutes = 2147483647;
  recipe.original_servings = 2147483647;
  assert.equal(run(input).status, 0);
  recipe.cooking_time = 1;
  assert.equal(run(input).status, 1);
  recipe.cooking_time = 0;
  for (const field of ['preparation_time', 'cooking_time', 'estimated_total_minutes', 'original_servings']) {
    const original = recipe[field];
    recipe[field] = 2147483648;
    assert.equal(run(input).status, 1, field);
    recipe[field] = original;
  }
  const raw = JSON.stringify(input).replace('"preparation_time":2147483647', '"preparation_time":2147483647.00000001');
  assert.ok(run(raw).report.errors.some(error => error.path.endsWith('/preparation_time')));
});

test('numeric(14,3) quantities are checked against the original JSON number', t => {
  const { input, run } = harness(t);
  input.recipes = [input.recipes[0]];
  const base = JSON.stringify(input);
  for (const quantity of ['0.001', '1.001', '1.0000', '1e-3', '99999999999.999']) {
    const result = run(base.replace('"quantity":0.001', `"quantity":${quantity}`));
    assert.equal(result.status, 0, `${quantity}: ${result.stderr}`);
  }
  for (const quantity of ['0.0004', '0.0005', '1.2345', '100000000000', '1.00000000000000001', '1e-1000']) {
    const result = run(base.replace('"quantity":0.001', `"quantity":${quantity}`));
    assert.equal(result.status, 1, quantity);
    assert.equal(result.stdout, '');
    assert.ok(result.report.errors.some(error => error.path.endsWith('/quantity')), quantity);
  }
});

test('URLs require an explicit HTTP(S) hostname and derived slugs cannot be empty', t => {
  const { input, run } = harness(t);
  input.recipes = [input.recipes[0]];
  for (const value of ['https://', 'https://.', 'https:///example.test', 'https://?x=1', 'ftp://example.test/a', 'https://user:pass@example.test/', 'https://example.test/a b']) {
    input.recipes[0].reference_urls = [value];
    const result = run(input);
    assert.equal(result.status, 1, value);
    assert.ok(result.report.errors.some(error => error.path.endsWith('/reference_urls/0')));
  }
  input.recipes[0].reference_urls = ['https://example.test/a?x=1&y=2'];
  for (const field of ['cuisine', 'category']) {
    const original = input.recipes[0][field];
    input.recipes[0][field] = '!!!';
    assert.ok(run(input).report.errors.some(error => error.path.endsWith(`/${field}`)));
    input.recipes[0][field] = original;
  }
  assert.equal(run(input).status, 0);
});

test('report-sql emits only a parameterized read-only request after normal validation', t => {
  const { input, run } = harness(t);
  input.recipes[0].title = "Título '); DROP TABLE public.recipes; --";
  input.recipes[0].ingredients[0].quantity = null;
  input.recipes[0].ingredients[0].unit = null;
  const result = run(input, ['--dry-run', '--report-sql']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const request = JSON.parse(result.stdout);
  assert.equal(request.valid, true);
  assert.equal(request.databaseQueried, false);
  assert.equal(request.visibility, 'unknown');
  assert.match(request.query, /^WITH RECURSIVE/);
  assert.match(request.query, /\$1::jsonb/);
  assert.doesNotMatch(request.query, /DROP TABLE|INSERT INTO|UPDATE public|DELETE FROM/);
  assert.doesNotMatch(request.query, /Título/);
  const entries = JSON.parse(request.params[0]);
  assert.equal(entries[0].title, input.recipes[0].title);
  assert.ok(entries[0].review.some(message => /estimativa/.test(message)));
  assert.ok(entries[0].review.some(message => /quantidade/.test(message)));
  assert.ok(entries[0].review.some(message => /unidade/.test(message)));
  assert.ok(request.limitations.some(message => /RLS/.test(message)));
  assert.ok(request.limitations.some(message => /snapshot/.test(message)));

  input.recipes[0].preparation_time = 2147483648;
  const invalid = run(input, ['--dry-run', '--report-sql']);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
  const withoutDryRun = spawnSync(process.execPath, [script, fixture, '--report-sql'], { encoding: 'utf8' });
  assert.equal(withoutDryRun.status, 1);
  assert.equal(withoutDryRun.stdout, '');
  const duplicateDryRun = spawnSync(process.execPath, [script, fixture, '--dry-run', '--dry-run'], { encoding: 'utf8' });
  assert.equal(duplicateDryRun.status, 0);
  assert.match(duplicateDryRun.stdout, /SIMULACAO_OK/);
});

test('report-sql refuses oversized input rather than truncating classifications', t => {
  const { input, run } = harness(t);
  input.recipes = Array.from({ length: 1001 }, () => input.recipes[0]);
  const result = run(input, ['--dry-run', '--report-sql']);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.report.errors.some(error => /1000/.test(error.message)));
});
