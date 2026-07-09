DROP POLICY IF EXISTS "members can view space" ON public.spaces;
CREATE POLICY "owner or member can view space" ON public.spaces
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_space_member(id, auth.uid()));

DROP FUNCTION IF EXISTS public.debug_whoami();