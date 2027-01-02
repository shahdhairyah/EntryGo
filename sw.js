// EntryGo Offline Service Worker (Network-First with Offline Local Cache Fallback)
const CACHE_NAME = "entrygo-pwa-security-scanner-74";
const ASSETS_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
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
  "./assets/js/school-registrations.js",
  "./assets/js/event-roles.js",
  "./assets/css/team-studio.css",
  "./assets/css/school-registrations.css",
  "./assets/css/school-registrations.css?v=20270102",
  "./assets/css/entrygo-team-command.css",
  "./assets/css/entrygo-pass-command.css",
  "./assets/css/entrygo-team-command.css?v=20270101",
  "./assets/css/entrygo-pass-command.css?v=20270101",
  "./assets/css/sessions-studio.css",
  "./assets/css/registration-review.css",
  "./assets/css/registration-review-command.css",
  "./assets/css/registration-review-command.css?v=20270101",
  "./assets/js/registration-public.js?v=visitor-only-20270101",
  "./assets/css/gatepass.css",
  "./assets/css/next.css",
  "./assets/css/studio.css",
  "./assets/css/noir.css",
  "./assets/css/wallet.css",
  "./assets/css/wallet-print.css",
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
  "./assets/js/bulk-mail-export.js",
  "./assets/js/pass-type-options.js",
  "./assets/js/pass-types-studio.js",
  "./assets/css/pass-types-studio.css",
  "./assets/css/entrygo-workspaces.css",
  "./assets/css/entrygo-command-centre.css",
  "./assets/css/entrygo-event-command.css",
  "./assets/css/entrygo-account-command.css",
  "./assets/css/entrygo-wallet-command.css",
  "./assets/css/entrygo-registration-command.css",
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

// Cache only the public application shell and static assets, never auth/API responses.
const shellPaths = new Set(ASSETS_TO_CACHE.map(path => {
  const url = new URL(path, self.registration.scope);
  return url.pathname + url.search;
}));
const scopePath = new URL(self.registration.scope).pathname;
function isPublicAsset(request) {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      !url.pathname.startsWith(scopePath) || request.headers.has("Authorization")) return false;
  if (shellPaths.has(url.pathname + url.search)) return true;
  const relative = url.pathname.slice(scopePath.length);
  return !url.search && /^(?:assets\/(?:art|img|fonts|css|js)\/|vendor\/)[a-zA-Z0-9_./-]+\.(?:css|js|mjs|png|jpe?g|webp|svg|woff2?|gif|ico)$/i.test(relative);
}

self.addEventListener("fetch", (e) => {
  if (!isPublicAsset(e.request)) return;
  e.respondWith((async () => {
    try {
      const response = await fetch(e.request);
      const cacheControl = response.headers.get("Cache-Control") || "";
      if (response.status === 200 && !response.redirected &&
          !/\b(?:private|no-store)\b/i.test(cacheControl)) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(e.request, response.clone());
        } catch { /* A cache write must not prevent the network response. */ }
      }
      return response;
    } catch {
      try {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(e.request)) || Response.error();
      } catch { return Response.error(); }
    }
  })());
});
