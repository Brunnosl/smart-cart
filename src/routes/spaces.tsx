import { createFileRoute, Link, Outlet, useRouter, useRouterState, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { SMART_SPACES_ENABLED } from "@/lib/features";

export const Route = createFileRoute("/spaces")({
  beforeLoad: () => {
    if (!SMART_SPACES_ENABLED) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Smart Spaces — Lista Inteligente" },
      { name: "description", content: "Listas de compras compartilhadas em tempo real com família e amigos." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SpacesRoute,
});

function SpacesRoute() {
  const isDetail = useRouterState({ select: state => state.matches.some(match => match.routeId === "/spaces/$id") });
  return isDetail ? <Outlet /> : <SpacesPage />;
}

type SpaceRow = {
  id: string;
  name: string;
  icon: string | null;
  description: string | null;
  owner_id: string;
  created_at: string;
};

const ICONS = ["🛒", "🏠", "❤️", "🎉", "🏖️", "🏢", "🍖", "🎂"];

function SpacesPage() {
  const { t } = useT();
  const { user, ready } = useAuth();
  const router = useRouter();
  const [spaces, setSpaces] = useState<SpaceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [icon, setIcon] = useState("🛒");
  const [invite, setInvite] = useState("");
  const activeRef = useRef(true);
  const ownerRef = useRef(user?.id);
  ownerRef.current = user?.id;

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    let mounted = true;
    (async () => {
      const { data, error } = await supabase
        .from("spaces")
        .select("id,name,icon,description,owner_id,created_at")
        .order("created_at", { ascending: false });
      if (!mounted) return;
      if (error) toast.error(error.message);
      setSpaces((data as SpaceRow[]) ?? []);
      setLoading(false);
    })();
    return () => { mounted = false; };
  }, [user]);

  const createSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    const ownerId = user.id;
    setCreating(true);
    const { data, error } = await supabase
      .from("spaces")
      .insert({ owner_id: user.id, name: name.trim(), description: desc.trim() || null, icon })
      .select("id,name,icon,description,owner_id,created_at")
      .single();
    if (!activeRef.current || ownerRef.current !== ownerId) return;
    setCreating(false);
    if (error) { toast.error(error.message); return; }
    setSpaces((prev) => [data as SpaceRow, ...prev]);
    setShowForm(false); setName(""); setDesc(""); setIcon("🛒");
    router.navigate({ to: "/spaces/$id", params: { id: (data as SpaceRow).id } });
  };

  const openInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const input = invite.trim();
    let token = input;
    if (input.includes("/")) {
      try {
        const url = new URL(input, window.location.origin);
        const match = url.pathname.match(/^\/join\/([a-zA-Z0-9_-]+)\/?$/);
        token = match?.[1] ?? "";
      } catch { token = ""; }
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(token)) {
      toast.error("Confira o link ou código do convite.");
      return;
    }
    void router.navigate({ to: "/join/$token", params: { token } });
  };

  if (!ready) return <div className="min-h-screen bg-background" />;

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="max-w-2xl mx-auto p-4">
        <header className="flex items-center gap-3 mb-6">
          <Link to="/" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-secondary text-muted-foreground" aria-label={t("nav.back_home")}>
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1">
            <h1 className="text-2xl font-bold">{t("spaces.title")}</h1>
            <p className="text-sm text-muted-foreground">{t("spaces.subtitle")}</p>
          </div>
        </header>

        {!user ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center">
            <Users className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
            <p className="text-sm text-muted-foreground mb-4">{t("spaces.login_required")}</p>
            <Link to="/login" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              {t("settings.signin")}
            </Link>
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground">Crie uma lista só para você e convide outras pessoas quando quiser.</p>
            {!showForm ? (
              <button
                onClick={() => setShowForm(true)}
                className="w-full mb-4 flex items-center justify-center gap-2 rounded-2xl bg-primary text-primary-foreground py-3 font-medium hover:opacity-90"
              >
                <Plus className="w-4 h-4" /> {t("spaces.new")}
              </button>
            ) : (
              <form onSubmit={createSpace} className="mb-4 rounded-2xl border border-border bg-card p-4 space-y-3">
                <div>
                  <label className="text-xs text-muted-foreground">{t("spaces.icon")}</label>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {ICONS.map((i) => (
                      <button key={i} type="button" onClick={() => setIcon(i)} className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center ${icon === i ? "bg-primary/20 ring-2 ring-primary" : "bg-secondary"}`}>{i}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">{t("spaces.name")}</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("spaces.name_ph")} maxLength={80} required className="w-full mt-1 px-3 py-2 rounded-xl bg-secondary text-foreground outline-none" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">{t("spaces.desc")}</label>
                  <input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} className="w-full mt-1 px-3 py-2 rounded-xl bg-secondary text-foreground outline-none" />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowForm(false)} className="flex-1 py-2 rounded-xl bg-secondary text-foreground">{t("card.cancel")}</button>
                  <button type="submit" disabled={creating || !name.trim()} className="flex-1 py-2 rounded-xl bg-primary text-primary-foreground disabled:opacity-50">{t("spaces.create")}</button>
                </div>
              </form>
            )}

            <form onSubmit={openInvite} className="mb-4 space-y-2 rounded-2xl border border-border p-3">
              <label htmlFor="space-invite" className="block text-sm font-medium">Entrar com convite</label>
              <div className="flex gap-2">
                <input id="space-invite" value={invite} onChange={event => setInvite(event.target.value)}
                  placeholder="Link ou código do convite" maxLength={2048}
                  className="min-w-0 flex-1 rounded-xl bg-secondary px-3 py-2" />
                <button type="submit" disabled={!invite.trim()} className="rounded-xl border px-3 disabled:opacity-50">Abrir convite</button>
              </div>
            </form>

            {loading ? (
              <div className="text-center text-sm text-muted-foreground py-8">…</div>
            ) : spaces.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                <div className="text-4xl mb-2">🛒</div>
                <h2 className="font-semibold">{t("spaces.empty_title")}</h2>
                <p className="text-sm text-muted-foreground mt-1">{t("spaces.empty_sub")}</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {spaces.map((s) => (
                  <li key={s.id}>
                    <Link
                      to="/spaces/$id"
                      params={{ id: s.id }}
                      className="flex items-center gap-3 p-3 rounded-2xl bg-card border border-border hover:bg-secondary transition-colors"
                    >
                      <div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center text-2xl">{s.icon || "🛒"}</div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold truncate">{s.name}</div>
                        {s.description && <div className="text-xs text-muted-foreground truncate">{s.description}</div>}
                      </div>
                      {s.owner_id === user.id && (
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary">{t("spaces.role.owner")}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
