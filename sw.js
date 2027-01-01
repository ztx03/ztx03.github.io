"use strict";
const CACHE = "mowen-xiaoguan-4.5.0-hosted1";
const CORE = ["./", "./index.html", "./app.css", "./app.js", "./vault.js", "./license.js",
  "./formal.js", "./paipan.js", "./ai.js", "./backup.js", "./report-export.js",
  "./research.js", "./local4.js", "./md42.js", "./glossary42.js", "./data/catalog.js",
  "./vault/manifest.json", "./seal.svg", "./manifest.webmanifest", "./build-info.json"];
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
  if (url.pathname.endsWith("/config.json")) return; // 远程配置永不缓存
  const isVault = url.pathname.includes("/vault/");
  if (isVault) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) { const c = res.clone();
        caches.open(CACHE).then(cache => cache.put(e.request, c)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const c = res.clone();
      caches.open(CACHE).then(cache => cache.put(e.request, c)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
