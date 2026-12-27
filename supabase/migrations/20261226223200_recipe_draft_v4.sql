-- Version 4 is independent of v2/v3: those functions normalize full-form
-- payloads and therefore cannot implement lossless partial updates.
CREATE OR REPLACE FUNCTION public.save_recipe_draft_v4(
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
  v_status text;
  v_item jsonb;
  v_key text;
  v_kind text;
  v_items jsonb;
  v_ids uuid[];
  v_child_id uuid;
  v_original_orders jsonb;
  v_target_orders integer[];
  v_target integer;
  v_index integer;
  v_needs_shift boolean;
  v_min bigint;
  v_max bigint;
  v_offset bigint;
  v_ingredient_id uuid;
  v_ingredient_name text;
  v_canonical_name text;
  v_normalized_name text;
  v_unit_id uuid;
  v_quantity numeric;
  v_source_id uuid;
  v_category_ids uuid[] := ARRAY[]::uuid[];
  v_category_id uuid;
  v_slug text;
  v_token uuid;
BEGIN
  IF NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem salvar receitas' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_recipe) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Dados da receita inválidos' USING ERRCODE = '22023';
  END IF;
  FOR v_key IN SELECT jsonb_object_keys(_recipe) LOOP
    IF v_key <> ALL (ARRAY[
      'slug','title','description','image_url','preparation_time','cooking_time',
      'original_servings','difficulty','tips','source_id','category_ids','references'
    ]) THEN
      RAISE EXCEPTION 'Campo de receita desconhecido: %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;
  FOREACH v_key IN ARRAY ARRAY['slug','title','difficulty'] LOOP
    IF _recipe ? v_key AND
      (jsonb_typeof(_recipe->v_key) IS DISTINCT FROM 'string' OR btrim(_recipe->>v_key) = '') THEN
      RAISE EXCEPTION 'Campo obrigatório inválido: %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF _recipe ? 'difficulty' AND _recipe->>'difficulty' NOT IN ('Fácil','Média','Difícil') THEN
    RAISE EXCEPTION 'Dificuldade inválida' USING ERRCODE = '22023';
  END IF;
  FOREACH v_key IN ARRAY ARRAY['description','image_url','tips'] LOOP
    IF _recipe ? v_key AND jsonb_typeof(_recipe->v_key) NOT IN ('string','null') THEN
      RAISE EXCEPTION 'Campo de texto inválido: %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;
  FOREACH v_key IN ARRAY ARRAY['preparation_time','cooking_time','original_servings'] LOOP
    IF _recipe ? v_key THEN
      IF jsonb_typeof(_recipe->v_key) IS DISTINCT FROM 'number'
        OR (_recipe->>v_key)::numeric <> trunc((_recipe->>v_key)::numeric)
        OR (_recipe->>v_key)::numeric > 2147483647
        OR (_recipe->>v_key)::numeric < (CASE WHEN v_key = 'original_servings' THEN 1 ELSE 0 END) THEN
        RAISE EXCEPTION 'Campo numérico inválido: %', v_key USING ERRCODE = '22023';
      END IF;
    END IF;
  END LOOP;
  IF _recipe ? 'source_id' THEN
    IF jsonb_typeof(_recipe->'source_id') NOT IN ('string','null') THEN
      RAISE EXCEPTION 'Fonte editorial inválida' USING ERRCODE = '22023';
    END IF;
    v_source_id := (_recipe->>'source_id')::uuid;
    IF v_source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.recipe_sources s WHERE s.id = v_source_id) THEN
      RAISE EXCEPTION 'Fonte editorial não encontrada' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF _recipe ? 'category_ids' THEN
    IF jsonb_typeof(_recipe->'category_ids') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Categorias inválidas' USING ERRCODE = '22023';
    END IF;
    FOR v_item IN SELECT value FROM jsonb_array_elements(_recipe->'category_ids') LOOP
      IF jsonb_typeof(v_item) IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Categoria inválida' USING ERRCODE = '22023';
      END IF;
      v_category_id := (v_item #>> '{}')::uuid;
      IF v_category_id = ANY(v_category_ids)
        OR NOT EXISTS (SELECT 1 FROM public.recipe_categories c WHERE c.id = v_category_id) THEN
        RAISE EXCEPTION 'Categoria repetida ou inexistente' USING ERRCODE = '22023';
      END IF;
      v_category_ids := array_append(v_category_ids, v_category_id);
    END LOOP;
  END IF;
  IF _recipe ? 'references' AND jsonb_typeof(_recipe->'references') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Referências inválidas' USING ERRCODE = '22023';
  END IF;
  IF _ingredients IS NOT NULL AND jsonb_typeof(_ingredients) IS DISTINCT FROM 'null'
    AND jsonb_typeof(_ingredients) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Ingredientes inválidos' USING ERRCODE = '22023';
  END IF;
  IF _steps IS NOT NULL AND jsonb_typeof(_steps) IS DISTINCT FROM 'null'
    AND jsonb_typeof(_steps) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Etapas inválidas' USING ERRCODE = '22023';
  END IF;
  IF _recipe_id IS NULL THEN
    IF _expected_token IS NOT NULL OR NOT (_recipe ?& ARRAY['slug','title','original_servings','difficulty'])
      OR _ingredients IS NULL OR jsonb_typeof(_ingredients) IS DISTINCT FROM 'array'
      OR _steps IS NULL OR jsonb_typeof(_steps) IS DISTINCT FROM 'array'
      OR jsonb_array_length(_ingredients) = 0 OR jsonb_array_length(_steps) = 0 THEN
      RAISE EXCEPTION 'Dados de criação incompletos' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.recipes(
      slug,title,description,image_url,preparation_time,cooking_time,original_servings,difficulty,tips,source_id,created_by
    ) VALUES (
      _recipe->>'slug', _recipe->>'title', _recipe->>'description', _recipe->>'image_url',
      coalesce((_recipe->>'preparation_time')::numeric::integer,0),
      coalesce((_recipe->>'cooking_time')::numeric::integer,0),
      (_recipe->>'original_servings')::numeric::integer, _recipe->>'difficulty',
      _recipe->>'tips', v_source_id, auth.uid()
    ) RETURNING recipes.id INTO v_recipe_id;
  ELSE
    IF _expected_token IS NULL THEN
      RAISE EXCEPTION 'Token de edição obrigatório' USING ERRCODE = '40001';
    END IF;
    UPDATE public.recipes r SET
      slug = CASE WHEN _recipe ? 'slug' THEN _recipe->>'slug' ELSE r.slug END,
      title = CASE WHEN _recipe ? 'title' THEN _recipe->>'title' ELSE r.title END,
      description = CASE WHEN _recipe ? 'description' THEN _recipe->>'description' ELSE r.description END,
      image_url = CASE WHEN _recipe ? 'image_url' THEN _recipe->>'image_url' ELSE r.image_url END,
      tips = CASE WHEN _recipe ? 'tips' THEN _recipe->>'tips' ELSE r.tips END,
      preparation_time = CASE WHEN _recipe ? 'preparation_time' THEN (_recipe->>'preparation_time')::numeric::integer ELSE r.preparation_time END,
      cooking_time = CASE WHEN _recipe ? 'cooking_time' THEN (_recipe->>'cooking_time')::numeric::integer ELSE r.cooking_time END,
      original_servings = CASE WHEN _recipe ? 'original_servings' THEN (_recipe->>'original_servings')::numeric::integer ELSE r.original_servings END,
      difficulty = CASE WHEN _recipe ? 'difficulty' THEN _recipe->>'difficulty' ELSE r.difficulty END,
      source_id = CASE WHEN _recipe ? 'source_id' THEN v_source_id ELSE r.source_id END,
      updated_at = now()
    WHERE r.id = v_recipe_id AND r.edit_token = _expected_token
    RETURNING r.status INTO v_status;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = v_recipe_id) THEN
        RAISE EXCEPTION 'A receita foi alterada por outra sessão; recarregue antes de salvar' USING ERRCODE = '40001';
      END IF;
      RAISE EXCEPTION 'Receita não encontrada' USING ERRCODE = 'P0002';
    END IF;
    IF v_status = 'published' THEN
      RAISE EXCEPTION 'Arquive a receita antes de editar seu conteúdo' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF _recipe ? 'category_ids' THEN
    DELETE FROM public.recipe_category_links l
    WHERE l.recipe_id = v_recipe_id AND NOT (l.category_id = ANY(v_category_ids));
    FOREACH v_category_id IN ARRAY v_category_ids LOOP
      INSERT INTO public.recipe_category_links(recipe_id,category_id)
      VALUES (v_recipe_id,v_category_id) ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  -- Arrays are complete child sets, but their array position is not the
  -- persisted order. Existing IDs retain their stored order unless the
  -- corresponding order property is explicitly supplied.
  FOREACH v_kind IN ARRAY ARRAY['ingredient','step','reference'] LOOP
    v_items := CASE v_kind
      WHEN 'ingredient' THEN _ingredients
      WHEN 'step' THEN _steps
      ELSE _recipe->'references'
    END;
    IF v_items IS NULL OR jsonb_typeof(v_items) = 'null' THEN
      CONTINUE;
    END IF;
    IF v_kind <> 'reference' AND jsonb_array_length(v_items) = 0 THEN
      RAISE EXCEPTION 'A receita precisa de ingredientes e etapas' USING ERRCODE = '22023';
    END IF;

    IF v_kind = 'ingredient' THEN
      SELECT coalesce(jsonb_object_agg(ri.id::text,ri.sort_order),'{}'::jsonb)
      INTO v_original_orders FROM public.recipe_ingredients ri WHERE ri.recipe_id = v_recipe_id;
    ELSIF v_kind = 'step' THEN
      SELECT coalesce(jsonb_object_agg(rs.id::text,rs.step_number),'{}'::jsonb)
      INTO v_original_orders FROM public.recipe_steps rs WHERE rs.recipe_id = v_recipe_id;
    ELSE
      SELECT coalesce(jsonb_object_agg(rr.id::text,rr.sort_order),'{}'::jsonb)
      INTO v_original_orders FROM public.recipe_references rr WHERE rr.recipe_id = v_recipe_id;
    END IF;
    v_ids := ARRAY[]::uuid[];
    v_target_orders := ARRAY[]::integer[];
    v_needs_shift := false;

    -- Check identities, ownership and all desired positions before mutation.
    FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) LOOP
      IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Filho editorial inválido: %', v_kind USING ERRCODE = '22023';
      END IF;
      FOR v_key IN SELECT jsonb_object_keys(v_item) LOOP
        IF (v_kind = 'ingredient' AND v_key <> ALL (ARRAY[
              'id','name','quantity','unit','note','original_description','optional','scaling_rule','sort_order'
            ]))
          OR (v_kind = 'step' AND v_key <> ALL (ARRAY['id','instruction','duration','image_url','step_number']))
          OR (v_kind = 'reference' AND v_key <> ALL (ARRAY['id','source_id','locator','note','sort_order'])) THEN
          RAISE EXCEPTION 'Campo desconhecido em %: %', v_kind, v_key USING ERRCODE = '22023';
        END IF;
      END LOOP;
      v_child_id := NULL;
      IF v_item ? 'id' THEN
        IF jsonb_typeof(v_item->'id') IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION 'ID de filho inválido' USING ERRCODE = '22023';
        END IF;
        v_child_id := (v_item->>'id')::uuid;
        IF NOT (v_original_orders ? v_child_id::text) OR v_child_id = ANY(v_ids) THEN
          RAISE EXCEPTION 'ID de % repetido ou não pertence à receita', v_kind USING ERRCODE = '22023';
        END IF;
        v_ids := array_append(v_ids,v_child_id);
      END IF;
      v_key := CASE WHEN v_kind = 'step' THEN 'step_number' ELSE 'sort_order' END;
      IF v_item ? v_key THEN
        IF jsonb_typeof(v_item->v_key) IS DISTINCT FROM 'number'
          OR (v_item->>v_key)::numeric <> trunc((v_item->>v_key)::numeric)
          OR (v_item->>v_key)::numeric > 2147483647
          OR (v_item->>v_key)::numeric < (CASE WHEN v_kind = 'ingredient' THEN -2147483648 ELSE 1 END) THEN
          RAISE EXCEPTION 'Ordem inválida em %', v_kind USING ERRCODE = '22023';
        END IF;
        v_target := (v_item->>v_key)::numeric::integer;
      ELSIF v_child_id IS NOT NULL THEN
        v_target := (v_original_orders->>v_child_id::text)::integer;
      ELSE
        RAISE EXCEPTION 'Ordem obrigatória para novo item %', v_kind USING ERRCODE = '22023';
      END IF;
      IF v_target = ANY(v_target_orders) THEN
        RAISE EXCEPTION 'Ordem repetida em %', v_kind USING ERRCODE = '22023';
      END IF;
      v_target_orders := array_append(v_target_orders,v_target);
      IF v_child_id IS NOT NULL AND v_target <> (v_original_orders->>v_child_id::text)::integer THEN
        v_needs_shift := true;
      END IF;
    END LOOP;

    IF v_kind = 'ingredient' THEN
      DELETE FROM public.recipe_ingredients ri WHERE ri.recipe_id = v_recipe_id AND NOT (ri.id = ANY(v_ids));
      SELECT min(ri.sort_order)::bigint,max(ri.sort_order)::bigint INTO v_min,v_max
      FROM public.recipe_ingredients ri WHERE ri.recipe_id = v_recipe_id;
    ELSIF v_kind = 'step' THEN
      DELETE FROM public.recipe_steps rs WHERE rs.recipe_id = v_recipe_id AND NOT (rs.id = ANY(v_ids));
      SELECT min(rs.step_number)::bigint,max(rs.step_number)::bigint INTO v_min,v_max
      FROM public.recipe_steps rs WHERE rs.recipe_id = v_recipe_id;
    ELSE
      DELETE FROM public.recipe_references rr WHERE rr.recipe_id = v_recipe_id AND NOT (rr.id = ANY(v_ids));
      SELECT min(rr.sort_order)::bigint,max(rr.sort_order)::bigint INTO v_min,v_max
      FROM public.recipe_references rr WHERE rr.recipe_id = v_recipe_id;
    END IF;
    IF v_needs_shift AND v_min IS NOT NULL THEN
      SELECT greatest(v_max,max(t.value)::bigint) - v_min + 1
      INTO v_offset FROM unnest(v_target_orders) AS t(value);
      IF v_max + v_offset > 2147483647 THEN
        RAISE EXCEPTION 'Ordem fora do limite para reordenar %', v_kind USING ERRCODE = '22003';
      END IF;
      IF v_kind = 'ingredient' THEN
        UPDATE public.recipe_ingredients ri SET sort_order = (ri.sort_order::bigint + v_offset)::integer
        WHERE ri.recipe_id = v_recipe_id;
      ELSIF v_kind = 'step' THEN
        UPDATE public.recipe_steps rs SET step_number = (rs.step_number::bigint + v_offset)::integer
        WHERE rs.recipe_id = v_recipe_id;
      ELSE
        UPDATE public.recipe_references rr SET sort_order = (rr.sort_order::bigint + v_offset)::integer
        WHERE rr.recipe_id = v_recipe_id;
      END IF;
    END IF;

    v_index := 0;
    FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) LOOP
      v_index := v_index + 1;
      v_target := v_target_orders[v_index];
      v_child_id := CASE WHEN v_item ? 'id' THEN (v_item->>'id')::uuid ELSE NULL END;

      IF v_kind = 'ingredient' THEN
        IF v_child_id IS NULL AND NOT (v_item ?& ARRAY['name','quantity','unit']) THEN
          RAISE EXCEPTION 'Nome, quantidade e unidade obrigatórios para novo ingrediente' USING ERRCODE = '22023';
        END IF;
        v_ingredient_id := NULL;
        IF v_item ? 'name' THEN
          IF jsonb_typeof(v_item->'name') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Nome de ingrediente inválido' USING ERRCODE = '22023';
          END IF;
          v_ingredient_name := v_item->>'name';

          -- A legacy catalog row may have an inconsistent normalized_name.
          -- An unchanged exact name must keep the original ingredient_id.
          IF v_child_id IS NOT NULL THEN
            SELECT i.id INTO v_ingredient_id
            FROM public.recipe_ingredients ri
            JOIN public.ingredients i ON i.id = ri.ingredient_id
            WHERE ri.id = v_child_id AND ri.recipe_id = v_recipe_id
              AND convert_to(i.canonical_name, 'UTF8') = convert_to(v_ingredient_name, 'UTF8')
            FOR SHARE OF i;
          END IF;

          IF v_ingredient_id IS NULL THEN
            IF btrim(v_ingredient_name, E' \t\n\r') = '' THEN
              RAISE EXCEPTION 'Nome de ingrediente inválido' USING ERRCODE = '22023';
            END IF;
            -- normalized_name is the real catalog key, not an invented key;
            -- canonical_name remains exactly the explicit input, including
            -- any surrounding spaces. A uniqueness conflict never authorizes
            -- silently changing that input or updating the shared catalog.
            v_normalized_name := public.recipe_normalize(v_ingredient_name);
            INSERT INTO public.ingredients(canonical_name,normalized_name)
            VALUES (v_ingredient_name,v_normalized_name)
            ON CONFLICT (normalized_name) DO NOTHING;
            SELECT i.id,i.canonical_name INTO v_ingredient_id,v_canonical_name
            FROM public.ingredients i
            WHERE i.normalized_name = v_normalized_name
            FOR SHARE;
            IF NOT FOUND THEN
              RAISE EXCEPTION 'Catálogo de ingredientes mudou; tente novamente'
                USING ERRCODE = '40001';
            END IF;
            IF convert_to(v_canonical_name, 'UTF8') <> convert_to(v_ingredient_name, 'UTF8') THEN
              RAISE EXCEPTION 'Nome de ingrediente conflita com nome canônico cadastrado: %', v_canonical_name
                USING ERRCODE = '22023';
            END IF;
          END IF;
        END IF;
        v_quantity := NULL;
        IF v_item ? 'quantity' THEN
          IF jsonb_typeof(v_item->'quantity') NOT IN ('number','null') THEN
            RAISE EXCEPTION 'Quantidade inválida' USING ERRCODE = '22023';
          END IF;
          v_quantity := (v_item->>'quantity')::numeric;
          -- Reject values that numeric(14,3) would round or overflow.
          -- Numeric equality permits insignificant trailing zeroes.
          IF v_quantity IS NOT NULL AND (
            v_quantity <= 0 OR v_quantity > 99999999999.999
            OR v_quantity <> trunc(v_quantity, 3)
          ) THEN
            RAISE EXCEPTION 'Quantidade deve ser positiva e exata em numeric(14,3)'
              USING ERRCODE = '22023';
          END IF;
        END IF;
        v_unit_id := NULL;
        IF v_item ? 'unit' THEN
          IF jsonb_typeof(v_item->'unit') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Unidade inválida' USING ERRCODE = '22023';
          END IF;
          SELECT u.id INTO v_unit_id FROM public.measurement_units u WHERE u.code = v_item->>'unit';
          IF v_unit_id IS NULL THEN
            RAISE EXCEPTION 'Unidade não cadastrada' USING ERRCODE = '22023';
          END IF;
        END IF;
        FOREACH v_key IN ARRAY ARRAY['note','original_description'] LOOP
          IF v_item ? v_key AND jsonb_typeof(v_item->v_key) NOT IN ('string','null') THEN
            RAISE EXCEPTION 'Texto de ingrediente inválido: %', v_key USING ERRCODE = '22023';
          END IF;
        END LOOP;
        IF v_item ? 'optional' AND jsonb_typeof(v_item->'optional') IS DISTINCT FROM 'boolean' THEN
          RAISE EXCEPTION 'Indicador opcional inválido' USING ERRCODE = '22023';
        END IF;
        IF v_item ? 'scaling_rule' AND
          (jsonb_typeof(v_item->'scaling_rule') IS DISTINCT FROM 'string'
            OR v_item->>'scaling_rule' NOT IN ('linear','fixed','to_taste')) THEN
          RAISE EXCEPTION 'Regra de escala inválida' USING ERRCODE = '22023';
        END IF;
        IF v_child_id IS NULL THEN
          INSERT INTO public.recipe_ingredients(
            recipe_id,ingredient_id,quantity,unit_id,preparation_note,original_description,optional,scaling_rule,sort_order
          ) VALUES (
            v_recipe_id,v_ingredient_id,v_quantity,v_unit_id,v_item->>'note',v_item->>'original_description',
            coalesce((v_item->>'optional')::boolean,false),
            coalesce(v_item->>'scaling_rule',CASE WHEN v_quantity IS NULL THEN 'to_taste' ELSE 'linear' END),v_target
          );
        ELSE
          UPDATE public.recipe_ingredients ri SET
            ingredient_id = CASE WHEN v_item ? 'name' THEN v_ingredient_id ELSE ri.ingredient_id END,
            quantity = CASE WHEN v_item ? 'quantity' THEN v_quantity ELSE ri.quantity END,
            unit_id = CASE WHEN v_item ? 'unit' THEN v_unit_id ELSE ri.unit_id END,
            preparation_note = CASE WHEN v_item ? 'note' THEN v_item->>'note' ELSE ri.preparation_note END,
            original_description = CASE WHEN v_item ? 'original_description' THEN v_item->>'original_description' ELSE ri.original_description END,
            optional = CASE WHEN v_item ? 'optional' THEN (v_item->>'optional')::boolean ELSE ri.optional END,
            scaling_rule = CASE WHEN v_item ? 'scaling_rule' THEN v_item->>'scaling_rule' ELSE ri.scaling_rule END,
            sort_order = v_target
          WHERE ri.id = v_child_id AND ri.recipe_id = v_recipe_id;
        END IF;
      ELSIF v_kind = 'step' THEN
        IF v_child_id IS NULL AND NOT (v_item ? 'instruction') THEN
          RAISE EXCEPTION 'Instrução obrigatória para nova etapa' USING ERRCODE = '22023';
        END IF;
        IF v_item ? 'instruction' AND
          (jsonb_typeof(v_item->'instruction') IS DISTINCT FROM 'string'
            OR btrim(v_item->>'instruction', E' \t\n\r') = '') THEN
          RAISE EXCEPTION 'Instrução de preparo inválida' USING ERRCODE = '22023';
        END IF;
        IF v_item ? 'image_url' AND jsonb_typeof(v_item->'image_url') NOT IN ('string','null') THEN
          RAISE EXCEPTION 'Imagem de etapa inválida' USING ERRCODE = '22023';
        END IF;
        IF v_item ? 'duration' AND jsonb_typeof(v_item->'duration') <> 'null' THEN
          IF jsonb_typeof(v_item->'duration') IS DISTINCT FROM 'number'
            OR (v_item->>'duration')::numeric <> trunc((v_item->>'duration')::numeric)
            OR (v_item->>'duration')::numeric NOT BETWEEN -2147483648 AND 2147483647 THEN
            RAISE EXCEPTION 'Duração inválida' USING ERRCODE = '22023';
          END IF;
        END IF;
        IF v_child_id IS NULL THEN
          INSERT INTO public.recipe_steps(recipe_id,step_number,instruction,duration,image_url)
          VALUES (v_recipe_id,v_target,v_item->>'instruction',(v_item->>'duration')::numeric::integer,v_item->>'image_url');
        ELSE
          UPDATE public.recipe_steps rs SET
            instruction = CASE WHEN v_item ? 'instruction' THEN v_item->>'instruction' ELSE rs.instruction END,
            duration = CASE WHEN v_item ? 'duration' THEN (v_item->>'duration')::numeric::integer ELSE rs.duration END,
            image_url = CASE WHEN v_item ? 'image_url' THEN v_item->>'image_url' ELSE rs.image_url END,
            step_number = v_target
          WHERE rs.id = v_child_id AND rs.recipe_id = v_recipe_id;
        END IF;
      ELSE
        IF v_child_id IS NULL AND NOT (v_item ? 'source_id') THEN
          RAISE EXCEPTION 'Fonte obrigatória para nova referência' USING ERRCODE = '22023';
        END IF;
        v_source_id := NULL;
        IF v_item ? 'source_id' THEN
          IF jsonb_typeof(v_item->'source_id') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Fonte da referência inválida' USING ERRCODE = '22023';
          END IF;
          v_source_id := (v_item->>'source_id')::uuid;
          IF NOT EXISTS (SELECT 1 FROM public.recipe_sources s WHERE s.id = v_source_id) THEN
            RAISE EXCEPTION 'Fonte da referência não encontrada' USING ERRCODE = '22023';
          END IF;
        END IF;
        FOREACH v_key IN ARRAY ARRAY['locator','note'] LOOP
          IF v_item ? v_key AND jsonb_typeof(v_item->v_key) NOT IN ('string','null') THEN
            RAISE EXCEPTION 'Texto de referência inválido: %', v_key USING ERRCODE = '22023';
          END IF;
        END LOOP;
        IF v_child_id IS NULL THEN
          INSERT INTO public.recipe_references(recipe_id,source_id,locator,note,sort_order)
          VALUES (v_recipe_id,v_source_id,v_item->>'locator',v_item->>'note',v_target);
        ELSE
          UPDATE public.recipe_references rr SET
            source_id = CASE WHEN v_item ? 'source_id' THEN v_source_id ELSE rr.source_id END,
            locator = CASE WHEN v_item ? 'locator' THEN v_item->>'locator' ELSE rr.locator END,
            note = CASE WHEN v_item ? 'note' THEN v_item->>'note' ELSE rr.note END,
            sort_order = v_target
          WHERE rr.id = v_child_id AND rr.recipe_id = v_recipe_id;
        END IF;
      END IF;
    END LOOP;
  END LOOP;
  SELECT r.slug,r.edit_token INTO v_slug,v_token FROM public.recipes r WHERE r.id = v_recipe_id;
  RETURN QUERY SELECT v_recipe_id,v_slug,v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.save_recipe_draft_v4(uuid,uuid,jsonb,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_draft_v4(uuid,uuid,jsonb,jsonb,jsonb) TO authenticated;
