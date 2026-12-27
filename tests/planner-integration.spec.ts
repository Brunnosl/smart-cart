import { expect, test, type Page } from "@playwright/test";

// This module replaces only the Supabase boundary; the real useAuth, route,
// recipe adapter, planner and storage modules still execute in the browser.
const supabaseMock = `
const listeners = new Set();
let session = sessionStorage.getItem("__plannerSession") === null
  ? { user: { id: "alice" }, access_token: "local-test-alice", expires_at: Math.floor(Date.now() / 1000) + 3600 }
  : JSON.parse(sessionStorage.getItem("__plannerSession"));
let title = "Receita A";
let held = null;
let pending = null;
const stats = { search: 0, detail: 0, searchAborted: 0, detailAborted: 0, released: 0 };
const recipe = () => ({
  id: title, slug: title, title, description: null, image_url: null,
  total_time: 20, original_servings: 2, difficulty: "Fácil",
  preparation_time: 10, cooking_time: 10, tips: null, source_attribution: null,
  cuisine: null, is_favorite: false, steps: [],
  ingredients: [{
    id: "ingredient-" + title, quantity: 2, unit_code: "un",
    original_description: "Ovo", preparation_note: null, optional: false,
    scaling_rule: "linear", ingredient: { id: "ovo", canonical_name: "Ovo", category: null },
    package_quantity: null, package_unit_code: null
  }]
});
function result(kind, value) {
  if (held !== kind) return Promise.resolve({ data: value, error: null });
  held = null;
  return new Promise(resolve => { pending = () => {
    stats.released++;
    resolve({ data: value, error: null });
    pending = null;
  }; });
}
window.__plannerMock = {
  setUser(id) {
    session = id ? { user: { id }, access_token: "local-test-" + id, expires_at: Math.floor(Date.now() / 1000) + 3600 } : null;
    sessionStorage.setItem("__plannerSession", JSON.stringify(session));
    for (const listener of listeners) listener(id ? "SIGNED_IN" : "SIGNED_OUT", session);
  },
  configure(nextTitle, hold) { title = nextTitle; held = hold; },
  release() { if (!pending) throw new Error("No held RPC"); pending(); },
  isPending() { return !!pending; },
  stats
};
function query() {
  let writing = false;
  const chain = {
    select() { return chain; }, eq() { return chain; },
    insert() { writing = true; return chain; }, update() { writing = true; return chain; },
    maybeSingle() { return Promise.resolve({ data: writing ? { updated_at: "2026-01-01" } : null, error: null }); }
  };
  return chain;
}
export const supabase = {
  auth: {
    onAuthStateChange(callback) {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe() { listeners.delete(callback); } } } };
    },
    getSession() { return Promise.resolve({ data: { session } }); },
    getUser(token) {
      const id = token?.replace(/^local-test-/, "");
      return Promise.resolve({ data: { user: id ? { id } : null }, error: null });
    },
    signOut() { window.__plannerMock.setUser(null); return Promise.resolve({ error: null }); }
  },
  from() { return query(); },
  rpc(name) {
    if (name === "search_recipes") {
      stats.search++;
      const request = result("search", [recipe()]);
      request.abortSignal = signal => {
        signal.addEventListener("abort", () => { stats.searchAborted++; }, { once: true });
        return request;
      };
      return request;
    }
    if (name === "get_recipe_detail") {
      stats.detail++;
      const request = result("detail", recipe());
      request.abortSignal = signal => {
        signal.addEventListener("abort", () => { stats.detailAborted++; }, { once: true });
        return request;
      };
      return request;
    }
    throw new Error("Unexpected RPC: " + name);
  }
};
`;

// Forward all real exports, wrapping only the factory to retain the exact
// workspace scope and exercise its public save methods after unmount.
const scopeProbe = `
export * from "/src/lib/smart-planner.ts?planner-real=1";
import { createPlannerSessionScope as createRealScope } from "/src/lib/smart-planner.ts?planner-real=1";
export function createPlannerSessionScope(ownerId) {
  const scope = createRealScope(ownerId);
  (window.__plannerScopes ||= []).push(scope);
  return scope;
}
`;

type MockWindow = Window & {
  __plannerMock: {
    setUser(id: string | null): void;
    configure(title: string, hold: "search" | "detail" | null): void;
    release(): void;
    isPending(): boolean;
    stats: { search: number; detail: number; searchAborted: number; detailAborted: number; released: number };
  };
  __plannerScopes: Array<{
    ownerId: string | null;
    isActive(): boolean;
    loadProfile(): unknown;
    loadRun(): unknown;
    saveProfile(profile: unknown): boolean;
    saveRun(run: unknown): boolean;
  }>;
  __previousPlannerScope: MockWindow["__plannerScopes"][number];
};

async function setup(page: Page) {
  const external: string[] = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" && url.port === "5187") return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  await page.route(/\/src\/integrations\/supabase\/client\.ts(?:\?.*)?$/, route =>
    route.fulfill({ contentType: "application/javascript", body: supabaseMock }));
  await page.route(/\/src\/lib\/smart-planner\.ts(?:\?.*)?$/, route => {
    if (new URL(route.request().url()).searchParams.has("planner-real")) return route.continue();
    return route.fulfill({ contentType: "application/javascript", body: scopeProbe });
  });
  await page.goto("/planejador");
  await expect(page.getByRole("heading", { name: "Perfil da residência" })).toBeVisible();
  return external;
}

async function setUser(page: Page, id: string | null) {
  await page.evaluate(value => (window as MockWindow).__plannerMock.setUser(value), id);
}

async function configure(page: Page, title: string, hold: "search" | "detail" | null = null) {
  await page.evaluate(({ title, hold }) => (window as MockWindow).__plannerMock.configure(title, hold), { title, hold });
}

async function toGenerate(page: Page, people: number) {
  await page.getByLabel("Personalizar quantidade").fill(String(people));
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "1 dia", exact: true }).click();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Ingredientes disponíveis" })).toBeVisible();
  await page.getByRole("button", { name: "Gerar meu cardápio" }).click();
  await expect.poll(() => page.evaluate(() => (window as MockWindow).__plannerMock.stats.search)).toBeGreaterThan(0);
}

async function plannerStorage(page: Page) {
  return page.evaluate(() => Object.fromEntries(
    Object.keys(localStorage).filter(key => key.startsWith("smart-cart-planner-"))
      .sort().map(key => [key, localStorage.getItem(key)])
  ));
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("isolates real planner UI and saved runs across A, logout and B; guests cannot access it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const external = await setup(page);
  await setUser(page, "alice");
  await configure(page, "Receita A");
  await toGenerate(page, 2);
  await expect(page.getByRole("heading", { name: "Seu cardápio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Receita A" })).toHaveCount(2);
  await page.getByLabel("Porções de Receita A").first().fill("4");
  await page.getByRole("button", { name: "Fixar", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Fixada" })).toBeVisible();
  await expectNoOverflow(page);
  const alice = await plannerStorage(page);
  expect(Object.keys(alice)).toEqual(["smart-cart-planner-last-run:alice", "smart-cart-planner-profile:alice"]);

  await setUser(page, null);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Perfil da residência" })).toHaveCount(0);
  await expect(page.getByText("Receita A")).toHaveCount(0);

  await setUser(page, "bob");
  await page.goto("/planejador");
  await expect(page.getByLabel("Personalizar quantidade")).toHaveValue("1");
  await configure(page, "Receita B");
  await toGenerate(page, 3);
  await expect(page.getByRole("heading", { name: "Receita B" })).toHaveCount(2);
  await expect(page.getByText("Receita A")).toHaveCount(0);
  await expectNoOverflow(page);

  await setUser(page, null);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Perfil da residência" })).toHaveCount(0);
  await expect(page.getByText("Receita B")).toHaveCount(0);

  await setUser(page, "alice");
  await page.goto("/planejador");
  await expect(page.getByRole("heading", { name: "Receita A" })).toHaveCount(2);
  await expect(page.getByLabel("Porções de Receita A").first()).toHaveValue("4");
  await expect(page.getByRole("button", { name: "Fixada" })).toBeVisible();
  const all = await plannerStorage(page);
  expect(all["smart-cart-planner-last-run:alice"]).toBe(alice["smart-cart-planner-last-run:alice"]);
  expect(all["smart-cart-planner-profile:alice"]).toBe(alice["smart-cart-planner-profile:alice"]);
  expect(JSON.parse(all["smart-cart-planner-profile:bob"]!).people).toBe(3);
  expect(all["smart-cart-planner-profile:guest"]).toBeUndefined();
  await setUser(page, "bob");
  await expect(page.getByRole("heading", { name: "Receita B" })).toHaveCount(2);
  await setUser(page, null);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Perfil da residência" })).toHaveCount(0);
  expect(external).toEqual([]);
});

for (const held of ["search", "detail"] as const) {
  test(`ignores late ${held} and rejects saves from A's disposed workspace`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const external = await setup(page);
    await setUser(page, "alice");
    await configure(page, "Receita antiga");
    await toGenerate(page, 2);
    await expect(page.getByRole("heading", { name: "Seu cardápio" })).toBeVisible();
    await page.getByRole("button", { name: "Voltar ao questionário" }).click();
    await configure(page, "Resposta tardia", held);
    await page.getByRole("button", { name: "Gerar meu cardápio" }).click();
    await expect.poll(() => page.evaluate(() => (window as MockWindow).__plannerMock.isPending())).toBe(true);
    await expect(page.getByRole("button", { name: "Montando cardápio…" })).toBeDisabled();
    const before = await plannerStorage(page);
    await page.evaluate(() => {
      const win = window as MockWindow;
      const active = win.__plannerScopes.find(scope => scope.ownerId === "alice" && scope.isActive());
      if (!active) throw new Error("Alice active workspace was not captured");
      win.__previousPlannerScope = active;
    });

    await setUser(page, "bob");
    await expect(page.getByRole("heading", { name: "Perfil da residência" })).toBeVisible();
    await expect(page.getByLabel("Personalizar quantidade")).toHaveValue("1");
    await page.getByLabel("Personalizar quantidade").fill("5");
    const attempt = await page.evaluate(() => {
      const old = (window as MockWindow).__previousPlannerScope;
      return {
        active: old.isActive(),
        readProfile: old.loadProfile(),
        readRun: old.loadRun(),
        profile: old.saveProfile({ people: 99 }),
        run: old.saveRun({ profile: { people: 99 }, meals: [] }),
      };
    });
    expect(attempt).toEqual({ active: false, readProfile: null, readRun: null, profile: false, run: false });
    await page.evaluate(() => (window as MockWindow).__plannerMock.release());
    await expect.poll(() => page.evaluate(() => (window as MockWindow).__plannerMock.stats.released)).toBe(1);
    // A task boundary lets the real Promise.allSettled/generate continuation finish.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
    await expect(page.getByLabel("Personalizar quantidade")).toHaveValue("5");
    await expect(page.getByText("Resposta tardia")).toHaveCount(0);
    expect(await plannerStorage(page)).toEqual(before);
    const stats = await page.evaluate(() => (window as MockWindow).__plannerMock.stats);
    expect(stats.searchAborted).toBe(2);
    expect(stats.detailAborted).toBe(held === "search" ? 1 : 2);
    if (held === "search") expect(stats.detail).toBe(1);
    else expect(stats.detail).toBe(2);
    await expectNoOverflow(page);

    await setUser(page, "alice");
    await expect(page.getByRole("heading", { name: "Receita antiga" })).toHaveCount(2);
    await expect(page.getByText("Resposta tardia")).toHaveCount(0);
    expect(external).toEqual([]);
  });
}
