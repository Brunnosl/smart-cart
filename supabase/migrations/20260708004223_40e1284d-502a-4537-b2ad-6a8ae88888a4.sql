
-- Chat messages
CREATE TABLE public.space_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  edited BOOLEAN NOT NULL DEFAULT false,
  deleted BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX space_messages_space_created_idx ON public.space_messages(space_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_messages TO authenticated;
GRANT ALL ON public.space_messages TO service_role;

ALTER TABLE public.space_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read messages" ON public.space_messages FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));
CREATE POLICY "members send messages" ON public.space_messages FOR INSERT TO authenticated
  WITH CHECK (public.is_space_member(space_id, auth.uid()) AND user_id = auth.uid());
CREATE POLICY "author updates message" ON public.space_messages FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "author deletes message" ON public.space_messages FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TRIGGER space_messages_touch BEFORE UPDATE ON public.space_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Item comments
CREATE TABLE public.space_item_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.space_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX space_item_comments_item_idx ON public.space_item_comments(item_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_item_comments TO authenticated;
GRANT ALL ON public.space_item_comments TO service_role;

ALTER TABLE public.space_item_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read item comments" ON public.space_item_comments FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));
CREATE POLICY "members add item comments" ON public.space_item_comments FOR INSERT TO authenticated
  WITH CHECK (public.is_space_member(space_id, auth.uid()) AND user_id = auth.uid());
CREATE POLICY "author updates comment" ON public.space_item_comments FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "author deletes comment" ON public.space_item_comments FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TRIGGER space_item_comments_touch BEFORE UPDATE ON public.space_item_comments
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Market mode presence
CREATE TABLE public.space_presence (
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  in_market BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, user_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_presence TO authenticated;
GRANT ALL ON public.space_presence TO service_role;

ALTER TABLE public.space_presence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read presence" ON public.space_presence FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));
CREATE POLICY "user upserts own presence insert" ON public.space_presence FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_space_member(space_id, auth.uid()));
CREATE POLICY "user upserts own presence update" ON public.space_presence FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "user deletes own presence" ON public.space_presence FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TRIGGER space_presence_touch BEFORE UPDATE ON public.space_presence
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.space_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.space_item_comments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.space_presence;
