"""BridgeWorks release 3: the service worker keeps the other games' caches, in headless Chromium, desktop and Pixel 7.

    python tests/sw_browser.test.py

One local address serves first the LIVE version (b21990b, cache bridgeworks-campus-v18, taken with git archive), then
the working tree's docs/ (v19), so a returning player's save and service worker really come from the live version.
Service workers run for real. Profiles are short folders (C:\\t\\bw-s-..., under 40 characters).
For each fixture (tests/old-save-class10.json, old-save-start-1.json, old-save-class12.json):
1) under v18: the fixture is loaded, the live code migrates it, v18's worker takes control and caches the game; fake
   caches ecos-v8 and setu-shilpa-v13 (3 files each) are added while v18 runs; the save, the minimap and every class
   bar (or the start screen) are recorded;
2) the address switches to v19: v19 takes control, bridgeworks-campus-v18 is deleted, ecos-v8 and setu-shilpa-v13 are
   kept with their files; the save is exactly as v18 left it and every class shows exactly what it showed before.
For the Class 10 returning player, after the update: offline reload and a cached class work; a class in no cache
shows the offline message and Retry (offline Retry shows it again, online Retry loads it); two tabs never lower
progress; ?unlock saves nothing; the profile shows the class as text and cannot change it.
"""
import io, json, os, re, shutil, subprocess, sys, tarfile, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import old_saves_lib as L
from playwright.sync_api import sync_playwright
if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")

BEFORE = "b21990b"                                      # live on master /docs: v18, activate deletes every other cache
OLD_CACHE, NEW_CACHE = "bridgeworks-campus-v18", "bridgeworks-campus-v19"
OTHERS = {"ecos-v8": ["/MODIS_EcosSynthetica/index.html", "/MODIS_EcosSynthetica/js/app.js", "/MODIS_EcosSynthetica/data/neet-11.json"],
          "setu-shilpa-v13": ["/FAILSPAN/index.html", "/FAILSPAN/js/game.js", "/FAILSPAN/data/q/12.json"]}
MSG = "This class needs an internet connection the first time you open it."
DOCS = os.path.join(L.REPO, "docs")
NAMES = [l["name"] for l in L.levels(DOCS)]
NIT = NAMES.index("NIT")

fails = 0
def check(cond, msg):
    global fails
    if not cond: fails += 1
    print(("ok  " if cond else "FAIL"), msg, flush=True)

# the live version, from git, in a short folder
SRC = os.path.join(L.SHORT, "bw-s-src"); shutil.rmtree(SRC, ignore_errors=True); os.makedirs(SRC)
tar = subprocess.run(["git", "-C", L.REPO, "archive", "--format=tar", BEFORE, "docs"], check=True, capture_output=True).stdout
with tarfile.open(fileobj=io.BytesIO(tar)) as t: t.extractall(SRC, filter="data")
OLD = os.path.join(SRC, "docs")
check(f'"{OLD_CACHE}"' in open(os.path.join(OLD, "sw.js"), encoding="utf-8").read(), f"{BEFORE} docs/sw.js is {OLD_CACHE}")

SITE = [OLD]                                            # the folder the one local address serves now
class Switch(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=SITE[0], **k)
    def log_message(self, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 0), Switch)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/"

def browser(pw, dev, name):
    prof = os.path.join(L.SHORT, f"bw-s-{dev[0]}-{name}"); assert len(prof) < 40, prof
    shutil.rmtree(prof, ignore_errors=True)
    opts = dict(pw.devices["Pixel 7"]) if dev == "pixel7" else {"viewport": {"width": 1280, "height": 800}}
    opts.pop("default_browser_type", None)
    c = pw.chromium.launch_persistent_context(prof, headless=True, channel="chromium", args=["--mute-audio"], service_workers="allow", **opts)
    st = {"errs": [], "quiet": False, "offline": []}
    def add(m):                                         # Chrome's own /favicon.ico probe (the game uses favicon.png) is not the game's
        if "/favicon.ico" in m: return
        (st["offline"] if st["quiet"] else st["errs"]).append(m)
    def watch(p):
        p.on("pageerror", lambda e: add(f"pageerror: {e}"))
        p.on("console", lambda m: m.type == "error" and add(f"console: {m.text} {m.location.get('url', '')}"))
        p.on("response", lambda r: r.status >= 400 and add(f"HTTP {r.status} {r.url}"))
        p.on("requestfailed", lambda r: "ERR_ABORTED" not in (r.failure or "") and add(f"failed {r.url} ({r.failure})"))
    c.on("page", watch)
    return c, st, prof

def start(p, url=URL):
    p.goto(url); p.wait_for_selector("button.skip", timeout=60000); p.click("button.skip")
    p.wait_for_selector("#screen-start.show, #screen-world.show", timeout=60000)
def enter(p, k):
    p.locator("#minimap button").nth(k + 1).click()
    p.wait_for_selector("#card .opts button, #q-retry, #modal.show", state="visible", timeout=60000)
def back(p): p.click("#btn-back"); p.wait_for_selector("#minimap button", state="visible", timeout=30000)
KEY = L.answer_key(DOCS)
def answer(p, right=True):
    q = p.inner_text("#card .qrow .q").strip(); btns = p.locator("#card .opts button"); n = btns.count()
    opts = [re.sub(r"^[A-D]\.\s*", "", btns.nth(i).inner_text().strip()) for i in range(n)]
    a = KEY["\u0001".join([q] + opts)]
    btns.nth(a if right else (a + 1) % n).click()
    p.locator("#btn-next").wait_for(state="visible"); p.locator("#btn-next").click()
    return q
raw = lambda p: p.evaluate(f"localStorage.getItem('{L.KEY}')")

def view(p):
    """what the player sees: the start screen's class grid, or the minimap and each class's class bar"""
    if not p.locator("#screen-world.show").count():
        return {"screen": "start", "grid": p.eval_on_selector_all("#classgrid button", "bs => bs.map(b => b.innerText)")}
    out = {"screen": "world", "minimap": p.eval_on_selector_all("#minimap button", "bs => bs.slice(1).map(b => b.className)"), "bars": []}
    for k in range(len(NAMES)):
        enter(p, k)
        out["bars"].append(p.text_content("#cl-sub") if not p.locator("#modal.show").count() else "modal: " + p.inner_text("#m-body")[:80])
        if p.locator("#modal.show").count(): p.click("#m-close"); p.wait_for_selector("#modal.show", state="hidden")
        else: back(p)
    return out

def wait_sw(p, cache):
    """this version's worker controls the page and is activated, its cache is the only bridgeworks-campus-* one, and it holds the game"""
    ready = f"""async () => {{ const k = await caches.keys(); return !!(navigator.serviceWorker.controller
        && navigator.serviceWorker.controller.state === 'activated' && k.includes('{cache}')
        && k.filter(n => n.startsWith('bridgeworks-campus-')).join() === '{cache}'
        && (await (await caches.open('{cache}')).keys()).length >= 20); }}"""
    end = time.time() + 180
    while not p.evaluate(ready) and time.time() < end: p.wait_for_timeout(500)
    return p.evaluate(f"""async () => ({{ ready: await ({ready})(), keys: await caches.keys(),
        script: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL,
        files: (await (await caches.open('{cache}')).keys()).map(r => new URL(r.url).pathname.slice(1)) }})""")
def others(p):
    return p.evaluate(f"""async () => {{ const o = {json.dumps(OTHERS)}, out = {{}};
        for (const n in o) {{ out[n] = (await caches.has(n)) ? await Promise.all(o[n].map(async f => {{
            const r = await (await caches.open(n)).match(f); return r ? await r.text() : null; }})) : null; }}
        return out; }}""")
WANT_OTHERS = {n: [f"{n}:{f}" for f in fs] for n, fs in OTHERS.items()}

try:
    with sync_playwright() as pw:
        for dev in ("desktop", "pixel7"):
            for name in ["class10", "start-1", "class12"]:
                tag = f"[{dev} {name}]"
                fx = json.load(open(L.fixture_path(name), encoding="utf-8"))["save"]
                c, st, prof = browser(pw, dev, name[:5]); p = c.new_page()
                # ---- 1) the live version at this address
                SITE[0] = OLD
                L.load_save(p, URL, fx); start(p)
                w = wait_sw(p, OLD_CACHE)
                p.evaluate(f"""async () => {{ const o = {json.dumps(OTHERS)};
                    for (const n in o) for (const f of o[n]) await (await caches.open(n)).put(f, new Response(n + ':' + f)); }}""")
                before_view = view(p); before_raw = raw(p)          # the save after the classes were looked at
                check(w["ready"] and others(p) == WANT_OTHERS and json.loads(before_raw)["unlock"],
                      f"{tag} {BEFORE} ({OLD_CACHE}) controls the page and migrated the fixture; ecos-v8 and setu-shilpa-v13 added with 3 files each (caches: {sorted(w['keys'])})")
                # ---- 2) the new version at the same address
                SITE[0] = DOCS
                p.goto(URL)
                w = wait_sw(p, NEW_CACHE)
                check(w["ready"] and OLD_CACHE not in w["keys"] and w["script"].endswith("/sw.js"),
                      f"{tag} update: {NEW_CACHE} takes control, {OLD_CACHE} is deleted, the game is cached ({len(w['files'])} files)")
                got = others(p)
                check(sorted(w["keys"]) == sorted(list(OTHERS) + [NEW_CACHE]) and got == WANT_OTHERS,
                      f"{tag} ecos-v8 and setu-shilpa-v13 are kept with all their files when {NEW_CACHE} activates (caches now: {sorted(w['keys'])})")
                start(p); after_raw = raw(p)                        # before this version touches anything
                after_view = view(p)
                check(after_raw == before_raw, f"{tag} the save is byte-for-byte as {BEFORE} left it (progress, start, unlock, builds, badges)")
                check(after_view == before_view,
                      f"{tag} every class shows exactly what it showed before: " + (" | ".join(b.split(" · ")[0] for b in after_view["bars"]) if after_view["screen"] == "world" else "start screen, same class grid"))

                if name == "class10":
                    # ---- offline: the whole game opens from the cache, a cached class works
                    st["quiet"] = True; c.set_offline(True)
                    start(p); enter(p, 2); q = answer(p); back(p)
                    check(bool(q), f"{tag} offline reload: the game opens from {NEW_CACHE}, Class 10 works, a question is answered")
                    c.set_offline(False); st["quiet"] = False
                    # ---- a class in no cache: the offline message and Retry
                    p.evaluate(f"async () => (await caches.open('{NEW_CACHE}')).delete('data/q/13.json')")
                    c.new_cdp_session(p).send("Network.clearBrowserCache")
                    st["quiet"] = True; st["offline"].clear(); c.set_offline(True)
                    enter(p, NIT)
                    check(p.locator("#q-retry").is_visible() and MSG in p.inner_text("#card"), f"{tag} offline, NIT in no cache: \"{MSG}\" and Retry")
                    check(any("HTTP 503" in e and "data/q/13.json" in e for e in st["offline"]), f"{tag} the worker answered data/q/13.json with a 503")
                    p.evaluate("() => document.getElementById('q-retry').dataset.old = '1'"); p.click("#q-retry")
                    p.wait_for_selector("#q-retry:not([data-old])", state="visible", timeout=30000)
                    check(MSG in p.inner_text("#card"), f"{tag} Retry while offline shows the message again")
                    c.set_offline(False); p.click("#q-retry")
                    p.wait_for_selector("#card .opts button", state="visible", timeout=60000); st["quiet"] = False
                    check(bool(answer(p)), f"{tag} back online, Retry loads NIT and a question is answered")
                    back(p)
                    # ---- two tabs never lower progress
                    a, b = p, c.new_page(); start(b)
                    enter(a, 2); [answer(a) for _ in range(3)]; sa = json.loads(raw(a))
                    enter(b, 2); [answer(b) for _ in range(2)]; sb = json.loads(raw(b))
                    low = [k for k, v in sa["doneN"].items() if sb["doneN"].get(k, 0) < v] + \
                          [k for k, v in sa["unlock"]["open"].items() if sb["unlock"]["open"].get(k, 0) < v] + \
                          [k for k in sa["unlock"]["full"] if k not in sb["unlock"]["full"]]
                    check(not low and sb["doneN"]["10"] > sa["doneN"]["10"] and sb["score"] >= sa["score"],
                          f"{tag} two tabs: tab B's save keeps everything tab A saved (Class 10 right {sa['doneN']['10']} -> {sb['doneN']['10']}) {low or ''}")
                    back(a); back(b); b.close()
                    # ---- ?unlock saves nothing
                    keep = raw(p)
                    u = c.new_page(); start(u, URL + "?unlock"); enter(u, 0); answer(u); back(u); enter(u, 7); answer(u); back(u)
                    check(raw(u) == keep, f"{tag} ?unlock: answering in Class 8 and IIT saved nothing")
                    u.close()
                    # ---- the profile cannot change the class
                    p.click("#btn-profile"); p.wait_for_selector("#modal.show")
                    check(p.locator("#m-body select, #m-body input").count() == 0 and "Class 10" in p.inner_text("#pf-start"),
                          f"{tag} profile: the class is fixed text ({p.inner_text('#pf-start').splitlines()[0][:40]}), nothing to change it")
                    p.click("#m-close"); p.wait_for_selector("#modal.show", state="hidden")
                    check(json.loads(raw(p))["start"] == fx["start"], f"{tag} start class unchanged ({fx['start']})")
                check(not st["errs"], f"{tag} no errors or failed requests outside the offline steps {st['errs'][:3] or ''}")
                c.close(); shutil.rmtree(prof, ignore_errors=True)
finally:
    srv.shutdown(); shutil.rmtree(SRC, ignore_errors=True)
print(f"{fails} FAILED" if fails else "all release-3 service worker checks passed")
sys.exit(1 if fails else 0)
