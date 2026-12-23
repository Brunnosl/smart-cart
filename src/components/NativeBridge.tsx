import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { isNativeApp, NATIVE_AUTH_REDIRECT } from "@/lib/native";
import type { PluginListenerHandle } from "@capacitor/core";
import { toast } from "sonner";

export function NativeBridge() {
  const router = useRouter();
  useEffect(() => {
    if (!isNativeApp()) return;
    let disposed = false;
    const handles: PluginListenerHandle[] = [];
    let observer: MutationObserver | undefined;
    const keep = async (pending: Promise<PluginListenerHandle>) => {
      const handle = await pending;
      if (disposed) await handle.remove();
      else handles.push(handle);
    };
    const initialize = async () => {
      const [{ App }, { Keyboard }, { StatusBar, Style }, { SplashScreen }, { Browser }, { supabase }] = await Promise.all([
        import("@capacitor/app"), import("@capacitor/keyboard"), import("@capacitor/status-bar"),
        import("@capacitor/splash-screen"), import("@capacitor/browser"), import("@/integrations/supabase/client"),
      ]);
      if (disposed) return;
      document.documentElement.classList.add("native-app");
      const styleStatusBar = () => {
        void StatusBar.setStyle({ style: document.documentElement.classList.contains("dark") ? Style.Dark : Style.Light }).catch(() => {});
      };
      styleStatusBar();
      observer = new MutationObserver(styleStatusBar);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      void SplashScreen.hide().catch(() => {});
      await keep(Keyboard.addListener("keyboardWillShow", () => document.documentElement.classList.add("keyboard-open")));
      await keep(Keyboard.addListener("keyboardWillHide", () => document.documentElement.classList.remove("keyboard-open")));
      await keep(App.addListener("backButton", () => {
        if (!window.dispatchEvent(new Event("smart-cart-back", { cancelable: true }))) return;
        if (router.state.location.pathname !== "/") {
          if (router.history.canGoBack()) router.history.back();
          else void router.navigate({ to: "/" });
        } else void App.minimizeApp();
      }));
      let processingUrl: string | undefined;
      const onUrl = async (raw: string) => {
        if (disposed || processingUrl === raw) return;
        const url = new URL(raw);
        const callback = new URL(NATIVE_AUTH_REDIRECT);
        if (url.protocol !== callback.protocol || url.host !== callback.host || url.pathname !== callback.pathname) return;
        processingUrl = raw;
        try {
          const code = url.searchParams.get("code");
          if (!code) throw new Error("Não foi possível confirmar o login. Tente novamente.");
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          if (!disposed) await router.navigate({ to: "/" });
        } catch {
          if (!disposed) toast.error("Não foi possível confirmar o login. Tente novamente.");
        } finally {
          await Browser.close().catch(() => {});
          processingUrl = undefined;
        }
      };
      await keep(App.addListener("appUrlOpen", ({ url }) => { void onUrl(url); }));
      const launch = await App.getLaunchUrl();
      if (launch?.url) await onUrl(launch.url);
    };
    void initialize().catch(() => { /* The shopping list also works without native plugins. */ });
    return () => {
      disposed = true;
      observer?.disconnect();
      handles.forEach(handle => { void handle.remove(); });
      document.documentElement.classList.remove("keyboard-open", "native-app");
    };
  }, [router]);
  return null;
}
