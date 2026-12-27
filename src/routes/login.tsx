import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { isNativeApp, NATIVE_AUTH_REDIRECT, startNativeGoogleLogin } from "@/lib/native";

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({ meta: [{ title: "Entrar — Lista Inteligente" }, { name: "robots", content: "noindex,nofollow" }] }),
});

function LoginPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const { user, ready, recoveryPending } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);
  const googleEnabled = import.meta.env.VITE_GOOGLE_AUTH_ENABLED === "true";

  const goNext = () => {
    let next: string | null = null;
    try { next = sessionStorage.getItem("smart-spaces-invite-next"); } catch { /* Optional storage. */ }
    if (next && /^\/join\/[A-Za-z0-9_-]+$/.test(next)) {
      try { sessionStorage.removeItem("smart-spaces-invite-next"); } catch { /* Optional storage. */ }
      window.location.href = next;
      return;
    }
    void navigate({ to: "/", replace: true });
  };

  useEffect(() => {
    if (ready && user && !recoveryPending) goNext();
    // Navigation is intentionally driven by verified auth state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, recoveryPending]);

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password || (mode === "signup" && (!name.trim() || !confirm))) return;
    if (mode === "signup" && password.length < 8) { setError(t("auth.err.weak_password")); return; }
    if (mode === "signup" && password !== confirm) { setError(t("auth.password_mismatch")); return; }
    busy.current = true;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: isNativeApp() ? NATIVE_AUTH_REDIRECT : `${window.location.origin}/auth/confirm`,
            data: { display_name: name.trim(), full_name: name.trim() },
          },
        });
        if (authError) {
          // Do not distinguish an existing account from a pending confirmation.
          if (/already registered|user already/i.test(authError.message)) {
            setMessage(t("auth.signup_neutral"));
            setPassword("");
            setConfirm("");
            return;
          }
          throw authError;
        }
        if (!data.session) {
          setMessage(t("auth.signup_neutral"));
          setPassword("");
          setConfirm("");
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
        if (authError) throw authError;
      }
    } catch {
      setError(mode === "signin" ? t("auth.err.invalid_credentials") : t("auth.error"));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (!googleEnabled || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    try {
      if (isNativeApp()) await startNativeGoogleLogin();
      else {
        const { error: authError } = await supabase.auth.signInWithOAuth({
          provider: "google", options: { redirectTo: `${window.location.origin}/auth/confirm` },
        });
        if (authError) throw authError;
      }
    } catch {
      setError(t("auth.error"));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const input = "w-full h-11 px-3 rounded-xl bg-secondary text-foreground text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
  return <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8">
    <div className="w-full max-w-sm">
      <div className="flex items-center justify-center gap-3">
        <img src="/icon-192.png" alt="" width="48" height="48" className="h-12 w-12 rounded-xl" />
        <span className="font-bold text-foreground">{t("app.title")}</span>
      </div>
      <div className="mt-4 p-6 rounded-2xl bg-card card-shadow">
        <h1 className="text-xl font-bold text-foreground">{t("auth.title")}</h1>
        <p className="text-xs text-muted-foreground mt-1">{t("auth.subtitle")}</p>
        {googleEnabled && <>
          <button type="button" onClick={handleGoogle} disabled={loading}
            className="mt-5 w-full min-h-11 rounded-xl bg-secondary text-foreground text-sm font-medium disabled:opacity-50">
            {t("auth.google")}
          </button>
          <div className="my-4 text-center text-xs text-muted-foreground">{t("auth.or")}</div>
        </>}
        <form onSubmit={handleEmail} className="mt-5 space-y-3">
          {mode === "signup" && <div>
            <label htmlFor="auth-name" className="block text-sm mb-1">{t("auth.name")}</label>
            <input id="auth-name" type="text" required autoComplete="name" value={name}
              onChange={e => setName(e.target.value)} className={input} />
          </div>}
          <div>
            <label htmlFor="auth-email" className="block text-sm mb-1">{t("auth.email")}</label>
            <input id="auth-email" type="email" required autoComplete="email" value={email}
              onChange={e => setEmail(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="auth-password" className="block text-sm mb-1">{t("auth.password")}</label>
            <input id="auth-password" type={showPassword ? "text" : "password"} required minLength={mode === "signup" ? 8 : undefined}
              autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password}
              onChange={e => setPassword(e.target.value)} className={input}
              aria-describedby={mode === "signup" ? "password-hint" : undefined} />
            {mode === "signup" && <p id="password-hint" className="mt-1 text-xs text-muted-foreground">{t("auth.password_hint")}</p>}
          </div>
          {mode === "signup" && <div>
            <label htmlFor="auth-confirm-password" className="block text-sm mb-1">{t("auth.confirm_password")}</label>
            <input id="auth-confirm-password" type={showPassword ? "text" : "password"} required minLength={8}
              autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} className={input} />
          </div>}
          <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}
            className="min-h-11 text-sm text-primary underline">
            {t(showPassword ? "auth.hide_password" : "auth.show_password")}
          </button>
          {mode === "signin" && <Link to="/recuperar-senha" className="inline-block text-sm text-primary underline">{t("auth.forgot")}</Link>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {message && <p role="status" className="text-sm">{message}</p>}
          <button type="submit" disabled={loading} className="w-full min-h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
            {loading ? t("auth.loading") : t(mode === "signup" ? "auth.signup" : "auth.signin")}
          </button>
        </form>
        <button type="button" disabled={loading} onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setConfirm(""); setError(""); setMessage(""); }}
          className="mt-4 w-full min-h-11 text-xs text-muted-foreground hover:text-foreground">
          {t(mode === "signin" ? "auth.toggle_signup" : "auth.toggle_signin")}
        </button>
      </div>
    </div>
  </div>;
}
