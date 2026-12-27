import { expect, test } from "./fixtures";

for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
  test(`Modo Mercado a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const name = page.getByPlaceholder("Adicionar item...");
    await name.fill("Banana");
    await page.getByRole("button", { name: "Adicionar à lista" }).click();
    await name.fill("Arroz");
    await page.getByRole("button", { name: "Adicionar à lista" }).click();
    await page.getByRole("checkbox", { name: "Por setor" }).check();
    await expect(page.locator("summary").filter({ hasText: "Hortifruti" })).toBeVisible();
    await page.getByRole("checkbox", { name: "Por setor" }).uncheck();
    await page.getByRole("button", { name: /Ir para o mercado/i }).click();
    const price = page.getByRole("textbox", { name: "Preço unitário de Arroz" });
    await price.fill("4,95");
    await price.press("Enter");
    await expect(page.getByRole("textbox", { name: "Preço unitário de Banana" })).toBeFocused();
    await page.getByRole("button", { name: "Aumentar quantidade" }).first().click();
    await page.getByRole("button", { name: "Marcar como comprado", exact: true }).first().click();
    await expect(page.getByRole("complementary", { name: "Finalização da compra" })).toContainText("9,90");
    await page.getByRole("button", { name: "Comprados", exact: true }).click();
    await expect(page.getByText("Banana", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Todos", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `artifacts/mercado-${width}-claro.png` });
    await page.getByRole("button", { name: "Modo escuro" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: `artifacts/mercado-${width}-escuro.png` });
    await page.getByRole("button", { name: /Finalizar/ }).click();
    await expect(page.getByRole("dialog")).toContainText("9,90");
    await page.getByRole("button", { name: "Continuar compra" }).click();
    await page.getByRole("button", { name: /Finalizar/ }).click();
    await page.getByRole("button", { name: "Confirmar compra" }).click();
    await expect(page.getByText("Banana", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Banana", { exact: true })).toBeVisible();
    const history = await page.evaluate(() => JSON.parse(localStorage.getItem("lista-inteligente-history") ?? "[]"));
    expect(history).toHaveLength(1);
    expect(history[0].total).toBe(9.9);
    expect(history[0].items.map((item: { name: string }) => item.name)).toEqual(["Arroz"]);
  });
}
