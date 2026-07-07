
-- Enum para papéis
CREATE TYPE public.space_role AS ENUM ('owner', 'admin', 'member');

-- =========================
-- Tabela: spaces
-- =========================
CREATE TABLE public.spaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 500),
  icon TEXT DEFAULT '🛒',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spaces TO authenticated;
GRANT ALL ON public.spaces TO service_role;
ALTER TABLE public.spaces ENABLE ROW LEVEL SECURITY;

-- =========================
-- Tabela: space_members
-- =========================
CREATE TABLE public.space_members (
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.space_role NOT NULL DEFAULT 'member',
  display_name TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_members TO authenticated;
GRANT ALL ON public.space_members TO service_role;
ALTER TABLE public.space_members ENABLE ROW LEVEL SECURITY;

-- Security-definer helpers (evitam recursão RLS)
CREATE OR REPLACE FUNCTION public.is_space_member(_space UUID, _user UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = _space AND user_id = _user
  );
$$;

CREATE OR REPLACE FUNCTION public.is_space_owner(_space UUID, _user UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.spaces
    WHERE id = _space AND owner_id = _user
  );
$$;

-- Policies: spaces
CREATE POLICY "members can view space"
  ON public.spaces FOR SELECT TO authenticated
  USING (public.is_space_member(id, auth.uid()));

CREATE POLICY "users create own space"
  ON public.spaces FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "owner updates space"
  ON public.spaces FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "owner deletes space"
  ON public.spaces FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- Policies: space_members
CREATE POLICY "members view members"
  ON public.space_members FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));

-- Insert: auto-add do dono (owner_id=auth.uid()) OU o próprio usuário se auto-adiciona (fluxo de aceitar convite via RPC também usa esse caminho como fallback; RPC roda com security definer)
CREATE POLICY "self can join"
  ON public.space_members FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "owner adds members"
  ON public.space_members FOR INSERT TO authenticated
  WITH CHECK (public.is_space_owner(space_id, auth.uid()));

CREATE POLICY "self leaves"
  ON public.space_members FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "owner removes members"
  ON public.space_members FOR DELETE TO authenticated
  USING (public.is_space_owner(space_id, auth.uid()));

-- =========================
-- Tabela: space_items
-- =========================
CREATE TABLE public.space_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  quantity NUMERIC NOT NULL DEFAULT 1,
  unit TEXT,
  price NUMERIC,
  category TEXT,
  checked BOOLEAN NOT NULL DEFAULT false,
  position INT NOT NULL DEFAULT 0,
  added_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX space_items_space_idx ON public.space_items(space_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_items TO authenticated;
GRANT ALL ON public.space_items TO service_role;
ALTER TABLE public.space_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members view items"
  ON public.space_items FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));

CREATE POLICY "members add items"
  ON public.space_items FOR INSERT TO authenticated
  WITH CHECK (public.is_space_member(space_id, auth.uid()) AND added_by = auth.uid());

CREATE POLICY "members edit items"
  ON public.space_items FOR UPDATE TO authenticated
  USING (public.is_space_member(space_id, auth.uid()))
  WITH CHECK (public.is_space_member(space_id, auth.uid()));

CREATE POLICY "members delete items"
  ON public.space_items FOR DELETE TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));

-- =========================
-- Tabela: space_invites
-- =========================
CREATE TABLE public.space_invites (
  token TEXT PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX space_invites_space_idx ON public.space_invites(space_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.space_invites TO authenticated;
GRANT ALL ON public.space_invites TO service_role;
ALTER TABLE public.space_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members view invites"
  ON public.space_invites FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));

CREATE POLICY "owner creates invites"
  ON public.space_invites FOR INSERT TO authenticated
  WITH CHECK (public.is_space_owner(space_id, auth.uid()) AND created_by = auth.uid());

CREATE POLICY "owner deletes invites"
  ON public.space_invites FOR DELETE TO authenticated
  USING (public.is_space_owner(space_id, auth.uid()));

-- =========================
-- Trigger: auto-cria membership do dono ao criar space
-- =========================
CREATE OR REPLACE FUNCTION public.on_space_created()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.space_members (space_id, user_id, role)
  VALUES (NEW.id, NEW.owner_id, 'owner')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_on_space_created
AFTER INSERT ON public.spaces
FOR EACH ROW EXECUTE FUNCTION public.on_space_created();

-- Triggers de updated_at
CREATE TRIGGER trg_spaces_touch BEFORE UPDATE ON public.spaces
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TRIGGER trg_space_items_touch BEFORE UPDATE ON public.space_items
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- =========================
-- RPC: aceitar convite (security definer)
-- =========================
CREATE OR REPLACE FUNCTION public.accept_space_invite(_token TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_space UUID;
  v_expires TIMESTAMPTZ;
  v_user UUID := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT space_id, expires_at INTO v_space, v_expires
  FROM public.space_invites WHERE token = _token;

  IF v_space IS NULL THEN
    RAISE EXCEPTION 'invalid invite';
  END IF;

  IF v_expires IS NOT NULL AND v_expires < now() THEN
    RAISE EXCEPTION 'expired invite';
  END IF;

  INSERT INTO public.space_members (space_id, user_id, role)
  VALUES (v_space, v_user, 'member')
  ON CONFLICT (space_id, user_id) DO NOTHING;

  RETURN v_space;
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_space_invite(TEXT) TO authenticated;

-- =========================
-- RPC: espiar convite antes de aceitar (mostra nome do space)
-- =========================
CREATE OR REPLACE FUNCTION public.peek_space_invite(_token TEXT)
RETURNS TABLE(space_id UUID, space_name TEXT, space_icon TEXT, expired BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT s.id, s.name, s.icon,
         (i.expires_at IS NOT NULL AND i.expires_at < now())
  FROM public.space_invites i
  JOIN public.spaces s ON s.id = i.space_id
  WHERE i.token = _token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.peek_space_invite(TEXT) TO authenticated, anon;

-- =========================
-- Realtime
-- =========================
ALTER TABLE public.space_items REPLICA IDENTITY FULL;
ALTER TABLE public.space_members REPLICA IDENTITY FULL;
ALTER TABLE public.spaces REPLICA IDENTITY FULL;

ALTER PUBLICATION supabase_realtime ADD TABLE public.space_items;
ALTER PUBLICATION supabase_realtime ADD TABLE public.space_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.spaces;
