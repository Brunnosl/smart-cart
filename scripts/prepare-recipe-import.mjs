import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import Ajv from "ajv";
import { makeReportRequest } from "./recipe-import-report.mjs";

const [, , fileArg, ...flags] = process.argv;
const dryRun = flags.includes("--dry-run");
const reportSql = flags.includes("--report-sql");
if (!fileArg || flags.some(flag => !["--dry-run", "--report-sql"].includes(flag))
  || (reportSql && !dryRun)) {
  console.error("Uso: node scripts/prepare-recipe-import.mjs <arquivo.json> [--dry-run [--report-sql]]");
  process.exit(1);
}

// Keep JSON number lexemes: Number alone can silently round even before validation.
const numberSources = new WeakMap();
let input;
let sourceText;
try {
  sourceText = readFileSync(fileArg, "utf8");
  input = JSON.parse(sourceText.replace(/^\uFEFF/, ""), function (key, value, context) {
    if (typeof value === "number") {
      if (!numberSources.has(this)) numberSources.set(this, new Map());
      numberSources.get(this).set(key, context.source);
    }
    return value;
  });
} catch (error) {
  console.error(`Não foi possível ler o arquivo JSON: ${error.message}`);
  process.exit(1);
}
if (input?.schema_version === 1) {
  console.error(JSON.stringify({ valid: false, errors: [{
    path: "/schema_version", message: "Versão 1 não é aceita; forneça versão 2 com preparation_time e cooking_time explícitos.",
  }] }, null, 2));
  process.exit(1);
}
const isSourceV1 = input?.schema_version === "1.0";
const schemaName = isSourceV1 ? "recipe-import-v1.schema.json" : "recipe-import-v2.schema.json";
const schema = JSON.parse(readFileSync(new URL(`./${schemaName}`, import.meta.url), "utf8"));
// Ajv's default floating-point multipleOf rejects valid decimal boundaries.
// This approximate schema check is followed by exact lexeme validation below.
const ajv = new Ajv({ allErrors: true });
ajv.removeKeyword("multipleOf");
ajv.addKeyword({
  keyword: "multipleOf",
  type: "number",
  schemaType: "number",
  validate: (step, value) => {
    const quotient = value / step;
    return Math.abs(quotient - Math.round(quotient)) <= Number.EPSILON * Math.max(1, Math.abs(quotient)) * 2;
  },
});
const validate = ajv.compile(schema);
if (!validate(input)) {
  console.error(JSON.stringify({ valid: false, errors: validate.errors.map(error => ({
    path: error.instancePath || "/", message: error.message, params: error.params,
  })) }, null, 2));
  process.exit(1);
}
if (isSourceV1 && input.recipe_count !== input.recipes.length) {
  console.error(JSON.stringify({ valid: false, errors: [{
    path: "/recipe_count", message: "O total declarado deve corresponder ao número de receitas.",
  }] }, null, 2));
  process.exit(1);
}

// Return the exact scaled integer, or null if out of range or not representable.
function scaledInteger(source, scale, maximum) {
  if (typeof source !== "string") return null;
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(source);
  if (!match || match[1]) return null;
  let digits = (match[2] + (match[3] ?? "")).replace(/^0+/, "");
  if (!digits) return 0n;
  const exponent = Number(match[4] ?? "0");
  if (!Number.isSafeInteger(exponent)) return null;
  const shift = exponent - (match[3]?.length ?? 0) + scale;
  if (shift >= 0) {
    if (digits.length + shift > 14) return null;
    digits += "0".repeat(shift);
  } else {
    const remove = -shift;
    if (remove > digits.length || !/^0*$/.test(digits.slice(-remove))) return null;
    digits = digits.slice(0, -remove) || "0";
  }
  const result = BigInt(digits);
  return result <= maximum ? result : null;
}

const normalize = value => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
const slug = value => normalize(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const importedImageFor = recipe => recipe.slug === "arroz-doce-cremoso"
  ? "/images/recipes/arroz-doce-cremoso.webp"
  : recipe.image_url;
const errors = [];
const warnings = [];
const addError = (path, message) => errors.push({ path, message });
function checkStrings(value, path = "") {
  if (typeof value === "string" && (value.includes("\0") || !value.isWellFormed())) {
    addError(path || "/", "Texto incompatível com PostgreSQL.");
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) checkStrings(child, `${path}/${key}`);
  }
}
if (isSourceV1) {
  const uniqueIds = values => new Set(values).size === values.length;
  const sourceIds = input.sources.map(source => source.id);
  const externalIds = input.recipes.map(recipe => recipe.external_id);
  if (!uniqueIds(sourceIds)) addError("/sources", "IDs de fonte repetidos.");
  if (!uniqueIds(externalIds)) addError("/recipes", "external_id repetido.");
  for (const [index, source] of input.sources.entries()) {
    try {
      if (!/^https?:\/\/[^/?#\\\s]+(?:[/?#]|$)/i.test(source.url) || /[\s\\]/u.test(source.url)) throw new Error();
      const url = new URL(source.url);
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname.replace(/\./g, "") || url.username || url.password) throw new Error();
    } catch {
      addError(`/sources/${index}/url`, "Informe URL HTTP(S) com hostname explícito e sem credenciais.");
    }
  }
}
checkStrings(input);
const recipes = isSourceV1
  ? input.recipes.map(sourceRecipe => {
    const normalizedRecipe = {
      ...sourceRecipe,
      image_url: importedImageFor(sourceRecipe),
      preparation_time: null,
      cooking_time: null,
      ingredients: sourceRecipe.ingredients.map(sourceItem => ({
        ...sourceItem,
        // The source explicitly labels these null quantities as "a gosto".
        // Retain NULL quantity and use the existing non-purchasable unit code.
        unit: sourceItem.quantity === null && sourceItem.quantity_text === "a gosto"
          ? "a_gosto"
          : sourceItem.unit,
      })),
      steps: sourceRecipe.steps.map(({ instruction }) => ({ instruction })),
    };
    numberSources.set(normalizedRecipe, numberSources.get(sourceRecipe));
    normalizedRecipe.ingredients.forEach((item, index) => {
      numberSources.set(item, numberSources.get(sourceRecipe.ingredients[index]));
    });
    return normalizedRecipe;
  })
  : input.recipes;
for (const [index, recipe] of recipes.entries()) {
  const path = `/recipes/${index}`;
  for (const field of ["original_servings", "estimated_total_minutes"]) {
    const exact = scaledInteger(numberSources.get(recipe)?.get(field), 0, 2147483647n);
    if (exact === null || (field === "original_servings" && exact === 0n)) {
      addError(`${path}/${field}`, "Deve ser um inteiro exato no intervalo int32 permitido.");
    }
  }
  if (!isSourceV1) {
    for (const field of ["preparation_time", "cooking_time"]) {
      const exact = scaledInteger(numberSources.get(recipe)?.get(field), 0, 2147483647n);
      if (exact === null) addError(`${path}/${field}`, "Deve ser um inteiro exato no intervalo int32 permitido.");
    }
    if (recipe.preparation_time + recipe.cooking_time > 2147483647) {
      addError(path, "A soma de preparation_time e cooking_time excede int32.");
    }
    if (recipe.preparation_time + recipe.cooking_time !== recipe.estimated_total_minutes) {
      warnings.push({ index, message: "A soma dos tempos difere da estimativa de origem; revisar." });
    }
  }
  for (const field of ["cuisine", "category"]) {
    if (!slug(recipe[field])) addError(`${path}/${field}`, "O slug derivado não pode ser vazio.");
  }
  for (const [urlIndex, value] of (recipe.reference_urls ?? []).entries()) {
    try {
      // WHATWG URL alone repairs inputs such as https:///host; require an explicit authority.
      if (!/^https?:\/\/[^/?#\\\s]+(?:[/?#]|$)/i.test(value) || /[\s\\]/u.test(value)) throw new Error();
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname.replace(/\./g, "") || url.username || url.password) throw new Error();
    } catch {
      addError(`${path}/reference_urls/${urlIndex}`, "Informe URL HTTP(S) com hostname explícito e sem credenciais.");
    }
    if (isSourceV1) {
      const sourceById = new Map(input.sources.map(source => [source.id, source]));
      if (recipe.reference_ids.length !== recipe.reference_urls.length) {
        addError(`${path}/reference_ids`, "Cada ID de referência deve ter exatamente uma URL correspondente.");
      }
      for (const [referenceIndex, sourceId] of recipe.reference_ids.entries()) {
        const source = sourceById.get(sourceId);
        if (!source) addError(`${path}/reference_ids/${referenceIndex}`, "ID de referência não existe no catálogo de fontes.");
        else if (recipe.reference_urls[referenceIndex] !== source.url) {
          addError(`${path}/reference_urls/${referenceIndex}`, "A URL não corresponde à fonte identificada pelo reference_id.");
        }
      }
      if (new Set(recipe.reference_ids).size !== recipe.reference_ids.length) {
        addError(`${path}/reference_ids`, "IDs de referência repetidos na receita.");
      }
      for (const [itemIndex, item] of recipe.ingredients.entries()) {
        if (item.sort_order !== itemIndex + 1) {
          addError(`${path}/ingredients/${itemIndex}/sort_order`, "A ordem deve corresponder à posição do ingrediente.");
        }
      }
      for (const [stepIndex, step] of input.recipes[index].steps.entries()) {
        if (step.step_number !== stepIndex + 1) {
          addError(`${path}/steps/${stepIndex}/step_number`, "A numeração deve ser sequencial.");
        }
      }
    }
  }
  for (const [itemIndex, item] of recipe.ingredients.entries()) {
    if (item.quantity != null) {
      const scaled = scaledInteger(numberSources.get(item)?.get("quantity"), 3, 99999999999999n);
      if (scaled === null || scaled === 0n) {
        addError(`${path}/ingredients/${itemIndex}/quantity`, "Quantidade deve ser positiva e exata em numeric(14,3).");
      }
    }
  }
}
if (errors.length) {
  console.error(JSON.stringify({ valid: false, errors }, null, 2));
  process.exit(1);
}
if (reportSql) {
  if (recipes.length > 1000) {
    console.error(JSON.stringify({ valid: false, errors: [{
      path: "/recipes", message: "O relatório aceita no máximo 1000 receitas por consulta.",
    }] }, null, 2));
    process.exit(1);
  }
  const reportRequest = makeReportRequest(recipes, warnings);
  reportRequest.schemaVersion = isSourceV1 ? "1.0" : 2;
  console.log(JSON.stringify(reportRequest, null, 2));
  process.exit(0);
}

const quote = value => value == null ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
const sqlValue = value => value == null ? "NULL" : quote(value);
const fileHash = createHash("sha256").update(sourceText, "utf8").digest("hex");
const fileName = basename(fileArg);
const seenTitles = new Map();
const seenSlugs = new Map();
const statements = [];
const duplicates = [];
for (const [recipeIndex, recipe] of recipes.entries()) {
  // Only definite, exact matches are reported offline; SQL makes the authoritative decision.
  const first = seenTitles.get(recipe.title) ?? seenSlugs.get(recipe.slug);
  if (first !== undefined) duplicates.push({ index: recipeIndex, firstIndex: first, title: recipe.title, slug: recipe.slug });
  if (!seenTitles.has(recipe.title)) seenTitles.set(recipe.title, recipeIndex);
  if (!seenSlugs.has(recipe.slug)) seenSlugs.set(recipe.slug, recipeIndex);
  const difficulty = { facil: "Fácil", media: "Média", dificil: "Difícil" }[normalize(recipe.difficulty)];
  const cuisine = quote(normalize(recipe.cuisine) === "brasil" ? "brasileira" : slug(recipe.cuisine));
  const category = quote(slug(recipe.category));
  const sourceId = isSourceV1 ? recipe.reference_ids[0] : null;
  const sourceLookup = isSourceV1
    ? `SELECT source_id INTO source FROM pg_temp.smart_cart_import_source_map WHERE external_id=${quote(sourceId)};
    IF source IS NULL THEN RAISE EXCEPTION 'Fonte externa não mapeada: %', ${quote(sourceId)}; END IF;`
    : "";
  const body = [
    `INSERT INTO public.cuisines(name,slug) VALUES (${quote(recipe.cuisine)},${cuisine}) ON CONFLICT(slug) DO NOTHING;`,
    `INSERT INTO public.recipe_categories(name,slug) VALUES (${quote(recipe.category)},${category}) ON CONFLICT(slug) DO NOTHING;`,
    sourceLookup,
    `INSERT INTO public.recipes(slug,title,cuisine_id,image_url,preparation_time,cooking_time,estimated_total_minutes,time_note,original_servings,difficulty,source_id,status,verification_status)
      SELECT ${quote(recipe.slug)},${quote(recipe.title)},id,${sqlValue(recipe.image_url)},${recipe.preparation_time ?? "NULL"},${recipe.cooking_time ?? "NULL"},${recipe.estimated_total_minutes},${quote(recipe.time_note)},${recipe.original_servings},${quote(difficulty)},source,'draft','pending'
      FROM public.cuisines WHERE slug=${cuisine} RETURNING id INTO recipe_id;`,
    `IF recipe_id IS NULL THEN RAISE EXCEPTION 'Cozinha da receita não encontrada'; END IF;`,
    `INSERT INTO public.recipe_category_links SELECT recipe_id,id FROM public.recipe_categories WHERE slug=${category};`,
    `IF NOT FOUND THEN RAISE EXCEPTION 'Categoria da receita não encontrada'; END IF;`,
  ];
  for (const [index, url] of (recipe.reference_urls ?? []).entries()) {
    if (isSourceV1) {
      const externalId = recipe.reference_ids[index];
      const sourceRecord = input.sources.find(item => item.id === externalId);
      const note = `external_reference_id=${externalId}; type=${sourceRecord.reference_type}; consulted_on=${sourceRecord.consulted_on}; ${sourceRecord.usage}`;
      body.push(`SELECT source_id INTO ref_source FROM pg_temp.smart_cart_import_source_map WHERE external_id=${quote(externalId)};
        IF ref_source IS NULL THEN RAISE EXCEPTION 'Referência externa não mapeada: %', ${quote(externalId)}; END IF;
        INSERT INTO public.recipe_references(recipe_id,source_id,locator,note,sort_order)
        VALUES (recipe_id,ref_source,${quote(url)},${quote(note)},${index + 1});`);
    } else {
      body.push(`INSERT INTO public.recipe_references(recipe_id,source_id,locator,sort_order) VALUES (recipe_id,source,${quote(url)},${index + 1});`);
    }
  }
  for (const [index, item] of recipe.ingredients.entries()) {
    const key = `public.recipe_normalize(${quote(item.name)})`;
    const rule = item.scaling_rule || "linear";
    const quantity = item.quantity == null ? "NULL" : quote(numberSources.get(item).get("quantity"));
    body.push(
      `INSERT INTO public.ingredients(canonical_name,normalized_name) VALUES (${quote(item.name)},${key}) ON CONFLICT(normalized_name) DO NOTHING;`,
      `INSERT INTO public.recipe_ingredients(recipe_id,ingredient_id,quantity,unit_id,original_description,preparation_note,optional,scaling_rule,sort_order)
        SELECT recipe_id,i.id,${quantity},u.id,${quote(item.quantity_text)},${quote(item.note)},${item.optional === true},${quote(rule)},${index + 1}
        FROM public.ingredients i CROSS JOIN public.measurement_units u WHERE i.normalized_name=${key} AND u.code=${quote(item.unit || "indefinida")};`,
      `IF NOT FOUND THEN RAISE EXCEPTION 'Unidade de ingrediente não encontrada'; END IF;`,
    );
  }
  for (const [index, step] of recipe.steps.entries()) {
    body.push(`INSERT INTO public.recipe_steps(recipe_id,step_number,instruction) VALUES (recipe_id,${index + 1},${quote(step.instruction)});`);
  }
  statements.push(`IF EXISTS(SELECT 1 FROM public.recipes WHERE slug=${quote(recipe.slug)} OR public.recipe_normalize(title)=public.recipe_normalize(${quote(recipe.title)})) THEN
    skipped_count := skipped_count + 1;
    RAISE NOTICE 'RECIPE_IMPORT_SKIPPED index=% slug=% title=%', ${recipeIndex}, ${quote(recipe.slug)}, ${quote(recipe.title)};
  ELSE
    recipe_id := NULL;
    ${body.join("\n")}
    inserted_count := inserted_count + 1;
  END IF;`);
}
const sourceSetup = isSourceV1
  ? `CREATE TEMP TABLE smart_cart_import_source_map(external_id text PRIMARY KEY, source_id uuid NOT NULL) ON COMMIT DROP;
  ${input.sources.map(sourceRecord => `INSERT INTO public.recipe_sources(name,source_url,license_type,attribution,permanent_storage_allowed)
    VALUES (${quote(sourceRecord.title)},${quote(sourceRecord.url)},'A confirmar',${quote(sourceRecord.publisher)},false)
    ON CONFLICT(name,source_url) DO NOTHING;
  INSERT INTO pg_temp.smart_cart_import_source_map(external_id,source_id)
    SELECT ${quote(sourceRecord.id)},id FROM public.recipe_sources
    WHERE name=${quote(sourceRecord.title)} AND source_url=${quote(sourceRecord.url)};`).join("\n  ")}
  `
  : `SELECT id INTO source FROM public.recipe_sources
    WHERE name='Smart Cart — lote fornecido pelo usuário'
      AND source_url IS NULL AND license_type='A confirmar' AND NOT permanent_storage_allowed
    ORDER BY id LIMIT 1;
  IF source IS NULL THEN
    INSERT INTO public.recipe_sources(name,license_type)
    VALUES ('Smart Cart — lote fornecido pelo usuário','A confirmar')
    RETURNING id INTO source;
  END IF;`;
const runReport = isSourceV1
  ? {
    schema_version: "1.0",
    warnings,
    source_catalog: input.sources,
    recipes: input.recipes.map(recipe => ({
      external_id: recipe.external_id,
      provenance: recipe.provenance,
      reference_ids: recipe.reference_ids,
      reference_urls: recipe.reference_urls,
      yield_unit: recipe.yield_unit,
      source_image_url: recipe.image_url,
      imported_image_url: importedImageFor(recipe) ?? null,
      import_note: recipe.import_note,
      source_status: recipe.status,
      source_verification_status: recipe.verification_status,
      shopping_metadata: recipe.ingredients.map(item => ({
        ingredient_key: item.ingredient_key,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        quantity_text: item.quantity_text,
        purchase_default: item.purchase_default,
        requires_quantity_confirmation: item.requires_quantity_confirmation,
        scaling_rule: item.scaling_rule,
      })),
    })),
  }
  : { schema_version: 2, warnings };
const body = `DECLARE recipe_id uuid; source uuid; ref_source uuid; inserted_count integer := 0; skipped_count integer := 0;
BEGIN
  LOCK TABLE public.recipes IN SHARE ROW EXCLUSIVE MODE;
  INSERT INTO public.measurement_units(name,code,measurement_type) VALUES ('Unidade a revisar','indefinida','other') ON CONFLICT(code) DO NOTHING;
  INSERT INTO public.measurement_units(name,code,measurement_type) VALUES
    ('Xícara','xicara','culinary'),('Colher de sopa','colher_sopa','culinary'),
    ('Colher de chá','colher_cha','culinary'),('Pitada','pitada','culinary'),
    ('A gosto','a_gosto','culinary'),('Quilograma','kg','mass'),
    ('Litro','l','volume'),('Pacote','pacote','count'),('Caixa','caixa','count')
  ON CONFLICT(code) DO NOTHING;
  ${sourceSetup}
  ${statements.join("\n")}
  INSERT INTO public.recipe_import_runs(
    imported_by,file_name,file_hash,dry_run,total_recipes,imported_recipes,skipped_recipes,error_count,report
  ) VALUES (
    auth.uid(),${quote(fileName)},${quote(fileHash)},false,${recipes.length},inserted_count,skipped_count,0,
    ${quote(JSON.stringify(runReport))}::jsonb
  );
END`;
let tag = "$import$";
while (body.includes(tag)) tag = tag.replace(/\$$/, "_$");
console.error(JSON.stringify({ valid: true, schemaVersion: isSourceV1 ? "1.0" : 2, total: recipes.length, candidates: statements.length, duplicates, warnings, databaseDuplicatesChecked: false }, null, 2));
if (dryRun) {
  console.log(`SIMULACAO_OK: ${statements.length} receitas válidas; ${duplicates.length} duplicadas exatas no arquivo. Banco não consultado.`);
  process.exit(0);
}
console.log(`BEGIN;
SET LOCAL standard_conforming_strings = on;
SET LOCAL client_min_messages = notice;
DO ${tag}
${body}
${tag};
COMMIT;`);
