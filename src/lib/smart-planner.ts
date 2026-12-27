export type PlannerProfile = {
  people: number;
  days: number;
  budget: number | null;
  meals: string[];
  styles: string[];
  maxMinutes: number | null;
  experience: "beginner" | "basic" | "frequent";
  excludedIngredients: string[];
  availableIngredients: Record<string, number>;
};

export type PlannedMeal = {
  key: string;
  day: number;
  meal: string;
  recipe: PlannerRecipe;
  servings: number;
  fixed: boolean;
};

export type PlannerRecipe = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  image_url: string | null;
  total_time: number;
  original_servings: number;
  difficulty: string;
  ingredients: PlannerIngredient[];
};

export type PlannerIngredient = {
  id: string;
  quantity: number | null;
  unit_code: string;
  original_description: string | null;
  optional: boolean;
  scaling_rule: string;
  ingredient: { id: string; canonical_name: string; category: string | null };
  package_quantity: number | null;
  package_unit_code: string | null;
};

export type ConsolidatedIngredient = {
  ingredientId: string;
  name: string;
  quantity: number;
  unit: string;
  packageQuantity: number | null;
  packageUnit: string | null;
  requiredPackages: number;
  origins: { recipeId: string; recipeTitle: string; recipeIngredientId: string }[];
};

export const PLANNER_PROFILE_KEY = "smart-cart-planner-profile";
export const PLANNER_RUN_KEY = "smart-cart-planner-last-run";

export function plannerStorageKey(base: string, ownerId: string | null | undefined) {
  return `${base}:${ownerId?.trim() || "guest"}`;
}

export function createPlannerSessionScope(ownerId: string | null) {
  const controller = new AbortController();
  let active = true;
  return {
    ownerId,
    signal: controller.signal,
    isActive: () => active,
    dispose: () => {
      active = false;
      controller.abort();
    },
    loadProfile: () => active ? loadPlannerProfile(ownerId) : null,
    loadRun: () => active ? loadPlannerRun(ownerId) : null,
    saveProfile: (profile: PlannerProfile) => {
      if (!active) return false;
      savePlannerProfile(profile, ownerId);
      return true;
    },
    saveRun: (run: { profile: PlannerProfile; meals: PlannedMeal[] }) => {
      if (!active) return false;
      savePlannerRun(run, ownerId);
      return true;
    },
  };
}

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function loadPlannerProfile(ownerId?: string | null): PlannerProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(plannerStorageKey(PLANNER_PROFILE_KEY, ownerId));
    return raw ? JSON.parse(raw) as PlannerProfile : null;
  } catch {
    return null;
  }
}

export function savePlannerProfile(profile: PlannerProfile, ownerId?: string | null) {
  if (typeof window === "undefined") return;
  localStorage.setItem(plannerStorageKey(PLANNER_PROFILE_KEY, ownerId), JSON.stringify(profile));
}

export function savePlannerRun(run: { profile: PlannerProfile; meals: PlannedMeal[] }, ownerId?: string | null) {
  if (typeof window === "undefined") return;
  localStorage.setItem(plannerStorageKey(PLANNER_RUN_KEY, ownerId), JSON.stringify(run));
}

export function loadPlannerRun(ownerId?: string | null): { profile: PlannerProfile; meals: PlannedMeal[] } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(plannerStorageKey(PLANNER_RUN_KEY, ownerId));
    return raw ? JSON.parse(raw) as { profile: PlannerProfile; meals: PlannedMeal[] } : null;
  } catch {
    return null;
  }
}

export function recipeMatchesProfile(recipe: PlannerRecipe, profile: PlannerProfile) {
  if (profile.maxMinutes !== null && recipe.total_time > profile.maxMinutes) return false;
  const excluded = profile.excludedIngredients.map(normalize);
  if (excluded.length && recipe.ingredients.some(item =>
    excluded.includes(normalize(item.ingredient.canonical_name)) ||
    excluded.some(value => normalize(item.original_description ?? "").includes(value))
  )) return false;
  return true;
}

export function generateMealPlan(recipes: PlannerRecipe[], profile: PlannerProfile) {
  const eligible = recipes.filter(recipe => recipeMatchesProfile(recipe, profile));
  const meals: PlannedMeal[] = [];
  let cursor = 0;
  for (let day = 1; day <= profile.days; day++) {
    for (const mealName of profile.meals) {
      if (!eligible.length) break;
      const recipe = eligible[cursor % eligible.length];
      meals.push({
        key: `${day}-${mealName}`,
        day,
        meal: mealName,
        recipe,
        servings: profile.people,
        fixed: false,
      });
      cursor++;
    }
  }
  return meals;
}

export function consolidateMealIngredients(meals: PlannedMeal[], available: Record<string, number>) {
  const groups = new Map<string, ConsolidatedIngredient>();
  for (const meal of meals) {
    for (const item of meal.recipe.ingredients) {
      if (item.optional || item.quantity === null) continue;
      if (!["g", "kg", "ml", "l", "un"].includes(item.unit_code)) continue;
      let quantity = item.quantity * meal.servings / meal.recipe.original_servings;
      if (item.scaling_rule !== "linear") quantity = item.quantity;
      const canonicalUnit = item.unit_code === "kg" ? "g" : item.unit_code === "l" ? "ml" : item.unit_code;
      if (item.unit_code === "kg") quantity *= 1000;
      if (item.unit_code === "l") quantity *= 1000;
      const key = `${item.ingredient.id}:${canonicalUnit}`;
      const existing = groups.get(key);
      const origin = { recipeId: meal.recipe.id, recipeTitle: meal.recipe.title, recipeIngredientId: item.id };
      if (existing) {
        existing.quantity = Math.round((existing.quantity + quantity) * 1000) / 1000;
        existing.origins.push(origin);
      } else {
        groups.set(key, {
          ingredientId: item.ingredient.id,
          name: item.ingredient.canonical_name,
          quantity: Math.round(quantity * 1000) / 1000,
          unit: canonicalUnit,
          packageQuantity: item.package_quantity,
          packageUnit: item.package_unit_code,
          requiredPackages: 0,
          origins: [origin],
        });
      }
    }
  }
  return [...groups.values()].map(group => {
    const availableName = Object.entries(available).find(([name]) => normalize(name) === normalize(group.name));
    const owned = availableName ? Math.max(0, availableName[1]) : 0;
    const missing = Math.max(0, group.quantity - owned);
    let requiredPackages = 0;
    if (missing > 0) {
      if (group.packageQuantity && group.packageQuantity > 0) {
        requiredPackages = Math.ceil(missing / group.packageQuantity);
      } else {
        requiredPackages = missing;
      }
    }
    return { ...group, quantity: missing, requiredPackages };
  }).filter(group => group.quantity > 0);
}
