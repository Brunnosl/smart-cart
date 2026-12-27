CREATE OR REPLACE FUNCTION public.invalidate_recipe_token_before_child_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_recipe_ids uuid[];
  v_recipe_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_recipe_ids := ARRAY[OLD.recipe_id];
  ELSIF TG_OP = 'UPDATE' THEN
    v_recipe_ids := ARRAY[OLD.recipe_id, NEW.recipe_id];
  ELSE
    v_recipe_ids := ARRAY[NEW.recipe_id];
  END IF;

  -- Reparenting invalidates both parents in UUID order; matching IDs are
  -- visited only once. A DELETE cascade may find its parent already deleted.
  --
  -- BEFORE ROW precedes the child mutation, not its tuple lock: UPDATE/DELETE
  -- lock the child first. This can deadlock against parent-first RPCs or other
  -- multi-row writers even with ordered parent locks. Writers should lock all
  -- affected parents in UUID order before child DML where possible, and retry
  -- the entire transaction on deadlock (40P01) or serialization failure
  -- (40001), re-reading tokens and resolving any stale editorial changes.
  FOR v_recipe_id IN
    SELECT recipes.id
    FROM public.recipes AS recipes
    WHERE recipes.id = ANY(v_recipe_ids)
    ORDER BY recipes.id
    FOR UPDATE
  LOOP
    UPDATE public.recipes
    SET updated_at = now()
    WHERE recipes.id = v_recipe_id;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.invalidate_recipe_token_before_child_write()
  FROM PUBLIC, anon, authenticated, service_role;

-- Invalidate category/reference edits before the child mutation as well.
-- This does not guarantee parent-first tuple locking for UPDATE or DELETE.
DROP TRIGGER IF EXISTS recipe_category_links_rotate_edit_token ON public.recipe_category_links;
CREATE TRIGGER recipe_category_links_rotate_edit_token
  BEFORE INSERT OR UPDATE OR DELETE ON public.recipe_category_links
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_recipe_token_before_child_write();

DROP TRIGGER IF EXISTS recipe_references_rotate_edit_token ON public.recipe_references;
CREATE TRIGGER recipe_references_rotate_edit_token
  BEFORE INSERT OR UPDATE OR DELETE ON public.recipe_references
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_recipe_token_before_child_write();

DROP TRIGGER IF EXISTS recipe_ingredients_rotate_edit_token ON public.recipe_ingredients;
CREATE TRIGGER recipe_ingredients_rotate_edit_token
  BEFORE INSERT OR UPDATE OR DELETE ON public.recipe_ingredients
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_recipe_token_before_child_write();

DROP TRIGGER IF EXISTS recipe_steps_rotate_edit_token ON public.recipe_steps;
CREATE TRIGGER recipe_steps_rotate_edit_token
  BEFORE INSERT OR UPDATE OR DELETE ON public.recipe_steps
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_recipe_token_before_child_write();
