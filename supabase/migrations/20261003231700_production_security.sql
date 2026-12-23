-- Explicit grants: do not depend on project-specific default privileges.
REVOKE ALL ON public.user_data, public.profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_data TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.user_data, public.profiles TO service_role;

-- Helpers must not let API callers probe other users' memberships.
CREATE OR REPLACE FUNCTION public.is_space_member(_space uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT _user = auth.uid() AND EXISTS (
    SELECT 1 FROM public.space_members WHERE space_id = _space AND user_id = _user
  );
$$;
CREATE OR REPLACE FUNCTION public.is_space_owner(_space uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT _user = auth.uid() AND EXISTS (
    SELECT 1 FROM public.spaces WHERE id = _space AND owner_id = _user
  );
$$;
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid), public.is_space_owner(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid), public.is_space_owner(uuid, uuid) TO authenticated;

-- Authorship alone must not permit moving content into an unrelated space.
ALTER POLICY "author updates message" ON public.space_messages
USING (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()))
WITH CHECK (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()));
ALTER POLICY "author deletes message" ON public.space_messages
USING (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()));
ALTER POLICY "members add item comments" ON public.space_item_comments
WITH CHECK (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid())
  AND EXISTS (SELECT 1 FROM public.space_items i WHERE i.id = item_id AND i.space_id = space_item_comments.space_id));
ALTER POLICY "author updates comment" ON public.space_item_comments
USING (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()))
WITH CHECK (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid())
  AND EXISTS (SELECT 1 FROM public.space_items i WHERE i.id = item_id AND i.space_id = space_item_comments.space_id));
ALTER POLICY "author deletes comment" ON public.space_item_comments
USING (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()));
ALTER POLICY "user upserts own presence update" ON public.space_presence
USING (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()))
WITH CHECK (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()));

-- The initial migrations did not create the bucket required by profile uploads.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Earlier migrations accidentally registered each space trigger twice.
DROP TRIGGER IF EXISTS on_space_created ON public.spaces;
DROP TRIGGER IF EXISTS spaces_touch_updated ON public.spaces;
