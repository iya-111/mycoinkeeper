const cachePrefix = "mycoinkeeper:" + self.registration.scope + ":";
const cacheName = cachePrefix + __CACHE_VERSION__;
const assets = new Map(__ASSETS__.map((asset) => [new URL(asset, self.registration.scope).href, asset]));
const index = new URL("index.html", self.registration.scope);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets.keys()].map((url) => new Request(url, { cache: "reload" })));
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "activate-release") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (event.request.mode === "navigate"
    && url.origin === index.origin
    && (url.pathname === new URL("./", index).pathname || url.pathname === index.pathname)) {
    event.respondWith(caches.open(cacheName).then((cache) => cache.match(index.href))
      .then((response) => response ?? fetch(event.request)));
  } else if (assets.has(url.href)) {
    event.respondWith(caches.open(cacheName).then((cache) => cache.match(url.href))
      .then((response) => response ?? fetch(event.request)));
  }
});
