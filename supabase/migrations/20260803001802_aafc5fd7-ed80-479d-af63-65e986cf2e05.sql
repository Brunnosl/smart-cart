ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;

CREATE POLICY "space members view each other profiles"
ON public.profiles FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.space_members me
    JOIN public.space_members them ON them.space_id = me.space_id
    WHERE me.user_id = auth.uid() AND them.user_id = public.profiles.id
  )
);