// Ilova qobig'ini keshlaydi (tez ochilishi va o'rnatilishi uchun). Ma'lumotlar (API) har doim internetdan.
const KESH = "moliya-v5";
const FAYLLAR = ["./", "index.html", "style.css?v=5", "app.js?v=5", "manifest.webmanifest", "img/icon-192.png", "img/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(KESH).then((c) => c.addAll(FAYLLAR)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== KESH).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
// Avval internet (yangi versiya darhol ko'rinsin), bo'lmasa — keshdan
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      const nusxa = r.clone();
      caches.open(KESH).then((c) => c.put(e.request, nusxa));
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});
