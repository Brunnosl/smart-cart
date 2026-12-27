import type { Unit } from "@/lib/shopping-math";

export type RecipeUnit = Unit | "colher_sopa" | "colher_cha" | "xicara" | "pitada" | "a_gosto" | "indefinida";

export function classifyRecipeMeasure(quantity: number | null, unit: string | null, description: string | null):
  "to_taste" | "undefined_quantity" | "incomplete" | "manual_conversion" | "direct" {
  if (quantity === null && /^a\s+gosto$/i.test(description?.trim() ?? "")) return "to_taste";
  if (quantity === null) return description?.trim() ? "undefined_quantity" : "incomplete";
  if (!unit || unit === "indefinida") return "incomplete";
  return ["g", "kg", "ml", "l", "un", "pacote", "caixa"].includes(unit) ? "direct" : "manual_conversion";
}

const base: Partial<Record<RecipeUnit, { type: "mass" | "volume"; factor: number }>> = {
  g: { type: "mass", factor: 1 }, kg: { type: "mass", factor: 1000 },
  ml: { type: "volume", factor: 1 }, l: { type: "volume", factor: 1000 },
};

export function scaleQuantity(quantity: number | null, originalServings: number, servings: number, scalable = true) {
  if (quantity === null || !scalable) return quantity;
  return Math.round((quantity * servings / originalServings) * 1000) / 1000;
}

export function convertQuantity(quantity: number, from: RecipeUnit, to: RecipeUnit, densityGPerMl?: number) {
  if (from === to) return quantity;
  const a = base[from]; const b = base[to];
  if (!a || !b) return null;
  let value = quantity * a.factor;
  if (a.type !== b.type) {
    if (!densityGPerMl || densityGPerMl <= 0) return null;
    value = a.type === "mass" ? value / densityGPerMl : value * densityGPerMl;
  }
  return Math.round((value / b.factor) * 1000) / 1000;
}

export function missingQuantity(required: number, available: number) {
  return Math.max(0, Math.round((required - available) * 1000) / 1000);
}

export function packagesFor(missing: number, packageQuantity: number) {
  if (missing <= 0) return 0;
  if (packageQuantity <= 0) throw new Error("A embalagem deve ser maior que zero");
  return Math.ceil(missing / packageQuantity);
}

export function formatRecipeQuantity(value: number | null) {
  if (value === null) return "a gosto";
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(value);
}

type RecipeRequirement = {
  ingredientId: string;
  recipeId: string;
  recipeIngredientId: string;
  quantity: number | null;
  unit: RecipeUnit;
};

export function consolidateRecipeRequirements(requirements: RecipeRequirement[]) {
  const groups = new Map<string, { ingredientId: string; quantity: number; unit: RecipeUnit; origins: RecipeRequirement[] }>();
  const manual: RecipeRequirement[] = [];
  for (const requirement of requirements) {
    const { ingredientId, quantity, unit } = requirement;
    if (quantity === null || classifyRecipeMeasure(quantity, unit, null) !== "direct" || !["g", "kg", "ml", "l", "un"].includes(unit)) {
      manual.push(requirement);
      continue;
    }
    const canonical = unit === "kg" ? "g" : unit === "l" ? "ml" : unit;
    const converted = convertQuantity(quantity, unit, canonical);
    if (converted === null) {
      manual.push(requirement);
      continue;
    }
    const key = JSON.stringify([ingredientId, canonical]);
    const group = groups.get(key);
    if (group) {
      group.quantity = Math.round((group.quantity + converted) * 1000) / 1000;
      group.origins.push(requirement);
    } else {
      groups.set(key, { ingredientId, quantity: converted, unit: canonical, origins: [requirement] });
    }
  }
  return { groups: [...groups.values()], manual };
}
