import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function moduleAt(path, imports = {}) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL("../" + path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, { exports, require: name => {
    if (!(name in imports)) throw new Error(`Unexpected import: ${name}`);
    return imports[name];
  } });
  return exports;
}

const shopping = moduleAt("src/lib/shopping-math.ts");
const math = moduleAt("src/lib/recipe-math.ts");
const api = moduleAt("src/lib/recipe-handoff.ts", {
  "@/lib/shopping-math": shopping, "@/lib/recipe-math": math,
});
const ingredient = (id, quantity, unit, extra = {}) => ({
  id, quantity, unit_code: unit, original_description: null, optional: false, scaling_rule: "linear",
  ingredient: { id: "flour", canonical_name: "Farinha", category: null },
  package_quantity: null, package_unit_code: null, ...extra,
});
const recipe = ingredients => ({ id: "recipe", title: "Bolo", original_servings: 2, ingredients });
const plain = value => JSON.parse(JSON.stringify(value));

test("scaled duplicate ingredients deduct shared stock once before consolidating", () => {
  const r = recipe([ingredient("a", 100, "g"), ingredient("b", 200, "g")]);
  const group = JSON.stringify(["flour", "g"]);
  const owned = { [group]: "150" };
  const rows = api.recipeReviewRows(r, 4, {}, owned);
  assert.deepEqual(plain(rows.map(row => [row.required, row.quantity, row.showOwned])), [
    [200, "50", true], [400, "400", false],
  ]);
  const items = api.recipeShoppingItems(r, rows, owned, () => "id");
  assert.equal(items.length, 1);
  assert.equal(items[0].quantity, 450);
  assert.equal(items[0].price, null);
  assert.deepEqual(plain(items[0].recipeOrigins.map(origin => origin.requiredQuantity)), [200, 400]);
});

test("compatible units share stock while mass and volume never do", () => {
  const r = recipe([ingredient("a", 1, "kg"), ingredient("b", 500, "g"), ingredient("c", 1, "l")]);
  const owned = { [JSON.stringify(["flour", "g"])]: "1200", [JSON.stringify(["flour", "ml"])]: "100" };
  const rows = api.recipeReviewRows(r, 2, {}, owned);
  assert.deepEqual(plain(rows.map(row => row.quantity)), ["0", "300", "0.9"]);
  const items = api.recipeShoppingItems(r, rows, owned, () => "id");
  assert.deepEqual(plain(items.map(item => [item.quantity, item.unit])), [[300, "g"], [0.9, "l"]]);
  assert.deepEqual(plain(items[0].recipeOrigins.map(origin => origin.recipeIngredientId)), ["b", "a"]);
});

test("manual quantities, optional selection and origin payload survive review", () => {
  const r = recipe([ingredient("a", 500, "g", { package_quantity: 1, package_unit_code: "kg" }),
    ingredient("b", null, "indefinida", { optional: true, original_description: "a gosto" })]);
  const edits = { a: { quantity: "2", unit: "pacote" }, b: { selected: true, quantity: "0,25", unit: "kg" } };
  const rows = api.recipeReviewRows(r, 4, edits, {});
  const items = api.recipeShoppingItems(r, rows, {}, () => "id");
  const payload = plain(api.spaceRecipePayload(items));
  assert.deepEqual(payload, [
    { name: "Farinha", quantity: 2, unit: "pacote", category: null,
      recipeOrigins: [{ recipeId: "recipe", recipeIngredientId: "a", requiredQuantity: 1000, unit: "g" }] },
    { name: "Farinha", quantity: 0.25, unit: "kg", category: null,
      recipeOrigins: [{ recipeId: "recipe", recipeIngredientId: "b", requiredQuantity: null, unit: "indefinida" }] },
  ]);
});

test("non-purchasable defaults stay unchecked but can be selected explicitly", () => {
  const r = recipe([
    ingredient("water", 250, "ml", { purchase_default: false, optional: false }),
    ingredient("salt", 1, "g", { purchase_default: null, optional: false }),
  ]);
  const rows = api.recipeReviewRows(r, 2, {}, {});
  assert.deepEqual(plain(rows.map(row => row.selected)), [false, true]);
  const manuallySelected = api.recipeReviewRows(r, 2, {
    water: { selected: true }, salt: { selected: false },
  }, {});
  assert.equal(manuallySelected[0].selected, true);
  const items = api.recipeShoppingItems(r, manuallySelected, {}, () => "id");
  assert.equal(items.length, 1);
  assert.equal(items[0].quantity, 250);
});

test("invalid owned or manual quantities fail rather than invent values", () => {
  const r = recipe([ingredient("a", 1, "un")]);
  const owned = { [JSON.stringify(["flour", "un"])]: "-1" };
  assert.throws(() => api.recipeShoppingItems(r, api.recipeReviewRows(r, 2, {}, owned), owned, () => "id"), /quantidades/);
  const rows = api.recipeReviewRows(r, 2, { a: { quantity: "", unit: "un" } }, {});
  assert.throws(() => api.recipeShoppingItems(r, rows, {}, () => "id"), /quantidade/);
});

test("pending attempts are account-scoped and malformed journals fail closed", () => {
  const attempt = { userId: "alice", spaceId: "space", reference: "00000000-0000-4000-8000-000000000001",
    items: [{ name: "Farinha", quantity: 1, unit: "kg", category: null,
      recipeOrigins: [{ recipeId: "r", recipeIngredientId: "i", requiredQuantity: 500, unit: "g" }] }] };
  assert.deepEqual(plain(api.parseSpaceRecipeAttempt(JSON.stringify(attempt), "alice")), attempt);
  assert.throws(() => api.parseSpaceRecipeAttempt(JSON.stringify(attempt), "bob"), /inválida/);
  assert.throws(() => api.parseSpaceRecipeAttempt(JSON.stringify({ ...attempt, items: [] }), "alice"), /inválida/);
});

test("review drafts retain manual edits and reject malformed stored data", () => {
  const draft = { servings: 4, edits: { a: { selected: true, quantity: "1,5", unit: "kg" } },
    owned: { '[\"flour\",\"g\"]': "200" } };
  assert.deepEqual(plain(api.parseRecipeReviewDraft(JSON.stringify(draft))), draft);
  assert.throws(() => api.parseRecipeReviewDraft(JSON.stringify({ ...draft, servings: 0 })), /inválida/);
  assert.throws(() => api.parseRecipeReviewDraft(JSON.stringify({ ...draft, owned: { flour: 200 } })), /inválida/);
});
