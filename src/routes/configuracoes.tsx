import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Moon, Sun, Globe, Cloud, LogIn, LogOut, RefreshCw, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import { useProfile } from "@/hooks/use-profile";
import { LANGUAGES, useT, type Lang } from "@/lib/i18n";
import { useTheme } from "@/hooks/use-theme";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { useAuth } from "@/hooks/use-auth";
import { useCloudSync } from "@/hooks/use-cloud-sync";

export const Route = createFileRoute("/configuracoes")({
  component: SettingsPage,
  head: () => ({
    meta: [
      { title: "Configurações — Lista Inteligente" },
      { name: "description", content: "Ajuste o idioma (PT/EN/ES), escolha o tema claro ou escuro e gerencie sua conta e sincronização entre dispositivos no Lista Inteligente." },
      { property: "og:title", content: "Configurações — Lista Inteligente" },
      { property: "og:description", content: "Ajuste o idioma, escolha o tema e gerencie sua conta e sincronização no Lista Inteligente." },
      { property: "og:url", content: "https://cartsmart.lovable.app/configuracoes" },
      { name: "twitter:title", content: "Configurações — Lista Inteligente" },
      { name: "twitter:description", content: "Ajuste o idioma, escolha o tema e gerencie sua conta e sincronização no Lista Inteligente." },
    ],
    links: [
      { rel: "canonical", href: "https://cartsmart.lovable.app/configuracoes" },
    ],
  }),
});


function SettingsPage() {
  const { t, lang, setLang } = useT();
  const { dark, toggle } = useTheme();
  const { vibrate } = useHapticFeedback();
  const { user, signOut } = useAuth();
  const { syncing, syncError, lastSyncAt, syncConflict, resolveConflict } = useCloudSync();

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-lg mx-auto px-4 pb-12">
        <header className="flex items-center gap-3 pt-6 pb-6">
          <Link
            to="/"
            aria-label={t("nav.back_home")}
            className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <h1 className="text-xl font-bold text-foreground">{t("settings.title")}</h1>
        </header>

        {/* Account & Sync */}
        <section className="animate-item-enter mb-5 p-4 rounded-2xl bg-card card-shadow">
          <div className="flex items-center gap-2 mb-1">
            <Cloud className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">{t("settings.account")}</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-3">{t("settings.account.desc")}</p>
          {user ? (
            <div className="space-y-2">
              {syncConflict && (
                <div role="alert" className="rounded-xl border border-warning p-3 space-y-2 text-sm">
                  <p>{t("settings.sync_conflict")}</p>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={syncing} onClick={() => resolveConflict('local')} className="rounded-lg bg-primary text-primary-foreground px-3 py-2 disabled:opacity-50">{t("settings.keep_local")}</button>
                    <button disabled={syncing} onClick={() => resolveConflict('cloud')} className="rounded-lg bg-secondary px-3 py-2 disabled:opacity-50">{t("settings.use_cloud")}</button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-secondary/50">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{user.email}</p>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                    {syncing ? (
                      <><RefreshCw className="w-3 h-3 animate-spin" />{t("settings.syncing")}</>
                    ) : syncError || !lastSyncAt ? (
                      <span>{t("settings.sync_pending")}</span>
                    ) : (
                      <><Check className="w-3 h-3 text-success" />{t("settings.synced")}</>
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={async () => {
                  vibrate(10);
                  try {
                    const { error } = await signOut();
                    if (error) toast.error(t("auth.error"));
                  } catch { toast.error(t("auth.error")); }
                }}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl bg-secondary/50 hover:bg-secondary transition-colors text-sm text-foreground font-medium"
              >
                <LogOut className="w-4 h-4" />
                <span className="flex-1 text-left">{t("settings.signout")}</span>
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              onClick={() => vibrate(10)}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl bg-primary text-primary-foreground hover:opacity-90 transition-opacity text-sm font-semibold"
            >
              <LogIn className="w-4 h-4" />
              <span className="flex-1 text-left">{t("settings.signin")}</span>
            </Link>
          )}
        </section>

        {/* Profile */}
        <ProfileSection />

        {/* Language section */}
        <section className="animate-item-enter mb-5 p-4 rounded-2xl bg-card card-shadow">
          <div className="flex items-center gap-2 mb-1">
            <Globe className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">{t("settings.language")}</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-3">{t("settings.language.desc")}</p>
          <div className="space-y-1.5">
            {LANGUAGES.map((l) => {
              const active = l.code === lang;
              return (
                <button
                  key={l.code}
                  onClick={() => { setLang(l.code as Lang); vibrate(10); }}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm transition-all ${
                    active
                      ? "bg-primary/10 text-primary font-semibold"
                      : "bg-secondary/50 text-foreground hover:bg-secondary"
                  }`}
                >
                  <span className="text-lg">{l.flag}</span>
                  <span className="flex-1 text-left">{l.label}</span>
                  {active && <Check className="w-4 h-4" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Theme section */}
        <section className="animate-item-enter mb-5 p-4 rounded-2xl bg-card card-shadow">
          <div className="flex items-center gap-2 mb-1">
            {dark ? <Moon className="w-4 h-4 text-primary" /> : <Sun className="w-4 h-4 text-primary" />}
            <h2 className="text-sm font-bold text-foreground">{t("settings.theme")}</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-3">{t("settings.theme.desc")}</p>
          <button
            onClick={() => { toggle(); vibrate(10); }}
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl bg-secondary/50 hover:bg-secondary transition-colors text-sm"
          >
            {dark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            <span className="flex-1 text-left text-foreground font-medium">
              {dark ? t("header.theme.dark") : t("header.theme.light")}
            </span>
          </button>
        </section>

        {/* About */}
        <section className="animate-item-enter p-4 rounded-2xl bg-card card-shadow">
          <h2 className="text-sm font-bold text-foreground mb-2">{t("settings.about")}</h2>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t("app.title")}</span>
            <span>{t("settings.version")} 1.0.0</span>
          </div>
        </section>
      </div>
    </div>
  );
}

function ProfileSection() {
  const { t } = useT();
  const { vibrate } = useHapticFeedback();
  const {
    profile, loading, saving, save, signedIn,
    avatarUrl, uploading, uploadAvatar, removeAvatar, firstName,
  } = useProfile();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFirst(profile.first_name);
    setLast(profile.last_name);
  }, [profile.first_name, profile.last_name]);

  if (!signedIn) return null;

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    vibrate(10);
    const { error } = await save(first, last);
    if (error) toast.error(t("profile.error"));
    else toast.success(t("profile.saved"));
  };

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    vibrate(10);
    const { error } = await uploadAvatar(file);
    if (error === "invalid-type") toast.error(t("profile.photo_type"));
    else if (error === "too-large") toast.error(t("profile.photo_size"));
    else if (error) toast.error(t("profile.photo_error"));
    else toast.success(t("profile.photo_saved"));
  };

  const onRemove = async () => {
    vibrate(10);
    const { error } = await removeAvatar();
    if (error) toast.error(t("profile.photo_error"));
    else toast.success(t("profile.photo_saved"));
  };

  return (
    <section className="animate-item-enter mb-5 p-4 rounded-2xl bg-card card-shadow">
      <div className="flex items-center gap-2 mb-1">
        <User className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-bold text-foreground">{t("profile.title")}</h2>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{t("profile.desc")}</p>

      {/* Avatar */}
      <div className="flex items-center gap-3 mb-4">
        <UserAvatar
          url={avatarUrl}
          name={firstName || profile.display_name}
          className="w-16 h-16 text-lg"
          alt={t("profile.photo")}
        />
        <div className="flex flex-col gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={onPickFile}
            className="hidden"
            aria-label={t("profile.photo")}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary/60 hover:bg-secondary text-xs font-semibold text-foreground disabled:opacity-50 transition-colors"
          >
            {uploading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            {avatarUrl ? t("profile.photo_change") : t("profile.photo_add")}
          </button>
          {avatarUrl && (
            <button
              type="button"
              onClick={onRemove}
              disabled={uploading}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t("profile.photo_remove")}
            </button>
          )}
        </div>
      </div>

      <form onSubmit={onSave} className="space-y-3">

        <div>
          <label htmlFor="profile-first" className="text-xs text-muted-foreground">{t("profile.first_name")}</label>
          <input
            id="profile-first"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            placeholder={t("profile.first_ph")}
            maxLength={40}
            disabled={loading}
            className="w-full mt-1 px-3 py-2.5 rounded-xl bg-secondary/60 text-foreground text-sm outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label htmlFor="profile-last" className="text-xs text-muted-foreground">{t("profile.last_name")}</label>
          <input
            id="profile-last"
            value={last}
            onChange={(e) => setLast(e.target.value)}
            placeholder={t("profile.last_ph")}
            maxLength={60}
            disabled={loading}
            className="w-full mt-1 px-3 py-2.5 rounded-xl bg-secondary/60 text-foreground text-sm outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <button
          type="submit"
          disabled={saving || loading}
          className="w-full py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {t("profile.save")}
        </button>
      </form>
    </section>
  );
}
