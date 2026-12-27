-- Source-provided estimates are separate from the existing calculated total.
-- Do not infer or backfill values for existing recipes.
ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS estimated_total_minutes integer
    CHECK (estimated_total_minutes >= 0),
  ADD COLUMN IF NOT EXISTS time_note text;
