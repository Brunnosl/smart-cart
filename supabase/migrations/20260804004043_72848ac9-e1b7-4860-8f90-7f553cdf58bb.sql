-- 1. Invite tokens: only space owner / invite creator can read them
DROP POLICY IF EXISTS "members view invites" ON public.space_invites;
CREATE POLICY "owner or creator views invites"
ON public.space_invites
FOR SELECT
TO authenticated
USING (public.is_space_owner(space_id, auth.uid()) OR created_by = auth.uid());

-- 2. Lock down SECURITY DEFINER functions from direct API calls
-- Trigger-only functions: no role needs EXECUTE via the API
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;
REVOKE ALL ON FUNCTION public.on_space_created() FROM anon, authenticated, public;
REVOKE ALL ON FUNCTION public.touch_updated_at() FROM anon, authenticated, public;

-- Internal RLS helpers: needed by policies for signed-in users, never by anon
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM anon, public;
REVOKE ALL ON FUNCTION public.is_space_owner(uuid, uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_space_owner(uuid, uuid) TO authenticated;

-- Invite RPCs: signed-in users only (accepting/peeking an invite requires an account)
REVOKE ALL ON FUNCTION public.accept_space_invite(text) FROM anon, public;
REVOKE ALL ON FUNCTION public.peek_space_invite(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.accept_space_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.peek_space_invite(text) TO authenticated;