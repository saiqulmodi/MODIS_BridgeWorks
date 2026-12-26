# MODIS_BridgeWorks - project notes

- Web game (BridgeWorks Campus): source in `web/`; GitHub Pages serves `docs/`. The game files in both are byte-identical: change both.
  (Only in `docs/`: `.nojekyll`, `PROMPTS_10_PHASES.md`. Only in `web/`: `tests/`.)
- Copied to the Stratos site as `games/saiqulmodi-bridge-genius`.
- Tests: `node tests/sw_cache.test.js`, `node tests/unlock_repair.test.js`, `node web/tests/truss.test.js`, `node web/tests/weekly.test.js`, `python tests/<name>.test.py` (system Python, has Playwright),
  `python tools/check_bank.py`. A new version of the web game needs a new cache name in `sw.js` and in the two `sw_*` tests.

## 25-Dec-2026 - Stratos fixes brought back here
Asked: "Copy today's BridgeWorks fixes from the Stratos copy into this original project, so a rebuild does not lose them."
- Phone layout (Stratos 4afc8ddf): the bridge drawing is clear on phones, Next is always in view.
- FAILSPAN button shows only when FAILSPAN is available (Stratos 04fcd98f).
- The Questions/Build tabs and the side-by-side computer view (part of Stratos 820e312a, 5 Dec) came too: the phone layout needs them.
- Cache name v23 (v24 since the later fixes below): Stratos uses v23 (since 26-Dec-2026), and the two versions differ.
- Still only on Stratos: Stratos Resume (Continue), big answer cards with new tap/wrong sounds, longer `game.json` text, `preview.mp4`.

- Asked later the same day ("yes 1 and 2"): `.gitignore` now blocks .env, creds, credentials, token, secret, .key and .pem files;
  pushed to GitHub `main` and `master` (GitHub Pages serves `master`, folder `docs/`).

## 25-Dec-2026 (late) - three repairs
Asked: "repair a half-missing unlock record (js/unlock.js) without losing progress, correct the cover that shows Class 1 to 5,
and stop the money text hiding behind the top buttons on phones. Retest old saves."
- `js/unlock.js` has `repair()`: a save whose unlock record lost a part (full, open, half or v) stopped the game from opening.
  Good parts are kept, gaps are filled from the right answers. A class with more right answers than the rule opens becomes fully open.
  Limit: if the "full" part is lost, a class below the start with no right answers cannot be known and stays locked.
  The file now differs from FAILSPAN's, which still has the same gap (not changed, not asked).
- Cover (`thumbnail.png`, web/ and docs/): Class 8, 9-10, 11-12, BE/NIT/IIT, Expert Engineer.
- Money text: complete from 320 px up, also after turning the phone. 1,000 crore and more shows without decimals.
- Cache name v24. Checked in Chromium and WebKit, 8 sizes, English and Bengali; all old-save tests pass.
- Copied to Stratos staging on 26-Dec-2026 (user: "copy the BridgeWorks repairs to Stratos staging"), commit 6da03fb8, cache v23 there. All old-save tests pass on that copy.
  To run `new_rule.test.py` on the Stratos copy, the test must drop the letter A-D that its answer cards put before each answer.

## Known problems (25-Dec-2026, not changed)
- `python -m pytest` (the old desktop Python game): 8 failed, 90 passed, 86 errors, the same before and after the web fixes.
  Main cause: the tests call `App(save=...)`, but `game/app.py` `App.__init__` takes no arguments.
- That pytest run also writes to the real `save.json` (one login, one answer). Run it in a copy of the project.
