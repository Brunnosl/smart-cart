// Service worker for "Lista Inteligente"
// - Precache app shell for offline use
// - Network-first for navigations with offline fallback
// - Stale-while-revalidate for static assets
const CACHE = "lista-inteligente-v4";
const OFFLINE_URL = "/";
const ASSETS = [
  "/",
  "/historico",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("lista-inteligente-") && k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never persist auth callbacks, API responses, invite tokens or private routes.
  const publicPage = ["/", "/historico", "/configuracoes"].includes(url.pathname) && !url.search;
  const staticAsset = url.pathname.startsWith("/assets/") || ASSETS.includes(url.pathname) && url.pathname !== "/" && url.pathname !== "/historico";
  if (req.mode === "navigate" ? !publicPage : !staticAsset) return;

  // Navigation: network-first, fall back to cached shell
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (!res.ok) throw new Error("Navigation unavailable");
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || (await caches.match(OFFLINE_URL)) || Response.error();
        })
    );
    return;
  }

  // Static: stale-while-revalidate
  e.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (!res.ok) return cached || res;
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || fetchPromise;
    })
  );
});
