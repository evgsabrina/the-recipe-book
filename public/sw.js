const cacheName = "the-recipe-book-offline-v1";
const offlinePage = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.add(new Request(offlinePage, { credentials: "omit", cache: "reload" }));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("the-recipe-book-offline-") && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const publicPage = /^\/(?:receitas(?:\/[^/]+)?|categorias|favoritos)?\/?$/.test(url.pathname);
  if (request.method !== "GET" || request.mode !== "navigate" || url.origin !== self.location.origin || !publicPage) return;

  // No API, admin page, or navigation response is ever added to Cache Storage.
  event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(offlinePage)
    .then((fallback) => fallback || Response.error())));
});
