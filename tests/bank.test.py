"""Checks tools/check_bank.py (the bank rules) and the cleaned BridgeWorks bank: python tests/bank.test.py

BridgeWorks copy of FAILSPAN tests/bank.test.py (FAILSPAN commit 46c8a77), adapted: the bank is docs/data (web/data is
a byte-identical mirror), and the "before the cleanup" bank is commit 379d9d3. Checks:
- the real bank passes, every class has at least 100 live questions;
- the bank before the cleanup (379d9d3, from git history) gives the numbers of the dry run: 14,997 live questions,
  5 groups over the limit, 1 group with identical numbers, 7 questions to remove;
- the cleanup only emptied rows: same row count per class, the 7 archived rows are null now and nothing else changed;
  data/levels.json n and subject counts match the live rows; the archive holds each row exactly as it was;
- the archive is archive/removed-duplicates.json at the repo root, outside the published docs/ and web/ (docs/ has
  .nojekyll, so GitHub Pages serves every file in it), byte-identical to the file of commit d423ff4;
- docs/data and web/data are byte-identical;
- small fixture banks break each rule (and pass once fixed); the incoming-file mode catches a near-duplicate and a repeat.
Everything temporary goes to a temp folder that is deleted at the end; the project is never written to.
"""
import contextlib, filecmp, io, json, os, shutil, subprocess, sys, tarfile, tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True                      # leave no compiled copy of these tools in tools/__pycache__
sys.path.insert(0, os.path.join(HERE, "tools"))
import check_bank as C  # noqa: E402

BEFORE = "379d9d3"                                  # the live commit before the cleanup
fails = 0
def check(cond, msg):
    global fails
    if not cond: fails += 1
    print(("ok  " if cond else "FAIL"), msg)

def run(*argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = C.main(list(argv))
    return code, out.getvalue()

DATA = os.path.join(HERE, "docs", "data")
load = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
TMP = tempfile.mkdtemp(prefix="bankcheck-")
try:
    # ---- the real bank
    code, out = run("--root", HERE)
    check(code == 0 and "ALL BANK RULES PASS" in out, "real bank: every bank rule passes (exit 0)")
    classes, real = C.load_bank(DATA)
    LV = load(DATA, "levels.json")["levels"]
    check([c for c, _ in classes] == [l["name"] for l in LV] and not C.check_sizes(classes, C.MIN_PER_CLASS),
          "rule 9, shipped data: every class in docs/data/levels.json has at least 100 live rows (" + ", ".join(f"{c} {n}" for c, n in classes) + ")")

    # ---- the bank before the cleanup, taken from git history
    pre = os.path.join(TMP, "pre")
    tar = subprocess.run(["git", "-C", HERE, "archive", BEFORE, "docs/data/q", "docs/data/levels.json"], capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(tar)) as t: t.extractall(pre, filter="data")
    _, qs = C.load_bank(os.path.join(pre, "docs", "data"))
    _, over, repeats, remove = C.check_similar(qs, 2)
    check(len(qs) == 14997, f"before the cleanup ({BEFORE}): 14,997 live questions (got {len(qs):,})")
    check(over == 5 and repeats == 1 and remove == 7, f"before the cleanup: 5 groups over the limit, 1 with identical numbers, 7 to remove (got {over}, {repeats}, {remove})")
    code, out = run("--root", HERE, "--data", os.path.join(pre, "docs", "data"))
    check(code == 1 and "FAIL  a) rule 7" in out and "Class 8 row 3207" in out, "before the cleanup: the checker fails rule 7 and names class and row")

    # ---- the cleanup only emptied the archived rows; counts and archive agree with the data
    ARCH = os.path.join(HERE, "archive", "removed-duplicates.json")
    arch = load(ARCH)
    gone = {(a["level"], a["row"]) for a in arch["questions"]}
    moved = subprocess.run(["git", "-C", HERE, "show", "d423ff4:docs/data/archive/removed-duplicates.json"], capture_output=True, check=True).stdout
    check(open(ARCH, "rb").read().replace(b"\r\n", b"\n") == moved, "archive/removed-duplicates.json is byte-identical to the archive of commit d423ff4")
    published = [os.path.relpath(os.path.join(d, f), HERE) for pub in ("docs", "web") for d, _, fs in os.walk(os.path.join(HERE, pub))
                 for f in fs if f == "removed-duplicates.json" or os.sep + "archive" + os.sep in os.sep + os.path.relpath(os.path.join(d, f), HERE)]
    check(not published and not os.path.exists(os.path.join(DATA, "archive")) and not os.path.exists(os.path.join(HERE, "web", "data", "archive")),
          "no archive under docs/ or web/ (docs/data/archive and web/data/archive are gone)" + (f" ({published})" if published else ""))
    check(arch["count"] == len(arch["questions"]) == 7 and arch["removed_on"] == "2026-11-29" and arch["eligible_after"] == "2027-05-29"
          and all(a["eligible_after"] == "2027-05-29" for a in arch["questions"]), "archive: 7 questions, removed_on 2026-11-29, eligible_after 2027-05-29")
    other, nulls, kept_ok = [], 0, True
    for l in LV:
        old, new = load(pre, "docs", "data", "q", f"{l['l']}.json"), load(DATA, "q", f"{l['l']}.json")
        if old["s"] != new["s"] or len(old["q"]) != len(new["q"]) or len(new["q"]) != l["rows"]:
            other.append(f"{l['name']}: subjects or row count changed")
        for i, (a, b) in enumerate(zip(old["q"], new["q"])):
            if (l["l"], i) in gone:
                nulls += b is None
            elif a != b:
                other.append(f"{l['name']} row {i}")
        counts = {s: sum(1 for r in new["q"] if r and new["s"][r[0]] == s) for s in l["subjects"]}
        if counts != l["subjects"] or l["n"] != sum(counts.values()):
            other.append(f"{l['name']}: levels.json counts do not match the live rows")
    for a in arch["questions"]:
        old = load(pre, "docs", "data", "q", f"{a['level']}.json")["q"][a["row"]]
        kept_ok &= a["original_row"] == old and all(load(DATA, "q", f"{k['level']}.json")["q"][k["row"]] for k in a["kept"])
    check(nulls == 7 and not other, f"cleanup: the 7 archived rows are null, row numbers unchanged, nothing else changed, counts match" + (f" ({other[:5]})" if other else ""))
    check(kept_ok, "archive: each original_row is the row exactly as it was in 379d9d3, and every kept question is still live")

    # ---- docs/data and web/data are byte-identical (web/ mirrors the published docs/)
    diffs = []
    def cmpdir(a, b):
        d = filecmp.dircmp(a, b)
        diffs.extend(d.left_only + d.right_only + d.funny_files)
        diffs.extend(f for f in d.common_files if not filecmp.cmp(os.path.join(a, f), os.path.join(b, f), shallow=False))
        for s in d.common_dirs: cmpdir(os.path.join(a, s), os.path.join(b, s))
    cmpdir(DATA, os.path.join(HERE, "web", "data"))
    check(not diffs, "docs/data and web/data are byte-identical (questions, levels, books, handbook, projects)" + (f" ({diffs[:5]})" if diffs else ""))

    # ---- small fixture banks: one rule broken at a time, then fixed
    WORDS = "alpha beta gamma delta omega sigma theta kappa lambda zeta".split()
    def name(k): return " ".join(WORDS[(k // 10 ** j) % 10] for j in range(5))        # unique wording (class included), no digits
    def bank(tag, classes, extra_rows=None, sw="const isArchive = u => u.includes('/data/archive/');"):
        root = os.path.join(TMP, tag); site = os.path.join(root, "docs"); os.makedirs(os.path.join(site, "data", "q"))
        levels = []
        for lv, n in classes:
            rows = [[0, f"What does the {name(lv * 1000 + k)} beam carry", ["a", "b", "c", "d"], 1, "", None, -1] for k in range(n)]
            rows += (extra_rows or {}).get(lv, [])
            json.dump({"s": ["bridge"], "q": rows}, open(os.path.join(site, "data", "q", f"{lv}.json"), "w", encoding="utf-8"))
            levels.append({"l": lv, "name": f"Class {lv}", "n": len(rows)})
        json.dump({"levels": levels}, open(os.path.join(site, "data", "levels.json"), "w", encoding="utf-8"))
        open(os.path.join(site, "sw.js"), "w", encoding="utf-8").write(sw)
        open(os.path.join(site, "index.html"), "w", encoding="utf-8").write("<script src='js/game.js'></script>")
        os.makedirs(os.path.join(site, "js")); open(os.path.join(site, "js", "game.js"), "w", encoding="utf-8").write("fetch('data/q/8.json')")
        return root
    Q = lambda text, a=0, o=None: [0, text, o if o is not None else ["w", "x", "y", "z"], a, "", None, -1]
    def case(label, root, rule):
        code, out = run("--root", root)
        return code, out, f"FAIL  {rule}" in out
    code, out = run("--root", bank("ok", [(8, 100), (9, 100)]))
    check(code == 0, "fixture: a clean bank passes")

    three = {8: [Q("A beam of 2 m carries 5 kN"), Q("A beam of 3 m carries 5 kN"), Q("A beam of 4 m carries 6 kN")]}
    code, out, hit = case("3 similar", bank("sim3", [(8, 100), (9, 100)], three), "a) rule 7")
    check(code == 1 and hit and "3 similar questions" in out and "Class 8 row 100" in out, "fixture: 3 similar questions fail rule 7 (group, class, row)")
    code, _, _ = case("2 similar", bank("sim2", [(8, 100), (9, 100)], {8: three[8][:2]}), "a) rule 7")
    check(code == 0, "fixture: ...2 similar questions with different numbers pass")
    cross = {8: [Q("A beam of 2 m carries 5 kN")], 9: [Q("A beam of 3 m carries 5 kN"), Q("A beam of 9 m carries 1 kN")]}
    code, out, hit = case("cross", bank("cross", [(8, 100), (9, 100)], cross), "a) rule 7")
    check(code == 1 and hit and "Class 8 row 100" in out and "Class 9 row 100" in out, "fixture: the limit counts across classes (whole bank)")

    same = {8: [Q("A beam of 2 m carries 5 kN")], 9: [Q("A beam of 2 m carries 5 kN?")]}
    code, out, hit = case("same numbers", bank("same", [(8, 100), (9, 100)], same), "a) rule 7")
    check(code == 1 and hit and "identical numbers ('2', '5')" in out, "fixture: two similar questions with identical numbers fail rule 7")
    code, _, _ = case("fixed", bank("same-fixed", [(8, 100), (9, 100)], {8: same[8], 9: [Q("A beam of 2 m carries 7 kN")]}), "a) rule 7")
    check(code == 0, "fixture: ...with other numbers it passes")

    code, out, hit = case("99", bank("n99", [(8, 100), (9, 99)]), "b) rule 9")
    check(code == 1 and hit and "Class 9: 99 live questions" in out, "fixture: a class with 99 live questions fails rule 9")
    code, _, _ = case("100", bank("n100", [(8, 100), (9, 100)]), "b) rule 9")
    check(code == 0, "fixture: ...with 100 it passes")
    nulls = bank("nulls", [(8, 100), (9, 100)], {9: [None, None]})
    p9 = os.path.join(nulls, "docs", "data", "q", "9.json")
    data = json.load(open(p9, encoding="utf-8")); data["q"][5] = None
    json.dump(data, open(p9, "w", encoding="utf-8"))
    code, out, hit = case("nulls", nulls, "b) rule 9")
    check(code == 1 and "Class 9: 99 live questions" in out, "fixture: empty rows are not counted as live questions")

    code, out, hit = case("bad index", bank("idx", [(8, 100), (9, 100)], {8: [Q("Which part takes compression", a=4)]}), "c)")
    check(code == 1 and hit and "Class 8 row 100: answer index 4" in out, "fixture: an answer index outside the 4 options fails")
    code, out, hit = case("3 options", bank("opt3", [(8, 100), (9, 100)], {8: [Q("Which part takes compression", o=["w", "x", "y"])]}), "c)")
    check(code == 1 and hit and "3 options" in out, "fixture: a question with 3 options fails")
    code, _, _ = case("good index", bank("idx-ok", [(8, 100), (9, 100)], {8: [Q("Which part takes compression", a=3)]}), "c)")
    check(code == 0, "fixture: ...answer index 3 of 4 passes")

    code, out, hit = case("archive in sw.js", bank("arch", [(8, 100), (9, 100)], sw="const CORE = ['./data/archive/removed-duplicates.json'];"), "d)")
    check(code == 1 and hit and os.path.join("docs", "sw.js") + " line 1: data/archive/removed-duplicates.json" in out, "fixture: an archive file in docs/sw.js fails")
    code, _, _ = case("guard only", bank("arch-ok", [(8, 100), (9, 100)]), "d)")
    check(code == 0, "fixture: ...the guard that keeps the archive out of the cache is allowed")
    # the archive at the repo root, and a published copy of it in four ways
    def with_archive(tag):
        root = bank(tag, [(8, 100), (9, 100)]); os.makedirs(os.path.join(root, "archive"))
        open(os.path.join(root, "archive", "removed-duplicates.json"), "w", encoding="utf-8").write('{"questions": []}\n')
        return root
    code, _, _ = case("root archive", with_archive("arch-root"), "d)")
    check(code == 0, "fixture: the archive at the repo root (archive/), outside docs/ and web/, passes")
    root = with_archive("arch-ref")
    open(os.path.join(root, "docs", "index.html"), "w", encoding="utf-8").write("<a href='archive/removed-duplicates.json'>x</a>")
    code, out, hit = case("archive path in index.html", root, "d)")
    check(code == 1 and hit and os.path.join("docs", "index.html") + " line 1: archive/removed-duplicates.json" in out, "fixture: the archive path in docs/index.html fails")
    for tag, rel, label in [("arch-docs", ("docs", "data", "archive", "removed-duplicates.json"), "a copy in docs/data/archive/"),
                            ("arch-web", ("web", "data", "archive", "removed-duplicates.json"), "a copy in web/data/archive/"),
                            ("arch-renamed", ("docs", "data", "extra.json"), "a renamed byte-identical copy in docs/data/")]:
        root = with_archive(tag); os.makedirs(os.path.join(root, *rel[:-1]), exist_ok=True)
        shutil.copyfile(os.path.join(root, "archive", "removed-duplicates.json"), os.path.join(root, *rel))
        code, out, hit = case(tag, root, "d)")
        check(code == 1 and hit and "/".join(rel) + " is published" in out, f"fixture: {label} fails rule d)")
    root = bank("arch-inside", [(8, 100), (9, 100)]); os.makedirs(os.path.join(root, "docs", "old"))
    open(os.path.join(root, "docs", "old", "removed.json"), "w", encoding="utf-8").write('{"questions": []}\n')
    code, out = run("--root", root, "--archive", os.path.join(root, "docs", "old"))
    check(code == 1 and "is inside the published folder docs/" in out, "fixture: an archive folder inside docs/ fails rule d)")
    code, out = run("--root", HERE)
    check("PASS  d)" in out, "real repo: no archive file referenced by docs/ or web/ code, and none published under docs/ or web/")

    # ---- incoming file of new questions (future hub import)
    root = bank("incoming", [(8, 100), (9, 100)], {8: [Q("A beam of 2 m carries 5 kN")]})
    os.makedirs(os.path.join(root, "archive"))
    json.dump({"eligible_after": "2027-05-29", "questions": [{"cls": "Class 9", "row": 7, "question": "A truss of 6 panels spans 30 m"}]},
              open(os.path.join(root, "archive", "removed.json"), "w", encoding="utf-8"))
    inc = os.path.join(TMP, "incoming.json")
    json.dump({"q": ["A beam of 8 m carries 1 kN", "How does a suspension cable hold the deck"]}, open(inc, "w", encoding="utf-8"))
    code, out = run("--root", root, "--incoming", inc)
    check(code == 0 and "1 near-duplicates" in out and "incoming #1 is similar to Class 8 row 100" in out, "incoming: a near-duplicate (other numbers) is reported")
    json.dump({"q": ["A beam of 2 m carries 5 kN.", "A truss of 6 panels spans 30 m", "A truss of 8 panels spans 40 m"]}, open(inc, "w", encoding="utf-8"))
    code, out = run("--root", root, "--incoming", inc)
    check(code == 1 and "incoming #1 repeats (identical numbers) Class 8 row 100" in out, "incoming: a repeat of a live question fails")
    check("incoming #2 repeats archived Class 9 row 7 (eligible after 2027-05-29)" in out, "incoming: a repeat of an archived question fails, with its eligible_after date")
    check("incoming #3 is similar to incoming #2" in out, "incoming: near-duplicates inside the incoming file are reported too")
finally:
    shutil.rmtree(TMP, ignore_errors=True)

print(f"{fails} FAILED" if fails else "all bank checks passed")
sys.exit(1 if fails else 0)
