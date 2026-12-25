// Half-missing unlock records (js/unlock.js repair): nothing crashes, and nothing that was open is lost.
// Run: node tests/unlock_repair.test.js
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const U = require("../web/js/unlock.js");
const LV = JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/levels.json"), "utf8")).levels;
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? "ok   " : "FAIL ") + msg); };
const copy = x => JSON.parse(JSON.stringify(x));
const open = s => LV.map((L, k) => U.state(LV, s, k)).map(o => o.full ? Infinity : o.count);
const boot = s => { U.migrate(LV, s, true); U.update(LV, s); return s; };       // the same steps as the game's start
check(fs.readFileSync(path.join(ROOT, "web/js/unlock.js")).equals(fs.readFileSync(path.join(ROOT, "docs/js/unlock.js"))), "web/ and docs/ have the same unlock.js");

// a real old save per fixture, moved to the new rules, then answers above the start
const saves = ["class10", "class12", "start-1"].map(n => {
  let f = JSON.parse(fs.readFileSync(path.join(__dirname, `old-save-${n}.json`), "utf8"));
  f = typeof f["bridgeworks-campus-v1"] === "string" ? JSON.parse(f["bridgeworks-campus-v1"]) : f.save || f;
  return [n, boot(Object.assign({ doneN: {} }, f, { unlock: null }))];
});
const fresh = { start: 2, doneN: { 10: 47, 11: 12 }, unlock: null }; U.migrate(LV, fresh, false); saves.push(["new player Class 10, 47 right", fresh]);
const kept = { start: 2, doneN: { 8: 30, 10: 5 }, unlock: null }; boot(kept); saves.push(["old player with answers in Class 8", kept]);

const BAD = [undefined, null, "x", 7, []];
for (const [name, good] of saves) {
  check(!U.repair(LV, copy(good)), `${name}: a whole record is left alone`);
  const before = JSON.stringify(good), again = copy(good); U.update(LV, again);
  check(JSON.stringify(again) === before, `${name}: a second start changes nothing`);
  for (const part of ["full", "open", "half", "v"]) for (const bad of BAD) {
    if (part === "v" && bad === 7) continue;
    const s = copy(good); if (bad === undefined) delete s.unlock[part]; else s.unlock[part] = bad;
    const rest = copy(Object.assign({}, s, { unlock: 0 })), was = copy(good.unlock);
    let ok = true, why = "";
    try {
      U.state(LV, s, 0);                                                         // asked before the repair: no crash
      const now = open(boot(s)), then = open(good);
      LV.forEach((L, k) => {
        const answered = (good.doneN || {})[L.l] || 0;
        const must = part === "full" && k < good.start && !answered ? 0 : then[k];   // no trace of it is left anywhere
        if (now[k] < must) { ok = false; why = `Class ${L.l}: ${then[k]} -> ${now[k]}`; }
      });
      for (const p of ["full", "open", "half"]) if (p !== part) for (const k in was[p]) if (!(s.unlock[p][k] >= was[p][k])) { ok = false; why = `${p}.${k} lost`; }
      if (s.unlock.v !== U.VERSION || !["full", "open", "half"].every(p => s.unlock[p] && typeof s.unlock[p] === "object" && !Array.isArray(s.unlock[p]))) { ok = false; why = "record not whole"; }
      if (JSON.stringify(Object.assign({}, s, { unlock: 0 })) !== JSON.stringify(rest)) { ok = false; why = "other progress changed"; }
      const once = JSON.stringify(s); U.update(LV, s); if (JSON.stringify(s) !== once) { ok = false; why = "repair not stable"; }
    } catch (e) { ok = false; why = String(e); }
    if (!ok || bad === undefined) check(ok, `${name}: ${part} = ${JSON.stringify(bad)} repaired ${why}`);
  }
}
console.log(fails ? `${fails} FAILED` : "all unlock repair checks passed");
process.exit(fails ? 1 : 0);
