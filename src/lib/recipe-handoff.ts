import type { RecipeDetail } from "@/lib/recipes";
import { classifyRecipeMeasure, convertQuantity, missingQuantity, packagesFor, scaleQuantity, type RecipeUnit } from "@/lib/recipe-math";
import { isUnit, validQuantity } from "@/lib/shopping-math";
import type { ShoppingItem } from "@/lib/storage";

export type RecipeEdit = { selected?: boolean; quantity?: string; unit?: string };
export type RecipeReviewDraft = { servings: number; edits: Record<string, RecipeEdit>; owned: Record<string, string> };

function stockGroup(id: string, unit: RecipeUnit) {
  const base: RecipeUnit = unit === "g" || unit === "kg" ? "g" : unit === "ml" || unit === "l" ? "ml" : unit;
  return { key: JSON.stringify([id, base]), unit: base };
}

export function recipeReviewRows(
  recipe: RecipeDetail, servings: number, edits: Record<string, RecipeEdit>, owned: Record<string, string>,
) {
  const selectedCounts: Record<string, number> = Object.create(null);
  for (const ingredient of recipe.ingredients) {
    const kind = classifyRecipeMeasure(ingredient.quantity, ingredient.unit_code, ingredient.original_description);
    const selected = edits[ingredient.id]?.selected ?? (ingredient.purchase_default ?? !ingredient.optional);
    if (kind === "direct" && selected) {
      const { key } = stockGroup(ingredient.ingredient.id, ingredient.unit_code);
      selectedCounts[key] = (selectedCounts[key] ?? 0) + 1;
    }
  }
  const remaining = new Map<string, number>();
  const shown = new Set<string>();
  return recipe.ingredients.map(ingredient => {
    const edit = edits[ingredient.id] ?? {};
    const kind = classifyRecipeMeasure(ingredient.quantity, ingredient.unit_code, ingredient.original_description);
    const selected = edit.selected ?? (kind === "direct" && (ingredient.purchase_default ?? !ingredient.optional));
    const required = scaleQuantity(ingredient.quantity, recipe.original_servings, servings, ingredient.scaling_rule === "linear");
    const group = stockGroup(ingredient.ingredient.id, ingredient.unit_code);
    const showOwned = selected && kind === "direct" && !shown.has(group.key);
    if (showOwned) shown.add(group.key);
    let missing: number | null = null;
    if (kind === "direct" && required !== null) {
      const inBase = convertQuantity(required, ingredient.unit_code, group.unit);
      if (inBase !== null) {
        const parsed = Number((owned[group.key] ?? "").replace(",", "."));
        const available = remaining.get(group.key) ?? (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
        const missingBase = selected ? missingQuantity(inBase, available) : inBase;
        if (selected) remaining.set(group.key, missingQuantity(available, inBase));
        missing = convertQuantity(missingBase, group.unit, ingredient.unit_code);
        // A conversion rounded to zero must be reviewed, not silently omitted.
        if (missingBase > 0 && missing === 0) missing = null;
      }
    }
    const packageAmount = missing !== null && ingredient.package_unit_code && selectedCounts[group.key] === 1
      ? convertQuantity(missing, ingredient.unit_code, ingredient.package_unit_code) : null;
    const packs = packageAmount !== null && ingredient.package_quantity
      ? packagesFor(packageAmount, ingredient.package_quantity) : null;
    const defaultUnit = packs !== null ? "pacote" : kind === "direct" ? ingredient.unit_code : "";
    const unit = edit.unit ?? defaultUnit;
    const suggestion = packs ?? missing;
    const manual = !isUnit(unit) || suggestion === null || (suggestion > 0 && !validQuantity(suggestion, unit));
    const quantity = edit.quantity ?? (!manual && suggestion !== null ? String(suggestion) : "");
    return { ingredient, kind, required, packs, unit, quantity, selected, group, showOwned };
  });
}

export function recipeShoppingItems(
  recipe: RecipeDetail, rows: ReturnType<typeof recipeReviewRows>, owned: Record<string, string>,
  makeId: () => string,
): ShoppingItem[] {
  if (Object.values(owned).some(value => value.trim() !== "" &&
    (!Number.isFinite(Number(value.replace(",", "."))) || Number(value.replace(",", ".")) < 0))) {
    throw new Error("Confira as quantidades que já possui.");
  }
  const items: ShoppingItem[] = [];
  const groups = new Map<string, ShoppingItem>();
  const ingredientItems = new Map<string, ShoppingItem>();
  const zeroOrigins: { ingredientId: string; origin: NonNullable<ShoppingItem["recipeOrigins"]>[number] }[] = [];
  for (const row of rows) {
    if (!row.selected) continue;
    const quantity = Number(row.quantity.replace(",", "."));
    const origin = { recipeId: recipe.id, recipeTitle: recipe.title, recipeIngredientId: row.ingredient.id,
      requiredQuantity: row.required, unit: row.ingredient.unit_code };
    const key = JSON.stringify([row.ingredient.ingredient.id, row.unit]);
    if (row.quantity.trim() && quantity === 0) {
      zeroOrigins.push({ ingredientId: row.ingredient.ingredient.id, origin });
      continue;
    }
    if (!row.quantity.trim() || !isUnit(row.unit) || !validQuantity(quantity, row.unit)) {
      throw new Error(`Confira a quantidade e a unidade de ${row.ingredient.ingredient.canonical_name}.`);
    }
    const existing = groups.get(key);
    const sum = existing?.quantity == null ? null : Math.round((existing.quantity + quantity) * 1000) / 1000;
    if (existing && sum !== null && validQuantity(sum, row.unit)) {
      existing.quantity = sum;
      existing.recipeOrigins?.push(origin);
      continue;
    }
    const item: ShoppingItem = { id: makeId(), name: row.ingredient.ingredient.canonical_name,
      price: null, quantity, unit: row.unit, checked: false, recipeOrigins: [origin] };
    items.push(item);
    groups.set(key, item);
    if (!ingredientItems.has(row.ingredient.ingredient.id)) ingredientItems.set(row.ingredient.ingredient.id, item);
  }
  for (const { ingredientId, origin } of zeroOrigins) ingredientItems.get(ingredientId)?.recipeOrigins?.push(origin);
  return items;
}

export type SpaceRecipeItem = {
  name: string; quantity: number; unit: string | null; category: string | null;
  recipeOrigins: { recipeId: string; recipeIngredientId: string; requiredQuantity: number | null; unit: string }[];
};

export function spaceRecipePayload(items: ShoppingItem[]): SpaceRecipeItem[] {
  return items.map(item => {
    if (item.quantity === null || !item.recipeOrigins?.length) throw new Error("Confira os ingredientes.");
    return {
      name: item.name, quantity: item.quantity, unit: item.unit ?? null, category: item.category ?? null,
      recipeOrigins: item.recipeOrigins.map(origin => ({
        recipeId: origin.recipeId, recipeIngredientId: origin.recipeIngredientId,
        requiredQuantity: origin.requiredQuantity, unit: origin.unit,
      })),
    };
  });
}

export type SpaceRecipeAttempt = {
  userId: string; spaceId: string; reference: string; items: SpaceRecipeItem[];
};

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isRecipeReviewDraft(value: unknown): value is RecipeReviewDraft {
  return object(value) && typeof value.servings === "number" && Number.isInteger(value.servings) &&
    value.servings >= 1 && value.servings <= 999 && object(value.edits) &&
    Object.values(value.edits).every(edit => object(edit) &&
      (edit.selected === undefined || typeof edit.selected === "boolean") &&
      (edit.quantity === undefined || typeof edit.quantity === "string") &&
      (edit.unit === undefined || typeof edit.unit === "string")) &&
    object(value.owned) && Object.values(value.owned).every(amount => typeof amount === "string");
}

export function parseRecipeReviewDraft(raw: string): RecipeReviewDraft {
  const value: unknown = JSON.parse(raw);
  if (!isRecipeReviewDraft(value)) throw new Error("Revisão de receita inválida.");
  return value;
}

function isSpaceRecipeAttempt(value: unknown, userId: string): value is SpaceRecipeAttempt {
  return object(value) && value.userId === userId && typeof value.spaceId === "string" &&
      typeof value.reference === "string" && /^[0-9a-f-]{36}$/i.test(value.reference) &&
      Array.isArray(value.items) && value.items.length > 0 && value.items.every((item: unknown) =>
        object(item) && typeof item.name === "string" && typeof item.quantity === "number" &&
        Number.isFinite(item.quantity) && item.quantity > 0 &&
        (typeof item.unit === "string" || item.unit === null) &&
        (typeof item.category === "string" || item.category === null) &&
        Array.isArray(item.recipeOrigins) && item.recipeOrigins.length > 0 &&
        item.recipeOrigins.every((origin: unknown) => object(origin) &&
          typeof origin.recipeId === "string" && typeof origin.recipeIngredientId === "string" &&
          (origin.requiredQuantity === null || (typeof origin.requiredQuantity === "number" && Number.isFinite(origin.requiredQuantity))) &&
          typeof origin.unit === "string"));
}

export function parseSpaceRecipeAttempt(raw: string, userId: string): SpaceRecipeAttempt {
  const value: unknown = JSON.parse(raw);
  if (!isSpaceRecipeAttempt(value, userId)) {
    throw new Error("Tentativa de envio inválida.");
  }
  return value;
}
