import { test, expect } from "./fixtures";

for (const width of [320, 390, 412]) {
  test.describe(`touch screen ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });

    test("comma prices survive addition, editing, quantity, reload and checkout", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto("/");
      await expect(page.getByPlaceholder("Adicionar item...")).toBeVisible();
      await page.getByRole("button", { name: "Definir orçamento" }).tap();
      const budget = page.getByPlaceholder("R$ 0,00");
      await expect(budget).toHaveAttribute("inputmode", "decimal");
      await budget.pressSequentially("100,50");
      await page.getByRole("button", { name: "OK", exact: true }).tap();
      await page.getByPlaceholder("Adicionar item...").fill("Sem preço");
      await page.getByRole("button", { name: "Adicionar à lista" }).tap();
      await page.getByRole("button", { name: /Ir para o mercado/ }).tap();
      await page.getByPlaceholder("Adicionar item...").fill("Produto");
      const addPrice = page.getByPlaceholder("R$", { exact: true }).first();
      await expect(addPrice).toHaveAttribute("type", "text");
      await expect(addPrice).toHaveAttribute("inputmode", "decimal");
      await addPrice.pressSequentially("39,99");
      await page.getByRole("button", { name: "Adicionar à lista" }).tap();
      await expect(page.locator(".total-card")).toContainText("39,99");
      const price = page.getByPlaceholder("R$", { exact: true }).nth(1);
      await price.fill("");
      await price.pressSequentially("39,99");
      await page.getByRole("button", { name: "Aumentar quantidade" }).first().tap();
      await expect(page.locator(".total-card")).toContainText("79,98");
      await expect(price).toHaveValue("39,99");
      await page.reload();
      await expect(page.locator(".total-card")).toContainText("79,98");
      await page.getByRole("button", { name: "Editar item", exact: true }).first().tap();
      const editPrice = page.getByPlaceholder("R$", { exact: true });
      await expect(editPrice).toHaveValue("39,99");
      await editPrice.fill("19,95");
      await page.getByRole("button", { name: "Salvar", exact: true }).tap();
      await expect(page.locator(".total-card")).toContainText("39,90");
      await page.getByRole("button", { name: /Ir para o mercado/ }).tap();
      await page.getByRole("button", { name: "Marcar como comprado", exact: true }).first().tap();
      await page.getByRole("button", { name: /Finalizar/ }).tap();
      await page.getByRole("button", { name: "Confirmar compra" }).tap();
      await page.getByRole("navigation").getByRole("link", { name: "Economia" }).tap();
      await expect(page.getByText("R$ 39,90").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });

    test("long product names keep price and edit controls inside the viewport", async ({ page }) => {
      await page.goto("/");
      await page.getByPlaceholder("Adicionar item...").fill("Produto".repeat(18));
      await page.getByRole("button", { name: "Adicionar à lista" }).tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole("button", { name: "Editar item", exact: true }).tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole("button", { name: "Cancelar", exact: true }).tap();
      await page.getByRole("button", { name: /Ir para o mercado/ }).tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}
