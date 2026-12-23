import { createFileRoute, Link, useRouter, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { SMART_SPACES_ENABLED } from "@/lib/features";

export const Route = createFileRoute("/join/$token")({
  beforeLoad: () => {
    if (!SMART_SPACES_ENABLED) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Convite — Smart Spaces" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: JoinPage,
});


type Peek = { space_id: string; space_name: string; space_icon: string | null; expired: boolean };

function JoinPage() {
  const { t } = useT();
  const { user, ready } = useAuth();
  const router = useRouter();
  const { token } = Route.useParams();
  const [peek, setPeek] = useState<Peek | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "invalid" | "expired">("loading");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) { setStatus("ready"); return; }
    (async () => {
      const { data, error } = await supabase.rpc("peek_space_invite", { _token: token });
      if (error || !data || (data as Peek[]).length === 0) { setStatus("invalid"); return; }
      const row = (data as Peek[])[0];
      setPeek(row);
      setStatus(row.expired ? "expired" : "ready");
    })();
  }, [token, user, ready]);


  const accept = async () => {
    if (!user) return;
    setJoining(true);
    const { data, error } = await supabase.rpc("accept_space_invite", { _token: token });
    setJoining(false);
    if (error) { toast.error(error.message); return; }
    toast.success(t("spaces.joined"));
    router.navigate({ to: "/spaces/$id", params: { id: data as string } });
  };

  if (!ready || status === "loading") return <div className="min-h-screen bg-background" />;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-xs uppercase tracking-wider text-muted-foreground mb-4">{t("spaces.join_title")}</p>
        {status === "invalid" && <p className="text-sm text-destructive">{t("spaces.join_invalid")}</p>}
        {status === "expired" && <p className="text-sm text-destructive">{t("spaces.join_expired")}</p>}
        {status === "ready" && !user && (
          <div className="space-y-3">
            <div className="text-5xl mb-3">🛒</div>
            <p className="text-sm text-muted-foreground">{t("spaces.join_login")}</p>
            <Link
              to="/login"
              onClick={() => { try { sessionStorage.setItem("smart-spaces-invite-next", `/join/${token}`); } catch { /* Storage may be unavailable in private browsing. */ } }}
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground w-full"
            >
              {t("settings.signin")}
            </Link>
          </div>
        )}
        {status === "ready" && user && peek && (
          <>
            <div className="text-5xl mb-3">{peek.space_icon || "🛒"}</div>
            <h1 className="text-xl font-bold mb-6">{peek.space_name}</h1>
            <button onClick={accept} disabled={joining} className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-medium disabled:opacity-50">
              {joining ? t("auth.loading") : t("spaces.join_accept")}
            </button>
          </>
        )}

        <div className="mt-6">
          <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">{t("nav.back_home")}</Link>
        </div>
      </div>
    </div>
  );
}
