// 離線快取：程式與介面「網路優先」（有新版馬上用新版），地圖分塊與底圖「快取優先」。回報資料（Apps Script）不快取。
const VER = "cw-v1";
const CHUNKS = "cw-chunks-2";   // 重建地圖分塊時把數字加 1，手機才會換新分塊
const SHELL = ["./", "index.html", "css/style.css", "js/app.js", "js/api.js", "js/config.js", "js/render.js", "js/geo.js",
  "js/characters.js", "js/missions.js", "js/hours.js", "js/actors3d.js", "js/gifts.js", "js/life.js", "js/route.js", "js/pets.js", "data/perks.json", "fonts/cubic11-subset.woff2", "data/map.json", "data/villages.json",
  "icon.svg", "manifest.webmanifest"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VER).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER && k !== "cw-map" && k !== CHUNKS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (/\/(data\/chunks|tiles)\//.test(u.pathname)) {
    e.respondWith(caches.open(u.pathname.includes("/data/chunks/") ? CHUNKS : "cw-map").then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VER).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
