import { expect, test } from "./fixtures";

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`redesign navigation and layout at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/inicio");
    await expect(page.getByRole("heading", { name: "Início" })).toBeVisible();
    const nav = page.getByRole("navigation");
    await expect(nav.getByRole("link")).toHaveCount(5);
    await expect(nav.getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: `artifacts/redesign-inicio-${viewport.width}.png` });
    await nav.getByRole("link", { name: "Compras" }).click();
    await expect(page.getByRole("heading", { name: "Minha lista", exact: true })).toBeVisible();
    await page.screenshot({ path: `artifacts/redesign-compras-${viewport.width}.png` });
  });
}
