import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// A separate config is also used by Start's prerender preview process, which
// does not forward the original Vite mode in this version of the plugin.
export default defineConfig({
  nitro: false,
  tanstackStart: { spa: { enabled: true, prerender: { outputPath: "/index.html" } } },
  vite: {
    define: { "import.meta.env.MOBILE_BUILD": "true" },
    build: { outDir: "dist-mobile" },
  },
});
