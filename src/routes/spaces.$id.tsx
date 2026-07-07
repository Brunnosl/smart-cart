import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Copy, LogOut, Plus, Trash2, Users, UserPlus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";

export const Route = createFileRoute("/spaces/$id")({
  head: () => ({
    meta: [
      { title: "Space — Lista Inteligente" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SpaceDetail,
});

type Space = { id: string; name: string; icon: string | null; description: string | null; owner_id: string };
type Item = {
  id: string;
  space_id: string;
  name: string;
  quantity: number;
  price: number | null;
  checked: boolean;
  added_by: string | null;
  created_at: string;
};
type Member = { user_id: string; role: "owner" | "admin" | "member"; display_name: string | null; joined_at: string };
type Profile = { id: string; display_name: string | null };

function SpaceDetail() {
  const { t } = useT();
  const { user, ready } = useAuth();
  const router = useRouter();
  const { id: spaceId } = Route.useParams();
  const [space, setSpace] = useState<Space | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [newItem, setNewItem] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const isOwner = space?.owner_id === user?.id;

  // Initial load
  useEffect(() => {
    if (!user) return;
    let mounted = true;
    (async () => {
      const [sp, it, mem] = await Promise.all([
        supabase.from("spaces").select("id,name,icon,description,owner_id").eq("id", spaceId).maybeSingle(),
        supabase.from("space_items").select("*").eq("space_id", spaceId).order("created_at", { ascending: true }),
        supabase.from("space_members").select("user_id,role,display_name,joined_at").eq("space_id", spaceId),
      ]);
      if (!mounted) return;
      if (sp.error || !sp.data) { toast.error(sp.error?.message || "Space not found"); router.navigate({ to: "/spaces" }); return; }
      setSpace(sp.data as Space);
      setItems((it.data as Item[]) ?? []);
      setMembers((mem.data as Member[]) ?? []);
      const ids = ((mem.data as Member[]) ?? []).map(m => m.user_id);
      if (ids.length) {
        const { data: pr } = await supabase.from("profiles").select("id,display_name").in("id", ids);
        const map: Record<string, string> = {};
        (pr as Profile[] | null)?.forEach(p => { map[p.id] = p.display_name || "?"; });
        setProfiles(map);
      }
      setLoading(false);
    })();
    return () => { mounted = false; };
  }, [user, spaceId, router]);

  // Realtime items + members
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`space:${spaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "space_items", filter: `space_id=eq.${spaceId}` }, (payload) => {
        setItems((prev) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as Item;
            if (prev.some(i => i.id === row.id)) return prev;
            return [...prev, row];
          }
          if (payload.eventType === "UPDATE") {
            const row = payload.new as Item;
            return prev.map(i => i.id === row.id ? row : i);
          }
          if (payload.eventType === "DELETE") {
            const row = payload.old as Item;
            return prev.filter(i => i.id !== row.id);
          }
          return prev;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "space_members", filter: `space_id=eq.${spaceId}` }, async (payload) => {
        if (payload.eventType === "INSERT") {
          const m = payload.new as Member;
          setMembers((prev) => prev.some(x => x.user_id === m.user_id) ? prev : [...prev, m]);
          if (!profiles[m.user_id]) {
            const { data } = await supabase.from("profiles").select("id,display_name").eq("id", m.user_id).maybeSingle();
            if (data) setProfiles((p) => ({ ...p, [data.id]: (data as Profile).display_name || "?" }));
          }
        } else if (payload.eventType === "DELETE") {
          const m = payload.old as Member;
          setMembers((prev) => prev.filter(x => x.user_id !== m.user_id));
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, spaceId, profiles]);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newItem.trim()) return;
    const name = newItem.trim();
    setNewItem("");
    inputRef.current?.focus();
    const { error } = await supabase.from("space_items").insert({
      space_id: spaceId, name, quantity: 1, added_by: user.id, updated_by: user.id,
    });
    if (error) toast.error(error.message);
  };

  const toggleItem = async (item: Item) => {
    const { error } = await supabase.from("space_items")
      .update({ checked: !item.checked, updated_by: user!.id })
      .eq("id", item.id);
    if (error) toast.error(error.message);
  };

  const deleteItem = async (id: string) => {
    const { error } = await supabase.from("space_items").delete().eq("id", id);
    if (error) toast.error(error.message);
  };

  const generateInvite = async () => {
    if (!user) return;
    const token = crypto.randomUUID().replace(/-/g, "");
    const { error } = await supabase.from("space_invites").insert({
      token, space_id: spaceId, created_by: user.id,
      expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
    });
    if (error) { toast.error(error.message); return; }
    setInviteToken(token);
    setShowInvite(true);
  };

  const inviteUrl = useMemo(() => {
    if (!inviteToken || typeof window === "undefined") return "";
    return `${window.location.origin}/join/${inviteToken}`;
  }, [inviteToken]);

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success(t("spaces.invite_copied"));
    } catch { toast.error("?"); }
  };

  const leaveSpace = async () => {
    if (!user || !confirm(t("spaces.leave_confirm"))) return;
    const { error } = await supabase.from("space_members").delete()
      .eq("space_id", spaceId).eq("user_id", user.id);
    if (error) { toast.error(error.message); return; }
    router.navigate({ to: "/spaces" });
  };

  const deleteSpace = async () => {
    if (!confirm(t("spaces.delete_confirm"))) return;
    const { error } = await supabase.from("spaces").delete().eq("id", spaceId);
    if (error) { toast.error(error.message); return; }
    router.navigate({ to: "/spaces" });
  };

  const removeMember = async (uid: string) => {
    const { error } = await supabase.from("space_members").delete()
      .eq("space_id", spaceId).eq("user_id", uid);
    if (error) toast.error(error.message);
  };

  if (!ready) return <div className="min-h-screen bg-background" />;
  if (!user) { router.navigate({ to: "/login" }); return null; }
  if (loading || !space) return <div className="min-h-screen bg-background p-4"><div className="text-sm text-muted-foreground">…</div></div>;

  const memberCount = members.length;

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="max-w-2xl mx-auto p-4">
        <header className="flex items-center gap-2 mb-4">
          <Link to="/spaces" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-secondary text-muted-foreground" aria-label={t("spaces.back")}>
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="w-11 h-11 rounded-xl bg-secondary flex items-center justify-center text-2xl">{space.icon || "🛒"}</div>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold truncate">{space.name}</h1>
            <p className="text-xs text-muted-foreground">
              {memberCount === 1 ? t("spaces.member_one").replace("{n}", "1") : t("spaces.member_other").replace("{n}", String(memberCount))}
            </p>
          </div>
          {isOwner && (
            <button onClick={generateInvite} className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-secondary text-muted-foreground" aria-label={t("spaces.invite")} title={t("spaces.invite")}>
              <UserPlus className="w-5 h-5" />
            </button>
          )}
        </header>

        {showInvite && inviteUrl && (
          <div className="mb-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold">{t("spaces.invite_link")}</span>
              <button onClick={() => setShowInvite(false)} className="text-muted-foreground"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-muted-foreground mb-3">{t("spaces.invite_hint")}</p>
            <div className="flex gap-2">
              <input readOnly value={inviteUrl} className="flex-1 px-3 py-2 rounded-xl bg-secondary text-xs" onFocus={(e) => e.currentTarget.select()} />
              <button onClick={copyInvite} className="px-3 py-2 rounded-xl bg-primary text-primary-foreground text-sm flex items-center gap-1">
                <Copy className="w-4 h-4" /> {t("spaces.invite_copy")}
              </button>
            </div>
          </div>
        )}

        {/* Add form */}
        <form onSubmit={addItem} className="mb-4 flex gap-2">
          <input
            ref={inputRef}
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            placeholder={t("spaces.list_add_ph")}
            className="flex-1 px-4 py-3 rounded-2xl bg-secondary text-foreground outline-none"
          />
          <button type="submit" disabled={!newItem.trim()} className="w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40">
            <Plus className="w-5 h-5" />
          </button>
        </form>

        {/* Items */}
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            {t("spaces.list_empty")}
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((it) => {
              const authorName = it.added_by
                ? (it.added_by === user.id ? t("spaces.you") : (profiles[it.added_by] || "…"))
                : null;
              return (
                <li key={it.id} className={`flex items-center gap-3 p-3 rounded-2xl bg-card border border-border ${it.checked ? "opacity-60" : ""}`}>
                  <button onClick={() => toggleItem(it)} className={`w-7 h-7 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${it.checked ? "bg-primary border-primary" : "border-muted-foreground/40"}`} aria-label={t(it.checked ? "card.uncheck" : "card.check")}>
                    {it.checked && <Check className="w-4 h-4 text-primary-foreground" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`font-medium truncate ${it.checked ? "line-through" : ""}`}>{it.name}</div>
                    {authorName && <div className="text-[11px] text-muted-foreground">{t("spaces.added_by").replace("{name}", authorName)}</div>}
                  </div>
                  <button onClick={() => deleteItem(it.id)} className="w-8 h-8 rounded-full text-muted-foreground hover:bg-secondary hover:text-destructive flex items-center justify-center" aria-label={t("card.delete")}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Members */}
        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            <Users className="w-4 h-4" /> {t("spaces.members")}
          </h2>
          <ul className="space-y-1">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 p-2 rounded-xl">
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-semibold">
                  {(m.user_id === user.id ? t("spaces.you") : (profiles[m.user_id] || "?")).slice(0, 1).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0 text-sm">
                  {m.user_id === user.id ? t("spaces.you") : (profiles[m.user_id] || "…")}
                </div>
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                  {t(`spaces.role.${m.role}`)}
                </span>
                {isOwner && m.user_id !== user.id && (
                  <button onClick={() => removeMember(m.user_id)} className="text-muted-foreground hover:text-destructive p-1" aria-label={t("spaces.remove_member")}>
                    <X className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Danger zone */}
        <div className="mt-8 flex flex-col gap-2">
          {isOwner ? (
            <button onClick={deleteSpace} className="flex items-center justify-center gap-2 py-2 rounded-xl bg-destructive/10 text-destructive text-sm">
              <Trash2 className="w-4 h-4" /> {t("spaces.delete")}
            </button>
          ) : (
            <button onClick={leaveSpace} className="flex items-center justify-center gap-2 py-2 rounded-xl bg-secondary text-muted-foreground text-sm">
              <LogOut className="w-4 h-4" /> {t("spaces.leave")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
