import { expect, test, type Page } from "@playwright/test";

// Replace only the external boundary. The root, AuthProvider, router, sync
// engine, storage and pages remain the real application.
const supabaseMock = `
const listeners = new Set();
let session = sessionStorage.getItem("__testSession") === null
  ? (window.__authInitial.id ? makeSession(window.__authInitial.id, window.__authInitial.seconds) : null)
  : JSON.parse(sessionStorage.getItem("__testSession"));
const held = new Set(window.__authInitial.hold || []);
const pending = [];
const calls = [];
const requests = [];
let userFailure = null;
function makeSession(id, seconds = 3600) {
  return { access_token: "local-test-" + id, expires_at: Math.floor(Date.now() / 1000) + seconds,
    user: { id, email: id + "@example.test", app_metadata: {}, user_metadata: {} } };
}
window.__authMock = {
  setUser(id, seconds = 3600) {
    session = id ? makeSession(id, seconds) : null;
    sessionStorage.setItem("__testSession", JSON.stringify(session));
    for (const listener of listeners) listener(id ? "SIGNED_IN" : "SIGNED_OUT", session);
  },
  hold(id) { held.add(id); },
  release(id) {
    held.delete(id);
    for (const entry of pending.filter(entry => entry.id === id)) entry.resolve();
  },
  pending(id) { return pending.filter(entry => entry.id === id && !entry.done).length; },
  recovery(id) {
    session = makeSession(id);
    for (const listener of listeners) listener("PASSWORD_RECOVERY", session);
  },
  refresh() {
    for (const listener of listeners) listener("TOKEN_REFRESHED", session);
  },
  failUser(status, code) {
    userFailure = { status, code };
    for (const listener of listeners) listener("TOKEN_REFRESHED", session);
  },
  calls, requests
};
function query(table) {
  let writing = false;
  const chain = {
    select() { return chain; }, eq() { return chain; }, order() { return chain; },
    insert() { writing = true; return chain; }, update() { writing = true; return chain; },
    upsert() { writing = true; return chain; },
    maybeSingle() { return Promise.resolve({ data: writing ? { updated_at: "2026-01-01T00:00:00Z" } : null, error: null }); }
  };
  return chain;
}
export const supabase = {
  auth: {
    onAuthStateChange(callback) {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe() { listeners.delete(callback); } } } };
    },
    getSession() { return Promise.resolve({ data: { session }, error: null }); },
    getUser(token) {
      const id = token.replace(/^local-test-/, "");
      calls.push(id);
      if (userFailure) return Promise.resolve({ data: { user: null }, error: userFailure });
      const response = () => ({ data: { user: { id, email: id + "@example.test", app_metadata: {}, user_metadata: {} } }, error: null });
      if (!held.has(id)) return Promise.resolve(response());
      return new Promise(resolve => {
        const entry = { id, done: false, resolve() { entry.done = true; resolve(response()); } };
        pending.push(entry);
      });
    },
    signInWithPassword(input) {
      requests.push({ operation: "signin", ...input });
      if (input.password !== "valid-password") return Promise.resolve({ error: new Error("invalid credentials") });
      window.__authMock.setUser("alice");
      return Promise.resolve({ error: null });
    },
    signUp(input) {
      requests.push({ operation: "signup", ...input });
      return Promise.resolve({ data: { session: null, user: null }, error: null });
    },
    resetPasswordForEmail(email, options) {
      requests.push({ operation: "recovery", email, redirectTo: options.redirectTo });
      return Promise.resolve({ error: null });
    },
    updateUser(input) {
      requests.push({ operation: "update", ...input });
      return Promise.resolve({ data: { user: session?.user }, error: null });
    },
    signOut() { window.__authMock.setUser(null); return Promise.resolve({ error: null }); }
  },
  from: query
};
`;

type AuthWindow = Window & {
  __authMock: {
    setUser(id: string | null, seconds?: number): void;
    hold(id: string): void;
    release(id: string): void;
    pending(id: string): number;
    recovery(id: string): void;
    refresh(): void;
    failUser(status: number, code: string): void;
    calls: string[];
    requests: Array<Record<string, unknown>>;
  };
  __leaks: string[];
};

async function setup(page: Page, initial: { id?: string; seconds?: number; hold?: string[] } = {}) {
  const blocked: string[] = [];
  await page.addInitScript(value => {
    (window as unknown as { __authInitial: unknown }).__authInitial = value;
    if (!sessionStorage.getItem("__testSeeded")) {
      localStorage.setItem("lista-inteligente-items", JSON.stringify([
        { id: "private-canary", name: "SEGREDO DA CONTA ANTERIOR", price: 1, quantity: 1, checked: false },
      ]));
      localStorage.setItem("lista-inteligente-data-owner", "previous");
      sessionStorage.setItem("__testSeeded", "1");
    }
    const leaks: string[] = [];
    (window as unknown as AuthWindow).__leaks = leaks;
    const inspect = () => {
      if (document.body?.textContent?.includes("SEGREDO DA CONTA ANTERIOR")) leaks.push("private text");
      if (document.querySelector('input[placeholder="Adicionar item..."]')) leaks.push("private controls");
    };
    new MutationObserver(inspect).observe(document, { childList: true, subtree: true, characterData: true });
    document.addEventListener("DOMContentLoaded", inspect);
  }, initial);
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" && url.port === "5188") return route.continue();
    blocked.push(url.origin);
    return route.abort();
  });
  await page.route(/\/src\/integrations\/supabase\/client\.ts(?:\?.*)?$/, route =>
    route.fulfill({ contentType: "application/javascript", body: supabaseMock }));
  return blocked;
}

async function setUser(page: Page, id: string | null, seconds?: number) {
  await page.evaluate(({ id, seconds }) => (window as AuthWindow).__authMock.setUser(id, seconds), { id, seconds });
}

async function pending(page: Page, id: string) {
  await expect.poll(async () => {
    try { return await page.evaluate(value => (window as AuthWindow).__authMock?.pending(value) ?? 0, id); }
    catch (error) {
      if (String(error).includes("Execution context was destroyed")) return 0;
      throw error;
    }
  }).toBeGreaterThan(0);
}

for (const path of ["/", "/historico", "/configuracoes", "/planejador", "/receitas/admin"]) {
  test(`acesso anônimo direto ${path} não mostra dados nem controles privados`, async ({ page }) => {
    const blocked = await setup(page);
    const response = await page.goto(path);
    expect(await response!.text()).not.toContain("SEGREDO DA CONTA ANTERIOR");
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    expect(await page.evaluate(() => (window as AuthWindow).__leaks)).toEqual([]);
    expect(blocked).toEqual([]);
  });
}

test("aguarda verificação antes de montar conteúdo privado; sessão válida entra", async ({ page }) => {
  await setup(page, { id: "alice", hold: ["alice"] });
  await page.goto("/");
  await pending(page, "alice");
  await expect(page.getByRole("status")).toContainText("Verificando");
  await expect(page.getByPlaceholder("Adicionar item...")).toHaveCount(0);
  expect(await page.evaluate(() => (window as AuthWindow).__leaks)).toEqual([]);
  await page.evaluate(() => (window as AuthWindow).__authMock.release("alice"));
  await expect(page.getByPlaceholder("Adicionar item...")).toBeVisible();
  await expect(page.getByText("SEGREDO DA CONTA ANTERIOR")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("lista-inteligente-account-previous"))).toContain("SEGREDO DA CONTA ANTERIOR");
});

test("logout e troca de conta isolam a lista e preservam backup local", async ({ page }) => {
  await setup(page, { id: "alice" });
  await page.goto("/");
  await page.getByPlaceholder("Adicionar item...").fill("Item privado de Alice");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(page.getByText("Item privado de Alice", { exact: true })).toBeVisible();
  await setUser(page, "bob");
  await expect(page.getByPlaceholder("Adicionar item...")).toBeVisible();
  await expect(page.getByText("Item privado de Alice", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("lista-inteligente-account-alice"))).toContain("Item privado de Alice");
  await page.goto("/configuracoes");
  await page.getByRole("button", { name: /sair/i }).click();
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByText("Item privado de Alice")).toHaveCount(0);
});

test("validação atrasada de A não restaura sessão após troca para B", async ({ page }) => {
  await setup(page, { id: "alice", hold: ["alice"] });
  await page.goto("/configuracoes");
  await pending(page, "alice");
  await setUser(page, "bob");
  await expect(page.getByText("bob@example.test", { exact: true })).toBeVisible();
  await page.evaluate(() => (window as AuthWindow).__authMock.release("alice"));
  await expect(page.getByText("bob@example.test", { exact: true })).toBeVisible();
  await expect(page.getByText("alice@example.test", { exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lista-inteligente-data-owner"))).toBe("bob");
});

test("sessão expirada não libera rota privada", async ({ page }) => {
  await setup(page, { id: "alice", seconds: -10 });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByPlaceholder("Adicionar item...")).toHaveCount(0);
  expect(await page.evaluate(() => (window as AuthWindow).__leaks)).toEqual([]);
});

test("expiração de sessão ativa remove a tela privada enquanto a renovação é verificada", async ({ page }) => {
  await setup(page, { id: "alice", seconds: 3 });
  await page.goto("/");
  await expect(page.getByPlaceholder("Adicionar item...")).toBeVisible();
  await page.evaluate(() => (window as AuthWindow).__authMock.hold("alice"));
  await pending(page, "alice");
  await expect(page.getByPlaceholder("Adicionar item...")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Verificando");
  await page.evaluate(() => (window as AuthWindow).__authMock.release("alice"));
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
});

test("refresh válido da mesma conta preserva a árvore enquanto a verificação aguarda", async ({ page }) => {
  await setup(page, { id: "alice" });
  await page.goto("/");
  const input = page.getByPlaceholder("Adicionar item...");
  await expect(input).toBeVisible();
  await input.fill("Rascunho preservado");
  await page.evaluate(() => {
    const mock = (window as AuthWindow).__authMock;
    mock.hold("alice");
    mock.refresh();
  });
  await pending(page, "alice");
  await expect(input).toHaveValue("Rascunho preservado");
  await page.evaluate(() => (window as AuthWindow).__authMock.release("alice"));
  await expect(input).toHaveValue("Rascunho preservado");
});

for (const failure of [
  { code: "bad_jwt", login: true },
  { code: "validation_failed", login: false },
]) {
  test(`erro 400 ${failure.code} distingue sessão inválida de erro de verificação`, async ({ page }) => {
    await setup(page, { id: "alice" });
    await page.goto("/");
    await expect(page.getByPlaceholder("Adicionar item...")).toBeVisible();
    await page.evaluate(code => (window as AuthWindow).__authMock.failUser(400, code), failure.code);
    if (failure.login) await expect(page).toHaveURL(/\/login(?:\?|$)/);
    else await expect(page.getByRole("alert")).toContainText("Não foi possível verificar");
    await expect(page.getByPlaceholder("Adicionar item...")).toHaveCount(0);
  });
}

test("login falho permanece público e login válido só entra após validação", async ({ page }) => {
  await setup(page);
  await page.goto("/login");
  await page.locator("#auth-email").fill("alice@example.test");
  await page.locator("#auth-password").fill("wrong-password");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.evaluate(() => (window as AuthWindow).__authMock.hold("alice"));
  await page.locator("#auth-password").fill("valid-password");
  await page.locator('form button[type="submit"]').click();
  await pending(page, "alice");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await page.evaluate(() => (window as AuthWindow).__authMock.release("alice"));
  await expect(page.getByPlaceholder("Adicionar item...")).toBeVisible();
});

test("cadastro sem sessão solicita confirmação e usa callback local", async ({ page }) => {
  await setup(page);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /google/i })).toHaveCount(0);
  await expect(page.getByText("Lista Inteligente", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /criar uma/i }).click();
  await page.locator("#auth-name").fill("Alice");
  await page.locator("#auth-email").fill("alice@example.test");
  await page.locator("#auth-password").fill("valid-password");
  await page.locator("#auth-confirm-password").fill("different-password");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(page.locator("#auth-password")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(page.locator("#auth-password")).toHaveAttribute("type", "password");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  expect(await page.evaluate(() => (window as AuthWindow).__authMock.requests)).toEqual([]);
  await page.locator("#auth-confirm-password").fill("valid-password");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator("form").getByRole("status")).toBeVisible();
  expect(await page.evaluate(() => (window as AuthWindow).__authMock.requests)).toEqual([
    expect.objectContaining({ operation: "signup", email: "alice@example.test",
      options: expect.objectContaining({ emailRedirectTo: "http://127.0.0.1:5188/auth/confirm" }) }),
  ]);
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
});

test("confirmação distingue erro de callback e não confia em sessão anterior", async ({ page }) => {
  await setup(page, { id: "alice" });
  await page.goto("/auth/confirm#error=access_denied&error_code=otp_expired");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Confirmação concluída.", { exact: false })).toHaveCount(0);
});

test("confirmação só mostra sucesso após evento e verificação da sessão", async ({ page }) => {
  await setup(page);
  await page.goto("/auth/confirm#access_token=local-test-alice&type=signup");
  await expect(page.getByRole("heading", { name: "Confirmação de conta" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as AuthWindow).__authMock))).toBe(true);
  await expect(page.getByText("Confirmação concluída.", { exact: false })).toHaveCount(0);
  await page.evaluate(() => (window as AuthWindow).__authMock.setUser("alice"));
  await expect(page.getByText("Confirmação concluída.", { exact: false })).toBeVisible();
});

test("recuperação é pública, não enumera conta e usa callback local", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/recuperar-senha");
  await page.locator("#recovery-email").fill("alice@example.test");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator("form").getByRole("status")).toBeVisible();
  expect(await page.evaluate(() => (window as AuthWindow).__authMock.requests)).toEqual([
    { operation: "recovery", email: "alice@example.test", redirectTo: "http://127.0.0.1:5188/auth/reset" },
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("sessão comum não autoriza redefinição; evento recovery validado permite trocar senha", async ({ page }) => {
  await setup(page, { id: "alice" });
  await page.goto("/auth/reset");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator("#new-password")).toHaveCount(0);
  await page.evaluate(() => (window as AuthWindow).__authMock.recovery("alice"));
  await expect(page.locator("#new-password")).toBeVisible();
  await page.locator("#new-password").fill("new-password");
  await page.locator("#confirm-password").fill("different-password");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await page.evaluate(() => (window as AuthWindow).__authMock.requests)).toEqual([]);
  await page.locator("#confirm-password").fill("new-password");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("status")).toBeVisible();
  expect(await page.evaluate(() => (window as AuthWindow).__authMock.requests)).toEqual([
    { operation: "update", password: "new-password" },
  ]);
});
