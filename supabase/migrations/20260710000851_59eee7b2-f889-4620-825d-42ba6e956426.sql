
-- Lock down internal helper functions (only used inside RLS/triggers)
REVOKE ALL ON FUNCTION public.is_space_owner(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_space_created() FROM PUBLIC, anon, authenticated;

-- RPCs that must be callable by clients
REVOKE ALL ON FUNCTION public.accept_space_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_space_invite(text) TO authenticated;

REVOKE ALL ON FUNCTION public.peek_space_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.peek_space_invite(text) TO anon, authenticated;
