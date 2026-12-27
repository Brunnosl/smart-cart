-- Smart Planner MVP. Additive, local-first, and safe to re-run.
CREATE TABLE IF NOT EXISTS public.user_shopping_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  people integer NOT NULL DEFAULT 1 CHECK (people > 0),
  default_days integer NOT NULL DEFAULT 7 CHECK (default_days > 0),
  default_budget numeric(12,2),
  meals text[] NOT NULL DEFAULT '{}',
  styles text[] NOT NULL DEFAULT '{}',
  max_minutes integer,
  experience text NOT NULL DEFAULT 'beginner' CHECK (experience IN ('beginner','basic','frequent')),
  excluded_ingredients text[] NOT NULL DEFAULT '{}',
  available_ingredients jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meal_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  profile_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meal_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.meal_plans(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE RESTRICT,
  day_number integer NOT NULL CHECK (day_number > 0),
  meal_type text NOT NULL,
  servings integer NOT NULL CHECK (servings > 0),
  fixed boolean NOT NULL DEFAULT false,
  reused_from_item_id uuid REFERENCES public.meal_plan_items(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(plan_id, day_number, meal_type)
);

CREATE TABLE IF NOT EXISTS public.pantry_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  quantity numeric(14,3),
  unit text,
  category text,
  acquired_at date,
  expires_at date,
  storage_location text,
  observations text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS meal_plans_user_created ON public.meal_plans(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS meal_plan_items_plan_day ON public.meal_plan_items(plan_id, day_number, meal_type);
CREATE INDEX IF NOT EXISTS pantry_items_user ON public.pantry_items(user_id, name);

ALTER TABLE public.user_shopping_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_plan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pantry_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY planner_preferences_own ON public.user_shopping_preferences FOR ALL TO authenticated
  USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());
CREATE POLICY planner_plans_own ON public.meal_plans FOR ALL TO authenticated
  USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());
CREATE POLICY planner_items_own ON public.meal_plan_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.meal_plans p WHERE p.id=plan_id AND p.user_id=auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.meal_plans p WHERE p.id=plan_id AND p.user_id=auth.uid()));
CREATE POLICY planner_pantry_own ON public.pantry_items FOR ALL TO authenticated
  USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());

GRANT SELECT,INSERT,UPDATE,DELETE ON public.user_shopping_preferences,public.meal_plans,public.meal_plan_items,public.pantry_items TO authenticated;
