// EntryGo Offline Service Worker (Network-First with Offline Local Cache Fallback)
const CACHE_NAME = "entrygo-pwa-invites-34";
const ASSETS_TO_CACHE = [
  "./",
  "./index.html",
  "./gate/",
  "./gate/index.html",
  "./p/",
  "./p/index.html",
  "./register/",
  "./register/index.html",
  "./assets/css/registration.css",
  "./assets/css/registration-portal.css",
  "./assets/js/registration-admin.js",
  "./assets/js/registration-review.js",
  "./assets/js/sessions-studio.js",
  "./assets/js/team-studio.js",
  "./assets/css/team-studio.css",
  "./assets/css/sessions-studio.css",
  "./assets/css/registration-review.css",
  "./assets/js/registration-public.js",
  "./assets/css/gatepass.css",
  "./assets/css/next.css",
  "./assets/css/studio.css",
  "./assets/css/noir.css",
  "./assets/css/wallet.css",
  "./assets/css/orbit.css",
  "./assets/css/experience.css",
  "./assets/css/gate-responsive.css",
  "./assets/css/gate-terminal.css",
  "./assets/js/experience.js",
  "./assets/art/crowd.jpg",
  "./assets/img/logo.png",
  "./assets/img/logo.png?v=qr-2026",
  "./assets/css/base.css",
  "./assets/css/tokens.css",
  "./assets/css/components.css",
  "./assets/js/scanner.js",
  "./assets/js/core.js",
  "./assets/js/organiser.js",
  "./assets/js/gate.js",
  "./assets/js/pass.js",
  "./assets/js/csv.js",
  "./assets/js/local-backend.js",
  "./config.js",
  "./vendor/supabase.js",
  "./vendor/jsQR.js",
  "./vendor/qrcode.mjs",
  "./assets/img/icon.svg",
  "./assets/img/icon.svg?v=qr-2026",
  "./assets/img/entrygo-brand.jpg",
  "./assets/fonts/oswald-latin-wght.woff2"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((k) => {
          if (k.startsWith("entrygo-") && k !== CACHE_NAME) return caches.delete(k);
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  // Pass through Supabase REST / Auth / realtime network calls
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope) || url.pathname.includes("/api/")) {
    return;
  }

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200 && e.request.method === "GET") {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, resClone));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) || Response.error())
  );
});
