export type RecipeImportIssue = {
  path: string;
  message: string;
  kind: "error" | "review";
};

/** Payload required by public.admin_import_recipe_batch catalog-1.0. */
export type RecipeImportCatalog = {
  catalog: string;
  schema_version: "1.0";
  language: string;
  created_on: string;
  recipe_count: number;
  publication_note: string;
  import_guidance: Record<string, unknown>;
  sources: Record<string, unknown>[];
  recipes: Record<string, unknown>[];
};

export type RecipeImportPreview = {
  catalog: RecipeImportCatalog | null;
  issues: RecipeImportIssue[];
};

const sourceKeys = ["id", "title", "publisher", "url", "reference_type", "consulted_on", "usage"];
const recipeKeys = [
  "external_id", "slug", "title", "language", "category", "cuisine", "original_servings",
  "yield_unit", "estimated_total_minutes", "time_note", "difficulty", "ingredients", "steps",
  "reference_ids", "reference_urls", "provenance", "status", "verification_status", "image_url", "import_note",
];
const ingredientKeys = [
  "ingredient_key", "name", "quantity", "unit", "quantity_text", "optional", "purchase_default",
  "requires_quantity_confirmation", "scaling_rule", "note", "sort_order",
];
const unitValues = new Set<string | null>(["g", "ml", "un", null]);
const difficulties = new Set(["fácil", "média", "difícil", "Fácil", "Média", "Difícil"]);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const httpUrlPattern = /^https?:\/\/[^/?#\\\s@]+(?:[/?#]|$)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function addIssue(issues: RecipeImportIssue[], path: string, message: string, kind: RecipeImportIssue["kind"] = "error") {
  issues.push({ path, message, kind });
}

function checkKeys(value: Record<string, unknown>, allowed: string[], path: string, issues: RecipeImportIssue[]) {
  Object.keys(value).forEach(key => {
    if (!allowed.includes(key)) addIssue(issues, `${path}/${key}`, "Campo não suportado pelo formato catalog-1.0.");
  });
}

function validUrl(value: unknown): boolean {
  if (typeof value !== "string" || !httpUrlPattern.test(value) || /[\s\\]/u.test(value)) return false;
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) && Boolean(parsed.hostname.replace(/\./g, "")) &&
      !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && /\S/u.test(value);
}

function validInteger(value: unknown, minimum: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= minimum && (value as number) <= 2147483647;
}

function normalizeTitle(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim().replace(/\s+/g, " ");
}

function derivedSlug(value: unknown): string {
  return typeof value === "string"
    ? normalizeTitle(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    : "";
}

/**
 * Locally checks the actual catalog-1.0 RPC payload. This never queries the
 * database; possible existing-recipe matches remain a server-side decision.
 */
export function previewRecipeImportCatalog(text: string): RecipeImportPreview {
  let input: unknown;
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { catalog: null, issues: [{ path: "/", message: "O arquivo não contém JSON válido.", kind: "error" }] };
  }

  const issues: RecipeImportIssue[] = [];
  if (!isRecord(input) || input.schema_version !== "1.0") {
    addIssue(issues, "/schema_version", "Formato incompatível: a importação administrativa exige schema_version 1.0.");
    return { catalog: null, issues };
  }
  checkKeys(input, [
    "catalog", "schema_version", "language", "created_on", "recipe_count", "publication_note",
    "import_guidance", "sources", "recipes",
  ], "", issues);
  for (const field of ["catalog", "language", "publication_note"]) {
    if (!nonempty(input[field])) addIssue(issues, `/${field}`, "Campo obrigatório.");
  }
  if (typeof input.created_on !== "string" || !datePattern.test(input.created_on)) {
    addIssue(issues, "/created_on", "Informe uma data no formato AAAA-MM-DD.");
  }
  if (!isRecord(input.import_guidance)) addIssue(issues, "/import_guidance", "Campo obrigatório deve ser um objeto.");
  if (!Array.isArray(input.sources) || !input.sources.length) addIssue(issues, "/sources", "Informe ao menos uma fonte.");
  if (!Array.isArray(input.recipes) || !input.recipes.length) addIssue(issues, "/recipes", "Informe ao menos uma receita.");
  const recipes = Array.isArray(input.recipes) ? input.recipes : [];
  if (recipes.length > 1000) addIssue(issues, "/recipes", "O lote aceita no máximo 1000 receitas.");
  if (!validInteger(input.recipe_count, 1) || input.recipe_count !== recipes.length) {
    addIssue(issues, "/recipe_count", "O total declarado deve corresponder ao número de receitas.");
  }

  const sourceById = new Map<string, Record<string, unknown>>();
  const sources = Array.isArray(input.sources) ? input.sources : [];
  sources.forEach((source: unknown, index: number) => {
    const path = `/sources/${index}`;
    if (!isRecord(source)) {
      addIssue(issues, path, "A fonte deve ser um objeto.");
      return;
    }
    checkKeys(source, sourceKeys, path, issues);
    for (const field of sourceKeys.filter(key => key !== "url" && key !== "consulted_on")) {
      if (!nonempty(source[field])) addIssue(issues, `${path}/${field}`, "Campo obrigatório.");
    }
    if (!validUrl(source.url)) addIssue(issues, `${path}/url`, "Informe uma URL HTTP(S) válida e sem credenciais.");
    if (typeof source.consulted_on !== "string" || !datePattern.test(source.consulted_on)) {
      addIssue(issues, `${path}/consulted_on`, "Informe uma data no formato AAAA-MM-DD.");
    }
    if (typeof source.id === "string") {
      if (sourceById.has(source.id)) addIssue(issues, `${path}/id`, "Identificador de fonte duplicado.");
      else sourceById.set(source.id, source);
    }
  });

  const seenIds = new Set<string>();
  const seenSlugs = new Map<string, number>();
  const seenTitles = new Map<string, number>();
  recipes.forEach((recipe: unknown, index: number) => {
    const path = `/recipes/${index}`;
    if (!isRecord(recipe)) {
      addIssue(issues, path, "Cada item deve ser um objeto de receita.");
      return;
    }
    checkKeys(recipe, recipeKeys, path, issues);
    for (const field of ["external_id", "title", "language", "category", "cuisine", "yield_unit", "provenance"]) {
      if (!nonempty(recipe[field])) addIssue(issues, `${path}/${field}`, "Campo obrigatório.");
    }
    if (typeof recipe.external_id === "string") {
      if (!/^SC-R\d{3}$/.test(recipe.external_id)) addIssue(issues, `${path}/external_id`, "Identificador externo incompatível com catalog-1.0.");
      if (seenIds.has(recipe.external_id)) addIssue(issues, `${path}/external_id`, "Identificador externo duplicado.");
      seenIds.add(recipe.external_id);
    }
    if (typeof recipe.slug !== "string" || !slugPattern.test(recipe.slug)) {
      addIssue(issues, `${path}/slug`, "Use um identificador em minúsculas, com letras, números e hífens.");
    }
    for (const field of ["cuisine", "category"]) {
      if (nonempty(recipe[field]) && !derivedSlug(recipe[field])) {
        addIssue(issues, `${path}/${field}`, "O valor não produz um identificador utilizável no catálogo.");
      }
    }
    if (!validInteger(recipe.original_servings, 1)) addIssue(issues, `${path}/original_servings`, "Informe um inteiro positivo válido.");
    if (!validInteger(recipe.estimated_total_minutes, 0)) addIssue(issues, `${path}/estimated_total_minutes`, "Informe um inteiro válido.");
    if (!Object.hasOwn(recipe, "time_note") || (recipe.time_note !== null && typeof recipe.time_note !== "string")) {
      addIssue(issues, `${path}/time_note`, "Campo obrigatório deve ser texto ou nulo.");
    }
    if (typeof recipe.difficulty !== "string" || !difficulties.has(recipe.difficulty)) {
      addIssue(issues, `${path}/difficulty`, "Dificuldade não reconhecida.");
    }
    if (recipe.status !== "draft") addIssue(issues, `${path}/status`, "Receitas importadas devem permanecer draft.");
    if (recipe.verification_status !== "pending_culinary_review") {
      addIssue(issues, `${path}/verification_status`, "Receitas importadas devem permanecer pendentes de revisão culinária.");
    }
    if (recipe.image_url !== null) addIssue(issues, `${path}/image_url`, "O contrato catalog-1.0 exige image_url nula.");
    if (Object.hasOwn(recipe, "preparation_time") || Object.hasOwn(recipe, "cooking_time")) {
      addIssue(issues, path, "O contrato catalog-1.0 não aceita preparation_time nem cooking_time.");
    }
    if (!Array.isArray(recipe.ingredients) || !recipe.ingredients.length) {
      addIssue(issues, `${path}/ingredients`, "Informe ao menos um ingrediente.");
    } else {
      recipe.ingredients.forEach((item: unknown, itemIndex: number) => {
        const itemPath = `${path}/ingredients/${itemIndex}`;
        if (!isRecord(item)) {
          addIssue(issues, itemPath, "O ingrediente deve ser um objeto.");
          return;
        }
        checkKeys(item, ingredientKeys, itemPath, issues);
        for (const field of ["ingredient_key", "name"]) {
          if (!nonempty(item[field])) addIssue(issues, `${itemPath}/${field}`, "Campo obrigatório.");
        }
        if (item.quantity !== null && (typeof item.quantity !== "number" || !Number.isFinite(item.quantity) ||
            item.quantity <= 0 || item.quantity > 99999999999.999 ||
            Math.abs(item.quantity * 1000 - Math.round(item.quantity * 1000)) > Number.EPSILON * Math.max(1, Math.abs(item.quantity * 1000)) * 2)) {
          addIssue(issues, `${itemPath}/quantity`, "Quantidade incompatível com numeric(14,3).");
        }
        if (!unitValues.has(item.unit as string | null)) addIssue(issues, `${itemPath}/unit`, "Unidade incompatível com o catálogo (use g, ml, un ou null).");
        if (item.unit === null || item.unit === undefined) {
          addIssue(issues, `${itemPath}/unit`, "Unidade ausente; revisar antes de qualquer inclusão em lista.", "review");
        }
        if (item.quantity === null) {
          addIssue(issues, `${itemPath}/quantity`, "Quantidade não informada/a gosto; revisar manualmente.", "review");
        }
        if (item.quantity_text !== null && typeof item.quantity_text !== "string") addIssue(issues, `${itemPath}/quantity_text`, "Informe texto ou valor nulo.");
        if (!Object.hasOwn(item, "note") || (item.note !== null && typeof item.note !== "string")) {
          addIssue(issues, `${itemPath}/note`, "Campo obrigatório deve ser texto ou nulo.");
        }
        for (const field of ["optional", "purchase_default", "requires_quantity_confirmation"]) {
          if (typeof item[field] !== "boolean") addIssue(issues, `${itemPath}/${field}`, "Campo obrigatório deve ser booleano.");
        }
        if (!["linear", "fixed", "to_taste"].includes(String(item.scaling_rule))) {
          addIssue(issues, `${itemPath}/scaling_rule`, "Regra de escala não reconhecida.");
        }
        if (!validInteger(item.sort_order, 1)) addIssue(issues, `${itemPath}/sort_order`, "Informe a posição inteira do ingrediente.");
        if (item.quantity === null && (item.unit !== null || item.quantity_text !== "a gosto" ||
            item.purchase_default !== false || item.requires_quantity_confirmation !== true ||
            item.scaling_rule !== "to_taste")) {
          addIssue(issues, itemPath, "Campos de ingrediente a gosto inconsistentes; confira unidade, compra, confirmação e escala.", "review");
        }
      });
    }
    if (!Array.isArray(recipe.steps) || !recipe.steps.length) {
      addIssue(issues, `${path}/steps`, "Informe ao menos uma etapa.");
    } else {
      recipe.steps.forEach((step: unknown, stepIndex: number) => {
        const stepPath = `${path}/steps/${stepIndex}`;
        if (!isRecord(step)) {
          addIssue(issues, stepPath, "A etapa deve ser um objeto.");
          return;
        }
        checkKeys(step, ["step_number", "instruction"], stepPath, issues);
        if (!validInteger(step.step_number, 1) || !nonempty(step.instruction)) {
          addIssue(issues, stepPath, "Informe número de etapa e instrução.");
        }
      });
    }
    if (!Array.isArray(recipe.reference_ids) || !Array.isArray(recipe.reference_urls)) {
      addIssue(issues, path, "IDs e URLs de referência devem ser listas.");
    } else {
      const referenceIds = recipe.reference_ids;
      const referenceUrls = recipe.reference_urls;
      if (referenceIds.length !== referenceUrls.length) {
        addIssue(issues, `${path}/reference_ids`, "Cada ID de referência deve ter uma URL correspondente.");
      }
      referenceIds.forEach((id: unknown, refIndex: number) => {
        const source = typeof id === "string" ? sourceById.get(id) : undefined;
        const url = referenceUrls[refIndex];
        if (!source) addIssue(issues, `${path}/reference_ids/${refIndex}`, "ID de referência não existe no catálogo de fontes.");
        if (!validUrl(url)) addIssue(issues, `${path}/reference_urls/${refIndex}`, "URL de referência inválida.");
        else if (source && url !== source.url) addIssue(issues, `${path}/reference_urls/${refIndex}`, "A URL não corresponde à fonte identificada.");
      });
      if (!referenceIds.length) addIssue(issues, `${path}/reference_ids`, "O formato exige ao menos uma referência por receita.");
    }

    const slug = typeof recipe.slug === "string" ? recipe.slug : "";
    const title = typeof recipe.title === "string" ? normalizeTitle(recipe.title) : "";
    const previousSlug = slug ? seenSlugs.get(slug) : undefined;
    const previousTitle = title ? seenTitles.get(title) : undefined;
    if (previousSlug !== undefined || previousTitle !== undefined) {
      addIssue(issues, path, `Possível duplicata dentro do arquivo (receita ${Math.min(previousSlug ?? index, previousTitle ?? index) + 1}).`, "review");
    }
    if (slug && previousSlug === undefined) seenSlugs.set(slug, index);
    if (title && previousTitle === undefined) seenTitles.set(title, index);
  });

  return {
    catalog: Array.isArray(input.recipes) && Array.isArray(input.sources) &&
      recipes.length === input.recipes.length && sources.length === input.sources.length
      ? input as unknown as RecipeImportCatalog
      : null,
    issues,
  };
}

export function summarizeRecipeImportIssues(issues: RecipeImportIssue[]): { errors: number; reviews: number } {
  return {
    errors: issues.filter(item => item.kind === "error").length,
    reviews: issues.filter(item => item.kind === "review").length,
  };
}
