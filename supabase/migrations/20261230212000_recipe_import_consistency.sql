ALTER TABLE public.recipe_catalog_batch_items
  ADD COLUMN IF NOT EXISTS skip_reason text;

INSERT INTO public.measurement_units(name, code, measurement_type)
VALUES ('A gosto', 'a_gosto', 'culinary')
ON CONFLICT (code) DO NOTHING;

DO $$
BEGIN
  IF to_regprocedure('public.admin_import_recipe_batch(jsonb,text,text)') IS NOT NULL
    AND to_regprocedure('public.admin_import_recipe_batch_impl(jsonb,text,text)') IS NULL THEN
    EXECUTE 'ALTER FUNCTION public.admin_import_recipe_batch(jsonb,text,text) RENAME TO admin_import_recipe_batch_impl';
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.admin_import_recipe_batch_impl(jsonb, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_import_recipe_batch(
  p_catalog jsonb,
  p_file_name text,
  p_file_hash text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  recipe_row jsonb;
  ingredient_row jsonb;
  step_row jsonb;
  result jsonb;
  v_run_id uuid;
  quantity_value numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_catalog) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_catalog->'recipes') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_catalog->'sources') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid catalog structure' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_catalog->'sources') AS source(value)
    WHERE jsonb_typeof(source.value) IS DISTINCT FROM 'object'
      OR jsonb_typeof(source.value->'id') IS DISTINCT FROM 'string'
      OR btrim(source.value->>'id') = ''
      OR jsonb_typeof(source.value->'title') IS DISTINCT FROM 'string'
      OR btrim(source.value->>'title') = ''
      OR jsonb_typeof(source.value->'url') IS DISTINCT FROM 'string'
      OR source.value->>'url' !~ '^https?://[^/[:space:]?#@]+([/?#][^[:space:]]*)?$'
  ) THEN
    RAISE EXCEPTION 'Invalid catalog source' USING ERRCODE = '22023';
  END IF;

  FOR recipe_row IN
    SELECT value FROM jsonb_array_elements(p_catalog->'recipes')
  LOOP
    IF jsonb_typeof(recipe_row) IS DISTINCT FROM 'object'
      OR jsonb_typeof(recipe_row->'ingredients') IS DISTINCT FROM 'array'
      OR jsonb_typeof(recipe_row->'steps') IS DISTINCT FROM 'array'
      OR jsonb_typeof(recipe_row->'reference_ids') IS DISTINCT FROM 'array'
      OR jsonb_typeof(recipe_row->'reference_urls') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Invalid recipe content' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(recipe_row->'ingredients') AS item(value)
      WHERE jsonb_typeof(item.value) IS DISTINCT FROM 'object'
        OR jsonb_typeof(item.value->'name') IS DISTINCT FROM 'string'
        OR btrim(item.value->>'name') = ''
        OR jsonb_typeof(item.value->'sort_order') IS DISTINCT FROM 'number'
        OR (item.value->>'sort_order')::numeric <> trunc((item.value->>'sort_order')::numeric)
        OR (item.value->>'sort_order')::numeric NOT BETWEEN 1 AND 2147483647
        OR jsonb_typeof(item.value->'optional') IS DISTINCT FROM 'boolean'
        OR coalesce(item.value->>'scaling_rule', '') NOT IN ('linear', 'fixed', 'to_taste')
        OR jsonb_typeof(item.value->'purchase_default') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(item.value->'requires_quantity_confirmation') IS DISTINCT FROM 'boolean'
        OR coalesce(jsonb_typeof(item.value->'quantity'), 'missing') NOT IN ('number', 'null')
        OR coalesce(jsonb_typeof(item.value->'unit'), 'missing') NOT IN ('string', 'null')
        OR coalesce(jsonb_typeof(item.value->'quantity_text'), 'missing') NOT IN ('string', 'null')
        OR coalesce(jsonb_typeof(item.value->'note'), 'missing') NOT IN ('string', 'null')
    ) THEN
      RAISE EXCEPTION 'Invalid ingredient' USING ERRCODE = '22023';
    END IF;

    FOR ingredient_row IN
      SELECT value FROM jsonb_array_elements(recipe_row->'ingredients')
    LOOP
      IF jsonb_typeof(ingredient_row->'quantity') = 'number' THEN
        quantity_value := (ingredient_row->>'quantity')::numeric;
        IF quantity_value <= 0 OR quantity_value > 99999999999.999
          OR quantity_value <> round(quantity_value, 3)
          OR ingredient_row->>'unit' IS NULL
          OR ingredient_row->>'unit' NOT IN ('g', 'ml', 'un') THEN
          RAISE EXCEPTION 'Invalid quantified ingredient' USING ERRCODE = '22023';
        END IF;
      ELSIF ingredient_row->'unit' IS DISTINCT FROM 'null'::jsonb
        OR ingredient_row->>'quantity_text' IS DISTINCT FROM 'a gosto'
        OR (ingredient_row->>'purchase_default')::boolean IS DISTINCT FROM false
        OR (ingredient_row->>'requires_quantity_confirmation')::boolean IS DISTINCT FROM true
        OR ingredient_row->>'scaling_rule' IS DISTINCT FROM 'to_taste' THEN
        RAISE EXCEPTION 'Inconsistent a gosto ingredient' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(recipe_row->'ingredients') AS item(value)
      GROUP BY item.value->>'sort_order'
      HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'Duplicate ingredient sort order' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(recipe_row->'steps') AS step(value)
      WHERE jsonb_typeof(step.value) IS DISTINCT FROM 'object'
        OR jsonb_typeof(step.value->'step_number') IS DISTINCT FROM 'number'
        OR (step.value->>'step_number')::numeric <> trunc((step.value->>'step_number')::numeric)
        OR (step.value->>'step_number')::numeric NOT BETWEEN 1 AND 2147483647
        OR jsonb_typeof(step.value->'instruction') IS DISTINCT FROM 'string'
        OR btrim(step.value->>'instruction') = ''
    ) THEN
      RAISE EXCEPTION 'Invalid recipe step' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(recipe_row->'steps') AS step(value)
      GROUP BY step.value->>'step_number'
      HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'Duplicate recipe step number' USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(recipe_row->'reference_ids') <>
      jsonb_array_length(recipe_row->'reference_urls')
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(recipe_row->'reference_ids')
          WITH ORDINALITY AS reference(value, ordinal)
        WHERE jsonb_typeof(reference.value) IS DISTINCT FROM 'string'
          OR NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(p_catalog->'sources') AS source(value)
            WHERE source.value->>'id' = reference.value #>> '{}'
              AND source.value->>'url' = recipe_row->'reference_urls'->>((reference.ordinal - 1)::integer)
          )
      ) THEN
      RAISE EXCEPTION 'Unknown or mismatched reference' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  result := public.admin_import_recipe_batch_impl(p_catalog, p_file_name, p_file_hash);
  v_run_id := (result->>'run_id')::uuid;

  UPDATE public.recipe_ingredients AS ingredient
  SET unit_id = unit.id
  FROM public.recipe_catalog_batch_items AS batch_item
  JOIN public.measurement_units AS unit ON unit.code = 'a_gosto'
  WHERE batch_item.run_id = v_run_id
    AND batch_item.disposition = 'imported'
    AND batch_item.recipe_id = ingredient.recipe_id
    AND ingredient.quantity IS NULL
    AND ingredient.original_description = 'a gosto';

  UPDATE public.recipe_catalog_batch_items AS batch_item
  SET skip_reason = CASE
    WHEN EXISTS (
      SELECT 1
      FROM public.recipe_catalog_batch_items AS prior_item
      JOIN public.recipe_catalog_batches AS prior_batch ON prior_batch.run_id = prior_item.run_id
      JOIN public.recipe_catalog_batches AS current_batch ON current_batch.run_id = batch_item.run_id
      WHERE prior_item.run_id <> batch_item.run_id
        AND prior_batch.catalog_name = current_batch.catalog_name
        AND prior_item.external_id = batch_item.external_id
        AND prior_item.disposition = 'imported'
    ) THEN 'already_imported'
    WHEN EXISTS (
      SELECT 1
      FROM public.recipe_catalog_batches AS batch
      CROSS JOIN LATERAL jsonb_array_elements(batch.catalog->'recipes') AS incoming(value)
      JOIN public.recipes AS existing ON existing.slug = incoming.value->>'slug'
      WHERE batch.run_id = batch_item.run_id
        AND incoming.value->>'external_id' = batch_item.external_id
    ) THEN 'duplicate_slug'
    WHEN EXISTS (
      SELECT 1
      FROM public.recipe_catalog_batches AS batch
      CROSS JOIN LATERAL jsonb_array_elements(batch.catalog->'recipes') AS incoming(value)
      JOIN public.recipes AS existing
        ON public.recipe_normalize(existing.title) = public.recipe_normalize(incoming.value->>'title')
      WHERE batch.run_id = batch_item.run_id
        AND incoming.value->>'external_id' = batch_item.external_id
    ) THEN 'duplicate_title'
    ELSE 'duplicate_catalog_record'
  END
  WHERE batch_item.run_id = v_run_id
    AND batch_item.disposition = 'skipped';

  result := result || jsonb_build_object(
    'skipped_items',
    coalesce((
      SELECT jsonb_agg(jsonb_build_object('external_id', external_id, 'reason', skip_reason)
        ORDER BY external_id)
      FROM public.recipe_catalog_batch_items
      WHERE recipe_catalog_batch_items.run_id = v_run_id
        AND disposition = 'skipped'
    ), '[]'::jsonb)
  );
  RETURN result;
END
$$;
REVOKE ALL ON FUNCTION public.admin_import_recipe_batch(jsonb, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_import_recipe_batch(jsonb, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_recipe_detail(recipe_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT jsonb_build_object(
    'id', r.id, 'slug', r.slug, 'title', r.title, 'description', r.description,
    'image_url', r.image_url, 'preparation_time', r.preparation_time,
    'cooking_time', r.cooking_time, 'total_time', r.total_time,
    'original_servings', r.original_servings, 'difficulty', r.difficulty, 'tips', r.tips,
    'cuisine', jsonb_build_object('name', c.name), 'source_attribution', s.attribution,
    'is_favorite', EXISTS (
      SELECT 1 FROM public.recipe_favorites f
      WHERE f.recipe_id = r.id AND f.user_id = auth.uid()
    ),
    'ingredients', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', ri.id, 'quantity', ri.quantity, 'unit_code', u.code,
        'original_description', ri.original_description,
        'preparation_note', ri.preparation_note, 'optional', ri.optional,
        'purchase_default', ri.purchase_default,
        'requires_quantity_confirmation', ri.requires_quantity_confirmation,
        'scaling_rule', ri.scaling_rule,
        'ingredient', jsonb_build_object(
          'id', i.id, 'canonical_name', i.canonical_name, 'category', i.category
        ),
        'package_quantity', p.package_quantity, 'package_unit_code', pu.code
      ) ORDER BY ri.sort_order), '[]')
      FROM public.recipe_ingredients ri
      JOIN public.ingredients i ON i.id = ri.ingredient_id
      JOIN public.measurement_units u ON u.id = ri.unit_id
      LEFT JOIN public.product_packages p ON p.ingredient_id = i.id AND p.is_default
      LEFT JOIN public.measurement_units pu ON pu.id = p.unit_id
      WHERE ri.recipe_id = r.id
    ),
    'steps', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'step_number', rs.step_number, 'instruction', rs.instruction, 'duration', rs.duration
      ) ORDER BY rs.step_number), '[]')
      FROM public.recipe_steps rs
      WHERE rs.recipe_id = r.id
    )
  )
  FROM public.recipes r
  LEFT JOIN public.cuisines c ON c.id = r.cuisine_id
  LEFT JOIN public.recipe_sources s ON s.id = r.source_id
  WHERE r.slug = recipe_slug AND r.status = 'published' AND r.verification_status = 'verified'
$$;
REVOKE EXECUTE ON FUNCTION public.get_recipe_detail(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recipe_detail(text) TO authenticated;
