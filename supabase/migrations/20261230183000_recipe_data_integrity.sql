ALTER TABLE public.recipe_import_runs
  ALTER COLUMN imported_by DROP NOT NULL;

DROP POLICY IF EXISTS planner_items_own ON public.meal_plan_items;
CREATE POLICY planner_items_own ON public.meal_plan_items
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.meal_plans p
    WHERE p.id = plan_id
      AND p.user_id = auth.uid()
  ))
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.meal_plans p
      WHERE p.id = plan_id
        AND p.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.recipes r
      WHERE r.id = recipe_id
        AND r.status = 'published'
        AND r.verification_status = 'verified'
    )
  );
