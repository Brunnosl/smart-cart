import { test, expect } from "@playwright/test";

for (const size of [{ name: "iPhone", width: 390, height: 844 }, { name: "Android", width: 412, height: 915 }]) {
  test(`${size.name}: add, price, buy and review history`, async ({ page }) => {
    await page.setViewportSize(size);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Minha lista", exact: true })).toBeVisible();
    await page.getByPlaceholder("Adicionar item...").fill("Arroz");
    await page.getByRole("button", { name: "Adicionar à lista" }).click();
    await page.getByPlaceholder("Adicionar item...").fill("Leite");
    await page.getByRole("button", { name: "Adicionar à lista" }).click();
    await page.getByRole("button", { name: /Ir para o mercado/ }).click();
    const prices = page.getByPlaceholder("R$", { exact: true });
    await prices.nth(1).pressSequentially("5,49");
    await expect(page.locator(".total-card")).toContainText("5,49");
    await page.getByRole("button", { name: "Marcar como comprado", exact: true }).first().click();
    await page.getByRole("button", { name: /Finalizar/ }).click();
    await expect(page.getByText("Arroz", { exact: true })).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Histórico" }).click();
    await expect(page.getByText(/Leite/).first()).toBeVisible();
    await expect(page.getByText("R$ 5,49").first()).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Minha lista" }).click();
    await page.reload();
    await expect(page.getByText("Arroz", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("phone preview switches devices and keeps the app interactive", async ({ page }) => {
  test.skip(!!process.env.MOBILE_TEST_URL || process.env.PRODUCTION_TEST === '1' || process.env.MOBILE_BUNDLE_TEST === '1', "A moldura é verificada no servidor de desenvolvimento.");
  await page.setViewportSize({ width: 1366, height: 960 });
  await page.goto("/mobile-preview.html");
  const app = page.frameLocator("#app");
  await expect(app.getByRole("heading", { name: "Minha lista", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Android", exact: true }).click();
  await expect(page.locator("body")).toHaveClass(/android/);
  await app.getByPlaceholder("Adicionar item...").fill("Café");
  await app.getByRole("button", { name: "Adicionar à lista" }).click();
  await expect(app.getByText("Café", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Alternar tema" }).click();
  await expect(page.locator("body")).toHaveClass(/dark/);
});

test("shopping works when external services are unavailable", async ({ page }) => {
  await page.route("**/*", route => {
    const host = new URL(route.request().url()).hostname;
    return host === "127.0.0.1" || host === "localhost" ? route.continue() : route.abort();
  });
  await page.goto("/");
  await page.getByPlaceholder("Adicionar item...").fill("Compra offline");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await page.reload();
  await expect(page.getByText("Compra offline", { exact: true })).toBeVisible();
});

test("compact touch screen keeps controls on screen and does not open the keyboard on launch", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, locale: "pt-BR" });
  try {
    const page = await context.newPage();
    await page.goto(baseURL!);
    await expect(page.getByRole("heading", { name: "Minha lista", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("INPUT");
    await page.getByRole("button", { name: "Definir orçamento" }).tap();
    await page.getByPlaceholder("R$ 0,00").fill("100");
    await page.getByRole("button", { name: "OK", exact: true }).tap();
    await page.getByPlaceholder("Adicionar item...").fill("Produto");
    await page.getByRole("button", { name: "Adicionar à lista" }).tap();
    await page.getByRole("button", { name: /Ir para o mercado/ }).tap();
    await page.getByPlaceholder("R$", { exact: true }).nth(1).fill("1,50");
    await page.getByRole("button", { name: "Aumentar quantidade" }).tap();
    await expect(page.locator(".total-card")).toContainText("3,00");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await context.close(); }
});

test("desktop: settings, login and an unknown URL remain usable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/configuracoes");
  await page.locator('a[href="/login"]').first().click();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await page.goto("/pagina-inexistente");
  await expect(page.getByRole("heading", { name: "404", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("malformed stored history and markets do not crash the application", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lista-inteligente-history', '{"unexpected":true}');
    localStorage.setItem('lista-inteligente-markets', 'null');
    localStorage.setItem('lista-inteligente-frequency', 'null');
    localStorage.setItem('lista-inteligente-price-history', '{"arroz":null}');
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/historico");
  await expect(page.getByRole("heading", { name: "Histórico", exact: true })).toBeVisible();
  await page.goto("/");
  await page.getByPlaceholder("Adicionar item...").fill("Arroz");
  await page.getByRole("button", { name: "Adicionar à lista" }).click();
  await page.getByRole("button", { name: /Ir para o mercado/ }).click();
  await expect(page.getByText("Arroz", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("production PWA reloads the shopping list without a network connection", async ({ page, context }) => {
  test.skip(process.env.PRODUCTION_TEST !== '1', 'Requires a production preview with service worker.');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.getByPlaceholder('Adicionar item...').fill('Lista offline real');
  await page.getByRole('button', { name: 'Adicionar à lista' }).click();
  await expect.poll(() => page.evaluate(async () => {
    const cache = await caches.open('lista-inteligente-v4');
    return (await cache.keys()).filter(r => r.url.endsWith('.js')).length;
  })).toBeGreaterThan(0);
  await page.goto('/login');
  await expect(page.locator('input[type="email"]')).toBeVisible();
  expect(await page.evaluate(async () => (await (await caches.open('lista-inteligente-v4')).keys()).some(r => new URL(r.url).pathname === '/login'))).toBe(false);
  await page.goto('/');
  await expect(page.getByText('Lista offline real', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Lista offline real', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Adicionar item...').fill('Outro item offline');
  await page.getByRole('button', { name: 'Adicionar à lista' }).click();
  await expect(page.getByText('Outro item offline', { exact: true })).toBeVisible();
});
