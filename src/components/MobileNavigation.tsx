import { Link, useRouterState } from "@tanstack/react-router";
import { ShoppingBasket, History, Settings2, Users } from "lucide-react";
import { useT } from "@/lib/i18n";
import { SMART_SPACES_ENABLED } from "@/lib/features";

export function MobileNavigation() {
  const { t } = useT();
  const pathname = useRouterState({ select: state => state.location.pathname });
  if (pathname === "/login" || pathname.startsWith("/join/")) return null;
  const tabs = [
    { to: "/" as const, label: t("mobile.list"), Icon: ShoppingBasket },
    { to: "/historico" as const, label: t("header.history"), Icon: History },
    ...(SMART_SPACES_ENABLED ? [{ to: "/spaces" as const, label: t("spaces.header"), Icon: Users }] : []),
    { to: "/configuracoes" as const, label: t("header.settings"), Icon: Settings2 },
  ];
  return (
    <nav className="mobile-navigation" aria-label={t("mobile.navigation")}>
      {tabs.map(({ to, label, Icon }) => {
        const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
        return <Link key={to} to={to} className={`mobile-tab ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined}>
          <span className="mobile-tab-icon"><Icon size={21} strokeWidth={active ? 2.3 : 1.8} /></span>
          <span>{label}</span>
        </Link>;
      })}
    </nav>
  );
}
