import { Link, useRouterState } from "@tanstack/react-router";
import { ShoppingBasket, House, ChartNoAxesColumnIncreasing, CircleUserRound, CookingPot } from "lucide-react";
import { useT } from "@/lib/i18n";

export function MobileNavigation() {
  const { t } = useT();
  const pathname = useRouterState({ select: state => state.location.pathname });
  if (pathname === "/login" || pathname.startsWith("/join/")) return null;
  const tabs = [
    { to: "/inicio" as const, label: "Início", Icon: House },
    { to: "/" as const, label: "Compras", Icon: ShoppingBasket },
    { to: "/receitas" as const, label: "Receitas", Icon: CookingPot },
    { to: "/historico" as const, label: "Economia", Icon: ChartNoAxesColumnIncreasing },
    { to: "/configuracoes" as const, label: "Perfil", Icon: CircleUserRound },
  ];
  return (
    <nav className="mobile-navigation" aria-label={t("mobile.navigation")}>
      {tabs.map(({ to, label, Icon }) => {
        const active = to === "/" ? pathname === "/" || pathname.startsWith("/spaces") : pathname.startsWith(to);
        return <Link key={to} to={to} className={`mobile-tab ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined}>
          <span className="mobile-tab-icon"><Icon size={21} strokeWidth={active ? 2.3 : 1.8} /></span>
          <span>{label}</span>
        </Link>;
      })}
    </nav>
  );
}
