CREATE TABLE IF NOT EXISTS public.recipe_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES public.recipe_sources(id) ON DELETE RESTRICT,
  locator text,
  note text,
  sort_order integer NOT NULL CHECK (sort_order > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipe_id, sort_order)
);

CREATE INDEX IF NOT EXISTS recipe_references_recipe_order
  ON public.recipe_references(recipe_id, sort_order);

ALTER TABLE public.recipe_references ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recipe_references_read ON public.recipe_references;
CREATE POLICY recipe_references_read ON public.recipe_references
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.recipes r
    WHERE r.id = recipe_references.recipe_id
  ));

DROP POLICY IF EXISTS recipe_references_admin ON public.recipe_references;
CREATE POLICY recipe_references_admin ON public.recipe_references
  FOR ALL TO authenticated
  USING (public.is_recipe_admin())
  WITH CHECK (public.is_recipe_admin());

REVOKE ALL ON TABLE public.recipe_references FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.recipe_references TO authenticated;
GRANT ALL ON TABLE public.recipe_references TO service_role;

-- Promote already selected primary sources to references without deriving any
-- reference from free text. Keep an existing reference's identity and locator.
INSERT INTO public.recipe_references(recipe_id, source_id, sort_order)
SELECT r.id, r.source_id,
  coalesce((
    SELECT max(rr.sort_order) + 1
    FROM public.recipe_references rr
    WHERE rr.recipe_id = r.id
  ), 1)
FROM public.recipes r
WHERE r.source_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.recipe_references rr
    WHERE rr.recipe_id = r.id
      AND rr.source_id = r.source_id
      AND rr.locator IS NULL
  )
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.rotate_recipe_editorial_token()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE public.recipes
    SET updated_at = now()
    WHERE id = OLD.recipe_id;
  END IF;
  IF TG_OP <> 'DELETE'
    AND (TG_OP <> 'UPDATE' OR NEW.recipe_id IS DISTINCT FROM OLD.recipe_id) THEN
    UPDATE public.recipes
    SET updated_at = now()
    WHERE id = NEW.recipe_id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_recipe_editorial_token() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS recipe_category_links_rotate_edit_token ON public.recipe_category_links;
CREATE TRIGGER recipe_category_links_rotate_edit_token
  AFTER INSERT OR UPDATE OR DELETE ON public.recipe_category_links
  FOR EACH ROW EXECUTE FUNCTION public.rotate_recipe_editorial_token();

DROP TRIGGER IF EXISTS recipe_references_rotate_edit_token ON public.recipe_references;
CREATE TRIGGER recipe_references_rotate_edit_token
  AFTER INSERT OR UPDATE OR DELETE ON public.recipe_references
  FOR EACH ROW EXECUTE FUNCTION public.rotate_recipe_editorial_token();

CREATE OR REPLACE FUNCTION public.save_recipe_draft_v3(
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
  v_saved record;
  v_recipe_id uuid;
  v_edit_token uuid;
  v_recipe_source_id uuid;
  v_category_id uuid;
  v_category_text text;
  v_category_ids uuid[] := ARRAY[]::uuid[];
  v_reference_item jsonb;
  v_reference_id uuid;
  v_reference_source_id uuid;
  v_reference_ids uuid[] := ARRAY[]::uuid[];
  v_order integer := 0;
  v_max_order bigint;
  v_min_order bigint;
  v_order_count bigint;
  v_offset bigint;
BEGIN
  IF NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem salvar receitas'
      USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_recipe) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Dados da receita incompletos' USING ERRCODE = '22023';
  END IF;

  IF _recipe ? 'category_ids' THEN
    IF jsonb_typeof(_recipe->'category_ids') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'category_ids deve ser uma lista de IDs' USING ERRCODE = '22023';
    END IF;
    FOR v_category_text IN
      SELECT values.value FROM jsonb_array_elements_text(_recipe->'category_ids') AS values(value)
    LOOP
      IF v_category_text IS NULL OR btrim(v_category_text) = '' THEN
        RAISE EXCEPTION 'ID de categoria inválido' USING ERRCODE = '22023';
      END IF;
      v_category_id := v_category_text::uuid;
      IF v_category_id = ANY(v_category_ids) THEN
        RAISE EXCEPTION 'Categoria repetida' USING ERRCODE = '22023';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.recipe_categories c WHERE c.id = v_category_id
      ) THEN
        RAISE EXCEPTION 'Categoria não encontrada' USING ERRCODE = '22023';
      END IF;
      v_category_ids := array_append(v_category_ids, v_category_id);
    END LOOP;
  END IF;

  IF _recipe ? 'references'
    AND jsonb_typeof(_recipe->'references') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'references deve ser uma lista' USING ERRCODE = '22023';
  END IF;

  IF _recipe ? 'source_id' THEN
    IF jsonb_typeof(_recipe->'source_id') = 'null' THEN
      v_recipe_source_id := NULL;
    ELSIF jsonb_typeof(_recipe->'source_id') = 'string'
      AND btrim(_recipe->>'source_id') <> '' THEN
      v_recipe_source_id := (_recipe->>'source_id')::uuid;
      IF NOT EXISTS (
        SELECT 1 FROM public.recipe_sources s WHERE s.id = v_recipe_source_id
      ) THEN
        RAISE EXCEPTION 'Fonte editorial não encontrada' USING ERRCODE = '22023';
      END IF;
    ELSE
      RAISE EXCEPTION 'source_id deve ser um ID existente ou null' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_saved
  FROM public.save_recipe_draft_v2(
    _recipe_id, _expected_token, _recipe, _ingredients, _steps
  );
  v_recipe_id := v_saved.id;

  IF _recipe ? 'category_ids' THEN
    DELETE FROM public.recipe_category_links l
    WHERE l.recipe_id = v_recipe_id
      AND NOT (l.category_id = ANY(v_category_ids));
    FOREACH v_category_id IN ARRAY v_category_ids LOOP
      INSERT INTO public.recipe_category_links(recipe_id, category_id)
      VALUES (v_recipe_id, v_category_id)
      ON CONFLICT (recipe_id, category_id) DO NOTHING;
    END LOOP;
  END IF;

  IF _recipe ? 'source_id' THEN
    UPDATE public.recipes
    SET source_id = v_recipe_source_id, updated_at = now()
    WHERE recipes.id = v_recipe_id
      AND recipes.source_id IS DISTINCT FROM v_recipe_source_id;
  END IF;

  IF _recipe ? 'references' THEN
    SELECT coalesce(max(sort_order)::bigint, 0),
           coalesce(min(sort_order)::bigint, 0),
           count(*)::bigint
      INTO v_max_order, v_min_order, v_order_count
    FROM public.recipe_references rr
    WHERE rr.recipe_id = v_recipe_id;
    IF v_order_count > 0 THEN
      v_offset := greatest(v_max_order, jsonb_array_length(_recipe->'references')::bigint)
        - v_min_order + 1;
      IF v_max_order + v_offset > 2147483647 THEN
        RAISE EXCEPTION 'Ordem das referências fora do limite suportado' USING ERRCODE = '22003';
      END IF;
      UPDATE public.recipe_references
      SET sort_order = (sort_order::bigint + v_offset)::integer
      WHERE recipe_id = v_recipe_id;
    END IF;

    FOR v_reference_item IN
      SELECT items.value FROM jsonb_array_elements(_recipe->'references') AS items(value)
    LOOP
      v_order := v_order + 1;
      IF jsonb_typeof(v_reference_item) IS DISTINCT FROM 'object'
        OR jsonb_typeof(v_reference_item->'source_id') IS DISTINCT FROM 'string'
        OR btrim(v_reference_item->>'source_id') = '' THEN
        RAISE EXCEPTION 'Cada referência precisa de um source_id' USING ERRCODE = '22023';
      END IF;
      v_reference_source_id := (v_reference_item->>'source_id')::uuid;
      IF NOT EXISTS (
        SELECT 1 FROM public.recipe_sources s WHERE s.id = v_reference_source_id
      ) THEN
        RAISE EXCEPTION 'Fonte editorial da referência não encontrada' USING ERRCODE = '22023';
      END IF;

      v_reference_id := nullif(v_reference_item->>'id', '')::uuid;
      IF v_reference_id IS NOT NULL AND v_reference_id = ANY(v_reference_ids) THEN
        RAISE EXCEPTION 'Referência repetida' USING ERRCODE = '22023';
      END IF;
      IF v_reference_id IS NULL THEN
        INSERT INTO public.recipe_references(
          recipe_id, source_id, locator, note, sort_order
        ) VALUES (
          v_recipe_id, v_reference_source_id,
          CASE WHEN v_reference_item ? 'locator'
            THEN nullif(btrim(v_reference_item->>'locator'), '') ELSE NULL END,
          CASE WHEN v_reference_item ? 'note'
            THEN nullif(btrim(v_reference_item->>'note'), '') ELSE NULL END,
          v_order
        )
        RETURNING recipe_references.id INTO v_reference_id;
      ELSE
        UPDATE public.recipe_references SET
          source_id = v_reference_source_id,
          locator = CASE WHEN v_reference_item ? 'locator'
            THEN nullif(btrim(v_reference_item->>'locator'), '') ELSE recipe_references.locator END,
          note = CASE WHEN v_reference_item ? 'note'
            THEN nullif(btrim(v_reference_item->>'note'), '') ELSE recipe_references.note END,
          sort_order = v_order
        WHERE recipe_references.id = v_reference_id
          AND recipe_references.recipe_id = v_recipe_id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Referência não pertence à receita' USING ERRCODE = '22023';
        END IF;
      END IF;
      v_reference_ids := array_append(v_reference_ids, v_reference_id);
    END LOOP;

    DELETE FROM public.recipe_references rr
    WHERE rr.recipe_id = v_recipe_id
      AND NOT (rr.id = ANY(v_reference_ids));
  END IF;

  SELECT recipes.edit_token INTO v_edit_token
  FROM public.recipes
  WHERE recipes.id = v_recipe_id;
  RETURN QUERY SELECT v_recipe_id, v_saved.slug, v_edit_token;
END;
$$;

REVOKE ALL ON FUNCTION public.save_recipe_draft_v3(uuid, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_draft_v3(uuid, uuid, jsonb, jsonb, jsonb) TO authenticated;
