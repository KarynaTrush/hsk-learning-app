const VERSION = "xinna-sw-v2";
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const STROKE_CACHE = `${VERSION}-strokes`;
const SHELL_URLS = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png"];
const MAX_ASSETS = 150;
const MAX_STROKES = 600;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => !name.startsWith(VERSION)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

async function putCopy(cacheName, request, response, limit) {
  if (!response || (!response.ok && response.type !== "opaque")) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
  if (limit) await trim(cacheName, limit);
}

async function navigation(request) {
  try {
    const fresh = await fetch(request);
    await putCopy(SHELL_CACHE, "/index.html", fresh, 0);
    return fresh;
  } catch {
    const cached = (await caches.match("/index.html")) || (await caches.match("/"));
    if (cached) return cached;
    return new Response("Нет подключения к интернету", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function cacheFirst(request, cacheName, limit) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  await putCopy(cacheName, request, fresh, limit);
  return fresh;
}

async function staleWhileRevalidate(request, cacheName, limit) {
  const cached = await caches.match(request);
  const refresh = fetch(request)
    .then(async (fresh) => {
      await putCopy(cacheName, request, fresh, limit);
      return fresh;
    })
    .catch(() => null);
  if (cached) return cached;
  const fresh = await refresh;
  return fresh || new Response("", { status: 504 });
}

function strategyFor(request) {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  if (request.mode === "navigate" && sameOrigin) return () => navigation(request);
  if (sameOrigin && url.pathname.startsWith("/assets/")) return () => cacheFirst(request, ASSET_CACHE, MAX_ASSETS);
  if (sameOrigin && /\.(png|svg|webp|jpg|jpeg|ico|woff2?|webmanifest)$/i.test(url.pathname)) return () => staleWhileRevalidate(request, ASSET_CACHE, MAX_ASSETS);
  if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("hanzi-writer-data")) return () => cacheFirst(request, STROKE_CACHE, MAX_STROKES);
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") return () => staleWhileRevalidate(request, ASSET_CACHE, MAX_ASSETS);
  return null;
}

self.addEventListener("fetch", (event) => {
  const strategy = strategyFor(event.request);
  if (strategy) event.respondWith(strategy());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "XINNA", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "xinna-reminder",
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});