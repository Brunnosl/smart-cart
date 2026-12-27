import { readFileSync } from "node:fs";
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
try {
  input = JSON.parse(readFileSync(fileArg, "utf8").replace(/^\uFEFF/, ""), function (key, value, context) {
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
const schema = JSON.parse(readFileSync(new URL("./recipe-import-v2.schema.json", import.meta.url), "utf8"));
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
checkStrings(input);
const { recipes } = input;
for (const [index, recipe] of recipes.entries()) {
  const path = `/recipes/${index}`;
  for (const field of ["original_servings", "preparation_time", "cooking_time", "estimated_total_minutes"]) {
    const exact = scaledInteger(numberSources.get(recipe)?.get(field), 0, 2147483647n);
    if (exact === null || (field === "original_servings" && exact === 0n)) {
      addError(`${path}/${field}`, "Deve ser um inteiro exato no intervalo int32 permitido.");
    }
  }
  if (recipe.preparation_time + recipe.cooking_time > 2147483647) {
    addError(path, "A soma de preparation_time e cooking_time excede int32.");
  }
  if (recipe.preparation_time + recipe.cooking_time !== recipe.estimated_total_minutes) {
    warnings.push({ index, message: "A soma dos tempos difere da estimativa de origem; revisar." });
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
  console.log(JSON.stringify(makeReportRequest(recipes, warnings), null, 2));
  process.exit(0);
}

const quote = value => value == null ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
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
  const body = [
    `INSERT INTO public.cuisines(name,slug) VALUES (${quote(recipe.cuisine)},${cuisine}) ON CONFLICT(slug) DO NOTHING;`,
    `INSERT INTO public.recipe_categories(name,slug) VALUES (${quote(recipe.category)},${category}) ON CONFLICT(slug) DO NOTHING;`,
    `INSERT INTO public.recipes(slug,title,cuisine_id,preparation_time,cooking_time,estimated_total_minutes,time_note,original_servings,difficulty,source_id,status,verification_status)
      SELECT ${quote(recipe.slug)},${quote(recipe.title)},id,${recipe.preparation_time},${recipe.cooking_time},${recipe.estimated_total_minutes},${quote(recipe.time_note)},${recipe.original_servings},${quote(difficulty)},source,'draft','pending'
      FROM public.cuisines WHERE slug=${cuisine} RETURNING id INTO recipe_id;`,
    `IF recipe_id IS NULL THEN RAISE EXCEPTION 'Cozinha da receita não encontrada'; END IF;`,
    `INSERT INTO public.recipe_category_links SELECT recipe_id,id FROM public.recipe_categories WHERE slug=${category};`,
    `IF NOT FOUND THEN RAISE EXCEPTION 'Categoria da receita não encontrada'; END IF;`,
  ];
  for (const [index, url] of (recipe.reference_urls ?? []).entries()) {
    body.push(`INSERT INTO public.recipe_references(recipe_id,source_id,locator,sort_order) VALUES (recipe_id,source,${quote(url)},${index + 1});`);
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
    RAISE NOTICE 'RECIPE_IMPORT_SKIPPED index=% slug=% title=%', ${recipeIndex}, ${quote(recipe.slug)}, ${quote(recipe.title)};
  ELSE
    recipe_id := NULL;
    ${body.join("\n")}
  END IF;`);
}
const body = `DECLARE recipe_id uuid; source uuid;
BEGIN
  LOCK TABLE public.recipes IN SHARE ROW EXCLUSIVE MODE;
  INSERT INTO public.measurement_units(name,code,measurement_type) VALUES ('Unidade a revisar','indefinida','other') ON CONFLICT(code) DO NOTHING;
  INSERT INTO public.measurement_units(name,code,measurement_type) VALUES
    ('Xícara','xicara','culinary'),('Colher de sopa','colher_sopa','culinary'),
    ('Colher de chá','colher_cha','culinary'),('Pitada','pitada','culinary'),
    ('A gosto','a_gosto','culinary'),('Quilograma','kg','mass'),
    ('Litro','l','volume'),('Pacote','pacote','count'),('Caixa','caixa','count')
  ON CONFLICT(code) DO NOTHING;
  SELECT id INTO source FROM public.recipe_sources
    WHERE name='Smart Cart — lote fornecido pelo usuário'
      AND source_url IS NULL AND license_type='A confirmar' AND NOT permanent_storage_allowed
    ORDER BY id LIMIT 1;
  IF source IS NULL THEN
    INSERT INTO public.recipe_sources(name,license_type)
    VALUES ('Smart Cart — lote fornecido pelo usuário','A confirmar')
    RETURNING id INTO source;
  END IF;
  ${statements.join("\n")}
END`;
let tag = "$import$";
while (body.includes(tag)) tag = tag.replace(/\$$/, "_$");
console.error(JSON.stringify({ valid: true, schemaVersion: 2, total: recipes.length, candidates: statements.length, duplicates, warnings, databaseDuplicatesChecked: false }, null, 2));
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
