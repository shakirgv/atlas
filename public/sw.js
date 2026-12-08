// Atlas service worker: makes the app installable and keeps the static shell fast.
// Network-first for pages and data (private, always fresh); cache-first for hashed static assets.
// Language pages are also kept for offline use (flashcards work without a connection): network first,
// the last good copy when offline.
const STATIC = "atlas-static-v1";
const LANGUAGE = "atlas-language-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== STATIC && k !== LANGUAGE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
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
  if (url.pathname === "/language" || url.pathname.startsWith("/language/")) {
    event.respondWith(
      caches.open(LANGUAGE).then(async (cache) => {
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
