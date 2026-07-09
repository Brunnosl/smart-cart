CREATE OR REPLACE FUNCTION public.debug_whoami() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'auth_uid', auth.uid(),
    'auth_role', auth.role(),
    'current_user', current_user,
    'session_user', session_user
  );
$$;
GRANT EXECUTE ON FUNCTION public.debug_whoami() TO authenticated, anon;

-- Also add missing on_space_created TRIGGER (function exists but trigger not registered)
DROP TRIGGER IF EXISTS on_space_created ON public.spaces;
CREATE TRIGGER on_space_created
  AFTER INSERT ON public.spaces
  FOR EACH ROW EXECUTE FUNCTION public.on_space_created();

-- updated_at trigger on spaces
DROP TRIGGER IF EXISTS spaces_touch_updated ON public.spaces;
CREATE TRIGGER spaces_touch_updated
  BEFORE UPDATE ON public.spaces
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();