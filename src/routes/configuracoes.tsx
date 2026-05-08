import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Moon, Sun, Globe, Cloud, LogIn, LogOut, RefreshCw } from "lucide-react";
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
      { name: "description", content: "Ajuste o idioma e a aparência do app." },
    ],
  }),
});

function SettingsPage() {
  const { t, lang, setLang } = useT();
  const { dark, toggle } = useTheme();
  const { vibrate } = useHapticFeedback();
  const { user, signOut } = useAuth();
  const { syncing } = useCloudSync();

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-lg mx-auto px-4 pb-12">
        <header className="flex items-center gap-3 pt-6 pb-6">
          <Link
            to="/"
            className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-xl font-bold text-foreground">{t("settings.title")}</h1>
        </header>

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
