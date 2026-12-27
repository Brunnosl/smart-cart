// Only static assets and the generic offline page are stored.
const CACHE = "lista-inteligente-v6";
const OFFLINE_URL = "/offline.html";
const ASSETS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("lista-inteligente-") && key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      try {
        const response = await (await caches.open(CACHE)).match(OFFLINE_URL);
        if (!response) return Response.error();
        return new Response(response.body, {
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
        });
      } catch {
        console.warn("Não foi possível carregar a página offline.");
        return Response.error();
      }
    }));
    return;
  }

  const staticAsset = !url.search && (ASSETS.includes(url.pathname) ||
    (url.pathname.startsWith("/assets/") && /\.(?:js|css|woff2?|png|svg|webp|ico)$/.test(url.pathname)));
  if (!staticAsset) return;

  const cached = caches.open(CACHE);
  const network = fetch(request);
  event.waitUntil(network.then((response) => {
    if (response.ok && !response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
      return cached.then((cache) => cache.put(request, response.clone()));
    }
  }).catch((error) => {
    if (self.navigator.onLine) console.warn("Não foi possível atualizar o cache estático.", error);
  }));
  event.respondWith(
    cached.then((cache) => cache.match(request)).catch(() => undefined).then((response) =>
      response || network.catch(() => Response.error())
    )
  );
});
