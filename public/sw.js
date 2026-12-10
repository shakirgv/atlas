// Atlas service worker: makes the app installable and keeps the static shell fast. Document pages and
// files are never cached here; only the offline viewer page, which carries no data.
// Network-first for pages and data (private, always fresh); cache-first for hashed static assets.
// Language and packing pages are also kept for offline use (flashcards and packing work without a
// connection): network first, the last good copy when offline. Packing ticks made offline wait in the page's
// own queue and sync when the connection is back.
const STATIC = "atlas-static-v1";
const LANGUAGE = "atlas-language-v1";
const PACKING = "atlas-packing-v1";
// The offline documents viewer: a page with no data of its own (the encrypted copies live in IndexedDB).
const OFFLINE = "atlas-offline-v1";
// The SOS page (no data of its own) and its data: emergency numbers, stays, embassy, phrases. Nothing PIN-locked:
// insurance and the medical card come from /api/sos/private, which is never cached here.
const SOS = "atlas-sos-v1";
const KEEP = [STATIC, LANGUAGE, PACKING, OFFLINE, SOS];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The MRZ reader's worker, cores and model: versioned with the app, and needed offline.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/tesseract/") || url.pathname.startsWith("/tesseract-lang/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  if (url.pathname === "/offline-documents") {
    event.respondWith(
      caches.open(OFFLINE).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (res.ok && !res.redirected && req.mode === "navigate") cache.put("/offline-documents", res.clone());
          return res;
        } catch (e) {
          const hit = await cache.match("/offline-documents");
          if (hit) return hit;
          throw e;
        }
      }),
    );
    return;
  }
  if (url.pathname === "/sos" || url.pathname === "/api/sos") {
    const key = url.pathname;
    event.respondWith(
      caches.open(SOS).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (res.ok && !res.redirected && (key === "/api/sos" || req.mode === "navigate")) cache.put(key, res.clone());
          return res;
        } catch (e) {
          const hit = await cache.match(key);
          if (hit) return hit;
          throw e;
        }
      }),
    );
    return;
  }
  const language = url.pathname === "/language" || url.pathname.startsWith("/language/");
  // The list of the trip in the URL (or the current one): /packing?trip=…, with and without the router's _rsc.
  const packing = url.pathname === "/packing";
  if (language || packing) {
    event.respondWith(
      caches.open(language ? LANGUAGE : PACKING).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (res.ok && !res.redirected) cache.put(req, res.clone());
          return res;
        } catch (e) {
          const hit = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
          if (hit) return hit;
          throw e;
        }
      }),
    );
  }
});

// Practice reminder: open the language when the notification is tapped.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/language";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => "focus" in c);
      if (open) return open.navigate(url).then((c) => (c || open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
