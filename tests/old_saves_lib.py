"""Shared helpers for the release-2 old-save fixtures and the old-rule test.

The code under test is always the LIVE commit (ff75bfe), taken with `git archive` into a short folder and served
on a free local port, so the fixtures and the old-rule table stay tied to that commit even after the working tree
changes. Browser profiles live in short folders (C:\\t\\bw-...) because Chrome's cache fails past 260 characters.
Service workers are blocked (offline caching is not what is tested here).
"""
import functools, io, json, os, shutil, subprocess, tarfile, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

LIVE = "ff75bfe"
KEY = "bridgeworks-campus-v1"
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.dirname(os.path.abspath(__file__))
SHORT = "C:\\t" if os.name == "nt" else "/tmp/t"          # profile and source folders stay under 40 characters


def live_docs(tag):
    """Extract docs/ of the live commit into C:\\t\\bw-src-<tag>\\docs and return that folder."""
    root = os.path.join(SHORT, f"bw-src-{tag}")
    shutil.rmtree(root, ignore_errors=True); os.makedirs(root)
    tar = subprocess.run(["git", "-C", REPO, "archive", "--format=tar", LIVE, "docs"], check=True, capture_output=True).stdout
    with tarfile.open(fileobj=io.BytesIO(tar)) as t: t.extractall(root, filter="data")
    return root, os.path.join(root, "docs")


class _Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def serve(directory):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Quiet, directory=directory))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"


def levels(docs):
    return json.load(open(os.path.join(docs, "data", "levels.json"), encoding="utf-8"))["levels"]


def answer_key(docs):
    """question text + options -> index of the right option, for every live row of every class."""
    key = {}
    for l in levels(docs):
        for r in json.load(open(os.path.join(docs, "data", "q", f"{l['l']}.json"), encoding="utf-8"))["q"]:
            if r: key["\u0001".join([r[1]] + list(r[2]))] = r[3]
    return key


# Read-only window onto the old code: appended inside game.js's closure in the TEST BROWSER ONLY (a route), so the
# old functions themselves answer what each class gets. It changes nothing the game does; the file on disk and the
# file the server sends stay as they are.
HOOK = "window.__oldRule = { openShare, previewState, S: () => S, LV: () => LV };\n})();\n"


def _hook(route):
    body = route.fetch().text()
    head, sep, _ = body.rpartition("})();")
    assert sep, "game.js closing line not found"
    route.fulfill(body=head + HOOK, content_type="application/javascript")


def browser(pw, name, hook=False):
    prof = os.path.join(SHORT, name)
    assert len(prof) < 40, prof
    shutil.rmtree(prof, ignore_errors=True)
    c = pw.chromium.launch_persistent_context(prof, headless=True, channel="chromium", args=["--mute-audio"],
                                              service_workers="block", viewport={"width": 1280, "height": 800})
    errs = []
    def watch(p):
        p.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        p.on("console", lambda m: m.type == "error" and errs.append(f"console: {m.text}"))
        p.on("response", lambda r: r.status >= 400 and errs.append(f"HTTP {r.status} {r.url}"))
        p.on("requestfailed", lambda r: "ERR_ABORTED" not in (r.failure or "") and errs.append(f"failed {r.url} ({r.failure})"))
    c.on("page", watch)
    if hook: c.route("**/js/game.js", _hook)
    return c, errs, prof


def start(p, url):
    p.goto(url); p.wait_for_selector("button.skip", timeout=30000); p.click("button.skip")
    p.wait_for_selector("#screen-start.show, #screen-world.show", timeout=30000)


def pick(p, k):                                  # the start screen's class grid, as a player taps it
    p.locator("#classgrid button").nth(k).click(); p.wait_for_selector("#minimap button", state="visible", timeout=30000)


def enter(p, k):                                 # minimap: 0 = weekly, 1.. = the classes in order
    p.locator("#minimap button").nth(k + 1).click()
    p.wait_for_selector("#card .opts button", state="visible", timeout=60000)


def back(p):
    p.click("#btn-back"); p.wait_for_selector("#minimap button", state="visible")


# Plays n answers in the open class through the page's own buttons (right ones, or wrong ones), as fast as the
# page allows: read the card, click an option, click Next. Returns how many were played.
PLAY_JS = """([key, n, right]) => {
  let done = 0;
  for (; done < n; done++) {
    const q = document.querySelector('#card .q'), btns = [...document.querySelectorAll('#card .opts button')];
    if (!q || !btns.length) break;
    const opts = btns.map(b => b.innerText.replace(/^[A-D]\\.\\s*/, '').trim());
    const a = key[[q.innerText.trim()].concat(opts).join('\\u0001')];
    if (a === undefined) throw new Error('no answer for: ' + q.innerText);
    btns[right ? a : (a + 1) % btns.length].click();
    const next = document.getElementById('btn-next'); if (!next) break;
    next.click();
  }
  return done;
}"""


def play(p, key, n, right=True):
    got = p.evaluate(PLAY_JS, [key, n, right])
    assert got == n, f"played {got} of {n}"


def saved(p):
    v = p.evaluate(f"localStorage.getItem('{KEY}')"); return json.loads(v) if v else None


def load_save(p, url, save):
    """Put a save into localStorage on the game's origin, as a returning player's browser has it."""
    p.goto(url + "data/levels.json")
    p.evaluate("([k, v]) => localStorage.setItem(k, v)", [KEY, json.dumps(save)])


# What the OLD code opens for each class, asked from its own functions (needs hook=True):
#  openShare 1 = full, 0.5 = half open (every second question), 0 = locked; a locked class with previewState().left > 0
#  can still be tried as a timed preview ("preview only"), with left = 0 it is "locked" until the 5-hour window ends.
def rule_table(p):
    return p.evaluate("""() => { const o = window.__oldRule, out = {};
      for (const l of o.LV()) { const s = o.openShare(l.l), pv = o.previewState(l.l);
        out[l.name] = s >= 1 ? 'full' : s > 0 ? 'half' : pv.left > 0 ? 'preview only' : 'locked'; }
      return out; }""")


# The same, read from the live page as the player sees it:
#  minimap class: "locked" / "half" / "" (open) / "done" (bridge built);
#  tapping a locked building either starts its timed preview (class bar "🔒 ...") or shows the "come back" modal.
def observe(p, lv):
    mm = p.eval_on_selector_all("#minimap button", "bs => bs.slice(1).map(b => b.className)")
    out = {}
    for k, l in enumerate(lv):
        p.locator("#minimap button").nth(k + 1).click()
        p.wait_for_selector("#screen-class.show, #modal.show", timeout=60000)
        if p.locator("#modal.show").count():
            state = "locked"
            p.evaluate("document.getElementById('m-close').click()"); p.wait_for_selector("#modal.show", state="hidden")
            if not p.locator("#screen-world.show").count(): back(p)
        else:
            p.wait_for_selector("#card .opts button, #q-retry", state="visible", timeout=60000)
            name, sub = p.text_content("#cl-name"), p.text_content("#cl-sub")
            state = "preview only" if name.startswith("🔒") else "half" if sub.startswith("Half open") else "full"
            back(p)
        want = {"full": ("", "done"), "half": ("half",), "preview only": ("locked",), "locked": ("locked",)}[state]
        assert mm[k] in want, f"{l['name']}: minimap '{mm[k]}' does not match {state}"
        out[l["name"]] = state
    return out


def fixture_path(name):
    return os.path.join(HERE, f"old-save-{name}.json")
