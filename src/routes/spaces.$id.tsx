import { createFileRoute, Link, useRouter, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Check, Copy, LogOut, MessageCircle, MessageSquare, Plus,
  Send, ShoppingCart, Trash2, UserPlus, Users, X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { SMART_SPACES_ENABLED } from "@/lib/features";
import { UserAvatar } from "@/components/UserAvatar";
import { preloadAvatars } from "@/lib/avatar-store";

export const Route = createFileRoute("/spaces/$id")({
  beforeLoad: () => {
    if (!SMART_SPACES_ENABLED) throw redirect({ to: "/" });
  },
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
  id: string; space_id: string; name: string; quantity: number; price: number | null;
  unit: string | null; checked: boolean; added_by: string | null; created_at: string;
};
type RecipeOrigin = { item_id: string; recipe_title: string; recipe_id_snapshot: string; recipe_ingredient_id_snapshot: string; required_quantity: number | null; unit: string };
type Member = { user_id: string; role: "owner" | "admin" | "member"; display_name: string | null; joined_at: string };
type Profile = { id: string; display_name: string | null };
type Message = { id: string; space_id: string; user_id: string; content: string; edited: boolean; deleted: boolean; created_at: string };
type Comment = { id: string; item_id: string; user_id: string; content: string; created_at: string };
type Presence = { space_id: string; user_id: string; in_market: boolean; updated_at: string };

function SpaceDetail() {
  const { t } = useT();
  const { user, ready } = useAuth();
  const router = useRouter();
  const { id: spaceId } = Route.useParams();

  const [tab, setTab] = useState<"list" | "chat">("list");
  const [space, setSpace] = useState<Space | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [origins, setOrigins] = useState<RecipeOrigin[]>([]);
  const [originsError, setOriginsError] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [presence, setPresence] = useState<Presence[]>([]);
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [newItem, setNewItem] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const isOwner = space?.owner_id === user?.id;
  const inMarket = useMemo(
    () => !!presence.find((p) => p.user_id === user?.id && p.in_market),
    [presence, user?.id]
  );
  const marketCount = presence.filter((p) => p.in_market).length;

  // Load base data
  useEffect(() => {
    if (!user) return;
    let mounted = true;
    (async () => {
      const [sp, it, mem, msg, pres] = await Promise.all([
        supabase.from("spaces").select("id,name,icon,description,owner_id").eq("id", spaceId).maybeSingle(),
        supabase.from("space_items").select("*").eq("space_id", spaceId).order("created_at", { ascending: true }),
        supabase.from("space_members").select("user_id,role,display_name,joined_at").eq("space_id", spaceId),
        supabase.from("space_messages").select("*").eq("space_id", spaceId).order("created_at", { ascending: true }).limit(200),
        supabase.from("space_presence").select("*").eq("space_id", spaceId),
      ]);
      if (!mounted) return;
      if (sp.error || !sp.data) { toast.error(sp.error?.message || "Space not found"); router.navigate({ to: "/spaces" }); return; }
      setSpace(sp.data as Space);
      setItems((it.data as Item[]) ?? []);
      setMembers((mem.data as Member[]) ?? []);
      setMessages((msg.data as Message[]) ?? []);
      setPresence((pres.data as Presence[]) ?? []);
      const ids = ((mem.data as Member[]) ?? []).map((m) => m.user_id);
      if (ids.length) {
        const { data: pr } = await supabase.from("profiles").select("id,display_name").in("id", ids);
        const map: Record<string, string> = {};
        (pr as Profile[] | null)?.forEach((p) => { map[p.id] = p.display_name || "?"; });
        setProfiles(map);
        void preloadAvatars(ids);
      }

      // Load comments for all items in this space
      const { data: cs } = await supabase.from("space_item_comments").select("id,item_id,user_id,content,created_at").eq("space_id", spaceId).order("created_at", { ascending: true });
      setComments((cs as Comment[]) ?? []);
      setLoading(false);
    })();
    return () => { mounted = false; };
  }, [user, spaceId, router]);

  useEffect(() => {
    let active = true;
    setOrigins([]);
    setOriginsError(false);
    const itemIds = items.filter(item => item.space_id === spaceId).map(item => item.id);
    if (!user || !itemIds.length) return () => { active = false; };
    void supabase.from("space_recipe_item_origins")
      .select("item_id,recipe_title,recipe_id_snapshot,recipe_ingredient_id_snapshot,required_quantity,unit")
      .in("item_id", itemIds)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { setOriginsError(true); return; }
        setOrigins(data ?? []);
      }, () => { if (active) setOriginsError(true); });
    return () => { active = false; };
  }, [items, spaceId, user]);

  // Realtime
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel(`space:${spaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "space_items", filter: `space_id=eq.${spaceId}` }, (payload) => {
        setItems((prev) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as Item;
            return prev.some((i) => i.id === row.id) ? prev : [...prev, row];
          }
          if (payload.eventType === "UPDATE") {
            const row = payload.new as Item;
            return prev.map((i) => i.id === row.id ? row : i);
          }
          if (payload.eventType === "DELETE") {
            const row = payload.old as Item;
            return prev.filter((i) => i.id !== row.id);
          }
          return prev;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "space_members", filter: `space_id=eq.${spaceId}` }, async (payload) => {
        if (payload.eventType === "INSERT") {
          const m = payload.new as Member;
          setMembers((prev) => prev.some((x) => x.user_id === m.user_id) ? prev : [...prev, m]);
          if (!profiles[m.user_id]) {
            const { data } = await supabase.from("profiles").select("id,display_name").eq("id", m.user_id).maybeSingle();
            if (data) setProfiles((p) => ({ ...p, [data.id]: (data as Profile).display_name || "?" }));
          }
        } else if (payload.eventType === "DELETE") {
          const m = payload.old as Member;
          setMembers((prev) => prev.filter((x) => x.user_id !== m.user_id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "space_messages", filter: `space_id=eq.${spaceId}` }, (payload) => {
        setMessages((prev) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as Message;
            return prev.some((m) => m.id === row.id) ? prev : [...prev, row];
          }
          if (payload.eventType === "UPDATE") {
            const row = payload.new as Message;
            return prev.map((m) => m.id === row.id ? row : m);
          }
          if (payload.eventType === "DELETE") {
            const row = payload.old as Message;
            return prev.filter((m) => m.id !== row.id);
          }
          return prev;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "space_item_comments", filter: `space_id=eq.${spaceId}` }, (payload) => {
        setComments((prev) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as Comment;
            return prev.some((c) => c.id === row.id) ? prev : [...prev, row];
          }
          if (payload.eventType === "UPDATE") {
            const row = payload.new as Comment;
            return prev.map((c) => c.id === row.id ? row : c);
          }
          if (payload.eventType === "DELETE") {
            const row = payload.old as Comment;
            return prev.filter((c) => c.id !== row.id);
          }
          return prev;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "space_presence", filter: `space_id=eq.${spaceId}` }, (payload) => {
        setPresence((prev) => {
          if (payload.eventType === "DELETE") {
            const row = payload.old as Presence;
            return prev.filter((p) => p.user_id !== row.user_id);
          }
          const row = payload.new as Presence;
          const idx = prev.findIndex((p) => p.user_id === row.user_id);
          if (idx === -1) return [...prev, row];
          const copy = prev.slice(); copy[idx] = row; return copy;
        });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, spaceId, profiles]);

  // Cleanup presence when leaving page
  useEffect(() => {
    return () => {
      if (user) {
        supabase.from("space_presence").upsert({ space_id: spaceId, user_id: user.id, in_market: false });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceId]);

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
    try { await navigator.clipboard.writeText(inviteUrl); toast.success(t("spaces.invite_copied")); }
    catch { toast.error("?"); }
  };

  const leaveSpace = async () => {
    if (!user || !confirm(t("spaces.leave_confirm"))) return;
    const { error } = await supabase.from("space_members").delete().eq("space_id", spaceId).eq("user_id", user.id);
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
    const { error } = await supabase.from("space_members").delete().eq("space_id", spaceId).eq("user_id", uid);
    if (error) toast.error(error.message);
  };

  const toggleMarket = async () => {
    if (!user) return;
    const { error } = await supabase.from("space_presence").upsert({
      space_id: spaceId, user_id: user.id, in_market: !inMarket,
    });
    if (error) toast.error(error.message);
  };

  const nameOf = (uid: string) => (uid === user?.id ? t("spaces.you") : (profiles[uid] || "…"));
  const initialOf = (uid: string) => nameOf(uid).slice(0, 1).toUpperCase();

  if (!ready) return <div className="min-h-screen bg-background" />;
  if (!user) { router.navigate({ to: "/login" }); return null; }
  if (loading || !space) return <div className="min-h-screen bg-background p-4"><div className="text-sm text-muted-foreground">…</div></div>;

  const memberCount = members.length;
  const marketPeople = presence.filter((p) => p.in_market);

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
          <button
            onClick={toggleMarket}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${inMarket ? "bg-primary text-primary-foreground" : "hover:bg-secondary text-muted-foreground"}`}
            aria-label={t(inMarket ? "spaces.market_off" : "spaces.market_on")}
            title={t(inMarket ? "spaces.market_off" : "spaces.market_on")}
          >
            <ShoppingCart className="w-5 h-5" />
          </button>
          {isOwner && (
            <button onClick={generateInvite} className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-secondary text-muted-foreground" aria-label={t("spaces.invite")} title={t("spaces.invite")}>
              <UserPlus className="w-5 h-5" />
            </button>
          )}
        </header>

        {/* Market Mode indicator */}
        {marketCount > 0 && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-primary/10 border border-primary/20 px-4 py-2.5">
            <div className="flex -space-x-2">
              {marketPeople.slice(0, 4).map((p) => (
                <UserAvatar
                  key={p.user_id}
                  uid={p.user_id}
                  name={nameOf(p.user_id)}
                  className="w-7 h-7 text-[11px] border-2 border-background bg-primary text-primary-foreground"
                />
              ))}
            </div>

            <div className="flex-1 text-xs text-primary font-medium">
              {marketCount === 1
                ? (marketPeople[0].user_id === user.id ? t("spaces.market_you") : t("spaces.market_active_one").replace("{n}", "1"))
                : t("spaces.market_active_other").replace("{n}", String(marketCount))}
            </div>
          </div>
        )}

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

        {/* Tabs */}
        <div className="mb-4 flex gap-1 rounded-2xl bg-secondary p-1">
          <button
            onClick={() => setTab("list")}
            className={`flex-1 py-2 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors ${tab === "list" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}
          >
            <ShoppingCart className="w-4 h-4" /> {t("spaces.tab_list")}
          </button>
          <button
            onClick={() => setTab("chat")}
            className={`flex-1 py-2 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors ${tab === "chat" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}
          >
            <MessageCircle className="w-4 h-4" /> {t("spaces.tab_chat")}
            {messages.length > 0 && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground">{messages.length}</span>}
          </button>
        </div>

        {tab === "list" ? (
          <ListView
            items={items}
            origins={origins}
            originsError={originsError}
            comments={comments}
            openComments={openComments}
            setOpenComments={setOpenComments}
            addItem={addItem}
            newItem={newItem}
            setNewItem={setNewItem}
            inputRef={inputRef}
            toggleItem={toggleItem}
            deleteItem={deleteItem}
            userId={user.id}
            spaceId={spaceId}
            nameOf={nameOf}
            initialOf={initialOf}
            t={t}
          />
        ) : (
          <ChatView
            messages={messages}
            userId={user.id}
            spaceId={spaceId}
            nameOf={nameOf}
            initialOf={initialOf}
            t={t}
          />
        )}

        {/* Members */}
        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            <Users className="w-4 h-4" /> {t("spaces.members")}
          </h2>
          <ul className="space-y-1">
            {members.map((m) => {
              const atMarket = presence.some((p) => p.user_id === m.user_id && p.in_market);
              return (
                <li key={m.user_id} className="flex items-center gap-3 p-2 rounded-xl">
                  <div className="relative">
                    <UserAvatar uid={m.user_id} name={nameOf(m.user_id)} className="w-8 h-8 text-xs bg-secondary text-foreground" />
                    {atMarket && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-primary border-2 border-background" title={t("spaces.market_on")} />}
                  </div>

                  <div className="flex-1 min-w-0 text-sm truncate">{nameOf(m.user_id)}</div>
                  <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                    {t(`spaces.role.${m.role}`)}
                  </span>
                  {isOwner && m.user_id !== user.id && (
                    <button onClick={() => removeMember(m.user_id)} className="text-muted-foreground hover:text-destructive p-1" aria-label={t("spaces.remove_member")}>
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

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

type ListViewProps = {
  items: Item[]; comments: Comment[];
  origins: RecipeOrigin[]; originsError: boolean;
  openComments: Record<string, boolean>;
  setOpenComments: (fn: (p: Record<string, boolean>) => Record<string, boolean>) => void;
  addItem: (e: React.FormEvent) => void;
  newItem: string; setNewItem: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  toggleItem: (i: Item) => void; deleteItem: (id: string) => void;
  userId: string; spaceId: string;
  nameOf: (uid: string) => string; initialOf: (uid: string) => string;
  t: (k: string) => string;
};

function ListView({
  items, origins, originsError, comments, openComments, setOpenComments, addItem, newItem, setNewItem,
  inputRef, toggleItem, deleteItem, userId, spaceId, nameOf, initialOf, t,
}: ListViewProps) {
  return (
    <>
      {originsError && <p role="status" className="mb-3 text-sm text-muted-foreground">Não foi possível carregar as origens das receitas.</p>}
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

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {t("spaces.list_empty")}
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => {
            const itemComments = comments.filter((c) => c.item_id === it.id);
            const isOpen = !!openComments[it.id];
            const authorName = it.added_by ? nameOf(it.added_by) : null;
            return (
              <li key={it.id} className={`rounded-2xl bg-card border border-border overflow-hidden ${it.checked ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-3 p-3">
                  <button
                    onClick={() => toggleItem(it)}
                    className={`w-7 h-7 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${it.checked ? "bg-primary border-primary" : "border-muted-foreground/40"}`}
                    aria-label={t(it.checked ? "card.uncheck" : "card.check")}
                  >
                    {it.checked && <Check className="w-4 h-4 text-primary-foreground" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`font-medium truncate ${it.checked ? "line-through" : ""}`}>{it.name}</div>
                    <div className="text-xs text-muted-foreground">{it.quantity}{it.unit ? ` ${it.unit}` : ""}</div>
                    {origins.filter(origin => origin.item_id === it.id).map((origin, index) =>
                      <div key={`${origin.recipe_id_snapshot}:${origin.recipe_ingredient_id_snapshot}:${index}`} className="text-xs text-muted-foreground">
                        Receita: {origin.recipe_title}{origin.required_quantity !== null ? ` · ${origin.required_quantity} ${origin.unit}` : ""}
                      </div>)}
                    {authorName && <div className="text-[11px] text-muted-foreground">{t("spaces.added_by").replace("{name}", authorName)}</div>}
                  </div>
                  <button
                    onClick={() => setOpenComments((p) => ({ ...p, [it.id]: !p[it.id] }))}
                    className={`relative w-8 h-8 rounded-full flex items-center justify-center ${isOpen ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary"}`}
                    aria-label={t("spaces.comments")}
                  >
                    <MessageSquare className="w-4 h-4" />
                    {itemComments.length > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold flex items-center justify-center">
                        {itemComments.length}
                      </span>
                    )}
                  </button>
                  <button onClick={() => deleteItem(it.id)} className="w-8 h-8 rounded-full text-muted-foreground hover:bg-secondary hover:text-destructive flex items-center justify-center" aria-label={t("card.delete")}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {isOpen && (
                  <ItemCommentsPanel
                    itemId={it.id}
                    spaceId={spaceId}
                    userId={userId}
                    comments={itemComments}
                    nameOf={nameOf}
                    initialOf={initialOf}
                    t={t}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function ItemCommentsPanel({
  itemId, spaceId, userId, comments, nameOf, initialOf, t,
}: {
  itemId: string; spaceId: string; userId: string; comments: Comment[];
  nameOf: (u: string) => string; initialOf: (u: string) => string;
  t: (k: string) => string;
}) {
  const [text, setText] = useState("");
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setText("");
    const { error } = await supabase.from("space_item_comments").insert({
      space_id: spaceId, item_id: itemId, user_id: userId, content: v,
    });
    if (error) toast.error(error.message);
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("space_item_comments").delete().eq("id", id);
    if (error) toast.error(error.message);
  };
  return (
    <div className="border-t border-border bg-secondary/30 p-3 space-y-2">
      {comments.length === 0 ? (
        <p className="text-xs text-muted-foreground px-1">{t("spaces.comments_empty")}</p>
      ) : (
        <ul className="space-y-1.5">
          {comments.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <UserAvatar uid={c.user_id} name={nameOf(c.user_id)} className="w-6 h-6 text-[10px] bg-background text-foreground" />

              <div className="flex-1 min-w-0">
                <div className="text-[11px] text-muted-foreground">{nameOf(c.user_id)}</div>
                <div className="text-sm break-words">{c.content}</div>
              </div>
              {c.user_id === userId && (
                <button onClick={() => remove(c.id)} className="text-muted-foreground hover:text-destructive p-1" aria-label={t("spaces.chat_delete")}>
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={send} className="flex gap-2 pt-1">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("spaces.comments_add_ph")}
          className="flex-1 px-3 py-2 rounded-xl bg-background text-sm outline-none"
        />
        <button type="submit" disabled={!text.trim()} className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

function ChatView({
  messages, userId, spaceId, nameOf, initialOf, t,
}: {
  messages: Message[]; userId: string; spaceId: string;
  nameOf: (u: string) => string; initialOf: (u: string) => string;
  t: (k: string) => string;
}) {
  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setText("");
    const { error } = await supabase.from("space_messages").insert({
      space_id: spaceId, user_id: userId, content: v,
    });
    if (error) toast.error(error.message);
  };

  const startEdit = (m: Message) => { setEditingId(m.id); setEditText(m.content); };
  const cancelEdit = () => { setEditingId(null); setEditText(""); };
  const saveEdit = async () => {
    if (!editingId) return;
    const v = editText.trim();
    if (!v) return;
    const { error } = await supabase.from("space_messages")
      .update({ content: v, edited: true }).eq("id", editingId);
    if (error) toast.error(error.message);
    cancelEdit();
  };
  const softDelete = async (id: string) => {
    const { error } = await supabase.from("space_messages")
      .update({ content: "", deleted: true }).eq("id", id);
    if (error) toast.error(error.message);
  };

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="max-h-[60vh] min-h-[240px] overflow-y-auto p-3 space-y-3">
        {messages.length === 0 ? (
          <div className="text-center text-sm text-muted-foreground py-8">{t("spaces.chat_empty")}</div>
        ) : (
          messages.map((m) => {
            const mine = m.user_id === userId;
            const isEditing = editingId === m.id;
            return (
              <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
                {!mine && (
                  <UserAvatar uid={m.user_id} name={nameOf(m.user_id)} className="w-7 h-7 text-[10px] bg-secondary text-foreground" />
                )}

                <div className={`max-w-[75%] ${mine ? "items-end" : "items-start"} flex flex-col`}>
                  {!mine && <div className="text-[11px] text-muted-foreground mb-0.5 px-1">{nameOf(m.user_id)}</div>}
                  {m.deleted ? (
                    <div className="px-3 py-2 rounded-2xl bg-secondary text-muted-foreground text-sm italic">
                      {t("spaces.chat_deleted")}
                    </div>
                  ) : isEditing ? (
                    <div className="flex flex-col gap-1">
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        rows={2}
                        className="px-3 py-2 rounded-2xl bg-secondary text-foreground text-sm outline-none resize-none"
                        autoFocus
                      />
                      <div className="flex gap-2 justify-end">
                        <button onClick={cancelEdit} className="text-xs text-muted-foreground px-2 py-1">{t("spaces.chat_cancel")}</button>
                        <button onClick={saveEdit} className="text-xs bg-primary text-primary-foreground px-3 py-1 rounded-lg">{t("spaces.chat_save")}</button>
                      </div>
                    </div>
                  ) : (
                    <div className={`group px-3 py-2 rounded-2xl text-sm break-words whitespace-pre-wrap ${mine ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground"}`}>
                      {m.content}
                      {m.edited && <span className={`ml-2 text-[10px] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>({t("spaces.chat_edited")})</span>}
                    </div>
                  )}
                  {mine && !isEditing && !m.deleted && (
                    <div className="flex gap-2 mt-0.5 px-1">
                      <button onClick={() => startEdit(m)} className="text-[10px] text-muted-foreground hover:text-foreground">
                        {t("spaces.chat_edit")}
                      </button>
                      <button onClick={() => softDelete(m.id)} className="text-[10px] text-muted-foreground hover:text-destructive">
                        {t("spaces.chat_delete")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={send} className="border-t border-border p-2 flex gap-2 bg-background">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("spaces.chat_ph")}
          className="flex-1 px-4 py-2.5 rounded-2xl bg-secondary text-foreground outline-none text-sm"
        />
        <button type="submit" disabled={!text.trim()} className="w-11 h-11 rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40" aria-label={t("spaces.chat_send")}>
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}
