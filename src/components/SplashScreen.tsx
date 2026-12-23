import { useT } from "@/lib/i18n";

export function SplashScreen({ label }: { label?: string }) {
  const { t } = useT();
  const loadingLabel = label ?? t("app.loading");
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center"
      style={{
        background:
          "linear-gradient(160deg, oklch(0.55 0.2 260) 0%, oklch(0.45 0.22 280) 100%)",
      }}
    >
      <div className="flex flex-col items-center gap-6 animate-item-enter">
        <div
          className="w-24 h-24 rounded-[28px] flex items-center justify-center shadow-2xl"
          style={{
            background: "rgba(255,255,255,0.14)",
            backdropFilter: "blur(12px)",
          }}
        >
          <span className="text-5xl">🛒</span>
        </div>
        <div className="text-center">
          <h1 className="text-white text-xl font-bold tracking-tight">
            {t("app.title")}
          </h1>
          <p className="text-white/70 text-sm mt-1">{t("app.tagline")}</p>
        </div>
        <div className="mt-2 w-7 h-7 rounded-full border-[3px] border-white/30 border-t-white animate-spin" />
        <p className="text-white/60 text-xs">{loadingLabel}</p>
      </div>
    </div>
  );
}
