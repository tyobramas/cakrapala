// Bumantara Observatory — Lightweight Network-First PWA Service Worker
// Enables clean standalone PWA installation in Meta Quest Browser & desktop browsers
// without ever serving stale API responses or outdated Vercel deployments.

const SHELL_CACHE = "bumantara-pwa-shell-v1";
const PRECACHE_URLS = ["/vr", "/manifest.webmanifest", "/icons/pwa-192.png", "/icons/pwa-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Network-first for navigation & static shell so deployments are always fresh on refresh
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("/vr")),
    );
    return;
  }

  event.respondWith(
    fetch(req).catch(() => caches.match(req)),
  );
});
