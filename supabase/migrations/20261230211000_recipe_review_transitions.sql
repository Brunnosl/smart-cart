CREATE TABLE IF NOT EXISTS public.recipe_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('publish', 'archive')),
  previous_status text NOT NULL,
  previous_verification_status text NOT NULL,
  new_status text NOT NULL,
  new_verification_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recipe_review_events_recipe_created
  ON public.recipe_review_events(recipe_id, created_at DESC);
ALTER TABLE public.recipe_review_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recipe_review_events_admin_read ON public.recipe_review_events;
CREATE POLICY recipe_review_events_admin_read ON public.recipe_review_events
  FOR SELECT TO authenticated USING (public.is_recipe_admin());
REVOKE ALL ON public.recipe_review_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.recipe_review_events TO authenticated;

REVOKE UPDATE (status, verification_status, updated_at)
  ON public.recipes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_transition_recipe(
  p_recipe_id uuid,
  p_action text,
  p_expected_edit_token uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  current_recipe record;
  next_status text;
  next_verification_status text;
  next_edit_token uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('publish', 'archive') THEN
    RAISE EXCEPTION 'Invalid recipe transition' USING ERRCODE = '22023';
  END IF;

  SELECT r.id, r.status, r.verification_status, r.edit_token
  INTO current_recipe
  FROM public.recipes AS r
  WHERE r.id = p_recipe_id
  FOR UPDATE;

  IF NOT FOUND OR current_recipe.edit_token IS DISTINCT FROM p_expected_edit_token THEN
    RAISE EXCEPTION 'A receita mudou desde que a revisão foi aberta.' USING ERRCODE = '40001';
  END IF;

  IF p_action = 'publish' THEN
    IF current_recipe.status <> 'draft'
      OR current_recipe.verification_status NOT IN ('pending', 'verified') THEN
      RAISE EXCEPTION 'Only an eligible draft can be published' USING ERRCODE = '22023';
    END IF;
    next_status := 'published';
    next_verification_status := 'verified';
  ELSE
    IF current_recipe.status NOT IN ('draft', 'published') THEN
      RAISE EXCEPTION 'Only an active recipe can be archived' USING ERRCODE = '22023';
    END IF;
    next_status := 'archived';
    next_verification_status := current_recipe.verification_status;
  END IF;

  UPDATE public.recipes
  SET status = next_status,
      verification_status = next_verification_status,
      updated_at = now()
  WHERE id = current_recipe.id
  RETURNING edit_token INTO next_edit_token;

  INSERT INTO public.recipe_review_events (
    recipe_id, actor_id, action, previous_status, previous_verification_status,
    new_status, new_verification_status
  ) VALUES (
    current_recipe.id, auth.uid(), p_action, current_recipe.status,
    current_recipe.verification_status, next_status, next_verification_status
  );

  RETURN jsonb_build_object(
    'recipe_id', current_recipe.id,
    'action', p_action,
    'status', next_status,
    'verification_status', next_verification_status,
    'edit_token', next_edit_token
  );
END
$$;
REVOKE ALL ON FUNCTION public.admin_transition_recipe(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_transition_recipe(uuid, text, uuid)
  TO authenticated;
