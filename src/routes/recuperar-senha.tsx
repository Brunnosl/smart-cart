import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isNativeApp, NATIVE_AUTH_REDIRECT } from "@/lib/native";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/recuperar-senha")({
  component: RecoveryRequest,
  head: () => ({ meta: [{ title: "Recuperar senha — Lista Inteligente" }, { name: "robots", content: "noindex,nofollow" }] }),
});

function RecoveryRequest() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const busy = useRef(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || !email.trim()) return;
    busy.current = true;
    setLoading(true);
    try {
      await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: isNativeApp() ? NATIVE_AUTH_REDIRECT : `${window.location.origin}/auth/reset`,
      });
    } catch { /* The same response is shown regardless of account or delivery. */ }
    finally { setSent(true); setLoading(false); busy.current = false; }
  };
  return <div className="min-h-screen flex items-center justify-center bg-background px-4 py-8">
    <div className="w-full max-w-sm rounded-2xl bg-card p-6 card-shadow">
      <h1 className="text-xl font-bold">{t("auth.recovery_title")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("auth.recovery_desc")}</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="recovery-email" className="block text-sm mb-1">{t("auth.email")}</label>
          <input id="recovery-email" type="email" autoComplete="email" required value={email}
            onChange={event => setEmail(event.target.value)}
            className="w-full h-11 rounded-xl bg-secondary px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
        </div>
        {sent && <p role="status" className="text-sm">{t("auth.recovery_neutral")}</p>}
        <button type="submit" disabled={loading} className="w-full min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
          {t(loading ? "auth.loading" : "auth.recovery_submit")}
        </button>
      </form>
      <Link to="/login" className="mt-5 inline-block text-sm text-primary underline">{t("auth.back_login")}</Link>
    </div>
  </div>;
}
