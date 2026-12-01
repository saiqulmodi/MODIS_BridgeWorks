// BridgeWorks release 3: the service worker keeps the other games' caches.  node tests/sw_cache.test.js
// FAILSPAN (setu-shilpa-*), EcosSynthetica (ecos-*) and BridgeWorks share saiqulmodi.github.io. docs/sw.js is run in a
// sandbox with a fake cache store and network:
// 1) the cache name is bridgeworks-campus-v19; docs/sw.js and web/sw.js are byte-identical;
// 2) activate deletes only older bridgeworks-campus-* caches and keeps ecos-* and setu-shilpa-* caches with their files;
// 3) nothing else in sw.js changed against b21990b (v18) except the cache name, the activate filter and its comment;
// 4) install, offline answers and the 503 still work as before.
const fs = require("fs"), path = require("path"), vm = require("vm"), { execFileSync } = require("child_process");
const R = path.join(__dirname, "..");
const DOCS = path.join(R, "docs");
let fails = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
const SW = fs.readFileSync(path.join(DOCS, "sw.js"), "utf8");
const LV = JSON.parse(fs.readFileSync(path.join(DOCS, "data/levels.json"), "utf8")).levels;
const ORIGIN = "https://saiqulmodi.github.io/MODIS_BridgeWorks/";
const SITE = "https://saiqulmodi.github.io/";

function world({ online = true } = {}) {
  const stores = {}, fetched = [], net = { online };
  const key = r => new URL(typeof r === "string" ? r : r.url, ORIGIN).href;
  const file = u => { const p = new URL(u).pathname.replace("/MODIS_BridgeWorks/", "") || "index.html"; return p.endsWith("/") ? p + "index.html" : p; };
  const fetchFn = async req => {
    const u = key(req); fetched.push({ url: u, cache: typeof req === "string" ? "default" : req.cache });
    if (!net.online) throw new TypeError("Failed to fetch");
    const f = path.join(DOCS, file(u));
    return fs.existsSync(f) ? new Response(fs.readFileSync(f), { status: 200 }) : new Response("not found", { status: 404 });
  };
  const open = async name => {
    const m = stores[name] || (stores[name] = new Map());
    return {
      match: async r => { const v = m.get(key(r)); return v ? v.clone() : undefined; },
      put: async (r, res) => { m.set(key(r), res.clone()); },
      add: async r => { const res = await fetchFn(r); if (!res.ok) throw new TypeError("bad status " + res.status); m.set(key(r), res); },
      addAll: async rs => { const got = []; for (const r of rs) { const res = await fetchFn(r); if (!res.ok) throw new TypeError("bad status " + res.status); got.push([key(r), res]); } got.forEach(([k, v]) => m.set(k, v)); },
      keys: async () => [...m.keys()].map(u => ({ url: u })),
      delete: async r => m.delete(key(r)),
    };
  };
  const caches = {
    open, keys: async () => Object.keys(stores), delete: async n => delete stores[n],
    match: async r => { for (const n of Object.keys(stores)) { const v = stores[n].get(key(r)); if (v) return v.clone(); } return undefined; },
  };
  const listeners = {};
  const loc = new URL(ORIGIN + "sw.js");
  const self = { addEventListener: (t, f) => { listeners[t] = f; }, location: loc, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  vm.runInNewContext(SW, { self, location: loc, caches, fetch: fetchFn,
    Request: class { constructor(u, o) { this.url = key(u); this.cache = (o || {}).cache || "default"; this.method = "GET"; } },
    Response, URL, Promise, console });
  const fire = async (type, req) => {
    let waited = null, responded = null;
    listeners[type]({ request: req, waitUntil: p => { waited = p; }, respondWith: p => { responded = p; } });
    if (waited) await waited;
    return responded === null ? null : await responded;
  };
  return { stores, fetched, net, fire, caches, get: u => fire("fetch", { url: key(u), method: "GET" }),
           CACHE: vm.runInNewContext(SW.match(/const CACHE = "[^"]+";/)[0] + " CACHE") };
}

(async () => {
  // ---- 1) name, docs/ and web/ identical
  let w = world();
  check(w.CACHE === "bridgeworks-campus-v19", `cache name is bridgeworks-campus-v19 (got ${w.CACHE})`);
  check(fs.readFileSync(path.join(DOCS, "sw.js")).equals(fs.readFileSync(path.join(R, "web", "sw.js"))), "docs/sw.js and web/sw.js are byte-identical");

  // ---- 3) only the cache name, the activate filter and its comment changed against b21990b
  const before = execFileSync("git", ["-C", R, "show", "b21990b:docs/sw.js"]).toString("utf8").replace(/\r\n/g, "\n");
  const want = before.replace('const CACHE = "bridgeworks-campus-v18";', 'const CACHE = "bridgeworks-campus-v19";')
    .replace("  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE)",
             "  // only this game's old caches: FAILSPAN (setu-shilpa-*) and EcosSynthetica (ecos-*) share this site and keep theirs\n" +
             "  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(\"bridgeworks-campus-\") && k !== CACHE)");
  check(want !== before && SW.replace(/\r\n/g, "\n") === want, "sw.js against b21990b: only the cache name v18 -> v19, the activate filter and one comment line changed");

  // ---- 2) activate
  const OLDER = ["bridgeworks-campus-v18", "bridgeworks-campus-v17", "bridgeworks-campus-v16"];
  const OTHERS = { "ecos-v8": ["index.html", "data/neet-11.json", "js/app.js"], "ecos-v7": ["index.html"],
                   "setu-shilpa-v13": ["index.html", "data/q/12.json", "js/game.js"], "setu-shilpa-v12": ["index.html"],
                   "bridgeworks-campusX": ["a"], "my-bridgeworks-campus-v1": ["a"] };   // names that only look alike: not ours
  OLDER.forEach(n => { w.stores[n] = new Map([[ORIGIN + "index.html", new Response("old " + n)]]); });
  const url = (n, f) => SITE + (n.startsWith("ecos") ? "MODIS_EcosSynthetica/" : n.startsWith("setu") ? "FAILSPAN/" : "x/") + f;
  for (const [n, files] of Object.entries(OTHERS)) w.stores[n] = new Map(files.map(f => [url(n, f), new Response(n + ":" + f)]));
  await w.fire("install");
  await w.fire("activate");
  const left = Object.keys(w.stores).sort();
  check(OLDER.every(n => !left.includes(n)) && left.includes(w.CACHE),
        `activate deletes the older ${OLDER.join(", ")} and keeps ${w.CACHE}`);
  check(Object.keys(OTHERS).every(n => left.includes(n)) && left.length === Object.keys(OTHERS).length + 1,
        `activate keeps every ecos-* and setu-shilpa-* cache and anything not named bridgeworks-campus-* (left: ${left.join(", ")})`);
  let kept = true, nfiles = 0;
  for (const [n, files] of Object.entries(OTHERS)) {
    kept = kept && w.stores[n].size === files.length;
    for (const f of files) { const v = w.stores[n].get(url(n, f)); kept = kept && !!v && (await v.clone().text()) === n + ":" + f; nfiles++; }
  }
  check(kept, `...with all ${nfiles} of their files untouched`);

  // ---- 4) install and offline, as before
  const cached = [...w.stores[w.CACHE].keys()].map(u => u.replace(ORIGIN, ""));
  const core = ["", "index.html", "js/truss.js", "js/i18n.js", "js/intro.js", "js/unlock.js", "js/game.js", "data/levels.json", "data/projects.json", "favicon.png"];
  const extra = LV.map(l => `data/q/${l.l}.json`).concat(["data/handbook.json", "data/books.json", "other-game.png"]);
  check(core.concat(extra).every(f => cached.includes(f)), `install caches the ${core.length} core files, all ${LV.length} classes, the handbook, the book list and the icon (${cached.length} files)`);
  check(w.fetched.length > 0 && w.fetched.every(f => f.cache === "reload"), `every install fetch uses cache: "reload" (${w.fetched.length} fetches)`);
  w.net.online = false;
  let r = await w.get("data/q/12.json");
  check(r && r.status === 200 && JSON.parse(await r.text()).q.length > 0, "offline: a cached class is answered from the cache");
  await (await w.caches.open(w.CACHE)).delete("data/q/12.json");
  r = await w.get("data/q/12.json");
  check(r && r.status === 503 && (await r.text()) === "Offline and not saved on this device yet.", "offline: a file in no cache gets a real 503 with the short text");
  w.net.online = true;
  r = await w.get("data/q/12.json");
  check(r && r.status === 200, "back online: the same file loads again");

  // a fresh install with no caches at all: activate deletes nothing it should not
  w = world(); w.stores["ecos-v8"] = new Map([[SITE + "MODIS_EcosSynthetica/index.html", new Response("e")]]);
  await w.fire("install"); await w.fire("activate");
  check(Object.keys(w.stores).sort().join() === ["bridgeworks-campus-v19", "ecos-v8"].join(), "first visit: only bridgeworks-campus-v19 is added, ecos-v8 stays");

  console.log(fails ? `${fails} FAILED` : "all sw cache checks passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("FAIL", e.stack); process.exit(1); });
