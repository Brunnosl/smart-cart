import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { authRedirectUrl, isNativeApp, startNativeGoogleLogin } from "@/lib/native";


export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({
    meta: [
      { title: "Entrar — Lista Inteligente" },
      { name: "description", content: "Faça login para sincronizar suas compras entre dispositivos." },
    ],
  }),
});

function LoginPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const { user, ready } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const goNext = () => {
    let next: string | null = null;
    try { next = sessionStorage.getItem("smart-spaces-invite-next"); } catch { /* Storage may be unavailable in private browsing. */ }
    if (next && /^\/join\/[A-Za-z0-9_-]+$/.test(next)) { try { sessionStorage.removeItem("smart-spaces-invite-next"); } catch { /* Storage may be unavailable in private browsing. */ } window.location.href = next; return; }
    navigate({ to: "/" });
  };

  useEffect(() => {
    if (ready && user) goNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user]);


  const mapError = (msg: string): string => {
    const m = msg.toLowerCase();
    if (m.includes("invalid login") || m.includes("invalid credentials")) return t("auth.err.invalid_credentials");
    if (m.includes("already registered") || m.includes("user already")) return t("auth.err.user_exists");
    if (m.includes("weak") || m.includes("pwned") || m.includes("known to be")) return t("auth.err.weak_password");
    if (m.includes("password should be at least")) return t("auth.err.weak_password");
    if (m.includes("invalid email") || m.includes("unable to validate email")) return t("auth.err.invalid_email");
    return msg || t("auth.error");
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;
    setLoading(true);
    try {
      if (mode === "signup") {
        const trimmedName = name.trim();
        if (!trimmedName) {
          toast.error(t("auth.name"));
          setLoading(false);
          return;
        }
        if (password.length < 8) {
          toast.error(t("auth.err.weak_password"));
          setLoading(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: authRedirectUrl(),
            data: { display_name: trimmedName, full_name: trimmedName },
          },
        });
        if (error) throw error;
        // Ensure profile has the chosen name (trigger falls back to email if metadata was not set).
        if (data.user) {
          try {
            await supabase.from("profiles").update({ display_name: trimmedName }).eq("id", data.user.id);
          } catch { /* Storage may be unavailable in private browsing. */ }
        }
        // If email confirmation is required, session is null.
        if (!data.session) {
          toast.success(t("auth.check_email"));
          setMode("signin");
          setPassword("");
          setLoading(false);
          return;
        }
        toast.success(t("auth.success_signup"));
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
        if (error) throw error;
      }
      goNext();
    } catch (err: unknown) {
      toast.error(mapError(err instanceof Error ? err.message : ""));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    try {
      if (isNativeApp()) {
        await startNativeGoogleLogin();
        setLoading(false);
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: authRedirectUrl() },
      });
      if (error) throw error;
    } catch (err: unknown) {
      toast.error(mapError(err instanceof Error ? err.message : ""));
      setLoading(false);
    }
  };


  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Link to="/configuracoes" className="text-sm text-muted-foreground hover:text-foreground">
          {t("auth.back")}
        </Link>
        <div className="mt-4 p-6 rounded-2xl bg-card card-shadow">
          <h1 className="text-xl font-bold text-foreground">{t("auth.title")}</h1>
          <p className="text-xs text-muted-foreground mt-1">{t("auth.subtitle")}</p>

          <button
            onClick={handleGoogle}
            disabled={loading}
            className="mt-5 w-full h-11 rounded-xl bg-secondary hover:bg-accent text-foreground text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
            {t("auth.google")}
          </button>

          <div className="my-4 flex items-center gap-3">
            <div className="flex-1 h-px bg-border" />
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground">or</span>
            <div className="flex-1 h-px bg-border" />
          </div>

          <form onSubmit={handleEmail} className="space-y-3">
            {mode === "signup" && (
              <input
                type="text"
                required
                autoComplete="name"
                placeholder={t("auth.name")}
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none text-sm"
              />
            )}
            <input
              type="email"
              required
              placeholder={t("auth.email")}
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none text-sm"
            />
            <input
              type="password"
              required
              minLength={mode === "signup" ? 8 : 6}
              placeholder={t("auth.password")}
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className="w-full h-11 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none text-sm"
            />
            {mode === "signup" && (
              <p className="text-[11px] text-muted-foreground px-1">{t("auth.password_hint")}</p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 active:scale-95 transition-all disabled:opacity-50"
            >
              {loading ? t("auth.loading") : (mode === "signup" ? t("auth.signup") : t("auth.signin"))}
            </button>
          </form>


          <button
            onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            className="mt-4 w-full text-xs text-muted-foreground hover:text-foreground"
          >
            {mode === "signin" ? t("auth.toggle_signup") : t("auth.toggle_signin")}
          </button>
        </div>
      </div>
    </div>
  );
}
