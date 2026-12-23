-- Joining by direct INSERT bypassed invitation validation: knowing a space ID
-- was sufficient. Owners still add members through "owner adds members";
-- guests join through accept_space_invite(), which validates the token and
-- runs as SECURITY DEFINER. The owner-creation trigger is also unaffected.
DROP POLICY IF EXISTS "self can join" ON public.space_members;
