CREATE OR REPLACE FUNCTION public.save_recipe_draft(
  _recipe_id uuid,
  _recipe jsonb,
  _ingredients jsonb,
  _steps jsonb
) RETURNS TABLE(id uuid, slug text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recipe_id uuid := _recipe_id;
  v_slug text;
  v_title text;
  v_preparation_time integer;
  v_cooking_time integer;
  v_servings integer;
  v_difficulty text;
  v_item jsonb;
  v_name text;
  v_normalized_name text;
  v_ingredient_id uuid;
  v_unit_id uuid;
  v_quantity numeric;
  v_index integer := 0;
  v_instruction text;
BEGIN
  IF NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem salvar receitas' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_recipe) <> 'object'
    OR jsonb_typeof(_ingredients) <> 'array'
    OR jsonb_typeof(_steps) <> 'array'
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
  IF v_slug = '' OR v_title = '' OR v_servings < 1
    OR v_preparation_time < 0 OR v_cooking_time < 0
    OR v_difficulty NOT IN ('Fácil', 'Média', 'Difícil') THEN
    RAISE EXCEPTION 'Dados da receita inválidos' USING ERRCODE = '22023';
  END IF;

  IF v_recipe_id IS NULL THEN
    INSERT INTO public.recipes(
      slug, title, description, image_url, preparation_time, cooking_time,
      original_servings, difficulty, tips, status, verification_status, created_by
    ) VALUES (
      v_slug, v_title, nullif(btrim(_recipe->>'description'), ''),
      nullif(btrim(_recipe->>'image_url'), ''), v_preparation_time, v_cooking_time,
      v_servings, v_difficulty, nullif(btrim(_recipe->>'tips'), ''),
      'draft', 'pending', auth.uid()
    )
    RETURNING recipes.id INTO v_recipe_id;
  ELSE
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
      status = 'draft',
      verification_status = 'pending',
      updated_at = now()
    WHERE recipes.id = v_recipe_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Receita não encontrada' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  DELETE FROM public.recipe_ingredients WHERE recipe_id = v_recipe_id;
  DELETE FROM public.recipe_steps WHERE recipe_id = v_recipe_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(_ingredients) AS items(value) LOOP
    v_index := v_index + 1;
    v_name := btrim(v_item->>'name');
    IF v_name = '' THEN
      RAISE EXCEPTION 'Nome de ingrediente obrigatório' USING ERRCODE = '22023';
    END IF;
    v_normalized_name := public.recipe_normalize(v_name);
    v_quantity := nullif(v_item->>'quantity', '')::numeric;
    IF v_quantity IS NOT NULL AND v_quantity <= 0 THEN
      RAISE EXCEPTION 'Quantidade de ingrediente inválida' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.ingredients(canonical_name, normalized_name)
    VALUES (v_name, v_normalized_name)
    ON CONFLICT (normalized_name) DO NOTHING;
    SELECT ingredients.id INTO v_ingredient_id
    FROM public.ingredients
    WHERE normalized_name = v_normalized_name;

    SELECT measurement_units.id INTO v_unit_id
    FROM public.measurement_units
    WHERE code = v_item->>'unit';
    IF v_unit_id IS NULL THEN
      RAISE EXCEPTION 'Unidade não cadastrada: %', v_item->>'unit' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.recipe_ingredients(
      recipe_id, ingredient_id, quantity, unit_id, original_description,
      preparation_note, optional, scaling_rule, sort_order
    ) VALUES (
      v_recipe_id, v_ingredient_id, v_quantity, v_unit_id,
      CASE WHEN v_quantity IS NULL THEN 'a gosto' ELSE NULL END,
      nullif(btrim(v_item->>'note'), ''), false,
      CASE WHEN v_quantity IS NULL THEN 'to_taste' ELSE 'linear' END, v_index
    );
  END LOOP;

  v_index := 0;
  FOR v_item IN SELECT value FROM jsonb_array_elements(_steps) AS items(value) LOOP
    v_index := v_index + 1;
    v_instruction := btrim(v_item #>> '{}');
    IF v_instruction = '' THEN
      RAISE EXCEPTION 'Instrução de preparo obrigatória' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.recipe_steps(recipe_id, step_number, instruction)
    VALUES (v_recipe_id, v_index, v_instruction);
  END LOOP;

  RETURN QUERY SELECT v_recipe_id, v_slug;
END;
$$;

REVOKE ALL ON FUNCTION public.save_recipe_draft(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_draft(uuid, jsonb, jsonb, jsonb) TO authenticated;
