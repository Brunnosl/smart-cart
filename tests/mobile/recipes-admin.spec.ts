import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

type AdminRecipeFixture = {
  id: string;
  edit_token: string;
  title: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  preparation_time: number;
  cooking_time: number;
  original_servings: number;
  difficulty: string;
  status: string;
  verification_status: string;
  tips: string | null;
  cuisine_id?: string | null;
  language?: string;
  estimated_total_minutes?: number | null;
  time_note?: string | null;
};

type SourceFixture = {
  id: string;
  name: string;
  source_url: string | null;
  license_type: string;
  attribution: string | null;
  permanent_storage_allowed: boolean;
};

type EditorialFixture = {
  edit_token: string;
  source_id: string | null;
  category_ids: string[];
  references: { id: string; source_id: string; locator: string | null; note: string | null; sort_order: number }[];
};

type RecipeIngredientFixture = {
  id: string;
  ingredient_id: string;
  quantity: number | null;
  unit_id: string;
  original_description: string | null;
  preparation_note: string | null;
  optional: boolean;
  scaling_rule: string;
  sort_order: number;
};

type RecipeStepFixture = { id: string; instruction: string; duration: number | null; image_url: string | null; step_number: number };
type MockOptions = {
  failingUpdateIds?: string[];
  staleUpdateIds?: string[];
  editorial?: Record<string, EditorialFixture>;
  categories?: { id: string; slug: string; name: string }[];
  sources?: SourceFixture[];
  ingredients?: Record<string, RecipeIngredientFixture[]>;
  steps?: Record<string, RecipeStepFixture[]>;
  ingredientNames?: { id: string; canonical_name: string }[];
  units?: { id: string; code: string }[];
  afterSave?: (payload: Record<string, unknown>, recipeId: string) => void;
};

const defaultCategories = [
  { id: "category-1", slug: "almoco", name: "Almoço" },
  { id: "category-2", slug: "sopas", name: "Sopas" },
];
const defaultSources: SourceFixture[] = [
  { id: "source-primary", name: "Fonte principal", source_url: "https://source.invalid/main", license_type: "licença de teste", attribution: "Atribuição de teste", permanent_storage_allowed: true },
  { id: "source-reference", name: "Fonte de referência", source_url: "https://source.invalid/reference", license_type: "licença referencial", attribution: "Crédito de referência", permanent_storage_allowed: false },
];

async function mockAdminSession(
  page: Page,
  recipes: AdminRecipeFixture[] = [],
  options: MockOptions = {},
) : Promise<{ savedPayloads: Record<string, unknown>[]; reviewTokens: string[] }> {
  const savedPayloads: Record<string, unknown>[] = [];
  const reviewTokens: string[] = [];
  const categories = options.categories ?? defaultCategories;
  const sources = options.sources ?? defaultSources;
  const cors = (methods = "GET,POST,PATCH,OPTIONS") => ({
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": methods,
  });
  await page.addInitScript(() => {
    let userId: string | null = "00000000-0000-4000-8000-000000000001";
    let authStorageKey = "";
    const getSessionValue = () => userId ? JSON.stringify({
      access_token: `local-test-${userId}`,
      refresh_token: `local-test-refresh-${userId}`,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id: userId,
        aud: "authenticated",
        role: "authenticated",
        email: `${userId}@admin.example.test`,
        app_metadata: { role: "admin" },
        user_metadata: {},
        created_at: new Date().toISOString(),
      },
    }) : null;
    Object.defineProperty(window, "__switchRecipeAdmin", {
      value: (nextUserId: string | null) => {
        userId = nextUserId;
        const sessionValue = getSessionValue();
        window.dispatchEvent(new StorageEvent("storage", {
          key: authStorageKey,
          newValue: sessionValue,
          storageArea: localStorage,
        }));
        if (authStorageKey && "BroadcastChannel" in window) {
          const channel = new BroadcastChannel(authStorageKey);
          channel.postMessage({
            event: nextUserId ? "SIGNED_IN" : "SIGNED_OUT",
            session: sessionValue ? JSON.parse(sessionValue) : null,
          });
          channel.close();
        }
      },
    });
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key.endsWith("-auth-token")) {
        authStorageKey = key;
        return getSessionValue();
      }
      return getItem.call(this, key);
    };
  });

  await page.route("**/*", route => {
    const hostname = new URL(route.request().url()).hostname;
    if (hostname === "localhost" || hostname === "127.0.0.1") return route.fallback();
    return route.abort();
  });

  await page.route("**/auth/v1/user", route => {
    const headers = cors("GET,OPTIONS");
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const id = route.request().headers().authorization?.replace(/^Bearer local-test-/, "");
    if (!id) return route.fulfill({ status: 401, headers, json: { message: "Invalid session" } });
    return route.fulfill({ status: 200, headers, json: {
      id, aud: "authenticated", role: "authenticated", email: `${id}@admin.example.test`,
      app_metadata: { role: "admin" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z",
    } });
  });
  await page.route("**/rest/v1/user_data**", route => {
    const headers = cors();
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (route.request().method() === "GET") return route.fulfill({ status: 200, headers, json: [] });
    return route.fulfill({ status: 200, headers, json: { updated_at: "2026-01-01T00:00:00Z" } });
  });

  await page.route("**/rest/v1/recipes**", async route => {
    const corsHeaders = cors();
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    if (route.request().method() === "GET") {
      const url = new URL(route.request().url());
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const select = url.searchParams.get("select") ?? "";
      if (id && select.includes("source_id")) {
        const editorial = options.editorial?.[id] ?? {
          edit_token: recipes.find(item => item.id === id)?.edit_token ?? "",
          source_id: null, category_ids: [], references: [],
        };
        return route.fulfill({ status: 200, headers: corsHeaders, json: { edit_token: editorial.edit_token, source_id: editorial.source_id } });
      }
      if (id && (select === "edit_token" || select === "edit_token,status")) {
        const editorial = options.editorial?.[id];
        const token = editorial?.edit_token ?? recipes.find(item => item.id === id)?.edit_token ?? "";
        const status = recipes.find(item => item.id === id)?.status ?? "draft";
        return route.fulfill({ status: 200, headers: corsHeaders, json: { edit_token: token, status } });
      }
      return route.fulfill({ status: 200, headers: corsHeaders, json: recipes });
    }
    return route.fulfill({ status: 405, headers: corsHeaders, json: { message: "Método não permitido" } });
  });
  await page.route("**/rest/v1/rpc/admin_transition_recipe", async route => {
    const headers = cors("POST,OPTIONS");
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers });
    }
    const payload = route.request().postDataJSON() as {
      p_recipe_id: string; p_action: "publish" | "archive"; p_expected_edit_token: string;
    };
    const { p_recipe_id: id, p_action: action, p_expected_edit_token: token } = payload;
    reviewTokens.push(token);
    if (options.failingUpdateIds?.includes(id)) {
      return route.fulfill({
        status: 500, headers,
        json: { code: "XX000", message: "Falha de teste ao salvar revisão." },
      });
    }
    if (options.staleUpdateIds?.includes(id)) {
      return route.fulfill({
        status: 400, headers,
        json: { code: "40001", message: "A receita mudou desde que a revisão foi aberta." },
      });
    }
    const recipe = recipes.find(item => item.id === id);
    if (!recipe) return route.fulfill({ status: 404, headers, json: { message: "Receita não encontrada" } });
    if (recipe.edit_token !== token) {
      return route.fulfill({
        status: 400, headers,
        json: { code: "40001", message: "A receita mudou desde que a revisão foi aberta." },
      });
    }
    if (action === "publish") {
      Object.assign(recipe, { status: "published", verification_status: "verified" });
    } else {
      recipe.status = "archived";
    }
    recipe.edit_token = `rotated-${recipe.id}-${reviewTokens.length}`;
    return route.fulfill({
      status: 200,
      headers,
      json: {
        recipe_id: recipe.id, action, status: recipe.status,
        verification_status: recipe.verification_status, edit_token: recipe.edit_token,
      },
    });
  });
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", async route => {
    const headers = cors("POST,OPTIONS");
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers });
    }
    const payload = route.request().postDataJSON() as Record<string, unknown>;
    savedPayloads.push(payload);
    const recipeId = typeof payload._recipe_id === "string" ? payload._recipe_id : "10000000-0000-4000-8000-000000000001";
    const row = recipes.find(item => item.id === recipeId);
    const token = `20000000-0000-4000-8000-${String(savedPayloads.length).padStart(12, "0")}`;
    if (row) {
      row.edit_token = token;
      if (options.editorial?.[recipeId]) options.editorial[recipeId].edit_token = token;
    }
    options.afterSave?.(payload, recipeId);
    return route.fulfill({
      status: 200,
      headers,
      json: [{ id: recipeId, slug: "saved-recipe", edit_token: token }],
    });
  });
  await page.route("**/rest/v1/recipe_categories**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers: cors() })
    : route.fulfill({ status: 200, headers: cors(), json: categories }));
  await page.route("**/rest/v1/recipe_category_links**", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors() });
    const id = new URL(route.request().url()).searchParams.get("recipe_id")?.replace(/^eq\./, "") ?? "";
    return route.fulfill({
      status: 200, headers: cors(),
      json: (options.editorial?.[id]?.category_ids ?? []).map(category_id => ({ category_id })),
    });
  });
  await page.route("**/rest/v1/recipe_references**", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors() });
    const id = new URL(route.request().url()).searchParams.get("recipe_id")?.replace(/^eq\./, "") ?? "";
    return route.fulfill({ status: 200, headers: cors(), json: options.editorial?.[id]?.references ?? [] });
  });
  await page.route("**/rest/v1/recipe_sources**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers: cors() })
    : route.fulfill({ status: 200, headers: cors(), json: sources }));
  await page.route("**/rest/v1/recipe_ingredients**", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors() });
    const id = new URL(route.request().url()).searchParams.get("recipe_id")?.replace(/^eq\./, "") ?? "";
    return route.fulfill({ status: 200, headers: cors(), json: options.ingredients?.[id] ?? [] });
  });
  await page.route("**/rest/v1/recipe_steps**", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors() });
    const id = new URL(route.request().url()).searchParams.get("recipe_id")?.replace(/^eq\./, "") ?? "";
    return route.fulfill({ status: 200, headers: cors(), json: options.steps?.[id] ?? [] });
  });
  await page.route("**/rest/v1/ingredients**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers: cors() })
    : route.fulfill({ status: 200, headers: cors(), json: options.ingredientNames ?? [] }));
  await page.route("**/rest/v1/measurement_units**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers: cors() })
    : route.fulfill({ status: 200, headers: cors(), json: options.units ?? [] }));
  return { savedPayloads, reviewTokens };
}

function editableRecipe(id: string, title: string, editToken: string) {
  const recipe: AdminRecipeFixture = {
    id, edit_token: editToken, title, slug: id, description: null, image_url: null,
    preparation_time: 5, cooking_time: 10, original_servings: 2, difficulty: "Fácil",
    status: "draft", verification_status: "pending", tips: null,
  };
  const options: MockOptions = {
    editorial: { [id]: { edit_token: editToken, source_id: null, category_ids: [], references: [] } },
    ingredients: {
      [id]: [{
        id: `${id}-ingredient`, ingredient_id: `${id}-canonical`, quantity: 2, unit_id: `${id}-unit`,
        original_description: null, preparation_note: null, optional: false, scaling_rule: "linear", sort_order: 1,
      }],
    },
    steps: {
      [id]: [{ id: `${id}-step`, instruction: "Etapa existente.", duration: null, image_url: null, step_number: 1 }],
    },
    ingredientNames: [{ id: `${id}-canonical`, canonical_name: "Ingrediente conhecido" }],
    units: [{ id: `${id}-unit`, code: "g" }],
  };
  return { recipe, options };
}

async function holdNextRecipeSave(page: Page) {
  let release!: () => void;
  let notifyStarted!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { notifyStarted = resolve; });
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", async route => {
    const headers = {
      "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST,OPTIONS",
    };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    notifyStarted();
    await gate;
    const payload = route.request().postDataJSON() as { _recipe_id: string | null };
    const id = payload._recipe_id ?? "10000000-0000-4000-8000-000000000001";
    return route.fulfill({
      status: 200, headers,
      json: [{ id, slug: "saved-recipe", edit_token: "20000000-0000-4000-8000-000000000001" }],
    });
  });
  return { started, release };
}

async function switchRecipeAdmin(page: Page, userId: string | null) {
  const fromLogin = /\/login(?:\?|$)/.test(page.url());
  await page.evaluate(id => {
    (window as unknown as { __switchRecipeAdmin: (value: string | null) => void }).__switchRecipeAdmin(id);
  }, userId);
  if (userId && fromLogin) {
    await expect(page.getByRole("navigation").getByRole("link", { name: "Receitas" })).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Receitas" }).click();
    await page.getByRole("link", { name: "Revisão de receitas" }).click();
  }
}

type RestRequest = { path: string; method: string; state: "pending" | "consumed" | "failed"; status?: number };
type RestTrackerWindow = Window & { __adminRestRequests: RestRequest[] };

// Instrument the browser's network boundary only in these tests. PostgREST
// consumes response.text() before resolving its request; observing that read,
// plus the browser response and subsequent render frames, works in both builds.
async function trackAdminRestResponses(page: Page) {
  await page.addInitScript(() => {
    const records: RestRequest[] = [];
    (window as RestTrackerWindow).__adminRestRequests = records;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!url.pathname.startsWith("/rest/v1/")) return originalFetch(input, init);
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      const record: RestRequest = { path: url.pathname, method, state: "pending" };
      records.push(record);
      try {
        const response = await originalFetch(input, init);
        const originalText = response.text.bind(response);
        response.text = async () => {
          try {
            const body = await originalText();
            record.status = response.status;
            record.state = "consumed";
            return body;
          } catch (error) {
            record.state = "failed";
            throw error;
          }
        };
        return response;
      } catch (error) {
        record.state = "failed";
        throw error;
      }
    };
  });
}

async function observeRestSettlement(page: Page, path: string, method: string, status: number) {
  const pending = () => page.evaluate(({ path, method }) => {
    const records = (window as RestTrackerWindow).__adminRestRequests;
    const target = records.map((record, index) => ({ ...record, index }))
      .filter(record => record.path === path && record.method === method && record.state === "pending");
    const otherPending = records.filter(record => record.state === "pending" &&
      !(record.path === path && record.method === method));
    return { target: target.map(record => record.index), otherPending: otherPending.length };
  }, { path, method });
  // The held response must be the last outstanding REST request before release.
  await expect.poll(async () => {
    const state = await pending();
    return state.target.length === 1 && state.otherPending === 0;
  }).toBe(true);
  const index = (await pending()).target[0];
  const response = page.waitForResponse(res =>
    new URL(res.url()).pathname === path && res.request().method() === method);
  return async () => {
    const completed = await response;
    expect(completed.status()).toBe(status);
    expect(await completed.finished()).toBeNull();
    await expect.poll(() => page.evaluate(i => (window as RestTrackerWindow).__adminRestRequests[i], index))
      .toMatchObject({ state: "consumed", status });
    // Let the promise continuations and React rendering triggered by that body
    // complete before checking that stale work did not alter the current UI.
    await page.evaluate(() => new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  };
}

async function fillNewRecipe(page: Page, title: string) {
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 1").fill("Ingrediente");
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await page.getByLabel("Instrução da etapa 1").fill("Preparar.");
}

test("receita admin mostra prévia local e erro explícito de imagem quebrada", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mockAdminSession(page);
  await page.route("**/test-recipe-image.svg", route => route.fulfill({
    status: 200,
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="purple"/></svg>',
  }));
  await page.goto("/receitas/admin");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  await page.getByRole("button", { name: "Nova receita" }).click();

  await page.getByLabel("Título", { exact: true }).fill("Sopa de teste");
  await page.getByLabel("Imagem (URL autorizada)").fill(await page.evaluate(() => new URL("/test-recipe-image.svg", location.href).href));
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByRole("textbox", { name: "Nome do ingrediente 1" }).fill("Abóbora");
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await page.getByRole("textbox", { name: "Instrução da etapa 1" }).fill("Cozinhar até ficar macia.");

  await page.getByRole("button", { name: "Pré-visualizar" }).click();
  await expect(page.getByRole("article", { name: "Pré-visualização da receita" })).toContainText("Sopa de teste");
  await expect(page.getByRole("img", { name: "Prévia da imagem: Sopa de teste" })).toBeVisible();
  await expect(page.getByText("Abóbora")).toBeVisible();
  await expect(page.getByText("Cozinhar até ficar macia.")).toBeVisible();

  await page.getByRole("button", { name: "Voltar à edição" }).click();
  await page.getByLabel("Imagem (URL autorizada)").fill("https://image.invalid/missing.jpg");
  await page.getByRole("button", { name: "Pré-visualizar" }).click();
  await expect(page.getByText("Não foi possível carregar esta imagem.", { exact: true })).toBeVisible();
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).resolves.toBe(true);
  await page.getByRole("button", { name: "Voltar à edição" }).click();
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva como rascunho.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Cadastrar receita" })).not.toBeVisible();
});

test("editor protege alterações contra fechamento e navegação interna", async ({ page }) => {
  await mockAdminSession(page);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Rascunho sem salvar");

  await page.locator('a[href="/receitas"]').first().evaluate(element => (element as HTMLAnchorElement).click());
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Continuar editando" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Rascunho sem salvar");

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Descartar alterações" }).click();
  await expect(page.getByRole("dialog", { name: "Cadastrar receita" })).not.toBeVisible();
  await expect(page).toHaveURL(/\/receitas\/admin$/);
});

test("avisa sobre recuperação em memória e mantém proteção beforeunload", async ({ page }) => {
  await mockAdminSession(page);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Não perder");
  await expect(page.getByText(/não sobrevive à recarga ou ao fechamento/)).toBeVisible();
  const pendingDialog = page.waitForEvent("dialog", { timeout: 5000 });
  void page.evaluate(() => window.location.reload()).catch(() => undefined);
  const dialog = await pendingDialog;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Não perder");
});

test("troca de administrador oculta o rascunho e descarta a confirmação anteriores", async ({ page }) => {
  const recipe: AdminRecipeFixture = {
    id: "account-switch-recipe", edit_token: "account-token", title: "Receita compartilhada",
    slug: "receita-compartilhada", description: null, image_url: null, preparation_time: 0,
    cooking_time: 5, original_servings: 2, difficulty: "Fácil", status: "draft",
    verification_status: "pending", tips: null,
  };
  await mockAdminSession(page, [recipe]);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Rascunho de A");

  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000002");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  await page.getByRole("button", { name: "Nova receita" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("listitem").filter({ hasText: "Receita compartilhada" })
    .getByRole("button", { name: "Aprovar e publicar" }).click();
  await page.getByRole("checkbox", { name: /Confirmo que a revisão editorial/ }).check();

  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000003");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Confirmo que a revisão editorial/ })).not.toBeVisible();
});

test("recupera somente para o proprietário e não persiste rascunhos no navegador", async ({ page }) => {
  const { recipe, options } = editableRecipe("owner-draft", "Receita original", "owner-token");
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Rascunho exclusivo de A");
  await page.getByLabel("Preparo (min)").fill("");
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000002");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  await expect(page.getByText("Rascunho exclusivo de A")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).not.toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Rascunho exclusivo de A");

  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Rascunho exclusivo de A");
  await expect(page.getByLabel("Preparo (min)")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  await page.getByLabel("Preparo (min)").fill("0");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  expect(captures.savedPayloads[0]).toMatchObject({
    _recipe_id: recipe.id, _expected_token: "owner-token",
    _recipe: { title: "Rascunho exclusivo de A", preparation_time: 0 },
  });
});

test("versão divergente preserva recuperação e impede sobrescrita", async ({ page }) => {
  const { recipe, options } = editableRecipe("conflict-draft", "Receita original", "original-token");
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Trabalho que não deve sumir");
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  options.editorial![recipe.id].edit_token = "another-editor-token";
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(page.getByText(/A receita mudou desde a edição ou foi publicada/)).toBeVisible();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Trabalho que não deve sumir");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(captures.savedPayloads).toHaveLength(0);
});

test("criação pendente após logout permanece incerta e não é reenviada", async ({ page }) => {
  await mockAdminSession(page);
  let submissions = 0;
  let release!: () => void;
  let notify!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { notify = resolve; });
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    notify();
    await gate;
    return route.fulfill({ status: 200, headers, json: [{ id: "10000000-0000-4000-8000-000000000001", slug: "criada", edit_token: "20000000-0000-4000-8000-000000000001" }] });
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Criação de A");
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 1").fill("Ingrediente");
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await page.getByLabel("Instrução da etapa 1").fill("Preparar.");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await started;
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000002");
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).not.toBeVisible();
  release();
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(page.getByText(/resultado do salvamento anterior é incerto/)).toBeVisible();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Criação de A");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
});

test("leitura editorial atrasada de A não altera a área de B após logout", async ({ page }) => {
  const { recipe, options } = editableRecipe("cross-admin-read", "Receita de A", "cross-admin-token");
  await mockAdminSession(page, [recipe], options);
  await trackAdminRestResponses(page);
  let release!: () => void;
  let signal!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { signal = resolve; });
  await page.route("**/rest/v1/recipe_ingredients**", async route => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "*", "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,OPTIONS",
      } });
    }
    signal();
    await gate;
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: [] });
  });

  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await started;
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000002");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  const settled = await observeRestSettlement(page, "/rest/v1/recipe_ingredients", "GET", 200);
  release();
  await settled();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByText("Não foi possível carregar a receita para edição.")).not.toBeVisible();
});

test("resposta atrasada de edição não substitui a Nova receita", async ({ page }) => {
  const recipe: AdminRecipeFixture = {
    id: "delayed-recipe", edit_token: "delayed-token", title: "Receita anterior",
    slug: "receita-anterior", description: null, image_url: null, preparation_time: 0,
    cooking_time: 5, original_servings: 2, difficulty: "Fácil", status: "draft",
    verification_status: "pending", tips: null,
  };
  await mockAdminSession(page, [recipe], {
    editorial: {
      [recipe.id]: { edit_token: recipe.edit_token, source_id: null, category_ids: [], references: [] },
    },
  });
  await trackAdminRestResponses(page);
  let releaseIngredientResponse!: () => void;
  let signalIngredientRequest!: () => void;
  const ingredientResponseGate = new Promise<void>(resolve => { releaseIngredientResponse = resolve; });
  const ingredientRequestStarted = new Promise<void>(resolve => { signalIngredientRequest = resolve; });
  await page.route("**/rest/v1/recipe_ingredients**", async route => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "*", "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,OPTIONS",
      } });
    }
    signalIngredientRequest();
    await ingredientResponseGate;
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: [] });
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await ingredientRequestStarted;
  await page.getByRole("button", { name: "Nova receita" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toBeVisible();
  await page.getByLabel("Título", { exact: true }).fill("Novo rascunho atual");
  const settled = await observeRestSettlement(page, "/rest/v1/recipe_ingredients", "GET", 200);
  releaseIngredientResponse();
  await settled();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Novo rascunho atual");
  await expect(page.getByRole("heading", { name: "Cadastrar receita" })).toBeVisible();
});

test("bloqueia a navegação enquanto salva formulário alterado", async ({ page }) => {
  const { recipe, options } = editableRecipe("pending-save-recipe", "Receita em edição", "pending-save-token");
  await mockAdminSession(page, [recipe], options);
  const save = await holdNextRecipeSave(page);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Receita em edição");
  await page.getByLabel("Título", { exact: true }).fill("Alteração durante o salvamento");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await save.started;

  await page.locator('a[href="/receitas"]').first().evaluate(element => (element as HTMLAnchorElement).click());
  await expect(page.getByRole("alertdialog")).toContainText("Aguarde a operação em andamento");
  await expect(page.getByRole("button", { name: "Aguarde…" })).toBeDisabled();
  await expect(page).toHaveURL(/\/receitas\/admin$/);

  save.release();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar para destino" })).toBeEnabled();
  await page.getByRole("button", { name: "Continuar para destino" }).click();
  await expect(page).toHaveURL(/\/receitas$/);
});

test("bloqueia navegação durante salvar mesmo sem alterações no formulário", async ({ page }) => {
  const { recipe, options } = editableRecipe("clean-save-recipe", "Rascunho limpo", "clean-save-token");
  await mockAdminSession(page, [recipe], options);
  const save = await holdNextRecipeSave(page);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Rascunho limpo");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await save.started;

  await page.locator('a[href="/receitas"]').first().evaluate(element => (element as HTMLAnchorElement).click());
  await expect(page.getByRole("alertdialog")).toContainText("Aguarde a operação em andamento");
  await expect(page.getByRole("button", { name: "Aguarde…" })).toBeDisabled();
  await page.getByRole("button", { name: "Cancelar navegação" }).click();
  await expect(page).toHaveURL(/\/receitas\/admin$/);

  save.release();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("tempos e porções vazios ou inválidos não são convertidos silenciosamente", async ({ page }) => {
  const { recipe, options } = editableRecipe("numeric-recipe", "Receita numérica", "numeric-token");
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  const preparation = page.getByLabel("Preparo (min)");
  const cooking = page.getByLabel("Cozimento (min)");
  const servings = page.getByLabel("Porções", { exact: true });

  await preparation.fill("");
  await cooking.fill("2.5");
  await servings.fill("");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(preparation).toHaveAttribute("aria-invalid", "true");
  await expect(cooking).toHaveAttribute("aria-invalid", "true");
  await expect(servings).toHaveAttribute("aria-invalid", "true");
  expect(captures.savedPayloads).toHaveLength(0);

  await preparation.fill("-1");
  await cooking.fill("abc");
  await servings.fill("0");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(preparation).toHaveAttribute("aria-invalid", "true");
  await expect(cooking).toHaveAttribute("aria-invalid", "true");
  await expect(servings).toHaveAttribute("aria-invalid", "true");
  expect(captures.savedPayloads).toHaveLength(0);

  await preparation.fill("0");
  await cooking.fill("0");
  await servings.fill("1");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  const payload = captures.savedPayloads[0] as { _recipe: { preparation_time: number; cooking_time: number; original_servings: number } };
  expect(payload._recipe.preparation_time).toBe(0);
  expect(payload._recipe.cooking_time).toBe(0);
  expect(payload._recipe.original_servings).toBe(1);
});

test("unidade desconhecida não é substituída silenciosamente ao abrir edição", async ({ page }) => {
  const recipe: AdminRecipeFixture = {
    id: "recipe-unknown-unit", edit_token: "unknown-unit-token", title: "Receita com unidade nova",
    slug: "receita-com-unidade-nova", description: null, image_url: null, preparation_time: 5,
    cooking_time: 10, original_servings: 2, difficulty: "Fácil", status: "draft",
    verification_status: "pending", tips: null,
  };
  await mockAdminSession(page, [recipe]);
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,OPTIONS",
  };
  await page.route("**/rest/v1/recipe_ingredients**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers })
    : route.fulfill({
      status: 200, headers,
      json: [{ id: "ingredient-row", ingredient_id: "ingredient-1", quantity: 1, unit_id: "unit-1",
        original_description: null, preparation_note: null, optional: false, scaling_rule: "linear", sort_order: 1 }],
    }));
  await page.route("**/rest/v1/recipe_steps**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers })
    : route.fulfill({ status: 200, headers, json: [] }));
  await page.route("**/rest/v1/ingredients**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers })
    : route.fulfill({ status: 200, headers, json: [{ id: "ingredient-1", canonical_name: "Ingrediente conhecido" }] }));
  await page.route("**/rest/v1/measurement_units**", route => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers })
    : route.fulfill({ status: 200, headers, json: [{ id: "unit-1", code: "unidade_nova" }] }));

  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByText("A receita contém um ingrediente ou unidade desconhecidos. Os dados não foram alterados.")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByText("Receita com unidade nova")).toBeVisible();
});

test("edição envia categorias e referências v4 preservando IDs e fonte principal", async ({ page }) => {
  const recipe: AdminRecipeFixture = {
    id: "editorial-recipe", edit_token: "editorial-token-1", title: "Prato editorial",
    slug: "prato-editorial", description: "Descrição de teste", image_url: null,
    preparation_time: 5, cooking_time: 10, original_servings: 2, difficulty: "Média",
    status: "draft", verification_status: "pending", tips: null,
  };
  const editorial: EditorialFixture = {
    edit_token: "editorial-token-1",
    source_id: "source-primary",
    category_ids: ["category-1"],
    references: [{
      id: "reference-preserved", source_id: "source-reference", locator: "  Capítulo 4  ",
      note: " Nota preservada ", sort_order: 1,
    }],
  };
  const captures = await mockAdminSession(page, [recipe], {
    editorial: { [recipe.id]: editorial },
    ingredients: {
      [recipe.id]: [{
        id: "ingredient-preserved", ingredient_id: "ingredient-1", quantity: 2, unit_id: "unit-g",
        original_description: "duas unidades", preparation_note: "picada", optional: true,
        scaling_rule: "fixed", sort_order: 1,
      }],
    },
    steps: {
      [recipe.id]: [{ id: "step-preserved", instruction: "Preparar.", duration: 4, image_url: null, step_number: 1 }],
    },
    ingredientNames: [{ id: "ingredient-1", canonical_name: "Abóbora" }],
    units: [{ id: "unit-g", code: "g" }],
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();

  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Prato editorial");
  await expect(page.getByRole("checkbox", { name: "Almoço" })).toBeChecked();
  await expect(page.getByLabel("Fonte principal")).toHaveValue("source-primary");
  await expect(page.getByText("licença referencial")).toBeVisible();
  await expect(page.getByLabel("Localizador da referência 1")).toHaveValue("  Capítulo 4  ");
  await expect(page.getByLabel("Observação da referência 1")).toHaveValue(" Nota preservada ");

  await page.getByRole("checkbox", { name: "Sopas" }).check();
  await page.getByRole("button", { name: "Adicionar referência" }).click();
  await page.getByLabel("Fonte da referência 2").selectOption("source-primary");
  await page.getByLabel("Localizador da referência 2").fill("Seção adicional");
  await page.getByLabel("Observação da referência 2").fill("Segunda fonte");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();

  expect(captures.savedPayloads).toHaveLength(1);
  const payload = captures.savedPayloads[0] as {
    _recipe_id: string;
    _expected_token: string;
    _recipe: {
      source_id: string;
      category_ids: string[];
      references: { id?: string; source_id: string; locator: string | null; note: string | null }[];
    };
  };
  expect(payload._recipe_id).toBe(recipe.id);
  expect(payload._expected_token).toBe("editorial-token-1");
  expect(payload._recipe).not.toHaveProperty("source_id");
  expect(payload._recipe.category_ids).toEqual(["category-1", "category-2"]);
  expect(payload._recipe.references).toEqual([
    { id: "reference-preserved" },
    { source_id: "source-primary", locator: "Seção adicional", note: "Segunda fonte", sort_order: 2 },
  ]);
});

test("edição sem mudança em referências omite a lista e preserva metadados", async ({ page }) => {
  const { recipe, options } = editableRecipe("unchanged-reference", "Referência original", "reference-token");
  options.editorial![recipe.id].references = [{
    id: "reference-1", source_id: "source-reference", locator: "  página 7  ",
    note: " nota original ", sort_order: 3,
  }];
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Localizador da referência 1")).toHaveValue("  página 7  ");
  await page.getByLabel("Título", { exact: true }).fill("Título alterado apenas");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  const payload = captures.savedPayloads[0] as { _recipe: Record<string, unknown> };
  expect(payload._recipe).not.toHaveProperty("references");
});

test("altera apenas localizador de referência existente sem normalizar observação", async ({ page }) => {
  const { recipe, options } = editableRecipe("partial-reference", "Referência parcial", "partial-token");
  options.editorial![recipe.id].references = [{
    id: "reference-1", source_id: "source-reference", locator: "local anterior",
    note: "  anotação preservada  ", sort_order: 1,
  }];
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Localizador da referência 1").fill("local atualizado");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  const payload = captures.savedPayloads[0] as { _recipe: { references: Record<string, unknown>[] } };
  expect(payload._recipe.references).toEqual([{
    id: "reference-1", locator: "local atualizado",
  }]);
});

test("v4 envia só o campo alterado e preserva nulos, texto bruto, slug legado e ordem", async ({ page }) => {
  const { recipe, options } = editableRecipe("raw-recipe", "  Título original  ", "raw-token");
  recipe.slug = "  Slug Legado Á /  ";
  recipe.description = "  descrição\n  ";
  recipe.image_url = null;
  recipe.tips = "";
  recipe.cuisine_id = "cuisine-preserved";
  recipe.language = "es";
  recipe.estimated_total_minutes = 75;
  recipe.time_note = "  tempo da fonte  ";
  options.ingredients![recipe.id][0].preparation_note = "  nota  ";
  options.ingredients![recipe.id][0].sort_order = 17;
  options.steps![recipe.id][0].step_number = 12;
  options.steps![recipe.id][0].instruction = "";
  options.editorial![recipe.id].references = [{
    id: "raw-reference", source_id: "source-reference", locator: null, note: "   ", sort_order: 7,
  }];
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Identificador de URL")).toHaveValue("  Slug Legado Á /  ");
  await expect(page.getByLabel("Descrição")).toHaveValue("  descrição\n  ");
  await expect(page.getByLabel("Instrução da etapa 1")).toHaveValue("");
  await page.getByLabel("Título", { exact: true }).fill("  Título alterado  ");
  await expect(page.getByText(/recuperação fica apenas na memória desta aba/)).toBeVisible();
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  expect(captures.savedPayloads[0]).toEqual({
    _recipe_id: recipe.id, _expected_token: "raw-token",
    _recipe: { title: "  Título alterado  " }, _ingredients: null, _steps: null,
  });
});

test("v4 envia conjuntos completos por ID com alterações pontuais e ordem explícita só para novos", async ({ page }) => {
  const { recipe, options } = editableRecipe("patch-recipe", "Receita patch", "patch-token");
  recipe.description = null;
  recipe.tips = "  dicas antigas  ";
  const firstIngredient = options.ingredients![recipe.id][0];
  firstIngredient.sort_order = 3;
  firstIngredient.preparation_note = null;
  firstIngredient.original_description = "  descrição original  ";
  options.ingredients![recipe.id].push({
    id: "ingredient-second", ingredient_id: "second-canonical", quantity: null, unit_id: `${recipe.id}-unit`,
    original_description: "", preparation_note: "  manter  ", optional: true, scaling_rule: "fixed", sort_order: 9,
  });
  options.ingredientNames!.push({ id: "second-canonical", canonical_name: "Outro ingrediente" });
  options.steps![recipe.id][0].step_number = 4;
  options.steps![recipe.id][0].duration = 9;
  options.steps![recipe.id][0].image_url = "  imagem da etapa  ";
  options.steps![recipe.id].push({
    id: "step-second", instruction: "", duration: null, image_url: null, step_number: 20,
  });
  options.editorial![recipe.id].references = [
    { id: "reference-first", source_id: "source-reference", locator: null, note: "  preservar  ", sort_order: 2 },
    { id: "reference-second", source_id: "source-primary", locator: "", note: null, sort_order: 8 },
  ];
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Descrição").fill("temporária");
  await page.getByLabel("Descrição").fill("");
  await page.getByLabel("Dicas").fill("  dicas novas\n ");
  await page.getByLabel("Quantidade do ingrediente 1").fill("1,234");
  await page.getByLabel("Observação do ingrediente 1").fill("temporária");
  await page.getByLabel("Observação do ingrediente 1").fill("");
  await page.getByLabel("Instrução da etapa 1").fill("  instrução nova\n ");
  await page.getByLabel("Localizador da referência 1").fill("temporário");
  await page.getByLabel("Localizador da referência 1").fill("");
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 3").fill("Novo ingrediente");
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await page.getByLabel("Instrução da etapa 3").fill(" Nova etapa ");
  await page.getByRole("button", { name: "Adicionar referência" }).click();
  await page.getByLabel("Localizador da referência 3").fill("  novo local  ");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  expect(captures.savedPayloads[0]).toEqual({
    _recipe_id: recipe.id, _expected_token: "patch-token",
    _recipe: {
      description: "", tips: "  dicas novas\n ",
      references: [
        { id: "reference-first", locator: "" }, { id: "reference-second" },
        { source_id: "source-primary", locator: "  novo local  ", note: "", sort_order: 9 },
      ],
    },
    _ingredients: [
      { id: `${recipe.id}-ingredient`, quantity: 1.234, note: "" },
      { id: "ingredient-second" },
      { name: "Novo ingrediente", quantity: null, unit: "un", note: "", sort_order: 10 },
    ],
    _steps: [
      { id: `${recipe.id}-step`, instruction: "  instrução nova\n " }, { id: "step-second" },
      { instruction: " Nova etapa ", step_number: 21 },
    ],
  });
});

test("v4 cria receita com slug gerado, campos completos e ordem de novos filhos", async ({ page }) => {
  const captures = await mockAdminSession(page);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Sopa de Abóbora");
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 1").fill("Abóbora");
  await page.getByLabel("Quantidade do ingrediente 1").fill("2,125");
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await page.getByLabel("Instrução da etapa 1").fill("  Preparar.  ");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva como rascunho.")).toBeVisible();
  expect(captures.savedPayloads[0]).toEqual({
    _recipe_id: null, _expected_token: null,
    _recipe: {
      slug: "sopa-de-abobora", title: "Sopa de Abóbora", description: null, image_url: null,
      preparation_time: 0, cooking_time: 0, original_servings: 4, difficulty: "Fácil",
      tips: null, source_id: null, category_ids: [], references: [],
    },
    _ingredients: [{ name: "Abóbora", quantity: 2.125, unit: "un", note: "", sort_order: 1 }],
    _steps: [{ instruction: "  Preparar.  ", step_number: 1 }],
  });
});

test("slug inválido é corrigível antes de qualquer criação", async ({ page }) => {
  const captures = await mockAdminSession(page);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Título", { exact: true }).fill("🍲");
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 1").fill("Ingrediente");
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await page.getByLabel("Instrução da etapa 1").fill("Preparar.");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert")).toContainText("gere uma URL válida");
  expect(captures.savedPayloads).toHaveLength(0);
  await page.getByLabel("Identificador de URL").fill("receita");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva como rascunho.")).toBeVisible();
  expect(captures.savedPayloads).toHaveLength(1);
});

test("rejeição transacional 23505 permite corrigir e salvar só por ação manual", async ({ page }) => {
  await mockAdminSession(page);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    if (submissions === 1) return route.fulfill({
      status: 409, headers, json: { code: "23505", message: "duplicate key", details: "Key (slug) already exists", hint: null },
    });
    return route.fulfill({ status: 200, headers, json: [{ id: "10000000-0000-4000-8000-000000000001", slug: "outra-url", edit_token: "20000000-0000-4000-8000-000000000001" }] });
  });
  await page.goto("/receitas/admin");
  await fillNewRecipe(page, "Rascunho preservado");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert")).toContainText("Já existe um registro com estes dados");
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Rascunho preservado");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  expect(submissions).toBe(1);
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Rascunho preservado");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  await page.getByLabel("Identificador de URL").fill("outra-url");
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva como rascunho.")).toBeVisible();
  expect(submissions).toBe(2);
});

test("falha local ao preparar o payload não envia nem bloqueia correção", async ({ page }) => {
  const { recipe, options } = editableRecipe("full-order", "Receita com ordem máxima", "order-token");
  options.ingredients![recipe.id][0].sort_order = 2147483647;
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Título preservado");
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 2").fill("Outro");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert")).toContainText("Não há posição disponível");
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Título preservado");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  expect(captures.savedPayloads).toHaveLength(0);
  await page.getByRole("button", { name: "Remover ingrediente 2" }).click();
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  expect(captures.savedPayloads).toHaveLength(1);
});

test("deadlock transacional informa cancelamento, preserva edição e exige verificar versão", async ({ page }) => {
  const { recipe, options } = editableRecipe("deadlock-recipe", "Receita para editar", "deadlock-token");
  await mockAdminSession(page, [recipe], options);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    if (submissions === 1) return route.fulfill({
      status: 500, headers, json: { code: "40P01", message: "deadlock detected", details: null, hint: null },
    });
    return route.fulfill({ status: 200, headers, json: [{ id: recipe.id, slug: recipe.slug, edit_token: "20000000-0000-4000-8000-000000000001" }] });
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Descrição").fill("Trabalho que deve permanecer");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Outra operação estava usando" })).toBeVisible();
  await expect(page.getByLabel("Descrição")).toHaveValue("Trabalho que deve permanecer");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "Verificar versão novamente" }).click();
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  await expect(page.getByRole("alert").filter({ hasText: "Outra operação estava usando" })).not.toBeVisible();
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  expect(submissions).toBe(2);
});

test("deadlock na criação libera apenas novo envio manual", async ({ page }) => {
  await mockAdminSession(page);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    if (submissions === 1) return route.fulfill({
      status: 500, headers, json: { code: "40P01", message: "deadlock detected", details: null, hint: null },
    });
    return route.fulfill({ status: 200, headers, json: [{ id: "10000000-0000-4000-8000-000000000001", slug: "criada", edit_token: "20000000-0000-4000-8000-000000000001" }] });
  });
  await page.goto("/receitas/admin");
  await fillNewRecipe(page, "Criação após deadlock");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Outra operação estava usando" })).toBeVisible();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Criação após deadlock");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva como rascunho.")).toBeVisible();
  expect(submissions).toBe(2);
});

test("conflito transacional de criação preserva rascunho e não envia novamente", async ({ page }) => {
  await mockAdminSession(page);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    return route.fulfill({ status: 500, headers, json: { code: "40001", message: "serialization failure", details: null, hint: null } });
  });
  await page.goto("/receitas/admin");
  await fillNewRecipe(page, "Criação em conflito");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert")).toContainText("cancelado por um conflito");
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Criação em conflito");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeEnabled();
  expect(submissions).toBe(1);
});

for (const scenario of ["network", "gateway", "mismatched-sql-status", "malformed-success", "invalid-id", "invalid-token"] as const) {
  test(`criação com resposta ${scenario} permanece incerta e não reenvia`, async ({ page }) => {
    await mockAdminSession(page);
    let submissions = 0;
    await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      submissions += 1;
      if (scenario === "network") return route.abort("failed");
      if (scenario === "gateway") return route.fulfill({ status: 502, headers, body: "Bad Gateway" });
      if (scenario === "mismatched-sql-status") return route.fulfill({
        status: 500, headers, json: { code: "23505", message: "untrusted response" },
      });
      if (scenario === "invalid-id") return route.fulfill({
        status: 200, headers, json: [{ id: "invalid-id", slug: "criada", edit_token: "20000000-0000-4000-8000-000000000001" }],
      });
      if (scenario === "invalid-token") return route.fulfill({
        status: 200, headers, json: [{ id: "10000000-0000-4000-8000-000000000001", slug: "criada", edit_token: "invalid-token" }],
      });
      return route.fulfill({ status: 200, headers, json: [] });
    });
    await page.goto("/receitas/admin");
    await fillNewRecipe(page, "Criação incerta");
    await page.getByRole("button", { name: "Salvar como rascunho" }).click();
    await expect(page.getByText(/O resultado do salvamento é incerto/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
    await page.getByLabel("Título", { exact: true }).fill("Trabalho após falha");
    await switchRecipeAdmin(page, null);
    await expect(page).toHaveURL(/\/login/);
    await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000002");
    await expect(page.getByRole("button", { name: "Recuperar rascunho" })).not.toBeVisible();
    await expect(page.getByText("Trabalho após falha")).not.toBeVisible();
    await switchRecipeAdmin(page, null);
    await expect(page).toHaveURL(/\/login/);
    await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
    await page.getByRole("button", { name: "Recuperar rascunho" }).click();
    await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Trabalho após falha");
    await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
    expect(submissions).toBe(1);
  });
}

test("rejeição tardia após troca de conta não altera outro owner nem libera automaticamente", async ({ page }) => {
  await mockAdminSession(page);
  await trackAdminRestResponses(page);
  let submissions = 0;
  let release!: () => void;
  let notify!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { notify = resolve; });
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    notify();
    await gate;
    return route.fulfill({ status: 409, headers, json: { code: "23505", message: "duplicate key", details: null, hint: null } });
  });
  await page.goto("/receitas/admin");
  await fillNewRecipe(page, "Criação privada de A");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await started;
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000002");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  const settled = await observeRestSettlement(page, "/rest/v1/rpc/save_recipe_draft_v4", "POST", 409);
  release();
  await settled();
  await expect(page.getByText("Criação privada de A")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).not.toBeVisible();
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Criação privada de A");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
});

test("resposta tardia não sobrescreve edições feitas após recuperação durante operação incerta", async ({ page }) => {
  await mockAdminSession(page);
  await trackAdminRestResponses(page);
  let submissions = 0;
  let release!: () => void;
  let notify!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { notify = resolve; });
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    notify();
    await gate;
    return route.fulfill({ status: 500, headers, json: { code: "40P01", message: "deadlock detected", details: null, hint: null } });
  });
  await page.goto("/receitas/admin");
  await fillNewRecipe(page, "Original de A");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await started;
  await switchRecipeAdmin(page, null);
  await expect(page).toHaveURL(/\/login/);
  await switchRecipeAdmin(page, "00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Edição posterior de A");
  const settled = await observeRestSettlement(page, "/rest/v1/rpc/save_recipe_draft_v4", "POST", 500);
  release();
  await settled();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Edição posterior de A");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
});

test("falha de transporte na edição também permanece incerta sem reenvio automático", async ({ page }) => {
  const { recipe, options } = editableRecipe("uncertain-edit", "Receita existente", "uncertain-edit-token");
  await mockAdminSession(page, [recipe], options);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: {
      "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS",
    } });
    submissions += 1;
    return route.abort("failed");
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Descrição").fill("Alteração preservada");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText(/O resultado do salvamento é incerto/)).toBeVisible();
  await expect(page.getByLabel("Descrição")).toHaveValue("Alteração preservada");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
});

test("resposta de edição com ID diferente permanece incerta", async ({ page }) => {
  const { recipe, options } = editableRecipe("mismatched-edit", "Receita existente", "mismatched-token");
  await mockAdminSession(page, [recipe], options);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    return route.fulfill({ status: 200, headers, json: [{
      id: "10000000-0000-4000-8000-000000000001", slug: "outra",
      edit_token: "20000000-0000-4000-8000-000000000001",
    }] });
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Descrição").fill("Trabalho que não deve sumir");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText(/O resultado do salvamento é incerto/)).toBeVisible();
  await expect(page.getByLabel("Descrição")).toHaveValue("Trabalho que não deve sumir");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
});

test("quantidade rejeita precisão excedente sem perder valor ou enviar RPC", async ({ page }) => {
  const { recipe, options } = editableRecipe("decimal-recipe", "Receita decimal", "decimal-token");
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  const quantity = page.getByLabel("Quantidade do ingrediente 1");
  for (const invalid of ["1,2345", "100000000000", "0,0001", "abc"]) {
    await quantity.fill(invalid);
    await page.getByRole("button", { name: "Salvar como rascunho" }).click();
    await expect(page.getByRole("alert")).toContainText("até 11 dígitos inteiros e 3 casas decimais");
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    await expect(quantity).toHaveValue(invalid);
    expect(captures.savedPayloads).toHaveLength(0);
  }
  await quantity.fill("0,001");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  expect(captures.savedPayloads[0]._ingredients).toEqual([{ id: `${recipe.id}-ingredient`, quantity: 0.001 }]);
});

test("ao reabrir após salvar, usa dados e IDs persistidos, não os filhos locais sem ID", async ({ page }) => {
  const { recipe, options } = editableRecipe("reopen-recipe", "Título antes", "reopen-token");
  options.afterSave = (_payload, id) => {
    if (id !== recipe.id) return;
    recipe.title = "Título persistido";
    options.ingredients![id].push({
      id: "server-child-id", ingredient_id: "server-canonical-id", quantity: null, unit_id: `${id}-unit`,
      original_description: null, preparation_note: "", optional: false, scaling_rule: "to_taste", sort_order: 2,
    });
    options.ingredientNames!.push({ id: "server-canonical-id", canonical_name: "Nome persistido" });
    options.afterSave = undefined;
  };
  const captures = await mockAdminSession(page, [recipe], options);
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByRole("button", { name: "Adicionar ingrediente" }).click();
  await page.getByLabel("Nome do ingrediente 2").fill("Nome local");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Receita salva; o estado editorial foi preservado.")).toBeVisible();
  await expect(page.getByText("Título persistido")).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Nome do ingrediente 2")).toHaveValue("Nome persistido");
  await page.getByLabel("Observação do ingrediente 2").fill("nota posterior");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect.poll(() => captures.savedPayloads.length).toBe(2);
  expect(captures.savedPayloads[1]).toEqual({
    _recipe_id: recipe.id, _expected_token: "20000000-0000-4000-8000-000000000001", _recipe: {},
    _ingredients: [{ id: `${recipe.id}-ingredient` }, { id: "server-child-id", note: "nota posterior" }],
    _steps: null,
  });
});

test("conflito CAS v4 mantém trabalho e impede novo envio", async ({ page }) => {
  const { recipe, options } = editableRecipe("v4-conflict", "Receita original", "stale-v4-token");
  await mockAdminSession(page, [recipe], options);
  let submissions = 0;
  await page.route("**/rest/v1/rpc/save_recipe_draft_v4", route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    submissions += 1;
    return route.fulfill({ status: 409, headers, json: { code: "40001", message: "Conflito." } });
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Descrição").fill("  Trabalho preservado  ");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "A receita pode ter mudado" })).toBeVisible();
  await expect(page.getByLabel("Descrição")).toHaveValue("  Trabalho preservado  ");
  await expect(page.getByRole("button", { name: "Salvar como rascunho" })).toBeDisabled();
  expect(submissions).toBe(1);
});

test("recusa snapshot editorial com token diferente do token base", async ({ page }) => {
  const recipe: AdminRecipeFixture = {
    id: "mixed-snapshot-recipe", edit_token: "base-token", title: "Receita em atualização",
    slug: "receita-em-atualizacao", description: null, image_url: null, preparation_time: 0,
    cooking_time: 5, original_servings: 2, difficulty: "Fácil", status: "draft",
    verification_status: "pending", tips: null,
  };
  await mockAdminSession(page, [recipe], {
    editorial: {
      [recipe.id]: { edit_token: "newer-token", source_id: null, category_ids: [], references: [] },
    },
  });
  await page.goto("/receitas/admin");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByText(/Os dados da receita mudaram durante a leitura/)).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByText("Receita em atualização")).toBeVisible();
});

test("publicação, arquivamento e falhas dão feedback explícito", async ({ page }) => {
  const recipes: AdminRecipeFixture[] = [
    {
      id: "draft-to-publish", edit_token: "draft-token", title: "Rascunho pronto", slug: "rascunho-pronto",
      description: null, image_url: null, preparation_time: 0, cooking_time: 0, original_servings: 2,
      difficulty: "Fácil", status: "draft", verification_status: "pending", tips: null,
    },
    {
      id: "published-to-archive", edit_token: "published-token", title: "Receita publicada", slug: "receita-publicada",
      description: null, image_url: null, preparation_time: 0, cooking_time: 0, original_servings: 2,
      difficulty: "Fácil", status: "published", verification_status: "verified", tips: null,
    },
    {
      id: "failed-review", edit_token: "failed-token", title: "Receita com falha", slug: "receita-com-falha",
      description: null, image_url: null, preparation_time: 0, cooking_time: 0, original_servings: 2,
      difficulty: "Fácil", status: "draft", verification_status: "pending", tips: null,
    },
    {
      id: "stale-review", edit_token: "stale-token", title: "Revisão obsoleta", slug: "revisao-obsoleta",
      description: null, image_url: null, preparation_time: 0, cooking_time: 0, original_servings: 2,
      difficulty: "Fácil", status: "draft", verification_status: "pending", tips: null,
    },
  ];
  const captures = await mockAdminSession(page, recipes, {
    failingUpdateIds: ["failed-review"], staleUpdateIds: ["stale-review"],
  });
  await page.goto("/receitas/admin");

  await page.getByRole("button", { name: "Aprovar e publicar" }).first().click();
  await page.getByRole("checkbox", { name: /Confirmo que a revisão editorial/ }).check();
  await page.getByRole("button", { name: "Confirmar publicação" }).click();
  await expect(page.getByText("Receita aprovada e publicada.")).toBeVisible();

  await page.getByRole("listitem").filter({ hasText: "Receita publicada" })
    .getByRole("button", { name: "Arquivar" }).click();
  await page.getByRole("button", { name: "Confirmar arquivamento" }).click();
  await expect(page.getByText("Receita arquivada.")).toBeVisible();

  await page.getByRole("listitem").filter({ hasText: "Receita com falha" })
    .getByRole("button", { name: "Aprovar e publicar" }).click();
  await page.getByRole("checkbox", { name: /Confirmo que a revisão editorial/ }).check();
  await page.getByRole("button", { name: "Confirmar publicação" }).click();
  await expect(page.getByRole("alert")).toContainText("Falha de teste ao salvar revisão.");

  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("listitem").filter({ hasText: "Revisão obsoleta" })
    .getByRole("button", { name: "Aprovar e publicar" }).click();
  await page.getByRole("checkbox", { name: /Confirmo que a revisão editorial/ }).check();
  await page.getByRole("button", { name: "Confirmar publicação" }).click();
  await expect(page.getByText("A receita mudou desde que a revisão foi aberta. A lista foi atualizada; revise novamente.")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(captures.reviewTokens).toContain("stale-token");
});
