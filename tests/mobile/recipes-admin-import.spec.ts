import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const catalogPath = fileURLToPath(new URL("../../data/imports/Smart_Cart_100_Receitas.json", import.meta.url));
const catalogBytes = readFileSync(catalogPath);
const catalog = JSON.parse(catalogBytes.toString("utf8")) as {
  schema_version: string;
  recipe_count: number;
  recipes: { external_id: string; slug: string; title: string; status: string; verification_status: string }[];
};
const fileName = "Smart_Cart_100_Receitas.json";
const hash = createHash("sha256").update(catalogBytes).digest("hex");
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};

type ReviewRow = {
  id: string;
  edit_token: string;
  title: string;
  slug: string;
  status: string;
  verification_status: string;
  description: null;
  image_url: null;
  preparation_time: null;
  cooking_time: null;
  original_servings: number;
  difficulty: string;
  tips: null;
};

function draft(id: string, title: string): ReviewRow {
  return {
    id, edit_token: `token-${id}`, title, slug: id, status: "draft", verification_status: "pending",
    description: null, image_url: null, preparation_time: null, cooking_time: null,
    original_servings: 2, difficulty: "Fácil", tips: null,
  };
}

async function mockAdmin(page: Page, initialRows: ReviewRow[] = []) {
  const rows = [...initialRows];
  const imports: Record<string, unknown>[] = [];
  const reviews: { id: string; token: string; action: "publish" | "archive" }[] = [];

  await page.addInitScript(() => {
    const id = "00000000-0000-4000-8000-000000000001";
    const session = JSON.stringify({
      access_token: `local-test-${id}`, refresh_token: `local-refresh-${id}`,
      token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id, aud: "authenticated", role: "authenticated", email: "admin@example.test",
        app_metadata: { role: "admin" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z",
      },
    });
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.endsWith("-auth-token") ? session : getItem.call(this, key);
    };
  });
  await page.route("**/*", route => {
    const hostname = new URL(route.request().url()).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" ? route.fallback() : route.abort();
  });
  await page.route("**/auth/v1/user", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: cors, json: {
      id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated",
      email: "admin@example.test", app_metadata: { role: "admin" }, user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    } });
  });
  await page.route("**/rest/v1/recipes**", route => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() === "GET") return route.fulfill({ status: 200, headers: cors, json: rows });
    return route.fulfill({ status: 405, headers: cors, json: { message: "Método não permitido" } });
  });
  await page.route("**/rest/v1/rpc/admin_transition_recipe", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const payload = route.request().postDataJSON() as {
      p_recipe_id: string; p_action: "publish" | "archive"; p_expected_edit_token: string;
    };
    const { p_recipe_id: id, p_action: action, p_expected_edit_token: token } = payload;
    reviews.push({ id, token, action });
    const row = rows.find(item => item.id === id && item.edit_token === token);
    if (!row) {
      return route.fulfill({
        status: 400, headers: cors,
        json: { code: "40001", message: "A receita mudou desde que a revisão foi aberta." },
      });
    }
    if (action === "publish") Object.assign(row, { status: "published", verification_status: "verified" });
    else row.status = "archived";
    row.edit_token = `rotated-${row.id}-${reviews.length}`;
    return route.fulfill({
      status: 200, headers: cors,
      json: {
        recipe_id: row.id, action, status: row.status,
        verification_status: row.verification_status, edit_token: row.edit_token,
      },
    });
  });
  await page.route("**/rest/v1/rpc/admin_import_recipe_batch", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    imports.push(route.request().postDataJSON() as Record<string, unknown>);
    // The response and subsequent rows model the expected server contract, not real persistence.
    rows.push(...catalog.recipes.map(recipe => draft(recipe.external_id, recipe.title)));
    return route.fulfill({ status: 200, headers: cors, json: {
      total_recipes: catalog.recipe_count, imported_recipes: catalog.recipe_count, skipped_recipes: 0,
    } });
  });
  return { rows, imports, reviews };
}

test("admin previews the actual catalog and explicitly imports drafts without publishing", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const mocked = await mockAdmin(page);
  await page.goto("/receitas/admin");
  await expect(page.getByRole("heading", { name: "Revisão de receitas" })).toBeVisible();
  await expect(page.getByText(/catálogo compatível \(v1\.0 ou v2\)/)).toBeVisible();
  expect(catalog.schema_version).toBe("1.0");
  expect(catalog.recipe_count).toBe(100);
  expect(catalog.recipes).toHaveLength(100);

  await page.getByLabel("Arquivo de receitas (.json)").setInputFiles(catalogPath);
  await expect(page.getByText(`${fileName} · 100 receita(s)`)).toBeVisible();
  await expect(page.getByText(/0 erro\(s\) de validação · [1-9]\d* alerta\(s\) para revisão/)).toBeVisible();
  await expect(page.getByText(`SHA-256: ${hash}`)).toBeVisible();
  await page.getByRole("button", { name: "Mostrar prévia e inconsistências" }).click();
  await expect(page.getByText("Prévia limitada às primeiras 20 receitas.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Inconsistências do lote" })).toContainText("Revisar");
  await expect(page.getByRole("list", { name: "Inconsistências do lote" })).toContainText("Quantidade não informada/a gosto");
  expect(mocked.imports).toHaveLength(0);
  expect(mocked.reviews).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("button", { name: "Confirmar importação do lote" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirmar importação do lote" });
  await expect(dialog).toContainText("não as publica");
  const confirm = dialog.getByRole("button", { name: "Confirmar importação", exact: true });
  await expect(confirm).toBeDisabled();
  expect(mocked.imports).toHaveLength(0);
  await dialog.getByRole("checkbox", { name: /Confirmo o envio deste catálogo/ }).check();
  await confirm.click();
  await expect(page.getByText("Lote importado como rascunhos pendentes de revisão; nenhuma receita foi publicada.")).toBeVisible();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("100 no catálogo · 100 pendentes de revisão")).toBeVisible();
  expect(mocked.imports).toHaveLength(1);
  expect(mocked.imports[0]).toEqual({ p_catalog: catalog, p_file_name: fileName, p_file_hash: hash });
  expect(catalog.recipes.every(recipe => recipe.status === "draft" && recipe.verification_status === "pending_culinary_review")).toBe(true);
  expect(mocked.rows.every(recipe => recipe.status === "draft" && recipe.verification_status === "pending")).toBe(true);
  expect(mocked.reviews).toHaveLength(0);
});

test("batch review requires a separate explicit confirmation for selected recipes", async ({ page }) => {
  const mocked = await mockAdmin(page, [
    draft("one", "Receita um"), draft("two", "Receita dois"), draft("three", "Receita três"),
  ]);
  await page.goto("/receitas/admin");
  await page.getByRole("checkbox", { name: "Selecionar Receita um" }).check();
  await page.getByRole("checkbox", { name: "Selecionar Receita dois" }).check();
  await page.getByRole("button", { name: "Aprovar selecionadas" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirmar aprovação em lote" });
  await expect(dialog).toContainText("2 receita(s) selecionada(s)");
  await expect(dialog).toContainText("publicará estas receitas");
  const confirm = dialog.getByRole("button", { name: "Confirmar aprovação" });
  await expect(confirm).toBeDisabled();
  expect(mocked.reviews).toHaveLength(0);
  await dialog.getByRole("checkbox", { name: /Confirmo que concluí a revisão editorial/ }).check();
  await confirm.click();
  await expect(page.getByText("2 receita(s) aprovada(s) e publicada(s).")).toBeVisible();
  expect(mocked.imports).toHaveLength(0);
  expect(mocked.reviews.map(({ id, token, action }) => ({
    id, token, status: action === "publish" ? "published" : "archived",
    verification_status: action === "publish" ? "verified" : "pending",
  }))).toEqual([
    { id: "one", token: "token-one", status: "published", verification_status: "verified" },
    { id: "two", token: "token-two", status: "published", verification_status: "verified" },
  ]);
  expect(mocked.rows[2].status).toBe("draft");
  expect(mocked.rows[2].verification_status).toBe("pending");
});
