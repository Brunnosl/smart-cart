import { Capacitor } from "@capacitor/core";

export const NATIVE_AUTH_REDIRECT = "com.smartcart.app://auth/callback";
export const isNativeApp = () => Capacitor.isNativePlatform();
export const authRedirectUrl = () => isNativeApp() ? NATIVE_AUTH_REDIRECT : window.location.origin;

export async function startNativeGoogleLogin() {
  const [{ supabase }, { Browser }] = await Promise.all([
    import("@/integrations/supabase/client"), import("@capacitor/browser"),
  ]);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: NATIVE_AUTH_REDIRECT, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) throw new Error("Não foi possível abrir o login.");
  await Browser.open({ url: data.url });
}
