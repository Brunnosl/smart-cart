// This query only observes rows visible to the executing role. The recursive
// state models the importer's sequential decisions under that visibility.
export const reportQuery = `
WITH RECURSIVE
input AS MATERIALIZED (
  SELECT (entry.ordinality - 1)::integer AS input_index,
         entry.value->>'slug' AS slug,
         entry.value->>'title' AS title,
         entry.value->'review' AS review
  FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS entry(value, ordinality)
),
matches AS MATERIALIZED (
  SELECT i.*,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'by_slug', r.slug = i.slug,
          'by_title', public.recipe_normalize(r.title) = public.recipe_normalize(i.title)
        ) ORDER BY r.id
      )
      FROM public.recipes r
      WHERE r.slug = i.slug
         OR public.recipe_normalize(r.title) = public.recipe_normalize(i.title)
    ), '[]'::jsonb) AS database_matches,
    ARRAY(
      SELECT previous.input_index
      FROM input previous
      WHERE previous.input_index < i.input_index
        AND (previous.slug = i.slug
          OR public.recipe_normalize(previous.title) = public.recipe_normalize(i.title))
      ORDER BY previous.input_index
    ) AS previous_matches
  FROM input i
),
walk AS (
  SELECT -1::integer AS input_index, ARRAY[]::integer[] AS accepted,
         ARRAY[]::integer[] AS accepted_before
  UNION ALL
  SELECT m.input_index,
    CASE WHEN jsonb_array_length(m.database_matches) = 0
              AND NOT (m.previous_matches && w.accepted)
      THEN array_append(w.accepted, m.input_index)
      ELSE w.accepted
    END,
    w.accepted
  FROM walk w
  JOIN matches m ON m.input_index = w.input_index + 1
)
SELECT m.input_index, m.slug, m.title,
  CASE WHEN jsonb_array_length(m.database_matches) > 0 OR m.previous_matches && w.accepted_before
    THEN 'skip' ELSE 'candidate' END AS predicted_action_if_visibility_complete,
  CASE
    WHEN jsonb_array_length(m.database_matches) > 1
      OR (jsonb_array_length(m.database_matches) > 0 AND m.previous_matches && w.accepted_before)
      THEN 'conflict'
    WHEN jsonb_array_length(m.database_matches) > 0 THEN 'existing_match'
    WHEN m.previous_matches && w.accepted_before THEN 'duplicate_input'
    ELSE 'candidate'
  END AS classification_if_visibility_complete,
  m.database_matches,
  ARRAY(
    SELECT prior.input_index
    FROM unnest(m.previous_matches) AS prior(input_index)
    WHERE prior.input_index = ANY(w.accepted_before)
    ORDER BY prior.input_index
  ) AS prior_accepted_matches_if_visibility_complete,
  m.review,
  'unknown'::text AS visibility,
  'Snapshot apenas; RLS pode ocultar receitas e alterações posteriores podem mudar o resultado.'::text AS limitation
FROM matches m
JOIN walk w ON w.input_index = m.input_index
ORDER BY m.input_index
`.trim();

export function makeReportRequest(recipes, warnings) {
  const entries = recipes.map((recipe, index) => {
    const review = ["Licença da fonte do lote a confirmar."];
    for (const warning of warnings) {
      if (warning.index === index) review.push(warning.message);
    }
    if (recipe.ingredients.some(item => item.quantity == null)) {
      review.push("Há quantidade de ingrediente não informada.");
    }
    if (recipe.ingredients.some(item => !item.unit || item.unit === "indefinida")) {
      review.push("Há unidade de ingrediente não informada ou indefinida.");
    }
    return { slug: recipe.slug, title: recipe.title, review };
  });
  return {
    valid: true,
    schemaVersion: 2,
    reportVersion: 1,
    query: reportQuery,
    params: [JSON.stringify(entries)],
    databaseQueried: false,
    visibility: "unknown",
    execution: [
      "Em conexão editorial autorizada, inicie BEGIN TRANSACTION READ ONLY.",
      "Execute query vinculando params na ordem, sem interpolá-los; depois COMMIT, ou ROLLBACK em caso de erro.",
    ],
    limitations: [
      "Execute o SELECT com os parâmetros em transação READ ONLY e contexto editorial autorizado.",
      "RLS pode ocultar receitas; a classificação pressupõe visibilidade completa.",
      "O resultado é apenas um snapshot e não garante o resultado da importação posterior.",
      "O relatório não verifica todas as condições de gravação nem substitui revisão editorial.",
    ],
  };
}
