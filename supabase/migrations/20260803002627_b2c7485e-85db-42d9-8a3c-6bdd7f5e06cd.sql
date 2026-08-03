GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_space_owner(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_space_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.peek_space_invite(text) TO authenticated;