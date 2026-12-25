# MODIS_BridgeWorks - project notes

- Web game (BridgeWorks Campus): source in `web/`; GitHub Pages serves `docs/`. The game files in both are byte-identical: change both.
  (Only in `docs/`: `.nojekyll`, `PROMPTS_10_PHASES.md`. Only in `web/`: `tests/`.)
- Copied to the Stratos site as `games/saiqulmodi-bridge-genius`.
- Tests: `node tests/sw_cache.test.js`, `node web/tests/truss.test.js`, `node web/tests/weekly.test.js`, `python tests/<name>.test.py` (system Python, has Playwright),
  `python tools/check_bank.py`. A new version of the web game needs a new cache name in `sw.js` and in the two `sw_*` tests.

## 25-Dec-2026 - Stratos fixes brought back here
Asked: "Copy today's BridgeWorks fixes from the Stratos copy into this original project, so a rebuild does not lose them."
- Phone layout (Stratos 4afc8ddf): the bridge drawing is clear on phones, Next is always in view.
- FAILSPAN button shows only when FAILSPAN is available (Stratos 04fcd98f).
- The Questions/Build tabs and the side-by-side computer view (part of Stratos 820e312a, 5 Dec) came too: the phone layout needs them.
- Cache name v23: Stratos uses v22, and the two versions differ.
- Still only on Stratos: Stratos Resume (Continue), big answer cards with new tap/wrong sounds, longer `game.json` text, `preview.mp4`.

- Asked later the same day ("yes 1 and 2"): `.gitignore` now blocks .env, creds, credentials, token, secret, .key and .pem files;
  pushed to GitHub `main` and `master` (GitHub Pages serves `master`, folder `docs/`).

## Known problems (25-Dec-2026, not changed)
- `python -m pytest` (the old desktop Python game): 8 failed, 90 passed, 86 errors, the same before and after the web fixes.
  Main cause: the tests call `App(save=...)`, but `game/app.py` `App.__init__` takes no arguments.
- That pytest run also writes to the real `save.json` (one login, one answer). Run it in a copy of the project.
