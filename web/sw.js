// Offline once loaded: the game files are cached on install; each class's questions are cached the first time it opens.
const CACHE = "bridgeworks-campus-v19";
const CORE = ["./", "index.html", "js/truss.js", "js/i18n.js", "js/intro.js", "js/unlock.js", "js/game.js", "data/levels.json", "data/projects.json", "favicon.png"];
// then every class's questions, the handbook, the book list and the other game's icon (about 5.9 MB), best effort, so classes never opened still work offline;
// "reload" (core files too) skips the browser's HTTP cache so a new version never stores stale copies
const fresh = url => new Request(url, { cache: "reload" });
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(fresh))     // must all succeed, as before
    .then(() => c.match("data/levels.json").then(r => r.json())
      .then(lv => Promise.allSettled(lv.levels.map(l => `data/q/${l.l}.json`).concat(["data/handbook.json", "data/books.json", "other-game.png"]).map(u => c.add(fresh(u)))))
      .catch(() => {})))                                                  // extras never fail the install
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  // only this game's old caches: FAILSPAN (setu-shilpa-*) and EcosSynthetica (ecos-*) share this site and keep theirs
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("bridgeworks-campus-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // network first so updates arrive; fall back to the cache when offline
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request).then(hit => hit ||
    new Response("Offline and not saved on this device yet.", { status: 503, statusText: "Service Unavailable", headers: { "Content-Type": "text/plain; charset=utf-8" } }))));
});
