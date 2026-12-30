DROP POLICY IF EXISTS recipe_category_links_read ON public.recipe_category_links;
CREATE POLICY recipe_category_links_read ON public.recipe_category_links
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.recipes r
    WHERE r.id = recipe_id
      AND (
        (r.status = 'published' AND r.verification_status = 'verified')
        OR r.created_by = auth.uid()
        OR public.is_recipe_admin()
      )
  ));

DROP POLICY IF EXISTS recipe_ingredients_read ON public.recipe_ingredients;
CREATE POLICY recipe_ingredients_read ON public.recipe_ingredients
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.recipes r
    WHERE r.id = recipe_id
      AND (
        (r.status = 'published' AND r.verification_status = 'verified')
        OR r.created_by = auth.uid()
        OR public.is_recipe_admin()
      )
  ));

DROP POLICY IF EXISTS recipe_steps_read ON public.recipe_steps;
CREATE POLICY recipe_steps_read ON public.recipe_steps
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.recipes r
    WHERE r.id = recipe_id
      AND (
        (r.status = 'published' AND r.verification_status = 'verified')
        OR r.created_by = auth.uid()
        OR public.is_recipe_admin()
      )
  ));
