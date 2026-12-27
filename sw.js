"use strict";
/* 莫问小馆 PWA：应用外壳与典籍密文缓存；明文永不进缓存。 */
const CACHE = "mowen-xiaoguan-4.0.0-hosted2";
const CORE = ["./", "./index.html", "./app.css", "./app.js", "./vault.js", "./formal.js",
  "./paipan.js", "./ai.js", "./backup.js", "./report-export.js", "./research.js",
  "./local4.js", "./data/catalog.js", "./vault/manifest.json", "./seal.svg",
  "./manifest.webmanifest"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && (url.pathname.includes("/vault/") || CORE.some(p => url.pathname.endsWith(p.replace("./", "/"))))) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
    }
    return res;
  })));
});
