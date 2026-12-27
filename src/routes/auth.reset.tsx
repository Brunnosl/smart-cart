import { useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/auth/reset")({
  component: ResetPassword,
  head: () => ({ meta: [{ title: "Redefinir senha — Lista Inteligente" }, { name: "robots", content: "noindex,nofollow" }] }),
});

function ResetPassword() {
  const { t } = useT();
  const { recoveryReady, recoveryPending, recoveryVerified, verificationError, retry, finishRecovery, signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const busy = useRef(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || !recoveryVerified) return;
    if (password.length < 8) { setError(t("auth.err.weak_password")); return; }
    if (password !== confirm) { setError(t("auth.password_mismatch")); return; }
    busy.current = true;
    setLoading(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) throw authError;
      setPassword("");
      setConfirm("");
      setSuccess(true);
      finishRecovery();
    } catch { setError(t("auth.reset_error")); }
    finally { busy.current = false; setLoading(false); }
  };
  const cancel = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const { error: signOutError } = await signOut();
      if (signOutError) throw signOutError;
      finishRecovery();
      await navigate({ to: "/login", replace: true });
    } catch { setError(t("auth.error")); }
    finally { busy.current = false; setLoading(false); }
  };
  const input = "w-full h-11 rounded-xl bg-secondary px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
  return <div className="min-h-screen flex items-center justify-center bg-background px-4 py-8">
    <div className="w-full max-w-sm rounded-2xl bg-card p-6 card-shadow">
      <h1 className="text-xl font-bold">{t("auth.reset_title")}</h1>
      {success ? <div className="mt-4 space-y-4"><p role="status">{t("auth.reset_success")}</p><Link to="/" className="inline-block text-primary underline">{t("auth.continue")}</Link></div> :
        !recoveryReady ? <p role="status" className="mt-4">{t("auth.loading")}</p> :
        verificationError && recoveryPending ? <div className="mt-4 space-y-4">
          <p role="alert">{t("auth.verify_error")}</p>
          <button type="button" onClick={retry} className="min-h-11 text-primary underline">{t("auth.retry")}</button>
        </div> :
        !recoveryVerified ? <div className="mt-4 space-y-4">
          <p role="alert">{t("auth.reset_invalid")}</p>
          <Link to="/recuperar-senha" className="inline-block text-primary underline">{t("auth.request_again")}</Link>
        </div> :
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-sm mb-1">{t("auth.new_password")}</label>
            <input id="new-password" type="password" autoComplete="new-password" required minLength={8}
              aria-describedby="new-password-hint" value={password} onChange={e => setPassword(e.target.value)} className={input} />
            <p id="new-password-hint" className="mt-1 text-xs text-muted-foreground">{t("auth.password_hint")}</p>
          </div>
          <div>
            <label htmlFor="confirm-password" className="block text-sm mb-1">{t("auth.confirm_password")}</label>
            <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8}
              value={confirm} onChange={e => setConfirm(e.target.value)} className={input} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <button type="submit" disabled={loading} className="w-full min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">{t(loading ? "auth.loading" : "auth.reset_submit")}</button>
          <button type="button" onClick={() => void cancel()} disabled={loading} className="w-full min-h-11 text-sm text-muted-foreground underline">{t("auth.cancel")}</button>
        </form>}
    </div>
  </div>;
}
