ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS edit_token uuid DEFAULT gen_random_uuid();

UPDATE public.recipes
SET edit_token = gen_random_uuid()
WHERE edit_token IS NULL;

ALTER TABLE public.recipes
  ALTER COLUMN edit_token SET DEFAULT gen_random_uuid(),
  ALTER COLUMN edit_token SET NOT NULL;

CREATE OR REPLACE FUNCTION public.rotate_recipe_edit_token()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.edit_token := gen_random_uuid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS recipes_rotate_edit_token ON public.recipes;
CREATE TRIGGER recipes_rotate_edit_token
  BEFORE UPDATE ON public.recipes
  FOR EACH ROW EXECUTE FUNCTION public.rotate_recipe_edit_token();

REVOKE ALL ON FUNCTION public.rotate_recipe_edit_token() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_recipe_draft_v2(
  _recipe_id uuid,
  _expected_token uuid,
  _recipe jsonb,
  _ingredients jsonb,
  _steps jsonb
) RETURNS TABLE(id uuid, slug text, edit_token uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_recipe_id uuid := _recipe_id;
  v_slug text;
  v_title text;
  v_preparation_time integer;
  v_cooking_time integer;
  v_servings integer;
  v_difficulty text;
  v_status text;
  v_verification_status text;
  v_edit_token uuid;
  v_item jsonb;
  v_name text;
  v_normalized_name text;
  v_ingredient_id uuid;
  v_unit_id uuid;
  v_child_id uuid;
  v_quantity numeric;
  v_index integer := 0;
  v_instruction text;
  v_keep_ids uuid[] := ARRAY[]::uuid[];
  v_max_order bigint;
  v_min_order bigint;
  v_order_count bigint;
  v_offset bigint;
BEGIN
  IF NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem salvar receitas'
      USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_recipe) IS DISTINCT FROM 'object'
    OR jsonb_typeof(_ingredients) IS DISTINCT FROM 'array'
    OR jsonb_typeof(_steps) IS DISTINCT FROM 'array'
    OR jsonb_array_length(_ingredients) = 0
    OR jsonb_array_length(_steps) = 0 THEN
    RAISE EXCEPTION 'Dados da receita incompletos' USING ERRCODE = '22023';
  END IF;

  v_slug := btrim(_recipe->>'slug');
  v_title := btrim(_recipe->>'title');
  v_preparation_time := coalesce(nullif(_recipe->>'preparation_time', '')::integer, 0);
  v_cooking_time := coalesce(nullif(_recipe->>'cooking_time', '')::integer, 0);
  v_servings := nullif(_recipe->>'original_servings', '')::integer;
  v_difficulty := _recipe->>'difficulty';
  IF v_slug IS NULL OR v_slug = '' OR v_title IS NULL OR v_title = ''
    OR v_servings IS NULL OR v_servings < 1
    OR v_preparation_time < 0 OR v_cooking_time < 0
    OR v_difficulty IS NULL OR v_difficulty NOT IN ('Fácil', 'Média', 'Difícil') THEN
    RAISE EXCEPTION 'Dados da receita inválidos' USING ERRCODE = '22023';
  END IF;

  IF v_recipe_id IS NULL THEN
    IF _expected_token IS NOT NULL THEN
      RAISE EXCEPTION 'Token inesperado ao criar receita' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.recipes(
      slug, title, description, image_url, preparation_time, cooking_time,
      original_servings, difficulty, tips, status, verification_status, created_by
    ) VALUES (
      v_slug, v_title, nullif(btrim(_recipe->>'description'), ''),
      nullif(btrim(_recipe->>'image_url'), ''), v_preparation_time, v_cooking_time,
      v_servings, v_difficulty, nullif(btrim(_recipe->>'tips'), ''),
      'draft', 'pending', auth.uid()
    )
    RETURNING recipes.id, recipes.edit_token INTO v_recipe_id, v_edit_token;
  ELSE
    IF _expected_token IS NULL THEN
      RAISE EXCEPTION 'Token de edição obrigatório; recarregue a receita'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.recipes SET
      slug = v_slug,
      title = v_title,
      description = nullif(btrim(_recipe->>'description'), ''),
      image_url = nullif(btrim(_recipe->>'image_url'), ''),
      preparation_time = v_preparation_time,
      cooking_time = v_cooking_time,
      original_servings = v_servings,
      difficulty = v_difficulty,
      tips = nullif(btrim(_recipe->>'tips'), ''),
      updated_at = now()
    WHERE recipes.id = v_recipe_id
      AND recipes.edit_token = _expected_token
    RETURNING recipes.status, recipes.verification_status, recipes.edit_token
      INTO v_status, v_verification_status, v_edit_token;

    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM public.recipes WHERE recipes.id = v_recipe_id) THEN
        RAISE EXCEPTION 'A receita foi alterada por outra sessão; recarregue antes de salvar'
          USING ERRCODE = '40001';
      END IF;
      RAISE EXCEPTION 'Receita não encontrada' USING ERRCODE = 'P0002';
    END IF;
    IF v_status = 'published' THEN
      RAISE EXCEPTION 'Arquive a receita antes de editar seu conteúdo'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  SELECT coalesce(max(sort_order)::bigint, 0),
         coalesce(min(sort_order)::bigint, 0),
         count(*)::bigint
    INTO v_max_order, v_min_order, v_order_count
  FROM public.recipe_ingredients
  WHERE recipe_id = v_recipe_id;
  IF v_order_count > 0 THEN
    v_offset := greatest(v_max_order, jsonb_array_length(_ingredients)::bigint) - v_min_order + 1;
    IF v_max_order + v_offset > 2147483647 THEN
      RAISE EXCEPTION 'Ordem de ingredientes fora do limite suportado' USING ERRCODE = '22003';
    END IF;
    UPDATE public.recipe_ingredients
    SET sort_order = (sort_order::bigint + v_offset)::integer
    WHERE recipe_id = v_recipe_id;
  END IF;

  SELECT coalesce(max(step_number)::bigint, 0),
         coalesce(min(step_number)::bigint, 0),
         count(*)::bigint
    INTO v_max_order, v_min_order, v_order_count
  FROM public.recipe_steps
  WHERE recipe_id = v_recipe_id;
  IF v_order_count > 0 THEN
    v_offset := greatest(v_max_order, jsonb_array_length(_steps)::bigint) - v_min_order + 1;
    IF v_max_order + v_offset > 2147483647 THEN
      RAISE EXCEPTION 'Ordem de etapas fora do limite suportado' USING ERRCODE = '22003';
    END IF;
    UPDATE public.recipe_steps
    SET step_number = (step_number::bigint + v_offset)::integer
    WHERE recipe_id = v_recipe_id;
  END IF;

  FOR v_item IN
    SELECT items.value FROM jsonb_array_elements(_ingredients) AS items(value)
  LOOP
    v_index := v_index + 1;
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Ingrediente inválido' USING ERRCODE = '22023';
    END IF;
    v_name := btrim(v_item->>'name');
    IF v_name IS NULL OR v_name = '' THEN
      RAISE EXCEPTION 'Nome de ingrediente obrigatório' USING ERRCODE = '22023';
    END IF;
    v_normalized_name := public.recipe_normalize(v_name);
    v_quantity := CASE WHEN v_item ? 'quantity'
      THEN nullif(v_item->>'quantity', '')::numeric
      ELSE NULL
    END;
    IF v_quantity IS NOT NULL AND v_quantity <= 0 THEN
      RAISE EXCEPTION 'Quantidade de ingrediente inválida' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.ingredients(canonical_name, normalized_name)
    VALUES (v_name, v_normalized_name)
    ON CONFLICT (normalized_name) DO NOTHING;
    SELECT ingredients.id INTO v_ingredient_id
    FROM public.ingredients
    WHERE ingredients.normalized_name = v_normalized_name;

    v_unit_id := NULL;
    IF v_item ? 'unit' THEN
      SELECT measurement_units.id INTO v_unit_id
      FROM public.measurement_units
      WHERE measurement_units.code = v_item->>'unit';
      IF v_unit_id IS NULL THEN
        RAISE EXCEPTION 'Unidade não cadastrada: %', v_item->>'unit' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_child_id := nullif(v_item->>'id', '')::uuid;
    IF v_child_id IS NOT NULL AND v_child_id = ANY(v_keep_ids) THEN
      RAISE EXCEPTION 'Ingrediente repetido no rascunho' USING ERRCODE = '22023';
    END IF;

    IF v_child_id IS NULL THEN
      IF v_unit_id IS NULL OR NOT (v_item ? 'quantity') THEN
        RAISE EXCEPTION 'Unidade e quantidade são obrigatórias para novo ingrediente'
          USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.recipe_ingredients(
        recipe_id, ingredient_id, quantity, unit_id, original_description,
        preparation_note, optional, scaling_rule, sort_order
      ) VALUES (
        v_recipe_id, v_ingredient_id, v_quantity, v_unit_id,
        CASE WHEN v_item ? 'original_description' THEN v_item->>'original_description'
          WHEN v_quantity IS NULL THEN 'a gosto' ELSE NULL END,
        CASE WHEN v_item ? 'note' THEN nullif(btrim(v_item->>'note'), '') ELSE NULL END,
        CASE WHEN v_item ? 'optional' THEN (v_item->>'optional')::boolean ELSE false END,
        CASE WHEN v_item ? 'scaling_rule' THEN v_item->>'scaling_rule'
          WHEN v_quantity IS NULL THEN 'to_taste' ELSE 'linear' END, v_index
      )
      RETURNING recipe_ingredients.id INTO v_child_id;
    ELSE
      UPDATE public.recipe_ingredients SET
        ingredient_id = v_ingredient_id,
        quantity = CASE WHEN v_item ? 'quantity' THEN v_quantity ELSE recipe_ingredients.quantity END,
        unit_id = CASE WHEN v_item ? 'unit' THEN v_unit_id ELSE recipe_ingredients.unit_id END,
        preparation_note = CASE WHEN v_item ? 'note'
          THEN nullif(btrim(v_item->>'note'), '') ELSE recipe_ingredients.preparation_note END,
        original_description = CASE WHEN v_item ? 'original_description'
          THEN v_item->>'original_description' ELSE recipe_ingredients.original_description END,
        optional = CASE WHEN v_item ? 'optional'
          THEN (v_item->>'optional')::boolean ELSE recipe_ingredients.optional END,
        scaling_rule = CASE WHEN v_item ? 'scaling_rule'
          THEN v_item->>'scaling_rule' ELSE recipe_ingredients.scaling_rule END,
        sort_order = v_index
      WHERE recipe_ingredients.id = v_child_id
        AND recipe_ingredients.recipe_id = v_recipe_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Ingrediente não pertence à receita' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_keep_ids := array_append(v_keep_ids, v_child_id);
  END LOOP;

  DELETE FROM public.recipe_ingredients
  WHERE recipe_id = v_recipe_id
    AND NOT (recipe_ingredients.id = ANY(v_keep_ids));

  v_keep_ids := ARRAY[]::uuid[];
  v_index := 0;
  FOR v_item IN
    SELECT items.value FROM jsonb_array_elements(_steps) AS items(value)
  LOOP
    v_index := v_index + 1;
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Etapa inválida' USING ERRCODE = '22023';
    END IF;
    v_instruction := btrim(v_item->>'instruction');
    IF v_instruction IS NULL OR v_instruction = '' THEN
      RAISE EXCEPTION 'Instrução de preparo obrigatória' USING ERRCODE = '22023';
    END IF;
    v_child_id := nullif(v_item->>'id', '')::uuid;
    IF v_child_id IS NOT NULL AND v_child_id = ANY(v_keep_ids) THEN
      RAISE EXCEPTION 'Etapa repetida no rascunho' USING ERRCODE = '22023';
    END IF;

    IF v_child_id IS NULL THEN
      INSERT INTO public.recipe_steps(recipe_id, step_number, instruction, duration, image_url)
      VALUES (
        v_recipe_id, v_index, v_instruction,
        CASE WHEN v_item ? 'duration' THEN nullif(v_item->>'duration', '')::integer ELSE NULL END,
        CASE WHEN v_item ? 'image_url' THEN v_item->>'image_url' ELSE NULL END
      )
      RETURNING recipe_steps.id INTO v_child_id;
    ELSE
      UPDATE public.recipe_steps SET
        instruction = v_instruction,
        step_number = v_index,
        duration = CASE WHEN v_item ? 'duration'
          THEN nullif(v_item->>'duration', '')::integer ELSE recipe_steps.duration END,
        image_url = CASE WHEN v_item ? 'image_url'
          THEN v_item->>'image_url' ELSE recipe_steps.image_url END
      WHERE recipe_steps.id = v_child_id
        AND recipe_steps.recipe_id = v_recipe_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Etapa não pertence à receita' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_keep_ids := array_append(v_keep_ids, v_child_id);
  END LOOP;

  DELETE FROM public.recipe_steps
  WHERE recipe_id = v_recipe_id
    AND NOT (recipe_steps.id = ANY(v_keep_ids));

  SELECT recipes.edit_token INTO v_edit_token
  FROM public.recipes
  WHERE recipes.id = v_recipe_id;
  RETURN QUERY SELECT v_recipe_id, v_slug, v_edit_token;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_recipe_draft(
  _recipe_id uuid,
  _recipe jsonb,
  _ingredients jsonb,
  _steps jsonb
) RETURNS TABLE(id uuid, slug text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_saved record;
  v_steps jsonb;
BEGIN
  IF NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem salvar receitas'
      USING ERRCODE = '42501';
  END IF;
  IF _recipe_id IS NOT NULL THEN
    RAISE EXCEPTION 'Atualização segura requer uma versão do editor; recarregue a receita'
      USING ERRCODE = '40001';
  END IF;
  SELECT coalesce(
    jsonb_agg(jsonb_build_object('instruction', steps.value #>> '{}')),
    '[]'::jsonb
  ) INTO v_steps
  FROM jsonb_array_elements(_steps) AS steps(value);

  SELECT * INTO v_saved
  FROM public.save_recipe_draft_v2(NULL, NULL, _recipe, _ingredients, v_steps);
  RETURN QUERY SELECT v_saved.id, v_saved.slug;
END;
$$;

REVOKE ALL ON FUNCTION public.save_recipe_draft_v2(uuid, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_draft_v2(uuid, uuid, jsonb, jsonb, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.save_recipe_draft(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_draft(uuid, jsonb, jsonb, jsonb) TO authenticated;
