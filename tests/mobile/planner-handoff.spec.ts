import { expect, test, type Page } from "./fixtures";

const userId = "00000000-0000-4000-8000-000000000010";
const spaceId = "00000000-0000-4000-8000-000000000104";
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};

async function seedPlan(page: Page, options: { packaged?: boolean; ambiguous?: boolean; excluded?: boolean; packageUnit?: string; manual?: boolean } = {}) {
  await page.addInitScript(({ userId: id, packaged, ambiguous, excluded, packageUnit, manual }) => {
    if (sessionStorage.getItem("planner-test-seeded")) return;
    sessionStorage.setItem("planner-test-seeded", "1");
    const profile = { people: 2, days: 1, budget: null, meals: ["Almoço", "Jantar"], styles: [],
      maxMinutes: null, experience: "beginner", excludedIngredients: excluded ? ["Farinha"] : [], availableIngredients: { Farinha: 200 } };
    const makeRecipe = (id: string, quantity: number, unit: string) => ({
      id, slug: id, title: id === "recipe-a" ? "Bolo A" : "Bolo B",
      description: null, image_url: null, total_time: 30, original_servings: 2, difficulty: "Fácil",
      ingredients: [{
        id: `ingredient-${id}`, quantity, unit_code: unit, original_description: null,
        optional: false, scaling_rule: "linear", ingredient: { id: "flour", canonical_name: "Farinha", category: null },
        package_quantity: packaged ? 1 : null, package_unit_code: packaged ? packageUnit ?? "kg" : null,
      }],
    });
    const first = makeRecipe("recipe-a", 500, "g");
    if (manual) first.ingredients.push({
      id: "ingredient-manual", quantity: 1, unit_code: "xicara", original_description: null,
      optional: false, scaling_rule: "linear", ingredient: { id: "sugar", canonical_name: "Açúcar", category: null },
      package_quantity: null, package_unit_code: null,
    });
    const meals = [
      { key: "a", day: 1, meal: "Almoço", recipe: first, servings: 4, fixed: false },
      { key: "b", day: 1, meal: "Jantar", recipe: makeRecipe("recipe-b", 300, ambiguous ? "ml" : "g"), servings: 2, fixed: false },
    ];
    localStorage.setItem(`smart-cart-planner-profile:${id}`, JSON.stringify(profile));
    localStorage.setItem(`smart-cart-planner-last-run:${id}`, JSON.stringify({ profile, meals }));
  }, { userId, ...options });
}

test("Planner adds its consolidated, stock-adjusted items to the explicitly selected local list", async ({ page }) => {
  await seedPlan(page);
  await page.goto("/planejador");
  await expect(page.getByRole("heading", { name: "Seu cardápio" })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("lista-inteligente-items", JSON.stringify([
    { id: "manual", name: "Leite", quantity: 2, price: 4, unit: "un", checked: false },
  ])));
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await expect(page.getByRole("button", { name: "Adicionar à lista" })).toBeDisabled();
  await expect(page.getByText("Spaces estão temporariamente indisponíveis.")).toBeVisible();
  await page.getByLabel("Lista de destino", { exact: true }).selectOption("local");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page).toHaveURL("/");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-items") ?? "[]") as Record<string, unknown>[]);
  expect(saved.find(item => item.id === "manual")).toMatchObject({ name: "Leite", quantity: 2, price: 4 });
  expect(saved.find(item => item.name === "Farinha")).toMatchObject({
    quantity: 1100, unit: "g", price: null,
    recipeOrigins: [
      { recipeId: "recipe-a", recipeIngredientId: "ingredient-recipe-a", requiredQuantity: 1000, unit: "g" },
      { recipeId: "recipe-b", recipeIngredientId: "ingredient-recipe-b", requiredQuantity: 300, unit: "g" },
    ],
  });
  await page.getByRole("button", { name: /Ir para o mercado/ }).click();
  await expect(page.getByRole("heading", { name: /Modo Mercado/ })).toBeVisible();
});

test("Planner retries a member Space operation with the same consolidated multi-recipe payload", async ({ page }) => {
  test.skip(process.env.PRODUCTION_TEST === "1", "Spaces are disabled in production builds until their migration is deployed.");
  await seedPlan(page, { packaged: true });
  const calls: Record<string, unknown>[] = [];
  let membershipQuery = "";
  await page.route("**/src/lib/features.ts*", route => route.fulfill({
    status: 200, contentType: "application/javascript", body: "export const SMART_SPACES_ENABLED = true;",
  }));
  await page.route("**/rest/v1/space_members?**", route => {
    membershipQuery = route.request().url();
    return route.fulfill({ status: 200, headers: cors, json: [{ space_id: spaceId, spaces: { id: spaceId, name: "Casa" } }] });
  });
  await page.route("**/rest/v1/rpc/add_recipe_items_to_space", route => {
    calls.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill(calls.length === 1
      ? { status: 503, headers: cors, json: { message: "temporary" } }
      : { status: 200, headers: cors, json: { created: false, item_ids: ["item-1"] } });
  });
  await page.goto("/planejador");
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await expect(page.getByLabel("Lista de destino", { exact: true }).locator("option")).toHaveCount(3);
  expect(new URL(membershipQuery).searchParams.get("user_id")).toBe(`eq.${userId}`);
  await page.getByLabel("Lista de destino", { exact: true }).selectOption(`space:${spaceId}`);
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-items") ?? "[]"))).toEqual([]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Seu cardápio" })).toBeVisible();
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await expect(page.getByText("Farinha: 2 pacote")).toBeVisible();
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[0]).toMatchObject({
    p_space_id: spaceId,
    p_items: [{
      name: "Farinha", quantity: 2, unit: "pacote",
      recipeOrigins: [
        { recipeId: "recipe-a", recipeIngredientId: "ingredient-recipe-a", requiredQuantity: 1000, unit: "g" },
        { recipeId: "recipe-b", recipeIngredientId: "ingredient-recipe-b", requiredQuantity: 300, unit: "g" },
      ],
    }],
  });
  expect(calls[0].p_generation_reference).toMatch(/^[0-9a-f-]{36}$/);
});

test("Planner never deducts ambiguous stock twice and does not fall back", async ({ page }) => {
  await seedPlan(page, { ambiguous: true });
  await page.goto("/planejador");
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await page.getByLabel("Lista de destino", { exact: true }).selectOption("local");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page.getByText(/estoque de Farinha corresponde a medidas ou ingredientes diferentes/)).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-items") ?? "[]"))).toEqual([]);
});

test("Planner refuses exclusions and explains ingredients requiring manual measures", async ({ page }) => {
  await seedPlan(page, { excluded: true, manual: true });
  await page.goto("/planejador");
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await expect(page.getByText(/Alguns ingredientes sem medida de compra compatível/)).toBeVisible();
  await page.getByLabel("Lista de destino", { exact: true }).selectOption("local");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page.getByText(/Uma receita não atende às suas exclusões/)).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-items") ?? "[]"))).toEqual([]);
});

test("an incompatible package unit falls back to the real consolidated mass", async ({ page }) => {
  await seedPlan(page, { packaged: true, packageUnit: "l" });
  await page.goto("/planejador");
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await page.getByLabel("Lista de destino", { exact: true }).selectOption("local");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page).toHaveURL("/");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-items") ?? "[]") as Record<string, unknown>[]);
  expect(saved.find(item => item.name === "Farinha")).toMatchObject({ quantity: 1100, unit: "g", price: null });
});

test("no member Spaces offers create or join without silently selecting local", async ({ page }) => {
  test.skip(process.env.PRODUCTION_TEST === "1", "Spaces are disabled in production builds until their migration is deployed.");
  await seedPlan(page);
  await page.route("**/src/lib/features.ts*", route => route.fulfill({
    status: 200, contentType: "application/javascript", body: "export const SMART_SPACES_ENABLED = true;",
  }));
  await page.route("**/rest/v1/space_members?**", route => route.fulfill({ status: 200, headers: cors, json: [] }));
  await page.goto("/planejador");
  await page.getByRole("button", { name: "Gerar minha lista de compras" }).click();
  await expect(page.getByText("Você ainda não participa de um Space.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Criar lista ou entrar com convite" })).toHaveAttribute("href", "/spaces");
  await expect(page.getByRole("button", { name: "Adicionar à lista" })).toBeDisabled();
});
