-- Editorial import audit. Additive and safe to re-run.
CREATE TABLE IF NOT EXISTS public.recipe_import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  imported_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  file_hash text,
  dry_run boolean NOT NULL DEFAULT true,
  total_recipes integer NOT NULL DEFAULT 0 CHECK (total_recipes >= 0),
  imported_recipes integer NOT NULL DEFAULT 0 CHECK (imported_recipes >= 0),
  skipped_recipes integer NOT NULL DEFAULT 0 CHECK (skipped_recipes >= 0),
  error_count integer NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  report jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recipe_import_runs_created
  ON public.recipe_import_runs(created_at DESC);

ALTER TABLE public.recipe_import_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY recipe_import_runs_admin ON public.recipe_import_runs
  FOR ALL TO authenticated
  USING (public.is_recipe_admin())
  WITH CHECK (public.is_recipe_admin());

GRANT SELECT,INSERT,UPDATE,DELETE ON public.recipe_import_runs TO authenticated;
