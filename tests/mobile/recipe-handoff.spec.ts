import { expect, test } from "./fixtures";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};
const detail = {
  id: "00000000-0000-4000-8000-000000000101", slug: "bolo", title: "Bolo",
  description: null, image_url: null, total_time: 30, preparation_time: 10, cooking_time: 20,
  original_servings: 2, difficulty: "Fácil", tips: null, cuisine: null, source_attribution: null,
  is_favorite: false, steps: [],
  ingredients: [{
    id: "00000000-0000-4000-8000-000000000102", quantity: 500, unit_code: "g",
    original_description: null, preparation_note: null, optional: false, scaling_rule: "linear",
    ingredient: { id: "00000000-0000-4000-8000-000000000103", canonical_name: "Farinha", category: null },
    package_quantity: null, package_unit_code: null,
  }],
};

test("recipe handoff selects a member Space and retries the same reviewed payload", async ({ page }) => {
  test.skip(process.env.PRODUCTION_TEST === "1", "Spaces are disabled in production builds until their migration is deployed.");
  const calls: Record<string, unknown>[] = [];
  let memberQuery = "";
  // Enable the existing gate only inside this mocked browser test.
  await page.route("**/src/lib/features.ts*", route => route.fulfill({
    status: 200, contentType: "application/javascript", body: "export const SMART_SPACES_ENABLED = true;",
  }));
  await page.route("**/rest/v1/rpc/get_recipe_detail", route => route.fulfill({
    status: 200, headers: cors, json: detail,
  }));
  await page.route("**/rest/v1/space_members?**", route => {
    memberQuery = route.request().url();
    return route.fulfill({ status: 200, headers: cors, json: [{
      space_id: "00000000-0000-4000-8000-000000000104",
      spaces: { id: "00000000-0000-4000-8000-000000000104", name: "Casa" },
    }] });
  });
  await page.route("**/rest/v1/rpc/add_recipe_items_to_space", route => {
    calls.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill(calls.length === 1
      ? { status: 503, headers: cors, json: { message: "temporary" } }
      : { status: 200, headers: cors, json: { created: false, item_ids: ["item-1"] } });
  });

  await page.goto("/receitas/bolo");
  await expect(page.getByRole("heading", { name: "Bolo" })).toBeVisible();
  await page.getByLabel("Porções", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Comprar ingredientes" }).click();
  const destination = page.getByLabel("Lista de destino");
  await expect(destination.locator("option")).toHaveCount(3);
  expect(new URL(memberQuery).searchParams.get("user_id")).toBe("eq.00000000-0000-4000-8000-000000000010");
  await destination.selectOption("space:00000000-0000-4000-8000-000000000104");
  await page.getByLabel("Já tenho (g)").fill("200");
  await expect(page.getByLabel("Quantidade a comprar")).toHaveValue("800");
  await page.getByLabel("Quantidade a comprar").fill("700");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  await expect(page.getByText("Tentativa para Space: Casa")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bolo" })).toBeVisible();
  await expect(page.getByLabel("Porções", { exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Comprar ingredientes" }).click();
  await expect(page.getByText("Farinha: 700 g")).toBeVisible();
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[0]).toMatchObject({
    p_space_id: "00000000-0000-4000-8000-000000000104",
    p_items: [{
      name: "Farinha", quantity: 700, unit: "g", category: null,
      recipeOrigins: [{
        recipeId: "00000000-0000-4000-8000-000000000101",
        recipeIngredientId: "00000000-0000-4000-8000-000000000102",
        requiredQuantity: 1000, unit: "g",
      }],
    }],
  });
  expect(calls[0].p_generation_reference).toMatch(/^[0-9a-f-]{36}$/);
});

test("disabled Spaces never query memberships or silently choose the local list", async ({ page }) => {
  let membershipRequests = 0;
  await page.route("**/rest/v1/space_members?**", route => {
    membershipRequests++;
    return route.fulfill({ status: 200, headers: cors, json: [] });
  });
  await page.route("**/rest/v1/rpc/get_recipe_detail", route => route.fulfill({ status: 200, headers: cors, json: detail }));
  await page.goto("/receitas/bolo");
  await page.getByRole("button", { name: "Comprar ingredientes" }).click();
  await expect(page.getByText("Spaces estão temporariamente indisponíveis.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar à lista" })).toBeDisabled();
  await expect(page.getByLabel("Lista de destino").locator("option")).toHaveCount(2);
  expect(membershipRequests).toBe(0);
});

test("the explicit local destination preserves existing items and reaches Mercado", async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_recipe_detail", route => route.fulfill({ status: 200, headers: cors, json: detail }));
  await page.goto("/receitas/bolo");
  await expect(page.getByRole("heading", { name: "Bolo" })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("lista-inteligente-items", JSON.stringify([
    { id: "manual", name: "Leite", quantity: 2, price: 4, unit: "un", checked: false },
  ])));
  await page.getByLabel("Porções", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Comprar ingredientes" }).click();
  await page.getByLabel("Lista de destino").selectOption("local");
  await page.getByLabel("Já tenho (g)").fill("100");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Leite", { exact: true })).toBeVisible();
  await expect(page.getByText("Farinha", { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-items") ?? "[]") as Record<string, unknown>[]);
  expect(saved.find(item => item.id === "manual")).toMatchObject({ name: "Leite", quantity: 2, price: 4 });
  expect(saved.find(item => item.name === "Farinha")).toMatchObject({
    quantity: 900, unit: "g", price: null,
    recipeOrigins: [{ recipeId: detail.id, recipeIngredientId: detail.ingredients[0].id, requiredQuantity: 1000, unit: "g" }],
  });
  await page.getByRole("button", { name: /Ir para o mercado/ }).click();
  await expect(page.getByRole("heading", { name: /Modo Mercado/ })).toBeVisible();
});

test("no memberships offers creation and invitation without choosing a destination", async ({ page }) => {
  test.skip(process.env.PRODUCTION_TEST === "1", "Spaces are disabled in production builds until their migration is deployed.");
  const spaceId = "00000000-0000-4000-8000-000000000104";
  const token = "1234567890abcdef1234567890abcdef";
  let acceptedToken = "";
  await page.route("**/src/lib/features.ts*", route => route.fulfill({
    status: 200, contentType: "application/javascript", body: "export const SMART_SPACES_ENABLED = true;",
  }));
  await page.route("**/rest/v1/space_members?**", route => route.fulfill({ status: 200, headers: cors, json: [] }));
  await page.route("**/rest/v1/spaces?**", route => route.fulfill({
    status: 200, headers: cors, json: new URL(route.request().url()).searchParams.has("id")
      ? [{ id: spaceId, name: "Casa convidada", icon: null, description: null, owner_id: "owner" }] : [],
  }));
  await page.route("**/rest/v1/rpc/peek_space_invite", route => route.fulfill({
    status: 200, headers: cors, json: [{ space_id: spaceId, space_name: "Casa convidada", space_icon: null, expired: false }],
  }));
  await page.route("**/rest/v1/rpc/accept_space_invite", route => {
    acceptedToken = (route.request().postDataJSON() as { _token: string })._token;
    return route.fulfill({ status: 200, headers: cors, json: spaceId });
  });
  await page.route("**/rest/v1/rpc/get_recipe_detail", route => route.fulfill({ status: 200, headers: cors, json: detail }));
  await page.goto("/receitas/bolo");
  await page.getByLabel("Porções", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Comprar ingredientes" }).click();
  await expect(page.getByText("Você ainda não participa de um Space.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Criar lista ou entrar com convite" })).toHaveAttribute("href", "/spaces");
  await expect(page.getByText("Um Space pode ser pessoal ou compartilhado por convite.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar à lista" })).toBeDisabled();
  await page.getByLabel("Já tenho (g)").fill("100");
  await page.getByLabel("Quantidade a comprar").fill("333");
  await page.getByRole("link", { name: "Criar lista ou entrar com convite" }).click();
  await expect(page.getByRole("button", { name: "Novo Space" })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Porções", { exact: true })).toHaveValue("4");
  await page.getByRole("button", { name: "Comprar ingredientes" }).click();
  await expect(page.getByLabel("Já tenho (g)")).toHaveValue("100");
  await expect(page.getByLabel("Quantidade a comprar")).toHaveValue("333");
  await page.getByRole("link", { name: "Criar lista ou entrar com convite" }).click();
  await page.getByLabel("Entrar com convite").fill(`https://example.test/join/${token}`);
  await page.getByRole("button", { name: "Abrir convite" }).click();
  await expect(page.getByRole("heading", { name: "Casa convidada" })).toBeVisible();
  await page.getByRole("button", { name: "Entrar no Space" }).click();
  await expect.poll(() => acceptedToken).toBe(token);
  await expect(page).toHaveURL(new RegExp(`/spaces/${spaceId}$`));
});

test("Space detail renders quantity and recipe origins", async ({ page }) => {
  test.skip(process.env.PRODUCTION_TEST === "1", "Spaces are disabled in production builds until their migration is deployed.");
  const spaceId = "00000000-0000-4000-8000-000000000104";
  await page.route("**/src/lib/features.ts*", route => route.fulfill({
    status: 200, contentType: "application/javascript", body: "export const SMART_SPACES_ENABLED = true;",
  }));
  await page.route("**/rest/v1/spaces?**", route => route.fulfill({
    status: 200, headers: cors, json: [{ id: spaceId, name: "Casa", icon: null, description: null, owner_id: "00000000-0000-4000-8000-000000000010" }],
  }));
  await page.route("**/rest/v1/space_items?**", route => route.fulfill({
    status: 200, headers: cors, json: [{ id: "item-1", space_id: spaceId, name: "Farinha",
      quantity: 700, unit: "g", price: null, checked: false, added_by: null, created_at: "2026-01-01T00:00:00Z" }],
  }));
  await page.route("**/rest/v1/space_recipe_item_origins?**", route => route.fulfill({
    status: 200, headers: cors, json: [{ item_id: "item-1", recipe_title: "Bolo",
      recipe_id_snapshot: detail.id, recipe_ingredient_id_snapshot: detail.ingredients[0].id,
      required_quantity: 1000, unit: "g" }],
  }));
  for (const table of ["space_members", "space_messages", "space_presence", "space_item_comments"]) {
    await page.route(`**/rest/v1/${table}?**`, route => route.fulfill({ status: 200, headers: cors, json: [] }));
  }
  await page.goto("/");
  await page.getByRole("link", { name: "Spaces", exact: true }).click();
  await page.getByRole("link", { name: /Casa/ }).click();
  await expect(page.getByText("Farinha", { exact: true })).toBeVisible();
  await expect(page.getByText("700 g", { exact: true })).toBeVisible();
  await expect(page.getByText("Receita: Bolo · 1000 g", { exact: true })).toBeVisible();
});

test("a named private Space can be created and opened", async ({ page }) => {
  test.skip(process.env.PRODUCTION_TEST === "1", "Spaces are disabled in production builds until their migration is deployed.");
  const spaceId = "00000000-0000-4000-8000-000000000104";
  const ownerId = "00000000-0000-4000-8000-000000000010";
  const space = { id: spaceId, name: "Minha semana", icon: "🛒", description: null, owner_id: ownerId, created_at: "2026-01-01T00:00:00Z" };
  let inserted: Record<string, unknown> | null = null;
  await page.route("**/src/lib/features.ts*", route => route.fulfill({
    status: 200, contentType: "application/javascript", body: "export const SMART_SPACES_ENABLED = true;",
  }));
  await page.route("**/rest/v1/spaces?**", route => {
    if (route.request().method() === "POST") {
      inserted = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 201, headers: cors, json: space });
    }
    return route.fulfill({ status: 200, headers: cors, json: new URL(route.request().url()).searchParams.has("id") ? [space] : [] });
  });
  for (const table of ["space_items", "space_members", "space_messages", "space_presence", "space_item_comments"]) {
    await page.route(`**/rest/v1/${table}?**`, route => route.fulfill({ status: 200, headers: cors, json: [] }));
  }
  await page.goto("/");
  await page.getByRole("link", { name: "Spaces", exact: true }).click();
  await page.getByRole("button", { name: "Novo Space" }).click();
  await page.getByPlaceholder("Casa, Família, Churrasco…").fill("Minha semana");
  await page.getByRole("button", { name: "Criar Space" }).click();
  await expect(page).toHaveURL(new RegExp(`/spaces/${spaceId}$`));
  await expect(page.getByRole("heading", { name: "Minha semana" })).toBeVisible();
  expect(inserted).toMatchObject({ name: "Minha semana", owner_id: ownerId });
});
