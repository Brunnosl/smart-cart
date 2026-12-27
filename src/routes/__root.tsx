import { Outlet, Link, Navigate, ClientOnly, createRootRoute, HeadContent, Scripts, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { I18nProvider, useT } from "@/lib/i18n";
import { CloudSyncBridge } from "@/components/CloudSyncBridge";
import { Toaster } from "@/components/ui/sonner";
import { MobileNavigation } from "@/components/MobileNavigation";
import { NativeBridge } from "@/components/NativeBridge";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { useCloudSync } from "@/hooks/use-cloud-sync";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  const { t } = useT();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          {t("nf.title")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("nf.desc")}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("nf.home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "author", content: "Lista Inteligente" },
      { name: "theme-color", content: "#6d4ad9", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#1a1226", media: "(prefers-color-scheme: dark)" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Lista" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "format-detection", content: "telephone=no" },
      { property: "og:site_name", content: "Lista Inteligente" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Lista Inteligente",
          alternateName: "smart cart",
          url: "https://cartsmart.lovable.app",
          description:
            "Lista de compras inteligente (PWA) que soma valores, controla orçamento e sugere itens com base no histórico.",
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});


function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        <style
          dangerouslySetInnerHTML={{
            __html: `
              #initial-splash{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(160deg,#6d4ad9 0%,#4a2db0 100%);color:#fff;font-family:Inter,-apple-system,BlinkMacSystemFont,system-ui,sans-serif;transition:opacity .35s ease;}
              #initial-splash.hide{opacity:0;pointer-events:none;}
              #initial-splash .badge{width:96px;height:96px;border-radius:28px;background:rgba(255,255,255,.14);backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;font-size:48px;box-shadow:0 12px 32px rgba(0,0,0,.25);}
              #initial-splash h1{font-size:20px;font-weight:700;margin:24px 0 4px;letter-spacing:-.01em;}
              #initial-splash p{font-size:13px;opacity:.7;margin:0;}
              #initial-splash .spin{margin-top:24px;width:26px;height:26px;border-radius:50%;border:3px solid rgba(255,255,255,.3);border-top-color:#fff;animation:splash-spin .8s linear infinite;}
              @keyframes splash-spin{to{transform:rotate(360deg);}}
            `,
          }}
        />
        <div id="initial-splash" suppressHydrationWarning>
          <div className="badge">🛒</div>
          <h1>Lista Inteligente</h1>
          <p>Compras com controle</p>
          <div className="spin" />
        </div>
        {children}
        <Scripts />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function(){
                function hide(){var el=document.getElementById('initial-splash');if(!el)return;el.style.pointerEvents='none';el.classList.add('hide');setTimeout(function(){el.style.display='none';},400);}
                function schedule(){setTimeout(hide,250);}
                if(document.readyState==='complete'){schedule();}
                else if(document.readyState==='interactive'){schedule();}
                else{document.addEventListener('DOMContentLoaded',schedule,{once:true});}
                window.addEventListener('load',schedule,{once:true});
                setTimeout(hide,3000);
                if(${!import.meta.env.DEV && !import.meta.env.MOBILE_BUILD} && 'serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});}
              })();
            `,
          }}
        />
      </body>
    </html>
  );
}

function RootComponent() {
  useEffect(() => {
    // Ensure splash never blocks interaction after hydration
    const el = document.getElementById("initial-splash");
    if (!el) return;
    el.style.pointerEvents = "none";
    el.classList.add("hide");
    const t = window.setTimeout(() => { el.style.display = "none"; }, 400);
    return () => window.clearTimeout(t);
  }, []);
  const content = (
    <I18nProvider>
      <AuthProvider>
      <CloudSyncBridge>
      <NativeBridge />
      <AuthenticatedContent />
      <Toaster />
      </CloudSyncBridge>
      </AuthProvider>
    </I18nProvider>
  );
  // The native SPA reuses one HTML shell for every route. Defer route-dependent
  // content until hydration so its Suspense boundaries and navigation match.
  return import.meta.env.MOBILE_BUILD ? <ClientOnly>{content}</ClientOnly> : content;
}

function AuthenticatedContent() {
  const { t } = useT();
  const { ready, user, verificationError, retry, recoveryPending, nativeError, retryNativeInitialization } = useAuth();
  const { preparedOwner, syncError } = useCloudSync();
  const [hydrated, setHydrated] = useState(false);
  const pathname = useRouterState({ select: state => state.location.pathname });
  const matchedRoute = useRouterState({ select: state => state.matches[state.matches.length - 1]?.routeId });
  const publicRoute = pathname === matchedRoute && ["/login", "/recuperar-senha", "/auth/reset", "/auth/confirm"].includes(pathname);

  useEffect(() => { setHydrated(true); }, []);

  if (nativeError) return <main className="flex min-h-screen items-center justify-center p-6 text-center">
    <div role="alert" className="grid gap-4">
      <p>{t("auth.native_init_error")}</p>
      <button type="button" onClick={retryNativeInitialization} className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground">{t("auth.retry")}</button>
    </div>
  </main>;
  if (recoveryPending && pathname !== "/auth/reset") return <Navigate to="/auth/reset" replace />;
  // During a transition, location may already be public while Outlet still
  // renders the preceding private match. Never expose that stale Outlet.
  if ([ "/login", "/recuperar-senha", "/auth/reset", "/auth/confirm" ].includes(pathname) && !publicRoute) return <AuthLoading />;
  if (publicRoute && !hydrated) return <AuthLoading />;
  if (publicRoute) return <main className="app-content"><Outlet /></main>;
  if (!ready) return <AuthLoading />;
  if (verificationError) {
    return <main className="flex min-h-screen items-center justify-center p-6 text-center">
      <div role="alert" className="grid gap-4">
        <p>Não foi possível verificar sua sessão. Conecte-se à internet e tente novamente.</p>
        <button type="button" onClick={retry} className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground">Tentar novamente</button>
      </div>
    </main>;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (preparedOwner !== user.id) {
    if (syncError) return <main className="flex min-h-screen items-center justify-center p-6 text-center">
      <div role="alert" className="grid gap-4">
        <p>Não foi possível preparar os dados desta conta neste dispositivo.</p>
        <button type="button" onClick={() => window.dispatchEvent(new Event("online"))}
          className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground">Tentar novamente</button>
      </div>
    </main>;
    return <AuthLoading />;
  }
  return <>
    <main className="app-content"><Outlet /></main>
    <MobileNavigation />
  </>;
}

function AuthLoading() {
  return <main className="flex min-h-screen items-center justify-center p-6">
    <p role="status">Verificando sua sessão…</p>
  </main>;
}
