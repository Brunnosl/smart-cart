// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  vite: {
    define: { "import.meta.env.MOBILE_BUILD": "false" },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const path = id.replaceAll("\\", "/");
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(path)) return "vendor-react";
            if (path.includes("/node_modules/@supabase/")) return "vendor-supabase";
          },
        },
      },
    },
  },
});
