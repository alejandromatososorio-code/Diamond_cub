/* Diamond CUB · service worker. Sube V cuando cambies CSS/JS. */
const V = "dc-v10";
const SHELL = ["./", "index.html", "css/styles.css", "js/main.js", "js/admin.js", "img/fondo.webp", "img/banner-recarga.webp", "img/banner-seguridad.webp", "img/banner-reembolso.webp", "manifest.webmanifest", "favicon.svg", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.hostname.endsWith("supabase.co")) return; // nunca se cachea la API ni la sesión
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then(x => { const cp = x.clone(); caches.open(V).then(c => c.put("index.html", cp)); return x; })
      .catch(() => caches.match("index.html")));
    return;
  }
  if (u.origin === location.origin || /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(r).then(hit => {
      const net = fetch(r).then(x => { if (x.ok) { const cp = x.clone(); caches.open(V).then(c => c.put(r, cp)); } return x; }).catch(() => hit);
      return hit || net;
    }));
  }
});
