-- Receipts survive item edits and deletions. The key belongs to a space,
-- not to an individual member; only deletion of the space removes it.
CREATE TABLE IF NOT EXISTS public.space_recipe_generations (
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  generation_reference uuid NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  item_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, generation_reference)
);

-- Snapshots retain the original identifiers and title if the recipe or child
-- is later edited or deleted. Live FKs become null rather than blocking those
-- pre-existing operations. Removing the shared item removes its origins.
CREATE TABLE IF NOT EXISTS public.space_recipe_item_origins (
  item_id uuid NOT NULL REFERENCES public.space_items(id) ON DELETE CASCADE,
  sort_order integer NOT NULL CHECK (sort_order > 0),
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  recipe_ingredient_id uuid REFERENCES public.recipe_ingredients(id) ON DELETE SET NULL,
  recipe_id_snapshot uuid NOT NULL,
  recipe_ingredient_id_snapshot uuid NOT NULL,
  ingredient_id_snapshot uuid NOT NULL,
  recipe_title text NOT NULL,
  required_quantity numeric,
  unit text NOT NULL,
  PRIMARY KEY (item_id, sort_order)
);

ALTER TABLE public.space_recipe_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.space_recipe_item_origins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS space_recipe_generations_read ON public.space_recipe_generations;
CREATE POLICY space_recipe_generations_read ON public.space_recipe_generations
  FOR SELECT TO authenticated USING (public.is_space_member(space_id, auth.uid()));
DROP POLICY IF EXISTS space_recipe_item_origins_read ON public.space_recipe_item_origins;
CREATE POLICY space_recipe_item_origins_read ON public.space_recipe_item_origins
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.space_items i
      WHERE i.id = space_recipe_item_origins.item_id
        AND public.is_space_member(i.space_id, auth.uid()))
  );
REVOKE ALL ON public.space_recipe_generations, public.space_recipe_item_origins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.space_recipe_generations, public.space_recipe_item_origins TO authenticated;

CREATE OR REPLACE FUNCTION public.add_recipe_items_to_space(
  p_space_id uuid, p_generation_reference uuid, p_items jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_new boolean;
  v_ids uuid[] := '{}';
  v_item jsonb;
  v_origin jsonb;
  v_key text;
  v_item_id uuid;
  v_recipe_id uuid;
  v_recipe_ingredient_id uuid;
  v_ingredient_id uuid;
  v_group_ingredient_id uuid;
  v_title text;
  v_quantity numeric;
  v_order integer;
BEGIN
  -- The membership row lock prevents removal while the operation commits.
  IF v_actor IS NULL OR p_space_id IS NULL OR p_generation_reference IS NULL THEN
    RAISE EXCEPTION 'Space membership required' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.space_members m
    WHERE m.space_id = p_space_id AND m.user_id = v_actor FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Space membership required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Expected 1 to 200 items' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.space_recipe_generations(space_id,generation_reference,created_by)
    VALUES (p_space_id,p_generation_reference,v_actor)
    ON CONFLICT (space_id,generation_reference) DO NOTHING
    RETURNING true INTO v_new;
  IF NOT coalesce(v_new,false) THEN
    -- Never inspect or recreate existing items, even if the caller changed
    -- its payload or the source recipe has since been unpublished/deleted.
    SELECT item_ids INTO STRICT v_ids FROM public.space_recipe_generations
      WHERE space_id=p_space_id AND generation_reference=p_generation_reference;
    RETURN jsonb_build_object('created',false,'item_ids',to_jsonb(v_ids));
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Invalid item' USING ERRCODE = '22023';
    END IF;
    FOR v_key IN SELECT jsonb_object_keys(v_item) LOOP
      IF v_key <> ALL (ARRAY['name','quantity','unit','category','recipeOrigins']) THEN
        RAISE EXCEPTION 'Unknown item field: %',v_key USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF jsonb_typeof(v_item->'name') IS DISTINCT FROM 'string'
      OR char_length(btrim(v_item->>'name')) NOT BETWEEN 1 AND 120
      OR char_length(v_item->>'name') > 120
      OR jsonb_typeof(v_item->'quantity') IS DISTINCT FROM 'number'
      OR coalesce(jsonb_typeof(v_item->'unit'),'missing') NOT IN ('string','null')
      OR coalesce(jsonb_typeof(v_item->'category'),'missing') NOT IN ('string','null')
      OR char_length(coalesce(v_item->>'unit','')) > 40
      OR char_length(coalesce(v_item->>'category','')) > 120
      OR jsonb_typeof(v_item->'recipeOrigins') IS DISTINCT FROM 'array'
      OR jsonb_array_length(v_item->'recipeOrigins') NOT BETWEEN 1 AND 100 THEN
      RAISE EXCEPTION 'Invalid item fields' USING ERRCODE = '22023';
    END IF;
    v_quantity := (v_item->>'quantity')::numeric;
    IF v_quantity <= 0 OR v_quantity > 99999999999.999 OR v_quantity <> round(v_quantity,3) THEN
      RAISE EXCEPTION 'Invalid item quantity' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.space_items(space_id,name,quantity,unit,category,added_by,updated_by)
      VALUES (p_space_id,v_item->>'name',v_quantity,v_item->>'unit',v_item->>'category',v_actor,v_actor)
      RETURNING id INTO v_item_id;
    v_ids := array_append(v_ids,v_item_id);
    v_order := 0;
    v_group_ingredient_id := NULL;
    FOR v_origin IN SELECT value FROM jsonb_array_elements(v_item->'recipeOrigins') LOOP
      IF jsonb_typeof(v_origin) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Invalid origin' USING ERRCODE = '22023';
      END IF;
      FOR v_key IN SELECT jsonb_object_keys(v_origin) LOOP
        IF v_key <> ALL (ARRAY['recipeId','recipeIngredientId','requiredQuantity','unit']) THEN
          RAISE EXCEPTION 'Unknown origin field: %',v_key USING ERRCODE = '22023';
        END IF;
      END LOOP;
      IF jsonb_typeof(v_origin->'recipeId') IS DISTINCT FROM 'string'
        OR jsonb_typeof(v_origin->'recipeIngredientId') IS DISTINCT FROM 'string'
        OR coalesce(jsonb_typeof(v_origin->'requiredQuantity'),'missing') NOT IN ('number','null')
        OR jsonb_typeof(v_origin->'unit') IS DISTINCT FROM 'string'
        OR char_length(btrim(v_origin->>'unit')) NOT BETWEEN 1 AND 40
        OR char_length(v_origin->>'unit') > 40 THEN
        RAISE EXCEPTION 'Invalid origin fields' USING ERRCODE = '22023';
      END IF;
      v_quantity := (v_origin->>'requiredQuantity')::numeric;
      IF v_quantity IS NOT NULL AND (v_quantity < 0 OR v_quantity > 99999999999.999 OR v_quantity <> round(v_quantity,3)) THEN
        RAISE EXCEPTION 'Invalid origin quantity' USING ERRCODE = '22023';
      END IF;
      v_recipe_id := (v_origin->>'recipeId')::uuid;
      v_recipe_ingredient_id := (v_origin->>'recipeIngredientId')::uuid;
      SELECT r.title,ri.ingredient_id INTO v_title,v_ingredient_id
      FROM public.recipes r JOIN public.recipe_ingredients ri ON ri.recipe_id=r.id
      WHERE r.id=v_recipe_id AND ri.id=v_recipe_ingredient_id
        AND r.status='published' AND r.verification_status='verified'
      FOR SHARE OF r,ri;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Origin recipe or ingredient unavailable' USING ERRCODE = '22023';
      END IF;
      IF v_group_ingredient_id IS NOT NULL AND v_group_ingredient_id <> v_ingredient_id THEN
        RAISE EXCEPTION 'Origins refer to different ingredients' USING ERRCODE = '22023';
      END IF;
      v_group_ingredient_id := v_ingredient_id;
      v_order := v_order+1;
      INSERT INTO public.space_recipe_item_origins(
        item_id,sort_order,recipe_id,recipe_ingredient_id,recipe_id_snapshot,
        recipe_ingredient_id_snapshot,ingredient_id_snapshot,recipe_title,required_quantity,unit
      ) VALUES (
        v_item_id,v_order,v_recipe_id,v_recipe_ingredient_id,v_recipe_id,
        v_recipe_ingredient_id,v_ingredient_id,v_title,v_quantity,v_origin->>'unit'
      );
    END LOOP;
  END LOOP;
  UPDATE public.space_recipe_generations SET item_ids=v_ids
    WHERE space_id=p_space_id AND generation_reference=p_generation_reference;
  RETURN jsonb_build_object('created',true,'item_ids',to_jsonb(v_ids));
END $$;
REVOKE ALL ON FUNCTION public.add_recipe_items_to_space(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_recipe_items_to_space(uuid,uuid,jsonb) TO authenticated;
