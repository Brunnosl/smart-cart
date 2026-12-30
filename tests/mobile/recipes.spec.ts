import { expect, test } from "./fixtures";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};

test("recipe detail separates times and guided preparation preserves ingredient access", async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_recipe_detail", route => route.fulfill({
    status: 200,
    headers: cors,
    json: {
      id: "recipe-1",
      slug: "torta-de-frango",
      title: "Torta de frango",
      description: "Receita para teste.",
      image_url: null,
      total_time: 45,
      preparation_time: 15,
      cooking_time: 30,
      original_servings: 4,
      difficulty: "Fácil",
      tips: "Aguarde antes de cortar.",
      cuisine: { name: "Brasileira" },
      source_attribution: null,
      is_favorite: false,
      ingredients: [{
        id: "ingredient-1",
        quantity: 500,
        unit_code: "g",
        original_description: null,
        preparation_note: null,
        optional: false,
        scaling_rule: "linear",
        ingredient: { id: "chicken", canonical_name: "Frango", category: null },
        package_quantity: null,
        package_unit_code: null,
      }],
      steps: [
        { step_number: 1, instruction: "Prepare a massa.", duration: 5 },
        { step_number: 2, instruction: "Asse a torta.", duration: 30 },
      ],
    },
  }));

  await page.goto("/receitas/torta-de-frango");
  await expect(page.getByRole("heading", { name: "Torta de frango" })).toBeVisible();
  await expect(page.getByText("Preparo", { exact: true })).toBeVisible();
  await expect(page.getByText("15 min").first()).toBeVisible();
  await expect(page.getByText("30 min").first()).toBeVisible();
  await expect(page.getByText("Tempo total")).toBeVisible();
  await expect(page.getByText("Aguarde antes de cortar.")).toBeVisible();

  await page.getByRole("button", { name: "Preparar passo a passo" }).click();
  await expect(page.getByText("Prepare a massa.")).toBeVisible();
  const markDone = page.getByRole("button", { name: "Marcar etapa concluída" });
  await markDone.click();
  await expect(page.getByRole("button", { name: "Etapa concluída" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Próxima etapa" }).click();
  await expect(page.getByText("Asse a torta.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ingredientes" })).toBeVisible();
  await page.getByRole("button", { name: "Etapa anterior" }).click();
  await expect(page.getByRole("button", { name: "Etapa concluída" })).toHaveAttribute("aria-pressed", "true");

  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test("recipe catalog filters by real facets without horizontal overflow", async ({ page }) => {
  const searches: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/search_recipes", async route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    searches.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 200,
      headers: cors,
      json: [{
        id: "recipe-1", slug: "torta-de-frango", title: "Torta de frango",
        description: "Receita de teste.", image_url: null, total_time: 45,
        original_servings: 4, difficulty: "Fácil", cuisine: { name: "Brasileira" },
        is_favorite: false,
      }],
    });
  });
  await page.route("**/rest/v1/recipe_categories**", route => route.fulfill({
    status: 200, headers: cors, json: [{ slug: "tortas", name: "Tortas" }],
  }));
  await page.route("**/rest/v1/cuisines**", route => route.fulfill({
    status: 200, headers: cors, json: [{ slug: "brasileira", name: "Brasileira" }],
  }));

  await page.goto("/receitas");
  await expect(page.getByRole("heading", { name: "Torta de frango" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Para descobrir" })).toBeVisible();
  await page.getByRole("button", { name: "Tortas" }).click();
  await expect.poll(() => searches.length).toBeGreaterThan(1);
  expect(searches[searches.length - 1].category_slug).toBe("tortas");
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
