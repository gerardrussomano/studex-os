/*
 * Only one thing is stored on the device: the page that says there is no
 * connection. Client data, documents and pages are never cached here.
 */
const CACHE = "studex-offline-v1";
const PAGE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add(new Request(PAGE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  // Customers' pages are left alone.
  if (/^\/(q|pay|legal)\//.test(new URL(e.request.url).pathname)) return;
  if (e.request.mode === "navigate")
    e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
});
