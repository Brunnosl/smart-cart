import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { RecipeUnit } from "@/lib/recipe-math";
import type { RecipeImportCatalog } from "@/lib/recipe-import-preview";

export type RecipeSummary = { id: string; slug: string; title: string; description: string | null; image_url: string | null; total_time: number; original_servings: number; difficulty: string; cuisine: { name: string } | null; favorite_count?: number };
export type RecipeIngredient = { id: string; quantity: number | null; unit_code: RecipeUnit; original_description: string | null; preparation_note: string | null; optional: boolean; scaling_rule: string; ingredient: { id: string; canonical_name: string; category: string | null }; package_quantity: number | null; package_unit_code: RecipeUnit | null };
export type RecipeDetail = RecipeSummary & { preparation_time: number; cooking_time: number; tips: string | null; source_attribution: string | null; ingredients: RecipeIngredient[]; steps: { step_number: number; instruction: string; duration: number | null }[]; is_favorite: boolean };

export async function searchRecipes(query = "", category = "", cuisine = "", page = 0, pageSize = 20,
  filters: { mode?: "catalog" | "favorites" | "recent"; difficulty?: string; minutes?: number; servings?: number } = {},
  signal?: AbortSignal,
): Promise<(RecipeSummary & { is_favorite: boolean })[]> {
  const request = supabase.rpc("search_recipes", {
    search_term: query.trim().slice(0, 100), category_slug: category || null, cuisine_slug: cuisine || null,
    page_size: pageSize, page_offset: page * pageSize, discovery_mode: filters.mode ?? "catalog",
    difficulty_filter: filters.difficulty || null, max_minutes: filters.minutes || null, min_servings: filters.servings || null,
  });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw error;
  return (data ?? []) as unknown as (RecipeSummary & { is_favorite: boolean })[];
}
export type RecipeFacet = { slug: string; name: string };
export async function recipeFacets(): Promise<{ categories: RecipeFacet[]; cuisines: RecipeFacet[] }> {
  const [categories, cuisines] = await Promise.all([
    supabase.from("recipe_categories").select("slug,name").eq("active", true).order("name"),
    supabase.from("cuisines").select("slug,name").eq("active", true).order("name"),
  ]);
  if (categories.error || cuisines.error) throw categories.error || cuisines.error;
  return { categories: categories.data, cuisines: cuisines.data };
}

export type RecipeCategoryOption = { id: string; slug: string; name: string };
export type RecipeSourceOption = {
  id: string;
  name: string;
  source_url: string | null;
  license_type: string;
  attribution: string | null;
  permanent_storage_allowed: boolean;
};
export type RecipeEditorialReferenceInput = {
  id?: string;
  source_id: string;
  locator?: string | null;
  note?: string | null;
  sort_order?: number;
};
export type RecipeEditorialReference = {
  id: string;
  source_id: string;
  locator: string | null;
  note: string | null;
  sort_order: number;
  source: RecipeSourceOption;
};
export type RecipeEditorialData = {
  edit_token: string;
  source_id: string | null;
  category_ids: string[];
  references: RecipeEditorialReference[];
};

export async function recipeEditorialOptions(): Promise<{
  categories: RecipeCategoryOption[];
  sources: RecipeSourceOption[];
}> {
  const [categories, sources] = await Promise.all([
    supabase.from("recipe_categories").select("id,slug,name").eq("active", true).order("name"),
    supabase.from("recipe_sources")
      .select("id,name,source_url,license_type,attribution,permanent_storage_allowed")
      .order("name"),
  ]);
  if (categories.error || sources.error) throw categories.error || sources.error;
  return { categories: categories.data, sources: sources.data };
}

export async function getRecipeEditorialData(recipeId: string): Promise<RecipeEditorialData> {
  const { data: initial, error: initialError } = await supabase.from("recipes")
    .select("edit_token,source_id").eq("id", recipeId).single();
  if (initialError) throw initialError;

  const [categoryResult, referenceResult] = await Promise.all([
    supabase.from("recipe_category_links").select("category_id")
      .eq("recipe_id", recipeId).order("category_id"),
    supabase.from("recipe_references")
      .select("id,source_id,locator,note,sort_order")
      .eq("recipe_id", recipeId).order("sort_order"),
  ]);
  if (categoryResult.error || referenceResult.error) {
    throw categoryResult.error || referenceResult.error;
  }

  const references = referenceResult.data ?? [];
  const sourceIds = [...new Set(references.map(reference => reference.source_id))];
  let sources: RecipeSourceOption[] = [];
  if (sourceIds.length > 0) {
    const { data, error } = await supabase.from("recipe_sources")
      .select("id,name,source_url,license_type,attribution,permanent_storage_allowed")
      .in("id", sourceIds);
    if (error) throw error;
    sources = data;
  }
  const sourcesById = new Map(sources.map(source => [source.id, source]));
  const editorialReferences = references.map(reference => {
    const source = sourcesById.get(reference.source_id);
    if (!source) throw new Error("Uma referência aponta para uma fonte indisponível.");
    return { ...reference, source };
  });

  // Read the token before and after the related rows. If any atomic editorial
  // write overlaps these reads, retry rather than returning a mixed snapshot.
  const { data: latest, error: latestError } = await supabase.from("recipes")
    .select("edit_token").eq("id", recipeId).single();
  if (latestError) throw latestError;
  if (latest.edit_token !== initial.edit_token) {
    throw new Error("Os dados editoriais mudaram durante a leitura. Recarregue a receita.");
  }

  return {
    edit_token: latest.edit_token,
    source_id: initial.source_id,
    category_ids: (categoryResult.data ?? []).map(link => link.category_id),
    references: editorialReferences,
  };
}

export async function recordRecipeView(recipeId: string) {
  await supabase.from("recipe_views").insert({ recipe_id: recipeId });
}

export type RecipeReview = { id: string; edit_token: string; title: string; slug: string; description: string | null; image_url: string | null; preparation_time: number | null; cooking_time: number | null; original_servings: number; difficulty: string; status: string; verification_status: string; tips: string | null };

export async function listRecipeReviews(): Promise<RecipeReview[]> {
  const { data, error } = await supabase.from("recipes").select("id,edit_token,title,slug,description,image_url,preparation_time,cooking_time,original_servings,difficulty,status,verification_status,tips").order("title");
  if (error) throw error;
  return data;
}

export async function updateRecipeReview(id: string, action: "approve" | "archive", expectedEditToken: string) {
  const values = action === "approve" ? { status: "published", verification_status: "verified" } : { status: "archived" };
  const { data, error } = await supabase.from("recipes")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", id).eq("edit_token", expectedEditToken)
    .select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("A receita mudou desde que a revisão foi aberta. Recarregue antes de confirmar.");
}

export async function updateRecipeReviewBatch(
  items: { id: string; edit_token: string }[],
  action: "approve" | "archive",
): Promise<{ succeeded: string[]; failed: { id: string; error: unknown }[] }> {
  const succeeded: string[] = [];
  const failed: { id: string; error: unknown }[] = [];
  for (const item of items) {
    try {
      await updateRecipeReview(item.id, action, item.edit_token);
      succeeded.push(item.id);
    } catch (error) {
      failed.push({ id: item.id, error });
    }
  }
  return { succeeded, failed };
}

export async function hashRecipeImportFile(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function adminImportRecipeBatch(
  catalog: RecipeImportCatalog,
  fileName: string,
  fileHash: string,
): Promise<unknown> {
  const { data, error } = await supabase.rpc("admin_import_recipe_batch", {
    p_catalog: catalog as unknown as Database["public"]["Functions"]["admin_import_recipe_batch"]["Args"]["p_catalog"],
    p_file_name: fileName,
    p_file_hash: fileHash,
  });
  if (error) throw error;
  return data;
}

export async function getRecipe(slug: string, signal?: AbortSignal): Promise<RecipeDetail> {
  const request = supabase.rpc("get_recipe_detail", { recipe_slug: slug });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw error;
  if (!data) throw new Error("Receita não encontrada");
  return data as unknown as RecipeDetail;
}
export async function toggleFavorite(recipeId: string, favorite: boolean) {
  if (favorite) {
    const { error } = await supabase.from("recipe_favorites").upsert({ recipe_id: recipeId }, { ignoreDuplicates: true }); if (error) throw error;
  } else {
    const { error } = await supabase.from("recipe_favorites").delete().eq("recipe_id", recipeId); if (error) throw error;
  }
}

export function isRecipeUnit(value: string): value is RecipeUnit {
  switch (value) {
    case "un":
    case "kg":
    case "g":
    case "l":
    case "ml":
    case "pacote":
    case "caixa":
    case "colher_sopa":
    case "colher_cha":
    case "xicara":
    case "pitada":
    case "a_gosto":
    case "indefinida":
      return true;
    default:
      return false;
  }
}

export function isRecipeDifficulty(value: string): value is RecipeDraftInput["difficulty"] {
  return value === "Fácil" || value === "Média" || value === "Difícil";
}

export type RecipeDraftIngredient = {
  id?: string;
  name: string;
  quantity: number | null;
  unit: RecipeUnit;
  note: string | null;
  sort_order?: number;
  /** Editor-only raw input, never sent to the RPC. */
  quantity_text?: string;
  original_description?: string | null;
  optional?: boolean;
  scaling_rule?: string;
};

export type RecipeDraftStep = {
  id?: string;
  instruction: string;
  duration?: number | null;
  image_url?: string | null;
  step_number?: number;
};

export type RecipeDraftInput = {
  title: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  preparation_time: number;
  cooking_time: number;
  original_servings: number;
  difficulty: "Fácil" | "Média" | "Difícil";
  tips: string | null;
  /** Omit to preserve the legacy primary source_id; use null to clear it. */
  source_id?: string | null;
  /** Omit to preserve categories; an empty array explicitly clears them. */
  category_ids?: string[];
  /** Omit to preserve references; an empty array explicitly clears them. */
  references?: RecipeEditorialReferenceInput[];
  ingredients: RecipeDraftIngredient[];
  steps: RecipeDraftStep[];
};

export type SavedRecipeDraft = { id: string; slug: string; edit_token: string };

export function recipeDraftSlug(slug: string, title: string): string {
  return (slug.trim() || title).trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

type RecipeDraftSaveArgs = Database["public"]["Functions"]["save_recipe_draft_v4"]["Args"];

export class RecipeDraftSaveError extends Error {
  constructor(
    public readonly kind: "rejected" | "uncertain",
    message: string,
    public readonly sqlstate?: string,
  ) {
    super(message);
    this.name = "RecipeDraftSaveError";
  }
}

function changedFields<T extends object, K extends keyof T>(current: T, previous: T | undefined, keys: readonly K[]): Partial<Pick<T, K>> {
  const patch: Partial<Pick<T, K>> = {};
  for (const key of keys) {
    if (!previous || current[key] !== previous[key]) patch[key] = current[key];
  }
  return patch;
}

// v4 arrays are complete sets, but positions are explicit. Never renumber
// existing children to make room for a new one.
function childSet<T extends { id?: string }, K extends keyof T>(
  current: T[], previous: T[] | null, keys: readonly K[], orderKey: K,
): (Partial<Pick<T, K>> & { id?: string })[] | null {
  const byId = new Map((previous ?? []).filter(item => item.id).map(item => [item.id, item]));
  const explicitOrders = current.map(item => item[orderKey]).filter(value => typeof value === "number");
  let nextOrder = Math.max(0, ...explicitOrders);
  const result = current.map(item => {
    const original = item.id ? byId.get(item.id) : undefined;
    if (item.id && !original) throw new Error("Item editorial desconhecido. Recarregue antes de salvar.");
    const patch = changedFields(item, original, keys);
    if (!item.id && item[orderKey] === undefined) {
      if (nextOrder >= 2147483647) throw new Error("Não há posição disponível para adicionar este item sem reordenar os existentes.");
      nextOrder += 1;
      // The order property is numeric on every supported child type.
      Object.assign(patch, { [orderKey]: nextOrder });
    }
    return { ...(item.id ? { id: item.id } : {}), ...patch };
  });
  if (previous && current.length === previous.length &&
    result.every(item => item.id && Object.keys(item).length === 1) &&
    current.every(item => item.id && byId.has(item.id))) return null;
  return result;
}

// Build and serialize before entering the in-flight state. Any exception here
// is provably local: no RPC has been created or sent.
export function prepareRecipeDraftSave(id: string | null, editToken: string | null, input: RecipeDraftInput, baseline: RecipeDraftInput | null): RecipeDraftSaveArgs {
  if (id && (!editToken || !baseline)) throw new Error("Reabra a receita para obter sua versão atual.");
  const slug = id ? input.slug : recipeDraftSlug(input.slug, input.title);
  if (!id && (!slug || !input.title.trim() || input.original_servings < 1)) throw new Error("Dados da receita incompletos");
  const recipePatch = changedFields({ ...input, slug }, baseline ?? undefined, [
    "slug", "title", "description", "image_url", "preparation_time", "cooking_time",
    "original_servings", "difficulty", "tips", "source_id",
  ] as const);
  const categories = input.category_ids ?? [];
  const previousCategories = baseline?.category_ids ?? [];
  const references = childSet(input.references ?? [], baseline ? baseline.references ?? [] : null,
    ["source_id", "locator", "note", "sort_order"] as const, "sort_order");
  const ingredients = childSet(input.ingredients, baseline?.ingredients ?? null,
    ["name", "quantity", "unit", "note", "original_description", "optional", "scaling_rule", "sort_order"] as const, "sort_order");
  const steps = childSet(input.steps, baseline?.steps ?? null,
    ["instruction", "duration", "image_url", "step_number"] as const, "step_number");
  const args: RecipeDraftSaveArgs = {
    _recipe_id: id,
    _expected_token: editToken,
    _recipe: {
      ...recipePatch,
      ...(!baseline || categories.length !== previousCategories.length ||
        categories.some(category => !previousCategories.includes(category)) ? { category_ids: categories } : {}),
      ...(references !== null ? { references } : {}),
    },
    _ingredients: ingredients,
    _steps: steps,
  };
  JSON.stringify(args);
  return args;
}

// Only a structured PostgreSQL rejection with an expected PostgREST status
// proves that this transaction rolled back. Unknown responses remain uncertain.
function isTransactionalRejection(status: number, error: { code?: string; message?: string }): boolean {
  if (typeof error.message !== "string" || !error.message || typeof error.code !== "string") return false;
  switch (error.code) {
    case "23505":
    case "23503": return status === 409;
    case "23502":
    case "23514":
    case "22023":
    case "22003":
    case "22001":
    case "22P02": return status === 400;
    case "42501": return status === 401 || status === 403;
    case "P0001": return status === 400;
    case "P0002": return status === 404;
    case "40001": return status === 409 || status === 500;
    case "40P01":
    case "55000": return status === 500;
    default: return false;
  }
}

function rejectionMessage(code: string, isUpdate: boolean): string {
  switch (code) {
    case "23505": return "Já existe um registro com estes dados. Revise as informações antes de salvar.";
    case "40P01": return "Outra operação estava usando os mesmos dados e o salvamento foi cancelado. Seu rascunho foi preservado; revise-o antes de solicitar outro salvamento.";
    case "40001": return isUpdate
      ? "A receita mudou ou houve conflito durante o salvamento. Seu trabalho foi preservado; verifique a versão antes de salvar."
      : "O salvamento foi cancelado por um conflito. Seu rascunho foi preservado; revise-o antes de solicitar outro salvamento.";
    case "55000": return "Arquive a receita publicada antes de editar seu conteúdo. Seu rascunho foi preservado.";
    case "42501": return "A conta não tem permissão para salvar esta receita. Seu rascunho foi preservado.";
    default: return "O banco recusou o salvamento. Revise os dados; seu rascunho foi preservado.";
  }
}

export async function sendRecipeDraftSave(args: RecipeDraftSaveArgs): Promise<SavedRecipeDraft> {
  const uncertain = "Não foi possível confirmar o resultado do salvamento. Seu rascunho foi preservado; confira o catálogo e não envie novamente.";
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  try {
    const { data, error, status } = await supabase.rpc("save_recipe_draft_v4", args);
    if (error) {
      if (isTransactionalRejection(status, error)) {
        throw new RecipeDraftSaveError("rejected", rejectionMessage(error.code, Boolean(args._recipe_id)), error.code);
      }
      throw new RecipeDraftSaveError("uncertain", uncertain);
    }
    if (!Array.isArray(data) || data.length !== 1 || typeof data[0]?.id !== "string" ||
      (args._recipe_id ? data[0].id !== args._recipe_id : !uuid.test(data[0].id)) ||
      typeof data[0].slug !== "string" || !data[0].slug ||
      typeof data[0].edit_token !== "string" || !uuid.test(data[0].edit_token)) {
      throw new RecipeDraftSaveError("uncertain", uncertain);
    }
    return data[0];
  } catch (error) {
    if (error instanceof RecipeDraftSaveError) throw error;
    throw new RecipeDraftSaveError("uncertain", uncertain);
  }
}
