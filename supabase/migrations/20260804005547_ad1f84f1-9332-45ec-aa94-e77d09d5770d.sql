DROP POLICY IF EXISTS "authenticated view avatars" ON storage.objects;

CREATE POLICY "users view own or shared-space avatars"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'avatars'
  AND (
    (storage.foldername(name))[1] = (auth.uid())::text
    OR EXISTS (
      SELECT 1
      FROM public.space_members me
      JOIN public.space_members them ON them.space_id = me.space_id
      WHERE me.user_id = auth.uid()
        AND them.user_id::text = (storage.foldername(name))[1]
    )
  )
);