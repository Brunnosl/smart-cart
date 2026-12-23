import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

const config: CapacitorConfig = {
  appId: "com.smartcart.app",
  appName: "Smart Cart",
  webDir: "dist-mobile/client",
  backgroundColor: "#f7f8fc",
  ios: { contentInset: "never", backgroundColor: "#f7f8fc" },
  android: { backgroundColor: "#f7f8fc" },
  plugins: {
    SplashScreen: { launchShowDuration: 1200, backgroundColor: "#f7f8fc", showSpinner: false },
    Keyboard: { resize: KeyboardResize.Body, resizeOnFullScreen: true },
    StatusBar: { style: "LIGHT", backgroundColor: "#f7f8fc" },
  },
};

export default config;
