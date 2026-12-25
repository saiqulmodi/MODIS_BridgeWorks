"""BridgeWorks release 2: the FAILSPAN unlock rule (js/unlock.js) and the migration of old saves.

    python tests/new_rule.test.py

Runs the WORKING TREE's docs/ in headless Chromium, on a desktop window and on a Pixel 7, with real clicks and
short profile folders (C:\\t\\bw-n-..., under 40 characters). Every page is watched for errors and failed requests;
the only requests allowed to fail are the ones a check breaks on purpose (the offline class, the missing unlock.js).

1. Files: js/unlock.js is FAILSPAN's plus repair() (25-Dec-2026), the same in docs/ and web/; docs/ and web/ are identical for the
   release files; sw.js only lists js/unlock.js and says v18; the old rule's names are gone from game.js.
2. Migration, per fixture (tests/old-save-*.json, made by running ff75bfe), against tests/old-rule-expected.json:
   every class the old rule opened (full or half) is open in the same way or more, half classes keep every second
   question (unlock.half), preview-only and locked classes get the 10-question demo, the table below is exact,
   nothing else in the save changes, and the minimap and class bar show the same. start = -1: Class 8 stays full,
   whatever start is picked later.
3. New players: Class 10 locks Class 8 and 9 for good (correct); Class 8 gives a 10-question demo in Class 9; right
   answers open 10 more; a pool of 10 never repeats back to back, also after leaving and re-entering.
4. Two tabs never lower saved progress, also when one tab missed the other's writes; the first starting class wins.
5. ?unlock opens everything and saves nothing; the profile shows the class as text and cannot change it.
6. The offline message and Retry for a class that cannot be loaded; unlock.js loads once; if it fails, a clear
   error and a reload button.
7. Every visible button is clickable (nothing covers it) on each screen and in each modal.
8. The English and Bengali texts as they appear on screen (written to C:\\t\\bw-texts.json for the report).
"""
import hashlib, json, os, re, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import old_saves_lib as L
from playwright.sync_api import sync_playwright

DOCS, WEB = os.path.join(L.REPO, "docs"), os.path.join(L.REPO, "web")
UNLOCK_SHA = "167524f237d612334ce80bfb35974eea2b162ce0830ff2a5fae32bce825c1789"   # FAILSPAN js/unlock.js (46c8a77) plus repair() (25-Dec-2026)
OLD = json.load(open(os.path.join(L.HERE, "old-rule-expected.json"), encoding="utf-8"))["fixtures"]
NAMES = ["Class 8", "Class 9", "Class 10", "Class 11", "Class 12", "BE", "NIT", "IIT", "Expert Engineer"]
# What the new rule gives each fixture right after the migration: "full", "half+10" (old half kept, plus the demo),
# or a number of open questions. Why each differs from the old table is in the report and in the checks below.
NEW = {
    "class10": dict(zip(NAMES, ["full", "full", "full", "full", 10, 10, 10, 10, 10])),     # Class 11: 648 right in Class 10 >= 100
    "start-1": dict(zip(NAMES, ["full", "full", "half+10", 10, 10, 10, 10, 10, 10])),     # no class picked yet: demo everywhere else
    "class12": dict(zip(NAMES, ["full", "full", "full", "full", "full", 30, 10, 10, 10])),  # BE: 20 right in Class 12 -> 30
}
EN = {   # the exact English texts (FAILSPAN wording) and the two reworded BridgeWorks lines
    "start_line": "Your class opens fully now; every class above it opens 10 questions at a time as you answer right.",
    "warn1": "Start at {a}? {a} opens fully. Each class above it opens 10 questions at a time as you answer right.",
    "warn2": "Warning: the classes below {a} ({b}) will be locked and can never be opened later.",
    "yes": "Yes, start at {a}", "again": "Choose again",
    "locked": "{a} is locked for good: you started at {b}, so the classes below it stay closed.",
    "demo": "{o} of {n} questions open. Every 10 right answers in {b} open 10 more here; {f} open all of it (now {c} right).",
    "label": "{o} of {n} open", "more": "{a}: {n} more questions open!",
    "help_class": "Answer questions here: every 10 right open 10 more questions of the next class, {f} open it fully. Now {c} right.",
    "help_profile": "Every class above yours shows 10 questions. Every 10 right answers in the class before it open 10 more; 100 right open it fully.",
    "profile_line": "- your class opens fully; classes above it open 10 questions at a time.",
}
BN = {
    "start_line": "তোমার শ্রেণি এখনই পুরো খোলা; ঠিক উত্তর দিলে উপরের প্রতিটি শ্রেণিতে একবারে 10টি করে প্রশ্ন খোলে।",
    "warn1": "{a} থেকে শুরু করবে? {a} পুরো খুলে যাবে। এর উপরের প্রতিটি শ্রেণিতে ঠিক উত্তর দিলে একবারে 10টি করে প্রশ্ন খুলবে।",
    "warn2": "সতর্কতা: {a}-এর নিচের শ্রেণিগুলো ({b}) বন্ধ হয়ে যাবে এবং পরে আর কখনও খোলা যাবে না।",
    "yes": "হ্যাঁ, {a} থেকে শুরু করো", "again": "আবার বেছে নাও",
    "locked": "{a} চিরতরে বন্ধ: তুমি {b} থেকে শুরু করেছ, তাই এর নিচের শ্রেণিগুলো বন্ধই থাকবে।",
    "demo": "{n}টি প্রশ্নের মধ্যে {o}টি খোলা। {b}-এ প্রতি 10টি ঠিক উত্তরে এখানে আরও 10টি খোলে; {f}টিতে পুরোটা খুলে যায় (এখন {c}টি ঠিক)।",
    "label": "{n}টির মধ্যে {o}টি খোলা", "more": "{a}: আরও {n}টি প্রশ্ন খুলল!",
    "help_class": "এখানে প্রশ্নের উত্তর দাও: প্রতি 10টি ঠিক উত্তরে পরের শ্রেণির আরও 10টি প্রশ্ন খোলে, {f}টিতে পুরোটা খোলে। এখন {c}টি ঠিক।",
    "help_profile": "তোমার শ্রেণির উপরের প্রতিটি শ্রেণিতে 10টি প্রশ্ন খোলা থাকে। তার আগের শ্রেণিতে প্রতি 10টি ঠিক উত্তরে আরও 10টি খোলে; 100টি ঠিক হলে পুরোটা খুলে যায়।",
    "profile_line": "- তোমার শ্রেণি পুরো খোলা; উপরের শ্রেণিগুলো একবারে 10টি করে প্রশ্ন খোলে।",
}
fill = lambda s, **v: re.sub(r"\{(\w)\}", lambda m: str(v[m.group(1)]), s)

fails = 0
def check(cond, msg):
    global fails
    if not cond: fails += 1
    print(("ok  " if cond else "FAIL"), msg, flush=True)


# ---------------- 1. files ----------------
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
for root in (DOCS, WEB):
    check(sha(os.path.join(root, "js", "unlock.js")) == UNLOCK_SHA, f"{os.path.basename(root)}/js/unlock.js is the checked version (FAILSPAN's rules plus repair)")
for f in ["index.html", "sw.js", "js/game.js", "js/i18n.js", "js/unlock.js", "js/truss.js", "js/intro.js", "data/levels.json"]:
    check(open(os.path.join(DOCS, f), "rb").read() == open(os.path.join(WEB, f), "rb").read(), f"docs/{f} and web/{f} are identical")
sw = subprocess.run(["git", "-C", L.REPO, "show", "b21990b:docs/sw.js"], check=True, capture_output=True).stdout.decode("utf-8")   # release 2's sw.js (release 3 is checked by tests/sw_cache.test.js)
old_sw = subprocess.run(["git", "-C", L.REPO, "show", "178332e:docs/sw.js"], check=True, capture_output=True).stdout.decode("utf-8")
check(old_sw.replace("bridgeworks-campus-v17", "bridgeworks-campus-v18").replace('"js/intro.js", "js/game.js"', '"js/intro.js", "js/unlock.js", "js/game.js"') == sw,
      "sw.js: only js/unlock.js added to the core files and the cache name v17 -> v18")
game = open(os.path.join(DOCS, "js", "game.js"), encoding="utf-8").read()
for name in ["openShare(", "HALF_AT", "PREVIEW_QS", "PREVIEW_HOURS", "previewState", "usePreview", "Come back in", "pf-start\").onchange"]:
    check(name not in game.replace("(commit ff75bfe: openShare, HALF_AT)", ""), f"game.js: the old rule's {name} is gone")

# ---------------- browser helpers ----------------
HOOK = "window.__newRule = { openOf, isFull, S: () => S, LV: () => LV, U: () => U, t, lname, show, setBase: v => { base = v; } };\n})();\n"
def _hook(route):
    body = route.fetch().text(); head, sep, _ = body.rpartition("})();"); assert sep
    route.fulfill(body=head + HOOK, content_type="application/javascript")

def browser(pw, name, dev, hook=True, allow=()):
    prof = os.path.join(L.SHORT, f"bw-n-{dev[0]}-{name}")
    assert len(prof) < 40, prof
    shutil.rmtree(prof, ignore_errors=True)
    opts = dict(pw.devices["Pixel 7"]) if dev == "pixel7" else {"viewport": {"width": 1280, "height": 800}}
    opts.pop("default_browser_type", None)
    c = pw.chromium.launch_persistent_context(prof, headless=True, channel="chromium", args=["--mute-audio"], service_workers="block", **opts)
    errs = []
    ok = lambda url: any(a in url for a in allow)
    def watch(p):
        p.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        p.on("console", lambda m: m.type == "error" and not (allow and ("net::" in m.text or any(a in m.text for a in allow))) and errs.append(f"console: {m.text}"))
        p.on("response", lambda r: r.status >= 400 and not ok(r.url) and errs.append(f"HTTP {r.status} {r.url}"))
        p.on("requestfailed", lambda r: "ERR_ABORTED" not in (r.failure or "") and not ok(r.url) and errs.append(f"failed {r.url} ({r.failure})"))
    c.on("page", watch)
    if hook: c.route("**/js/game.js", _hook)
    c.add_init_script("window.__toasts = []; document.addEventListener('DOMContentLoaded', () => { const el = document.getElementById('toast'); if (!el) return;"
                      " new MutationObserver(() => window.__toasts.push(el.textContent)).observe(el, { childList: true, subtree: true }); });")
    return c, errs, prof

def done(c, errs, prof, label):
    c.close(); shutil.rmtree(prof, ignore_errors=True)
    check(not errs, f"{label}: no errors or failed requests {errs or ''}")

def states(p):
    return p.evaluate("() => { const o = window.__newRule; return o.LV().map(l => Object.assign({ name: l.name, l: l.l, n: l.n }, o.openOf(l.l))); }")
def short(st):
    return "full" if st["full"] else (f"half+{st['count']}" if st["half"] else st["count"] if st["count"] else "locked")
def open_rows(p, level):   # the row numbers the class's pool gives, from the real question file and js/unlock.js
    return p.evaluate("""async lv => { const o = window.__newRule, d = await (await fetch(`data/q/${lv}.json`)).json();
      const all = d.q.map((r, i) => r && { i }).filter(Boolean); return o.U().pool(all, o.openOf(lv)).map(q => q.i); }""", level)
def live_rows(level):
    return [i for i, r in enumerate(json.load(open(os.path.join(DOCS, "data", "q", f"{level}.json"), encoding="utf-8"))["q"]) if r]

def pick(p, k, confirm=True):            # the start screen's class grid and the warning, as a player taps them
    p.locator("#classgrid button").nth(k).click(); p.wait_for_selector("#modal.show")
    p.locator("#m-foot button").nth(0 if confirm else 1).click()
    if confirm: p.wait_for_selector("#minimap button", state="visible", timeout=30000)
def enter(p, k):
    p.locator("#minimap button").nth(k + 1).click()
    p.wait_for_selector("#card .opts button, #q-retry, #modal.show", state="visible", timeout=60000)
def back(p):
    p.locator("#btn-back").click(); p.wait_for_selector("#minimap button", state="visible")
def close_modal(p):
    p.locator("#m-close").click(); p.wait_for_selector("#modal.show", state="hidden")

KEY = L.answer_key(DOCS)
for _l in json.load(open(os.path.join(DOCS, "data", "levels.json"), encoding="utf-8"))["levels"]:   # questions shown in Bengali too
    for _r in json.load(open(os.path.join(DOCS, "data", "q", f"{_l['l']}.json"), encoding="utf-8"))["q"]:
        if _r and len(_r) > 5 and _r[5]: KEY["".join([_r[5][0]] + list(_r[5][1]))] = _r[3]
def answer(p, right=True):              # one question with real clicks; returns its text
    q = p.inner_text("#card .qrow .q").strip(); btns = p.locator("#card .opts button"); n = btns.count()
    opts = [re.sub(r"^[A-D]\.\s*", "", btns.nth(i).inner_text().strip()) for i in range(n)]
    a = KEY["\u0001".join([q] + opts)]
    btns.nth(a if right else (a + 1) % n).click()
    p.locator("#btn-next").wait_for(state="visible")
    p.locator("#btn-next").click()
    return q, None
def toasts(p, want, ms=20000):           # waits until a toast containing `want` has been shown; returns all shown
    try: p.wait_for_function("w => window.__toasts.some(t => t.includes(w))", arg=want, timeout=ms)
    except Exception: pass
    return p.evaluate("window.__toasts")

def clickable(p, scope, label):
    """every visible button in scope is the element a tap at its centre reaches (nothing covers it)"""
    bad, n = [], 0
    for b in p.locator(f"{scope} button").all():
        if not b.is_visible(): continue
        b.scroll_into_view_if_needed(); n += 1
        hit = b.evaluate("b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && (e === b || b.contains(e)); }")
        if not hit: bad.append(b)
    if bad:                               # the intro's fading canvas covers the page for about a second after Skip
        p.wait_for_timeout(1500)
        bad = [b for b in bad if not b.evaluate("b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && (e === b || b.contains(e)); }")]
    bad = [b.inner_text()[:30] or b.get_attribute("id") for b in bad]
    check(n > 0 and not bad, f"{label}: {n} buttons, all clickable {bad or ''}")


TEXTS = {}
def run(pw, dev):
    lv = json.load(open(os.path.join(DOCS, "data", "levels.json"), encoding="utf-8"))["levels"]
    srv, URL = L.serve(DOCS)
    try:
        # ---------------- 2. migration of the three fixtures ----------------
        for name in ["class10", "start-1", "class12"]:
            fx = json.load(open(L.fixture_path(name), encoding="utf-8"))["save"]
            c, errs, prof = browser(pw, name[:5], dev); p = c.new_page()
            L.load_save(p, URL, fx); L.start(p, URL)
            got = {s["name"]: short(s) for s in states(p)}
            check(got == NEW[name], f"[{dev} {name}] new rule after migration: " + ", ".join(f"{k} {v}" for k, v in got.items()))
            after = L.saved(p)
            check(set(after) - set(fx) == {"unlock"} and all(after[k] == fx[k] for k in fx),
                  f"[{dev} {name}] only 'unlock' was added; scores, answers, builds, badges, treasury, weekly, preview unchanged")
            u = after["unlock"]
            # the old table: every snapshot of it (the timed preview window and after it)
            for snap, want in OLD[name].items():
                for k, l in enumerate(lv):
                    old, rows, live = want["classes"][l["name"]], open_rows(p, l["l"]), live_rows(l["l"])
                    if old == "full":
                        check(sorted(rows) == live and str(l["l"]) in u["full"], f"[{dev} {name} {snap}] {l['name']}: old full -> still full")
                    elif old == "half":
                        check(set(i for i in live if i % 2 == 0) <= set(rows) and str(l["l"]) in u["half"],
                              f"[{dev} {name} {snap}] {l['name']}: old half -> every second question still open, kept in unlock.half ({len(rows)} open)")
                    else:   # preview only (5 timed tries every 5 hours) or locked (tries used up): now a 10-question demo, open for good
                        check(len(rows) >= 10 and rows[:10] == live[:10], f"[{dev} {name} {snap}] {l['name']}: old {old} -> {len(rows)} open for good (10-question demo or more)")
            screen = "world" if p.locator("#screen-world.show").count() else "start"
            check(screen == OLD[name][next(iter(OLD[name]))]["screen"], f"[{dev} {name}] screen after the intro: {screen}")
            if screen == "world":
                mm = p.eval_on_selector_all("#minimap button", "bs => bs.slice(1).map(b => b.className)")
                want = ["" if v == "full" else "half" for v in NEW[name].values()]
                check(mm == want, f"[{dev} {name}] minimap: {mm}")
                for k in range(len(lv)):
                    enter(p, k); sub = p.text_content("#cl-sub")
                    v = NEW[name][lv[k]["name"]]
                    exp = "Project" if v == "full" else "Half open ·" if str(v).startswith("half") else f"{v} of {lv[k]['n']} open ·"
                    check(sub.startswith(exp), f"[{dev} {name}] {lv[k]['name']} class bar: {sub[:40]}")
                    back(p)
            done(c, errs, prof, f"[{dev} {name}]")

        # start = -1 with progress: whatever start is picked, Class 8 (and the old full/half classes) stay open
        fx = json.load(open(L.fixture_path("start-1"), encoding="utf-8"))["save"]
        for k in range(len(lv)):
            c, errs, prof = browser(pw, f"s1p{k}", dev); p = c.new_page()
            L.load_save(p, URL, fx); L.start(p, URL); pick(p, k)
            st = {s["name"]: s for s in states(p)}; after = L.saved(p)
            check(st["Class 8"]["full"] and st["Class 9"]["full"] and not st["Class 10"]["locked"] and (st["Class 10"]["full"] or st["Class 10"]["half"])
                  and st[lv[k]["name"]]["full"] and after["start"] == k
                  and all(after[f] == fx[f] for f in fx if f not in ("start",)),
                  f"[{dev} start-1 picks {lv[k]['name']}] Class 8 and 9 full, Class 10 half or full, nothing lowered: " + ", ".join(f"{n} {short(s)}" for n, s in st.items()))
            done(c, errs, prof, f"[{dev} start-1 picks {lv[k]['name']}]")

        # ---------------- 3. new players ----------------
        c, errs, prof = browser(pw, "new10", dev); p = c.new_page()
        reqs = []; p.on("request", lambda r: r.url.endswith("js/unlock.js") and reqs.append(r.url))
        L.start(p, URL)
        check(len(reqs) == 1 and p.evaluate("document.querySelectorAll('script[src=\"js/unlock.js\"]').length") == 1, f"[{dev}] js/unlock.js is loaded once")
        clickable(p, "#screen-start", f"[{dev}] start screen")
        p.locator("#classgrid button").nth(2).click(); p.wait_for_selector("#modal.show")
        clickable(p, "#modal", f"[{dev}] start warning")
        body = p.inner_text("#m-body")
        check(fill(EN["warn1"], a="Class 10") in body and fill(EN["warn2"], a="Class 10", b="Class 8, Class 9") in body, f"[{dev}] Class 10: the start warning names Class 8 and 9")
        p.locator("#m-foot button").nth(0).click(); p.wait_for_selector("#minimap button", state="visible")
        st = {s["name"]: short(s) for s in states(p)}
        check(st["Class 8"] == "locked" and st["Class 9"] == "locked" and st["Class 10"] == "full" and st["Class 11"] == 10,
              f"[{dev}] new player picks Class 10: Class 8 and 9 locked for good (correct, not a regression): {st}")
        clickable(p, "#hud, #minimap", f"[{dev}] world")
        enter(p, 0)
        check(fill(EN["locked"], a="Class 8", b="Class 10") in p.inner_text("#m-body"), f"[{dev}] tapping Class 8 shows the locked-for-good message")
        clickable(p, "#modal", f"[{dev}] locked modal")
        p.locator("#m-foot button").nth(0).click(); p.wait_for_selector("#card .opts button", state="visible")
        check(p.text_content("#cl-name") == "Class 10", f"[{dev}] 'Go to Class 10' enters Class 10")
        clickable(p, "#screen-class", f"[{dev}] class screen")
        for _ in range(3): answer(p)
        back(p)
        u = L.saved(p)["unlock"]
        check("8" not in u["full"] and "9" not in u["full"] and "8" not in u["open"] and "9" not in u["open"], f"[{dev}] Class 8 and 9 stay locked after answering: {u}")
        p.locator("#btn-profile").click(); p.wait_for_selector("#modal.show")
        check(p.locator("#m-body select, #m-body input").count() == 0 and "Class 10" in p.inner_text("#pf-start"),
              f"[{dev}] profile: the class is fixed text ({p.inner_text('#pf-start')[:60]}), nothing to change it")
        clickable(p, "#modal", f"[{dev}] profile")
        close_modal(p)
        done(c, errs, prof, f"[{dev} new player Class 10]")

        c, errs, prof = browser(pw, "new8", dev); p = c.new_page()
        L.start(p, URL); pick(p, 0)
        st = {s["name"]: short(s) for s in states(p)}
        check(st["Class 8"] == "full" and all(v == 10 for k, v in st.items() if k != "Class 8"), f"[{dev}] new player picks Class 8: a 10-question demo everywhere above: {st}")
        enter(p, 1)
        check(p.text_content("#cl-sub").startswith("10 of 1081 open"), f"[{dev}] Class 9 class bar: {p.text_content('#cl-sub')[:30]}")
        check(p.inner_text("#buildinfo .msg") == fill(EN["demo"], o=10, n="1,081", b="Class 8", f=100, c=0), f"[{dev}] Class 9 demo line")
        live9 = live_rows(9); qs9 = {r[1] for i, r in enumerate(json.load(open(os.path.join(DOCS, "data", "q", "9.json"), encoding="utf-8"))["q"]) if r and i in live9[:10]}
        card = lambda: p.inner_text("#card .qrow .q").strip()
        seen = [card()]                          # every question as it is shown
        for rnd in range(5):                     # 35 answers in a pool of 10, leaving and coming back every 7
            for _ in range(7): answer(p, right=rnd % 2 == 0); seen.append(card())
            back(p); enter(p, 1); seen.append(card())
        rep = [k for k in range(1, len(seen)) if seen[k] == seen[k - 1]]
        check(not rep and set(seen) <= qs9 and len(set(seen)) == 10, f"[{dev}] Class 9 pool of 10: {len(seen)} shown (5 times left and re-entered), 10 different, no back-to-back repeat {rep or ''}")
        back(p); enter(p, 0)
        for _ in range(10): answer(p)
        check(any(fill(EN["more"], a="Class 9", n=10) in t for t in toasts(p, fill(EN["more"], a="Class 9", n=10))), f"[{dev}] 10 right in Class 8: '{fill(EN['more'], a='Class 9', n=10)}'")
        check({s["name"]: short(s) for s in states(p)}["Class 9"] == 20, f"[{dev}] Class 9 now has 20 open")
        back(p)
        done(c, errs, prof, f"[{dev} new player Class 8]")

        # ---------------- 4. two tabs ----------------
        c, errs, prof = browser(pw, "tabs", dev); a = c.new_page(); b = c.new_page()
        L.start(a, URL); L.start(b, URL)
        pick(a, 0)
        b.wait_for_selector("#minimap button", state="visible", timeout=10000)   # B took A's pick from the storage event
        stale = b.evaluate("() => JSON.parse(JSON.stringify(window.__newRule.S()))")
        enter(a, 0)
        for _ in range(12): answer(a)
        s1 = L.saved(a)
        check(s1["doneN"]["8"] == 12 and s1["unlock"]["open"]["9"] == 20, f"[{dev} two tabs] tab A: 12 right in Class 8, Class 9 has 20 open")
        # tab B missed all of that (a phone tab asleep): its copy and its 'last read' are from before A answered
        b.evaluate("st => { const o = window.__newRule, S = o.S(); for (const k in S) delete S[k]; Object.assign(S, JSON.parse(JSON.stringify(st))); o.setBase(JSON.parse(JSON.stringify(st))); }", stale)
        b.bring_to_front(); enter(b, 0)
        for _ in range(5): answer(b)
        s2 = L.saved(b)
        bits = lambda s: sum(bin(x).count("1") for x in __import__("base64").b64decode(s))
        check(s2["doneN"]["8"] >= 12 and s2["doneN"]["8"] == bits(s2["done"]["8"]) and s2["doneN"]["8"] >= s1["doneN"]["8"],
              f"[{dev} two tabs] after the stale tab B saved: right answers {s1['doneN']['8']} -> {s2['doneN']['8']} (never lower)")
        check(s2["unlock"]["open"]["9"] >= s1["unlock"]["open"]["9"] and s2["score"] >= s1["score"] and s2["treasury"] >= s1["treasury"] - 0
              and s2["answered"] >= s1["answered"] and set(s1["badges"]) <= set(s2["badges"]),
              f"[{dev} two tabs] open count {s1['unlock']['open']['9']} -> {s2['unlock']['open']['9']}, score {s1['score']} -> {s2['score']}, badges kept")
        # the first starting class wins: a stale tab that picks another class takes the stored pick
        b.evaluate("() => { const S = window.__newRule.S(); S.start = -1; }")
        back(b); b.evaluate("() => window.__newRule.show('start')")
        pick(b, 3)
        s3 = L.saved(b)
        check(s3["start"] == 0 and s3["doneN"]["8"] >= s2["doneN"]["8"] and "8" in s3["unlock"]["full"],
              f"[{dev} two tabs] a later pick in the other tab does not change the starting class (start {s3['start']}), Class 8 stays full")
        done(c, errs, prof, f"[{dev} two tabs]")

        # ---------------- 5. ?unlock saves nothing ----------------
        c, errs, prof = browser(pw, "unl", dev); p = c.new_page()
        L.start(p, URL + "?unlock"); pick(p, 2)
        st = states(p)
        check(all(s["full"] for s in st), f"[{dev}] ?unlock: every class fully open")
        enter(p, 0); answer(p); back(p); enter(p, 8); answer(p); back(p)
        check(p.evaluate(f"localStorage.getItem('{L.KEY}')") is None, f"[{dev}] ?unlock, new player: nothing saved")
        fx = json.load(open(L.fixture_path("class10"), encoding="utf-8"))["save"]
        L.load_save(p, URL, fx); raw = p.evaluate(f"localStorage.getItem('{L.KEY}')")
        L.start(p, URL + "?unlock"); enter(p, 4); answer(p); back(p)
        check(p.evaluate(f"localStorage.getItem('{L.KEY}')") == raw, f"[{dev}] ?unlock, returning player: the save is byte-for-byte as before")
        done(c, errs, prof, f"[{dev} ?unlock]")

        # ---------------- 6. offline class, unlock.js failure ----------------
        c, errs, prof = browser(pw, "off", dev, allow=("data/q/13.json",)); p = c.new_page()
        L.start(p, URL); pick(p, 0)
        c.route("**/data/q/13.json", lambda r: r.abort("internetdisconnected"))
        enter(p, 6)
        check(p.locator("#q-retry").is_visible() and "This class needs an internet connection the first time you open it." in p.inner_text("#card"),
              f"[{dev}] NIT unreachable: the offline message and Retry")
        clickable(p, "#screen-class", f"[{dev}] offline class screen")
        c.unroute("**/data/q/13.json"); p.locator("#q-retry").click()
        p.wait_for_selector("#card .opts button", state="visible", timeout=30000)
        check(p.locator("#card .opts button").count() == 4, f"[{dev}] Retry back online loads NIT's questions")
        done(c, errs, prof, f"[{dev} offline class]")

        c, errs, prof = browser(pw, "nojs", dev, allow=("js/unlock.js",)); p = c.new_page()
        c.route("**/js/unlock.js", lambda r: r.abort("internetdisconnected"))
        p.goto(URL); p.wait_for_selector("#loading button", timeout=30000)
        check("Could not load the game" in p.inner_text("#loading") and p.locator("#loading button").is_visible(), f"[{dev}] unlock.js missing: a clear error and a reload button")
        clickable(p, "#loading", f"[{dev}] load error")
        done(c, errs, prof, f"[{dev} unlock.js missing]")

        # ---------------- 7/8. texts on screen, English and Bengali; a passed bridge; top-bar buttons ----------------
        for lang in ("en", "bn"):
            T = EN if lang == "en" else BN
            got = TEXTS.setdefault(f"{dev}-{lang}", {})
            c, errs, prof = browser(pw, f"tx{lang}10", dev); p = c.new_page()
            L.start(p, URL)
            if lang == "bn": p.locator("#btn-lang2").click()
            ln = lambda n: p.evaluate("n => window.__newRule.lname(window.__newRule.LV().find(l => l.name === n))", n)
            got["start_line"] = p.inner_text("#screen-start [data-t^='Your class opens']")
            p.locator("#classgrid button").nth(2).click(); p.wait_for_selector("#modal.show")
            got["warn1"], got["warn2"] = [x.strip().lstrip("⚠ ").strip() for x in p.locator("#m-body p").all_inner_texts()]
            got["yes"], got["again"] = [x.strip() for x in p.locator("#m-foot button").all_inner_texts()]
            p.locator("#m-foot button").nth(0).click(); p.wait_for_selector("#minimap button", state="visible")
            enter(p, 0); got["locked"] = p.inner_text("#locked-msg").strip(); close_modal(p)
            enter(p, 3); got["label"] = p.text_content("#cl-sub").split(" · ")[0]; got["demo"] = p.inner_text("#buildinfo .msg")
            back(p)
            p.locator("#btn-profile").click(); p.wait_for_selector("#modal.show")
            got["profile_class"] = p.inner_text("#pf-start").strip()
            got["help_profile"] = p.locator("#m-body p small").last.inner_text().strip(); close_modal(p)
            a10, a8, a9, a11 = ln("Class 10"), ln("Class 8"), ln("Class 9"), ln("Class 11")
            want = {"start_line": T["start_line"], "warn1": fill(T["warn1"], a=a10), "warn2": fill(T["warn2"], a=a10, b=f"{a8}, {a9}"),
                    "yes": fill(T["yes"], a=a10), "again": T["again"], "locked": fill(T["locked"], a=a8, b=a10),
                    "label": fill(T["label"], o=10, n=3336), "demo": fill(T["demo"], o=10, n="3,336", b=a10, f=100, c=0),
                    "profile_class": p.evaluate("() => window.__newRule.t('My class:')") + f" {a10} " + T["profile_line"], "help_profile": T["help_profile"]}
            for k, v in want.items(): check(got[k] == v, f"[{dev} {lang}] on screen, {k}: {got[k]}")
            if lang == "en":
                for b_ in ("#btn-mute", "#btn-mute", "#btn-lang", "#btn-lang"): p.locator(b_).click()
                for b_ in ("#btn-bankall", "#btn-handbook"):
                    p.locator(b_).click(); p.wait_for_selector("#modal.show"); p.wait_for_timeout(300); clickable(p, "#modal", f"[{dev}] {b_} modal"); close_modal(p)
            done(c, errs, prof, f"[{dev} {lang} texts, Class 10]")

            c, errs, prof = browser(pw, f"tx{lang}8", dev); p = c.new_page()
            L.start(p, URL)
            if lang == "bn": p.locator("#btn-lang2").click()
            pick(p, 0); enter(p, 0)
            for _ in range(10): answer(p)
            a9 = p.evaluate("() => window.__newRule.lname(window.__newRule.LV()[1])")
            got["more"] = next((t.strip().lstrip("🔓").strip() for t in toasts(p, a9) if t.strip().startswith("🔓")), "")
            if p.locator("#tab-build").is_visible(): p.wait_for_timeout(1700); p.locator("#tab-build").click()   # phones: the tools are on the Build tab (after the 1 s flash)
            for _ in range(6):
                p.locator("#toolbar button", has_text="▶").click(); p.wait_for_timeout(100)
            p.locator("#toolbar button.go").click(); p.wait_for_selector("#modal.show", timeout=30000)
            got["help_class"] = p.locator("#m-body p").last.inner_text().strip().lstrip("📚").strip()
            clickable(p, "#modal", f"[{dev} {lang}] bridge passed")
            close_modal(p)
            for k, v in {"more": fill(T["more"], a=a9, n=10), "help_class": fill(T["help_class"], f=100, c=10)}.items():
                check(got[k] == v, f"[{dev} {lang}] on screen, {k}: {got[k]}")
            done(c, errs, prof, f"[{dev} {lang} texts, Class 8]")
    finally:
        srv.shutdown()


with sync_playwright() as pw:
    for dev in ("desktop", "pixel7"):
        run(pw, dev)
json.dump(TEXTS, open(os.path.join(L.SHORT, "bw-texts.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"{fails} FAILED" if fails else "all release-2 checks passed")
sys.exit(1 if fails else 0)
