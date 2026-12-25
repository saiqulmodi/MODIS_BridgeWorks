/* BridgeWorks Campus - web version.
 * Campus World (one building per level) -> each class: its own questions, its own bridge project.
 * Right answers earn parts; build joint to joint; Test drives a vehicle across and the truss solver
 * (truss.js) checks every member. Guided build, hints, stars, unlocks, daily streak, badges,
 * English/Bengali, read-aloud for Class 1-3, a weekly challenge, force arrows and a report card.
 */
(function () {
  "use strict";
  const { Design, UnstableStructure, FAILED, RED, YELLOW } = window.BWTruss;
  const { t, setLang, getLang } = window.BWi18n;
  const $ = id => document.getElementById(id);
  const UNLOCK_ALL = new URLSearchParams(location.search).has("unlock");   // ?unlock: everything open, nothing saved

  // Stratos hooks: ads/analytics are not live; these stay empty / free.
  let startedAt = 0;  // level_start starts the clock; level_complete / game_over carry `seconds` played
  function track(name, details) { try { details = Object.assign({}, details); if (name === "level_start") startedAt = Date.now(); else if ((name === "level_complete" || name === "game_over") && startedAt && details.seconds == null) details.seconds = Math.round((Date.now() - startedAt) / 1000); var S = window.Stratos || parent.Stratos; if (S) S.track(name, details); } catch (e) {} }
  // Stratos Coins: offer(kind) shows price + balance, onDone runs only after paying; free when no coins are around.
  function offerReward(onDone, kind) { try { var S = window.Stratos || parent.Stratos; if (S && S.coins && S.coins.offer) { S.coins.offer(kind || 'hint', onDone); return; } } catch (e) {} onDone(); }

  const CORRECT_CASH = 10000, CORRECT_PTS = 4, WRONG_CASH = 1000, WRONG_PTS = 1, SUBSIDY_PER_POINT = 2500;
  // which questions are open: js/unlock.js (the FAILSPAN rules, unchanged). game.js loads it itself before booting,
  // once: if it is already there (or already loading) it is not loaded again.
  let U = window.BWUnlock || null, unlockLoading = null;
  function loadUnlock() {
    if (window.BWUnlock) return Promise.resolve(window.BWUnlock);
    return unlockLoading || (unlockLoading = new Promise((ok, fail) => {
      const el = document.createElement("script");
      el.src = "js/unlock.js";
      el.onload = () => window.BWUnlock ? ok(window.BWUnlock) : fail(new Error("js/unlock.js loaded without BWUnlock"));
      el.onerror = () => fail(new Error("js/unlock.js could not be loaded"));
      document.head.appendChild(el);
    }));
  }
  const DAILY_GOAL = 5, DAILY_BONUS_PARTS = 10, BRIDGE_STAR_GOAL = 10, TEST_SECONDS = 5;
  const SHORT = { 15: "BE", 13: "NIT", 14: "IIT", 16: "EXP" };
  const ZONE = ["#14532d", "#1e3a5f", "#3b1f5c", "#5c3a1a", "#5c1a2a"];
  const PROJECT_NAMES = ["Tension Fibers", "Coplanar Trusses", "Parabolic Thrust", "Stay Dynamics", "Matrix Dissipation"];
  const MAT_SHORT = { "Steel cable": "Steel cable", "Carbon-fibre cable": "Carbon cable", "Steel": "Steel beam",
                      "Timber": "Timber beam", "Concrete": "Concrete beam" };
  const matName = m => t(MAT_SHORT[m] || m);

  let LV = [], NAMES = {}, CAT = null, HANDBOOK = null, BOOKS = null;
  const QCACHE = {};
  const RECENT = {};                   // class -> the last 10 questions shown there (this tab only, never saved)
  let S = null;                       // saved progress
  const designs = {};                  // level (or weekly key) -> Design
  let cur = null;                      // the class or challenge being played
  let view = "start";

  // ---------------- saved progress (localStorage, never required) ----------------
  const KEY = "bridgeworks-campus-v1";
  function fresh() {
    return { start: -1, score: 0, best: 0, treasury: 50000000, vehicles: 0, muted: false, lang: "en", autoRead: true,
             correct: {}, bridgeCorrect: {}, complete: {}, bestParts: {}, builds: {}, parts: {},
             streak: 0, lastDaily: "", dailyDate: "", dailyCount: 0, answered: 0, badges: {}, weekly: { week: -1, best: null, build: [] }, weeklyHist: {},
             preview: {}, done: {}, doneN: {}, unlock: null };   // preview: the old timed preview, kept in the save, unused
  }
  // 08-Nov-2026: Classes 1-7 removed (index of "my class" moves down 7) and each of Classes 8-12 got its own
  // bridge project; a saved build of a class whose project changed no longer fits, so only that build is cleared
  const MOVED_PROJECT = [8, 10, 11, 12, 13, 15];
  function migrate(s) {
    if (s.v8 === 1) return s;
    if (s.start >= 0) s.start = Math.max(0, s.start - 7);
    for (const l of MOVED_PROJECT) { delete s.builds[l]; delete s.parts[l]; delete s.bestParts[l]; }
    s.v8 = 1;
    return s;
  }
  let hadSave = false;                 // saved progress from before this visit (for the one-time unlock migration)
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === "object") { hadSave = true; return migrate(Object.assign(fresh(), s)); } } catch (e) {}
    return Object.assign(fresh(), { v8: 1 });
  }
  // Two tabs (or the installed app and a browser tab) each hold their own copy of the save. Before writing, the
  // stored copy is merged in, so one tab never lowers what another saved (FAILSPAN's field groups). mine = this
  // tab's save (changed in place), stored = the save in localStorage, base = the stored save as this tab last read
  // or wrote it (for "stored + this tab's change"), own = the class or weekly key this tab is editing (or null).
  // preview (the old timed preview) is left alone: not merged, kept as it is.
  function mergeSave(mine, stored, base, own) {
    base = base || stored;
    const num = v => +v || 0, obj = v => (v && typeof v === "object") ? v : {};
    const keys = (a, b) => [...new Set(Object.keys(obj(a)).concat(Object.keys(obj(b))))];
    const higher = (a, b) => { const o = {}; for (const k of keys(a, b)) o[k] = Math.max(num(obj(a)[k]), num(obj(b)[k])); return o; };
    const plusChange = (s, m, b) => Math.max(0, num(s) + num(m) - num(b));        // stored + what this tab added or spent
    const low = (a, b) => a == null ? (b == null ? null : b) : b == null ? a : Math.min(a, b);
    const lower = (a, b) => { const o = {}; for (const k of keys(a, b)) o[k] = low(obj(a)[k], obj(b)[k]); return o; };
    const bytes = s => { try { return Uint8Array.from(atob(s || ""), c => c.charCodeAt(0)); } catch (e) { return new Uint8Array(0); } };
    // starting class: the first pick wins; a tab that picked later takes the stored pick and its open classes
    const sameStart = !(stored.start >= 0) || stored.start === mine.start;
    if (!sameStart) { mine.start = stored.start; mine.unlock = JSON.parse(JSON.stringify(stored.unlock || null)); }
    // score and treasury: stored + this tab's change; best = the higher
    mine.score = plusChange(stored.score, mine.score, base.score);
    mine.treasury = plusChange(stored.treasury, mine.treasury, base.treasury);
    mine.best = Math.max(num(stored.best), num(mine.best), mine.score);
    // counts that only go up: the higher value
    mine.answered = Math.max(num(stored.answered), num(mine.answered));
    mine.vehicles = Math.max(num(stored.vehicles), num(mine.vehicles));
    mine.correct = higher(stored.correct, mine.correct);
    mine.bridgeCorrect = higher(stored.bridgeCorrect, mine.bridgeCorrect);
    // questions answered right: bitwise OR of the bitmaps; doneN the higher of both and of the merged bit count
    const done = {}, doneN = higher(stored.doneN, mine.doneN);
    for (const k of keys(stored.done, mine.done)) {
      const a = bytes(obj(stored.done)[k]), b = bytes(obj(mine.done)[k]), o = new Uint8Array(Math.max(a.length, b.length));
      let n = 0;
      for (let i = 0; i < o.length; i++) { o[i] = (a[i] || 0) | (b[i] || 0); for (let x = o[i]; x; x &= x - 1) n++; }
      done[k] = btoa(String.fromCharCode.apply(null, o)); doneN[k] = Math.max(doneN[k] || 0, n);
    }
    mine.done = done; mine.doneN = doneN;
    // badges and completed bridges: the union (a badge keeps its earlier date)
    mine.complete = Object.assign({}, obj(stored.complete), obj(mine.complete));
    const badges = Object.assign({}, obj(stored.badges));
    for (const [k, v] of Object.entries(obj(mine.badges)))
      if (!(k in badges) || (typeof v === "string" && typeof badges[k] === "string" && v < badges[k])) badges[k] = v;
    mine.badges = badges;
    // fewer parts is better: the lower value
    mine.bestParts = lower(stored.bestParts, mine.bestParts);
    const sw = obj(stored.weekly), mw = obj(mine.weekly), hist = lower(stored.weeklyHist, mine.weeklyHist);
    const file = w => { if (w.best != null && num(w.week) >= 0) hist[w.week] = low(hist[w.week], w.best); };
    if (num(sw.week) > num(mw.week)) { file(mw); mine.weekly = JSON.parse(JSON.stringify(sw)); }
    else if (num(sw.week) < num(mw.week)) file(sw);
    else mine.weekly = { week: mw.week, best: low(sw.best, mw.best), build: own === "weekly" + mw.week ? mw.build : (sw.build || mw.build || []) };
    mine.weeklyHist = hist;
    // builds and parts: this tab's own class only (parts: stored + this tab's change), every other class as stored
    const ownBuild = obj(mine.builds)[own], ownParts = obj(mine.parts)[own];
    mine.builds = Object.assign({}, obj(mine.builds), obj(stored.builds));
    mine.parts = Object.assign({}, obj(mine.parts), obj(stored.parts));
    if (own != null && !String(own).startsWith("weekly")) {
      if (ownBuild !== undefined) mine.builds[own] = ownBuild;
      if (ownParts !== undefined) mine.parts[own] = plusChange(obj(stored.parts)[own], ownParts, obj(base.parts)[own]);
    }
    // daily challenge: the later date wins; the same date keeps the higher count
    if (String(stored.dailyDate || "") > String(mine.dailyDate || "")) { mine.dailyDate = stored.dailyDate; mine.dailyCount = stored.dailyCount; }
    else if (stored.dailyDate === mine.dailyDate) mine.dailyCount = Math.max(num(stored.dailyCount), num(mine.dailyCount));
    if (String(stored.lastDaily || "") > String(mine.lastDaily || "")) { mine.lastDaily = stored.lastDaily; mine.streak = stored.streak; }
    else if (stored.lastDaily === mine.lastDaily) mine.streak = Math.max(num(stored.streak), num(mine.streak));
    // what is open: union of fully and half open classes, the higher open count (the rules then run on the merge)
    if (sameStart && stored.unlock) {
      const su = stored.unlock, mu = obj(mine.unlock);
      mine.unlock = Object.assign({}, su, mu, { full: Object.assign({}, su.full, mu.full), half: Object.assign({}, su.half, mu.half), open: higher(su.open, mu.open) });
    }
    return mine;   // settings (muted, lang, autoRead, lastBank) and preview stay this tab's
  }
  let base = null;                     // the stored save as this tab last read or wrote it
  function readStored() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); return s && typeof s === "object" ? migrate(Object.assign(fresh(), s)) : null; } catch (e) { return null; }
  }
  // takes the stored save in; returns true when this tab's starting class changed (another tab picked first)
  function syncFrom(stored) {
    const start = S.start;
    if (cur && !cur.weekly) { S.builds[cur.level] = cur.design.members; S.parts[cur.level] = cur.design.parts; }
    if (cur && cur.weekly) S.weekly.build = cur.design.members;
    if (!stored) return false;
    mergeSave(S, stored, base, cur ? cur.level : null);
    if (LV.length && U) U.update(LV, S);
    if (cur && !cur.weekly) cur.design.parts = S.parts[cur.level];
    for (const k in DONE) delete DONE[k];                                   // re-read from the merged bitmaps
    for (const k in designs) if (!cur || k !== String(cur.level)) delete designs[k];   // rebuilt from the merged save
    return S.start !== start;
  }
  function save() {
    if (UNLOCK_ALL) return;
    syncFrom(readStored());
    try { localStorage.setItem(KEY, JSON.stringify(S)); base = JSON.parse(JSON.stringify(S)); } catch (e) {}
  }

  // ---------------- sound: short synth effects for actions only ----------------
  let actx = null;
  function tone(freq, dur, type = "sine", vol = 0.12, when = 0) {
    if (S.muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const at = actx.currentTime + when, o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, at);
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(actx.destination); o.start(at); o.stop(at + dur);
    } catch (e) {}
  }
  const sfx = {
    place: () => tone(520, 0.08, "square", 0.06),
    remove: () => tone(260, 0.1, "square", 0.05),
    right: () => { tone(660, 0.12); tone(880, 0.16, "sine", 0.12, 0.1); },
    wrong: () => tone(160, 0.25, "sawtooth", 0.07),
    snap: () => { tone(90, 0.35, "sawtooth", 0.12); tone(60, 0.4, "square", 0.08, 0.05); },
    pass: () => [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.22, "triangle", 0.12, k * 0.12)),
    unlock: () => [392, 523, 659].forEach((f, k) => tone(f, 0.18, "sine", 0.1, k * 0.09)),
  };

  // ---------------- read aloud (speech synthesis, Class 1-3 by default) ----------------
  function speak(text, bn) {
    if (S.muted || !("speechSynthesis" in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bn ? "bn-IN" : "en-IN"; u.rate = 0.9;
      const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith(bn ? "bn" : "en-in"));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function stopSpeech() { try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {} }

  // ---------------- helpers ----------------
  const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
  const order = () => LV.map(l => l.l);
  const idxOf = level => order().indexOf(level);
  const lname = info => /^Class \d+$/.test(info.name) ? t("Class {n}", { n: info.name.slice(6) }) : t(info.name);
  // "physics_x" = this class's Physics questions that are outside its NCERT chapters
  const sname = s => s.endsWith("_x") ? `${t(NAMES[s.slice(0, -2)] || s)} ➕` : t(NAMES[s] || s);
  const bankName = info => (info.exam ? `${lname(info)} · ${info.exam}` : lname(info));
  // ---- how much of each class is open ----
  // Every question answered right at least once is marked in a bit set per class (saved as base64); doneN
  // counts them. What is open follows js/unlock.js: the starting class fully, lower classes never, higher
  // classes 10 + 10 per 10 right answers in the previous class, fully at min(100, its live questions).
  // Coverage is only shown.
  const DONE = {};
  const levelN = level => LV[idxOf(level)].n;
  function bits(level) {
    if (!DONE[level]) {
      // sized by row numbers, which stay fixed even where a question now lives only in a lower class
      const b = new Uint8Array(Math.ceil(LV[idxOf(level)].rows / 8)), saved = S.done[level];
      if (saved) { try { const raw = atob(saved); for (let i = 0; i < Math.min(raw.length, b.length); i++) b[i] = raw.charCodeAt(i); } catch (e) {} }
      DONE[level] = b;
    }
    return DONE[level];
  }
  const isDone = (level, i) => !!(bits(level)[i >> 3] & (1 << (i & 7)));
  function markDone(level, i) {
    const b = bits(level);
    if (b[i >> 3] & (1 << (i & 7))) return;
    b[i >> 3] |= 1 << (i & 7);
    S.done[level] = btoa(String.fromCharCode.apply(null, b));
    S.doneN[level] = (S.doneN[level] || 0) + 1;
  }
  const coverage = level => Math.min(1, (S.doneN[level] || 0) / Math.max(1, levelN(level)));
  const pct = x => Math.floor(x * 100);
  // { full, count, half, locked } of a class; ?unlock opens everything (and saves nothing). js/unlock.js gets
  // BridgeWorks' class list (LV: l and the live count n from data/levels.json) and pools by row index (q.i).
  const openOf = level => UNLOCK_ALL ? { full: true, count: levelN(level), half: false, locked: false } : U.state(LV, S, idxOf(level));
  const isFull = level => openOf(level).full;
  function unlockedUpTo() {
    let top = 0;
    LV.forEach((l, k) => { if (isFull(l.l)) top = k; });
    return top;
  }
  const prevClass = level => LV[Math.max(0, idxOf(level) - 1)];
  const isUnlocked = level => !openOf(level).locked;
  // "10 of 492 open" (a class that was half open before keeps its every-second question as well)
  const openLabel = level => { const o = openOf(level); return o.half ? t("Half open") : t("{o} of {n} open", { o: o.count, n: levelN(level) }); };
  // One time, BridgeWorks' own wrapper around js/unlock.js's migrate(): a player who had saved progress before these
  // rules keeps exactly what the old rule (commit ff75bfe: openShare, HALF_AT) opened. Classes up to the start fully,
  // above it 100% of the previous class answered right = full, 50% = half (every second question). unlock.js skips
  // start = -1, but the old code treated it as start 0; such a save with progress keeps Class 8 full and the old
  // 50%/100% classes above it, whatever start is picked later. Only s.unlock is written; nothing is ever lowered.
  function migrateUnlock(s, existing) {
    if (s.unlock && s.unlock.v === U.VERSION) return false;
    const progress = Object.values(s.doneN || {}).some(n => n > 0) || s.answered > 0;
    U.migrate(LV, s, existing);
    if (existing && s.start < 0 && progress) {
      LV.forEach((L, k) => {
        if (k === 0) { s.unlock.full[L.l] = 1; return; }
        const P = LV[k - 1], c = Math.min(1, ((s.doneN || {})[P.l] || 0) / Math.max(1, P.n));
        if (c >= 1) s.unlock.full[L.l] = 1; else if (c >= 0.5) s.unlock.half[L.l] = 1;
      });
    }
    return true;
  }
  function starsOf(level) {
    const p = CAT.projects[LV[idxOf(level)].project - 1];
    return (S.complete[level] ? 1 : 0) + (S.complete[level] && S.bestParts[level] <= p.par_parts ? 1 : 0)
         + ((S.bridgeCorrect[level] || 0) >= BRIDGE_STAR_GOAL ? 1 : 0);
  }
  const starText = n => "★".repeat(n) + "☆".repeat(3 - n);
  // messages queue up and show one after another, so none is missed
  const toasts = [];
  let toastBusy = false;
  function toast(msg, ms = 2200) { toasts.push([msg, ms]); if (!toastBusy) nextToast(); }
  function nextToast() {
    const el = $("toast"), item = toasts.shift();
    if (!item) { toastBusy = false; return; }
    toastBusy = true;
    el.innerHTML = item[0]; el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    setTimeout(() => { el.classList.remove("show"); setTimeout(nextToast, 250); }, item[1]);
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const today = (offset = 0) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
  const weekNo = () => Math.floor((Date.now() / 864e5 + 3) / 7);

  // ---------------- badges ----------------
  const BADGES = [
    ["first", "🎯", "First Answer", s => s.answered >= 1],
    ["bridge1", "👷", "Junior Engineer: first bridge", s => nDone(s) >= 1],
    ["bridge5", "🦺", "Site Engineer: 5 bridges", s => nDone(s) >= 5],
    ["bridge10", "🏗️", "Chief Engineer: 7 bridges", s => nDone(s) >= 7],
    ["bridge16", "🏛️", "Expert Engineer: all 9 bridges", s => LV.length > 0 && nDone(s) >= LV.length],
    ["q100", "📚", "Quiz Ace: 100 right answers", s => totalCorrect(s) >= 100],
    ["q1000", "🎓", "Scholar: 1,000 right answers", s => totalCorrect(s) >= 1000],
    ["streak3", "🔥", "3-day streak", s => s.streak >= 3],
    ["streak7", "🌟", "7-day streak", s => s.streak >= 7],
    ["streak30", "🏆", "30-day streak", s => s.streak >= 30],
    ["perfect", "💎", "Perfect bridge: 3 stars", s => LV.some(l => starsOf(l.l) === 3)],
    ["thrifty", "🪙", "Thrifty builder: pass within par parts", s => LV.some(l => s.complete[l.l] && s.bestParts[l.l] <= CAT.projects[l.project - 1].par_parts)],
    ["weekly", "🥇", "Weekly champion: pass a weekly challenge", s => s.weekly.best !== null],
  ];
  const nDone = s => LV.filter(l => s.complete[l.l]).length;
  const totalCorrect = s => Object.values(s.correct).reduce((a, b) => a + b, 0);
  function title() {
    const x = [[LV.length || 99, "Expert Engineer"], [7, "Chief Engineer"], [5, "Site Engineer"], [1, "Junior Engineer"]].find(([n]) => nDone(S) >= n);
    return t(x ? x[1] : "Trainee");
  }
  function checkBadges() {
    for (const [key, ic, name, test] of BADGES) {
      if (!S.badges[key] && test(S)) { S.badges[key] = today(); toast(`${ic} ${esc(t("New badge: {s}", { s: t(name) }))}`, 2600); sfx.unlock(); }
    }
  }

  // ---------------- HUD and language ----------------
  function hud() {
    const sub = Math.max(0, S.score * SUBSIDY_PER_POINT);
    if (innerWidth <= 560) {          // the same width as the phone rules in index.html
      const cr = n => n >= 1e7 ? "₹" + (n / 1e7).toFixed(n >= 1e10 ? 0 : 2) + " Cr" : n >= 1e5 ? "₹" + (n / 1e5).toFixed(1) + " L" : inr(n);
      $("stats").innerHTML = `<span>⭐ ${S.score}</span><span>${cr(S.treasury)}</span><span>${t("Subsidy")} ${cr(sub)}</span>` +
        `<span>🚗 ${S.vehicles}</span><span class="gold">🔥 ${S.streak}</span>`;
    } else {
      $("stats").innerHTML = `<span>${t("Score")} ${S.score}</span><span>${t("Treasury")} ${inr(S.treasury)}</span>` +
        `<span>${t("Govt Subsidies")} ${inr(sub)}</span><span>🚗 ${S.vehicles}</span>` +
        `<span class="gold">🔥 ${t("{n}-day streak", { n: S.streak })}</span><span>${title()}</span>`;
    }
    $("btn-mute").textContent = S.muted ? "🔇" : "🔊";
    $("btn-lang").textContent = getLang() === "bn" ? "EN" : "বাংলা";
  }
  function applyLang() {
    setLang(S.lang);
    document.documentElement.lang = S.lang === "bn" ? "bn" : "en";
    document.querySelectorAll("[data-t]").forEach(el => { el.innerHTML = t(el.dataset.t); });
    hud(); buildStart();
    if (view === "world") buildMinimap();
    if (view === "class" && cur) { renderClassbar(); renderChips(); renderToolbar(); renderInfo(); renderCard(); }
  }

  function show(name) {
    view = name;
    for (const s of ["start", "world", "class"]) $("screen-" + s).classList.toggle("show", s === name);
    $("app").dataset.tab = name === "class" ? $("screen-class").dataset.tab || "" : "";
    if (name !== "class") stopSpeech();
    if (name === "world") { buildMinimap(); resizeWorld(); if (world.focusLevel) world.focus(world.focusLevel); }
    if (name === "class") resizeBuild();
  }
  // ---------------- phone tabs: ❓ Questions / 🌉 Build (a computer shows both side by side, no tabs) ----------------
  const SIDE = matchMedia("(min-width: 1000px) and (min-height: 600px)");
  let tabTimer = 0;
  function setTab(k) {
    clearTimeout(tabTimer); tabTimer = 0;
    $("screen-class").dataset.tab = $("app").dataset.tab = k;
    for (const [id, on] of [["tab-q", k === "q"], ["tab-build", k === "b"]]) { $(id).classList.toggle("on", on); $(id).setAttribute("aria-selected", on); }
    if (k === "q") fitCard(); else resizeBuild();
  }
  $("tab-q").onclick = () => setTab("q");
  $("tab-build").onclick = () => setTab("b");
  // a long question shrinks a little to fit; if it is still too long, only the text above Next scrolls (25-Dec)
  function fitCard() {
    const c = $("card").querySelector(".cbody"); if (!c) return;
    const kids = [...c.children];
    kids.forEach(ch => { ch.style.zoom = ""; });
    if (!c.clientHeight) return;
    for (let z = 0.95; c.scrollHeight > c.clientHeight + 1 && z >= 0.85; z -= 0.05) kids.forEach(ch => { ch.style.zoom = z.toFixed(2); });
    moreBelow();
  }
  // a small ▼ shows while there is more text or another answer below
  function moreBelow() {
    const c = $("card").querySelector(".cbody"); if (c) $("card").classList.toggle("more", c.scrollHeight - c.scrollTop - c.clientHeight > 6);
  }
  // after a right answer: about 1 second on the Build tab, so the new parts are seen arriving, then back to the question
  function flashBuild(me, n) {
    if (cur !== me || view !== "class") return;
    const g = document.createElement("div"); g.className = "gain"; g.textContent = t("+{n} parts", { n });
    $("buildwrap").appendChild(g); setTimeout(() => g.remove(), 1000);
    if (SIDE.matches || cur.weekly) return;
    setTab("b");
    tabTimer = setTimeout(() => { tabTimer = 0; if (cur === me && view === "class") setTab("q"); }, 1100);
  }
  // mouse wheel scrolls the chip row, toolbar and minimap sideways (they swipe on phones)
  for (const id of ["chips", "toolbar", "minimap"]) $(id).addEventListener("wheel", e => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { $(id).scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });

  // ---------------- start screen ----------------
  function buildStart() {
    const g = $("classgrid"); g.innerHTML = "";
    LV.forEach((l, k) => {
      const b = document.createElement("button");
      b.textContent = lname(l);
      b.onclick = () => confirmStart(k);
      g.appendChild(b);
    });
  }

  // the starting class is chosen once: it opens fully and the classes below it stay locked for good
  function confirmStart(k) {
    const l = LV[k], below = LV.slice(0, k).map(lname).join(", ");
    modal(`🏫 ${esc(lname(l))}`,
      `<p>${esc(t("Start at {a}? {a} opens fully. Each class above it opens 10 questions at a time as you answer right.", { a: lname(l) }))}</p>` +
      (k > 0 ? `<p id="start-warn" style="background:#7f1d1d;color:#fff;padding:8px 10px;border-radius:8px"><b>⚠ ${esc(t("Warning: the classes below {a} ({b}) will be locked and can never be opened later.", { a: lname(l), b: below }))}</b></p>` : ""),
      [[esc(t("Yes, start at {a}", { a: lname(l) })), () => {
        closeModal(); S.start = k; if (!UNLOCK_ALL) U.update(LV, S); save(); sfx.unlock(); world.focus(l.l); show("world");
      }], [esc(t("Choose again")), closeModal, ""]]);
  }

  // ---------------- Campus World ----------------
  const world = {
    cam: 0, drag: null, slots: [], width: 0, t0: performance.now(), lowFx: false, frameMs: [],
    layout() {
      const SP = 300, BW = 170, RIVER = 120;
      let x = 160, last = LV[0].project;
      this.slots = LV.map(l => {
        if (l.project !== last) { x += RIVER; last = l.project; }
        const s = { level: l.l, x, w: BW }; x += SP; return s;
      });
      this.width = x + 160;
    },
    focus(level) { this.focusLevel = level; const s = this.slots.find(s => s.level === level); if (s) this.cam = s.x + s.w / 2 - (this.cw || 800) / 2; this.clamp(); },
    clamp() { if (!isFinite(this.cam)) this.cam = 0; this.cam = Math.max(0, Math.min(this.width - (this.cw || 800), this.cam)); },
  };
  const wc = $("world"), wx = wc.getContext("2d");
  function resizeWorld() {
    const r = wc.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    wc.width = Math.max(1, r.width * d); wc.height = Math.max(1, r.height * d);
    wx.setTransform(d, 0, 0, d, 0, 0); world.cw = r.width; world.ch = r.height; world.clamp();
  }
  function buildMinimap() {
    const m = $("minimap"); m.innerHTML = "";
    const w = document.createElement("button");
    w.textContent = "🏆"; w.title = t("Weekly challenge"); w.className = "weekly"; w.onclick = openWeekly;
    m.appendChild(w);
    LV.forEach(l => {
      const b = document.createElement("button");
      b.textContent = SHORT[l.l] || l.l;
      b.title = lname(l);
      b.className = S.complete[l.l] ? "done" : !isUnlocked(l.l) ? "locked" : !isFull(l.l) ? "half" : "";
      b.onclick = () => enterOrExplain(l.l);
      m.appendChild(b);
    });
  }
  function enterOrExplain(level) {
    if (isUnlocked(level)) { enterLevel(level); return; }
    world.focus(level);
    lockedModal(level);
  }
  // only classes below the starting class are locked, for good
  function lockedModal(level) {
    const start = LV[Math.max(0, S.start)];
    modal(`🔒 ${esc(lname(LV[idxOf(level)]))}`,
      `<p id="locked-msg"><b>${esc(t("{a} is locked for good: you started at {b}, so the classes below it stay closed.", { a: lname(LV[idxOf(level)]), b: lname(start) }))}</b></p>`,
      [[t("Go to {b}", { b: esc(lname(start)) }), () => { closeModal(); enterLevel(start.l); }], [t("Back to the road"), () => { closeModal(); show("world"); }, ""]]);
  }
  // shown in a class that is not fully open yet
  function openLine(level) {
    const o = openOf(level), p = prevClass(level), f = U.fullAt(p), right = Math.min(f, S.doneN[p.l] || 0);
    return t("{o} of {n} questions open. Every 10 right answers in {b} open 10 more here; {f} open all of it (now {c} right).",
      { o: o.half ? t("Half") : o.count, n: levelN(level).toLocaleString("en-IN"), b: lname(p), c: right, f });
  }
  function bRect(s) {
    const rank = idxOf(s.level), h = Math.min(world.ch * 0.55, 110 + rank * 8), road = world.ch - 70;
    return { x: s.x - world.cam, y: road - 12 - h, w: s.w, h, road };
  }
  function drawWorld(now) {
    const W = world.cw, H = world.ch;
    if (!W || !H) return;
    const road = H - 70;
    const phase = world.lowFx ? 0.25 : ((now - world.t0) / 180000) % 1;       // day/night every 3 minutes
    const day = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
    const sky = wx.createLinearGradient(0, 0, 0, road);
    sky.addColorStop(0, `rgb(${10 + 60 * day},${20 + 110 * day},${45 + 150 * day})`);
    sky.addColorStop(1, `rgb(${20 + 90 * day},${35 + 120 * day},${60 + 120 * day})`);
    wx.fillStyle = sky; wx.fillRect(0, 0, W, road);
    if (day < 0.35 && !world.lowFx) {
      wx.fillStyle = `rgba(255,255,255,${0.8 - day * 2})`;
      for (let k = 0; k < 60; k++) wx.fillRect((k * 137.5 - world.cam * 0.1) % W + (k * 37 % 50), (k * 53) % (road * 0.6), 2, 2);
    }
    const zones = {};
    world.slots.forEach(s => { const p = LV[idxOf(s.level)].project; zones[p] = zones[p] || [s.x, s.x + s.w]; zones[p][1] = s.x + s.w; });
    for (const p in zones) {
      const [a, b] = zones[p];
      wx.fillStyle = ZONE[p - 1]; wx.globalAlpha = 0.45; wx.fillRect(a - 60 - world.cam, 0, b - a + 120, road); wx.globalAlpha = 1;
      wx.fillStyle = "#e2e8f0"; wx.font = "bold 15px Segoe UI, system-ui"; wx.textAlign = "left";
      wx.fillText(`${t("Project {n}", { n: p })}: ${t(PROJECT_NAMES[p - 1])}`, a - 46 - world.cam, 24);
    }
    wx.fillStyle = "#3f3124"; wx.fillRect(0, road, W, H - road);
    wx.fillStyle = "#334155"; wx.fillRect(0, road - 8, W, 26);
    wx.strokeStyle = "#facc15"; wx.lineWidth = 2; wx.setLineDash([20, 20]); wx.lineDashOffset = world.cam % 40;
    wx.beginPath(); wx.moveTo(0, road + 5); wx.lineTo(W, road + 5); wx.stroke(); wx.setLineDash([]);
    for (let k = 1; k < world.slots.length; k++) {
      const a = world.slots[k - 1], b = world.slots[k], pa = LV[k - 1].project, pb = LV[k].project;
      if (pa === pb) continue;
      const x0 = a.x + a.w + 40 - world.cam, x1 = b.x - 40 - world.cam;
      wx.fillStyle = "#0c4a6e"; wx.fillRect(x0, road - 8, x1 - x0, H - road + 8);
      miniBridge(x0, x1, road - 8, pb, LV.some(l => l.project === pb && S.complete[l.l]));
    }
    world.slots.forEach(s => { const r = bRect(s); if (r.x + r.w >= -30 && r.x <= W + 30) drawBuilding(s, r, day); });
    if (!world.lowFx) {
      const n = Math.min(12, S.vehicles);
      for (let k = 0; k < n; k++) {
        const speed = 60 + (k * 17) % 50, dir = k % 2 ? -1 : 1;
        let x = ((now / 1000) * speed * dir + k * 410) % world.width; if (x < 0) x += world.width;
        const sx = x - world.cam, y = road + (dir > 0 ? -4 : 10);
        if (sx < -40 || sx > W + 40) continue;
        wx.fillStyle = ["#facc15", "#f472b6", "#60a5fa", "#4ade80", "#fb923c"][k % 5];
        wx.fillRect(sx - 14, y - 9, 28, 10);
        wx.fillStyle = "#0f172a"; wx.fillRect(sx - 10, y + 1, 6, 4); wx.fillRect(sx + 4, y + 1, 6, 4);
      }
    }
    wx.fillStyle = "#94a3b8"; wx.font = "12px Segoe UI, system-ui"; wx.textAlign = "left";
    wx.fillText(t("Swipe or drag to move along the road · tap a building to enter"), 10, H - 10);
  }
  function miniBridge(x0, x1, y, tier, built) {
    const w = x1 - x0, mid = x0 + w / 2;
    wx.strokeStyle = built ? "#e2e8f0" : "rgba(226,232,240,.35)"; wx.lineWidth = 3;
    wx.beginPath(); wx.moveTo(x0, y); wx.lineTo(x1, y); wx.stroke(); wx.lineWidth = 1.5;
    wx.beginPath();
    if (tier === 2) {
      for (let k = 0; k < 6; k++) { wx.moveTo(x0 + k * w / 6, y); wx.lineTo(x0 + (k + 1) * w / 6, k % 2 ? y : y - 22); }
      wx.moveTo(x0 + w / 6, y - 22); wx.lineTo(x0 + 5 * w / 6, y - 22);
    } else if (tier === 3) {
      for (let k = 0; k <= 10; k++) { const xx = x0 + k * w / 10, yy = y - 38 * (1 - ((k - 5) / 5) ** 2); k ? wx.lineTo(xx, yy) : wx.moveTo(xx, yy); }
    } else {
      wx.moveTo(mid, y + 14); wx.lineTo(mid, y - 48);
      for (let k = 1; k < 6; k++) { wx.moveTo(mid, y - 46); wx.lineTo(x0 + k * w / 6, y); }
    }
    wx.stroke();
  }
  function drawBuilding(s, r, day) {
    const info = LV[idxOf(s.level)], open = isUnlocked(s.level), done = S.complete[s.level], zone = ZONE[info.project - 1];
    const hover = world.pointer && world.pointer.x >= r.x && world.pointer.x <= r.x + r.w && world.pointer.y >= r.y - 30 && world.pointer.y <= r.road;
    wx.fillStyle = open ? shade(zone, 60) : "#475569"; wx.fillRect(r.x, r.y, r.w, r.h);
    wx.strokeStyle = hover ? "#facc15" : "#0f172a"; wx.lineWidth = hover ? 3 : 2; wx.strokeRect(r.x, r.y, r.w, r.h);
    wx.fillStyle = shade(zone, 20); wx.beginPath(); wx.moveTo(r.x - 8, r.y); wx.lineTo(r.x + r.w / 2, r.y - 26); wx.lineTo(r.x + r.w + 8, r.y); wx.fill();
    wx.fillStyle = day < 0.45 || !open ? (open ? "#fde047" : "#64748b") : "#bae6fd";
    for (let y = r.y + 46; y < r.y + r.h - 34; y += 22) for (let x = r.x + 16; x < r.x + r.w - 20; x += 30) wx.fillRect(x, y, 14, 12);
    wx.fillStyle = "#0f172a"; wx.fillRect(r.x + r.w / 2 - 12, r.y + r.h - 30, 24, 30); wx.fillRect(r.x + 10, r.y + 8, r.w - 20, 30);
    wx.fillStyle = "#fff"; wx.font = "bold 15px Segoe UI, system-ui"; wx.textAlign = "center";
    wx.fillText((open ? "" : "🔒 ") + lname(info), r.x + r.w / 2, r.y + 28, r.w - 24);
    const prog = coverage(s.level);
    if (open && !isFull(s.level)) {
      wx.fillStyle = "#fde68a"; wx.font = "bold 12px Segoe UI, system-ui";
      wx.fillText(openLabel(s.level), r.x + r.w / 2, r.y + 56, r.w - 16);
    }
    wx.fillStyle = "#1e293b"; wx.fillRect(r.x + 10, r.road + 20, r.w - 20, 7);
    wx.fillStyle = "#34d399"; wx.fillRect(r.x + 10, r.road + 20, (r.w - 20) * prog, 7);
    wx.font = "12px Segoe UI, system-ui"; wx.fillStyle = "#e2e8f0";
    wx.fillText(t("{n} Q · {s} subjects", { n: info.n.toLocaleString("en-IN"), s: Object.keys(info.subjects).length }), r.x + r.w / 2, r.road + 42);
    wx.fillStyle = "#facc15"; wx.font = "16px Segoe UI, system-ui"; wx.fillText(starText(starsOf(s.level)), r.x + r.w / 2, r.y - 34);
    if (done) { wx.fillStyle = "#4ade80"; wx.font = "bold 12px Segoe UI, system-ui"; wx.fillText(t("BRIDGE BUILT"), r.x + r.w / 2, r.y - 54); }
  }
  function shade(hex, add) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.min(255, v + add));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  wc.addEventListener("pointerdown", e => { world.drag = { x: e.clientX, cam: world.cam, moved: false }; wc.setPointerCapture(e.pointerId); });
  wc.addEventListener("pointermove", e => {
    const r = wc.getBoundingClientRect(); world.pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (world.drag) {
      const dx = e.clientX - world.drag.x;
      if (Math.abs(dx) > 6) world.drag.moved = true;
      if (world.drag.moved) { world.cam = world.drag.cam - dx; world.clamp(); }
    }
  });
  wc.addEventListener("pointerup", e => {
    const d = world.drag; world.drag = null;
    if (d && !d.moved) {
      const r = wc.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      const s = world.slots.find(s => { const b = bRect(s); return px >= b.x && px <= b.x + b.w && py >= b.y - 30 && py <= b.road + 64; });
      if (s) enterOrExplain(s.level);
    }
  });
  wc.addEventListener("wheel", e => { world.cam += (e.deltaY || e.deltaX); world.clamp(); e.preventDefault(); }, { passive: false });

  // ---------------- entering a class ----------------
  async function loadLevel(level) {
    if (!QCACHE[level]) {
      const r = await fetch(`data/q/${level}.json`);
      if (!r.ok) throw new Error(`questions ${level}: HTTP ${r.status}`);
      const d = await r.json();
      QCACHE[level] = d.q.map((row, i) => row && ({ i, s: d.s[row[0]], q: row[1], o: row[2], a: row[3], e: row[4], bn: row[5] || null, c: row[6] })).filter(Boolean);
    }
    return QCACHE[level];
  }
  function newCur(extra) {
    return Object.assign({ sel: null, del: false, forces: false, fj: null, fr: null, test: null, guide: false, hint: 0, msg: "", msgClass: "",
                           subject: null, weekly: false }, extra);
  }
  async function enterLevel(level) {
    const info = LV[idxOf(level)], project = CAT.projects[info.project - 1];
    if (!designs[level]) {
      const d = new Design(CAT, project);
      d.parts = S.parts[level] || 0;
      for (const m of S.builds[level] || []) if (!d.taken(m[0], m[1])) d.members.push(m);
      designs[level] = d;
    }
    cur = newCur({ level, info, project, design: designs[level], mat: project.materials[0], size: project.sizes[1] || project.sizes[0] });
    $("toolbar").hidden = false;
    $("card").hidden = false; $("chips").hidden = false; $("btn-bank").hidden = false;
    $("tabs").hidden = false; $("screen-class").classList.remove("weekly"); setTab("q");
    $("card").innerHTML = `<div class="q">${esc(t("Loading {name} questions…", { name: lname(info) }))}</div>`;
    show("class");
    renderClassbar(); renderChips(); renderToolbar(); renderInfo();
    if (!isFull(level)) setMsg(openLine(level));
    track("level_start", { level });
    const me = cur;
    try { cur.all = await loadLevel(level); }
    catch (e) {                                   // offline and this class was never opened online: say so, offer Retry
      if (cur !== me) return;
      $("card").innerHTML = `<div class="q">${esc(t("This class needs an internet connection the first time you open it."))}</div>` +
        `<button class="primary" id="q-retry">${esc(t("🔄 Retry"))}</button>`;
      $("q-retry").onclick = () => { if (cur === me) enterLevel(level); };
      return;
    }
    if (cur !== me) return;
    setSubject(null);
  }
  function renderClassbar() {
    if (cur.weekly) {
      $("cl-name").textContent = t("Weekly challenge"); $("cl-stars").textContent = "🏆";
      $("cl-sub").textContent = `${t(cur.project.name)} · ${t(cur.project.vehicle.name)} ${(cur.project.vehicle.mass / 1000).toFixed(1)} t`;
      return;
    }
    $("cl-name").textContent = lname(cur.info);
    $("cl-stars").textContent = starText(starsOf(cur.level));
    $("cl-sub").textContent = (isFull(cur.level) ? "" : `${openLabel(cur.level)} · `) +
      `${t("Project {n}", { n: cur.project.id })}: ${t(cur.project.name)} · ` +
      t("covered {c}% of {n} questions · bridge quiz {b}/{q}", { c: pct(coverage(cur.level)), n: cur.info.n.toLocaleString("en-IN"),
                                                                 b: S.bridgeCorrect[cur.level] || 0, q: BRIDGE_STAR_GOAL });
  }
  function renderChips() {
    const c = $("chips"); c.innerHTML = "";
    if (cur.weekly) return;
    const subs = Object.keys(cur.info.subjects);
    const list = [[null, t("All")]].concat(subs.includes("bridge") ? [["bridge", t("🌉 Bridge quiz")]] : [])
      .concat(subs.filter(s => s !== "bridge").map(s => [s, sname(s)]));
    for (const [s, label] of list) {
      const b = document.createElement("button");
      b.textContent = label + (s ? ` ${cur.info.subjects[s]}` : "");
      if (s === "bridge") b.classList.add("bridge");
      if (s === cur.subject) b.classList.add("on");
      b.onclick = () => setSubject(s);
      c.appendChild(b);
    }
    if (BOOKS && BOOKS.levels[cur.level]) {     // one more tab: the class's NCERT books
      const b = document.createElement("button");
      b.textContent = "📚"; b.title = "NCERT"; b.classList.add("books");
      b.onclick = () => openBooks(cur.level);
      c.appendChild(b);
    }
  }
  // random order, keeping look-alike questions (same first words) apart; `before` = the questions just shown in
  // this class (this tab), which are kept out of the next 10 (the FAILSPAN order rule)
  function spread(items, before = []) {
    const rest = items.slice();
    for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
    // look-alike = same first five words, or half of the words shared (numbers ignored), like engine/spread.py
    const sig = q => { const w = q.q.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
                       return { head: w.slice(0, 5).join(" "), set: new Set(w) }; };
    const alike = (a, b) => {
      if (a.head && a.head === b.head) return true;
      if (Math.min(a.set.size, b.set.size) < 0.5 * Math.max(a.set.size, b.set.size)) return false;   // can't share half
      let both = 0; a.set.forEach(x => { if (b.set.has(x)) both++; });
      const any = a.set.size + b.set.size - both;
      return any > 0 && both / any >= 0.5;
    };
    const sigs = new Map(rest.map(q => [q, sig(q)]));   // worked out once per question (phones stay fast)
    const out = [], recent = before.slice(-10).map(q => ({ q, s: sigs.get(q) || sig(q) }));   // nothing may look like any of the last 10 shown
    while (rest.length) {
      let k = -1, best = 0, bestAt = Infinity;
      for (let j = 0; j < Math.min(300, rest.length) && k < 0; j++) {
        // at = how recently it, or something like it, was shown (higher = later); the same question counts worse than any look-alike
        const s = sigs.get(rest[j]); let at = -1;
        for (let r = recent.length - 1; r >= 0; r--) if (recent[r].q === rest[j]) { at = 100 + r; break; } else if (at < 0 && alike(s, recent[r].s)) at = r;
        const h = out.length < 10 ? before.indexOf(rest[j]) : -1; if (h >= 0) at = 200 + h;   // just shown: not again in the next 10
        if (at < 0) k = j; else if (at < bestAt) { bestAt = at; best = j; }
      }
      if (k < 0) k = best;
      const q = rest.splice(k, 1)[0]; out.push(q); recent.push({ q, s: sigs.get(q) }); if (recent.length > 10) recent.shift();
    }
    return out;
  }
  function setSubject(s) {
    cur.subject = s;
    cur.pool = (UNLOCK_ALL ? cur.all : U.pool(cur.all, openOf(cur.level))).filter(q => s === null || q.s === s);   // open questions only
    // questions not yet answered right come first, so the bank really gets covered
    // the questions just shown in this class are kept out of the next 10 (a pool of 10 or fewer: only the last one)
    const seen = (RECENT[cur.level] || []).slice(cur.pool.length > 10 ? -10 : -1), first = spread(cur.pool.filter(q => !isDone(cur.level, q.i)), seen);
    cur.deck = first.concat(spread(cur.pool.filter(q => isDone(cur.level, q.i)), seen.concat(first).slice(-10)));
    cur.qi = 0; cur.answered = false;
    renderChips(); renderCard();
  }

  // ---------------- question card ----------------
  const shown = q => (getLang() === "bn" && q.bn) ? { q: q.bn[0], o: q.bn[1], e: q.bn[2] || q.e, bn: true } : { q: q.q, o: q.o, e: q.e, bn: false };
  const readsAloud = () => cur && !cur.weekly && [1, 2, 3].includes(cur.level);
  function readQuestion() {
    const q = cur.deck[cur.qi % cur.deck.length]; if (!q) return;
    const v = shown(q);
    speak(`${v.q} ${v.o.map((o, k) => `${k + 1}. ${o}.`).join(" ")}`, v.bn);
  }
  function renderCard() {
    if (!cur || cur.weekly || !cur.deck) return;
    const c = $("card"), q = cur.deck[cur.qi % Math.max(1, cur.deck.length)];
    const seen = RECENT[cur.level] || (RECENT[cur.level] = []); if (q && seen[seen.length - 1] !== q) { seen.push(q); if (seen.length > 10) seen.shift(); }
    if (!q) { c.innerHTML = `<div class="q">${t("No questions here yet.")}</div>`; return; }
    const v = shown(q);
    const done = S.dailyDate === today() ? Math.min(DAILY_GOAL, S.dailyCount) : 0;
    const daily = done >= DAILY_GOAL ? t("Daily challenge done ✓") : t("Daily challenge: {a}/{b} right today", { a: done, b: DAILY_GOAL });
    const note = getLang() === "bn" && !q.bn ? ` <small>${t("(English only)")}</small>` : "";
    const auto = readsAloud() ? `<label><input type="checkbox" id="c-auto" ${S.autoRead ? "checked" : ""}> ${t("Auto-read")}</label>` : "";
    c.innerHTML = `<div class="cbody"><div class="head"><span>${esc(lname(cur.info))} · ${esc(sname(q.s))} · ${t("right = +{n} parts", { n: cur.project.parts_per_correct })}${note}</span>` +
      `<span class="daily">${daily}</span></div>` +
      `<div class="qrow"><div class="q">${esc(v.q)}</div><span class="read"><button id="c-read">${t("🔈 Read")}</button>${auto}</span></div>` +
      `<div class="opts"></div><div class="exp" id="exp"></div></div><div class="cfoot" id="cfoot"></div>`;
    c.querySelector(".cbody").onscroll = moreBelow;
    const opts = c.querySelector(".opts");
    v.o.forEach((o, k) => {
      const b = document.createElement("button");
      b.innerHTML = `<b>${"ABCD"[k]}.</b> ${esc(o)}`;
      b.onclick = () => answer(k);
      opts.appendChild(b);
    });
    $("c-read").onclick = readQuestion;
    if ($("c-auto")) $("c-auto").onchange = e => { S.autoRead = e.target.checked; save(); if (S.autoRead) readQuestion(); else stopSpeech(); };
    cur.answered = false;
    fitCard();
    if (readsAloud() && S.autoRead) readQuestion();
  }
  function answer(k) {
    if (!cur || cur.weekly || cur.answered || !cur.deck || !cur.deck.length) return;
    const openBefore = LV.map(l => openOf(l.l));
    const q =cur.deck[cur.qi % cur.deck.length], v = shown(q), btns = $("card").querySelectorAll(".opts button");
    cur.answered = true;
    btns.forEach((b, i) => { b.disabled = true; if (i === q.a) b.classList.add("right"); });
    S.answered++;
    let line;
    if (k === q.a) {
      S.score += CORRECT_PTS; S.treasury += CORRECT_CASH; S.best = Math.max(S.best, S.score);
      cur.design.parts += cur.project.parts_per_correct;
      S.correct[cur.level] = (S.correct[cur.level] || 0) + 1;
      markDone(cur.level, q.i);
      if (q.s === "bridge") S.bridgeCorrect[cur.level] = (S.bridgeCorrect[cur.level] || 0) + 1;
      dailyTick(); sfx.right();
      line = `<span>${t("✓ Right! +{n} parts.", { n: cur.project.parts_per_correct })} ${esc(v.e)}</span>`;
      setTimeout(flashBuild, 450, cur, cur.project.parts_per_correct);
    } else {
      btns[k].classList.add("wrong");
      S.score = Math.max(0, S.score - WRONG_PTS); S.treasury = Math.max(0, S.treasury - WRONG_CASH);
      sfx.wrong();
      line = `<span>${esc(t("✗ Answer: {a}.", { a: v.o[q.a] }))} ${esc(v.e)}</span>`;
    }
    $("exp").innerHTML = line;
    $("cfoot").innerHTML = `<button class="primary" id="btn-next">${t("Next ▶")}</button>`;     // always in view, under the text
    $("btn-next").onclick = nextQ;
    fitCard();
    if (!UNLOCK_ALL) U.update(LV, S);          // right answers may open the next batch; saved below, never lowered
    announceOpenings(openBefore);
    checkBadges(); save(); hud(); renderInfo(); renderClassbar();
  }
  function nextQ() {
    stopSpeech();
    cur.qi++; renderCard();
  }
  function announceOpenings(before) {
    LV.forEach((l, k) => {
      const now = openOf(l.l), was = before[k];
      if (now.full === was.full && now.count <= was.count) return;
      toast(`🔓 ${esc(now.full ? t("{a} is now fully open!", { a: lname(l) }) : t("{a}: {n} more questions open!", { a: lname(l), n: now.count - was.count }))}`, 3000);
      setTimeout(sfx.unlock, 300); buildMinimap();
    });
  }
  function dailyTick() {
    if (S.dailyDate !== today()) { S.dailyDate = today(); S.dailyCount = 0; }
    S.dailyCount++;
    if (S.dailyCount === DAILY_GOAL) {
      S.streak = S.lastDaily === today(-1) ? S.streak + 1 : S.lastDaily === today() ? S.streak : 1;
      S.lastDaily = today();
      cur.design.parts += DAILY_BONUS_PARTS;
      toast(t("🔥 Daily challenge done! {n}-day streak · +{p} bonus parts", { n: S.streak, p: DAILY_BONUS_PARTS }), 2800);
      sfx.pass();
    }
  }

  // ---------------- weekly challenge: same bridge for everyone this week, fewest parts wins ----------------
  function weeklySpec() {
    const w = weekNo(), base = CAT.projects[w % 5], factor = [1.1, 1.2, 1.3][w % 3];
    const p = JSON.parse(JSON.stringify(base));
    p.vehicle.mass = Math.round(base.vehicle.mass * factor);
    return { w, p, factor };
  }
  function openWeekly() {
    const { w, p, factor } = weeklySpec();
    newWeek(w);
    modal(esc(t("🏆 Weekly Bridge Challenge - week {w}", { w: w % 52 + 1 })),
      `<p>${esc(t("This week everyone builds the same bridge: {p} with a {v} {m} t ({x} × heavier than normal). Parts are free - the fewest parts that pass wins. Your best this week: {b}.",
        { p: t(p.name), v: t(p.vehicle.name), m: (p.vehicle.mass / 1000).toFixed(1), x: factor, b: S.weekly.best === null ? t("none yet") : S.weekly.best }))}</p>` + weeklyBoard(),
      [[t("Start the challenge"), () => { closeModal(); enterWeekly(); }]]);
  }
  // Weekly bests on this device (kids game: nothing leaves the device, so no shared leaderboard). A new week files
  // last week's best into the history; the board shows this week, the last weeks and a 🥇 on the best ever.
  function newWeek(w) {
    if (S.weekly.week === w) return;
    S.weeklyHist = S.weeklyHist || {};
    if (S.weekly.best !== null && S.weekly.week >= 0) S.weeklyHist[S.weekly.week] = S.weekly.best;
    S.weekly = { week: w, best: null, build: [] };
  }
  function bestEver() {
    const all = Object.values(S.weeklyHist || {}).concat(S.weekly.best === null ? [] : [S.weekly.best]);
    return all.length ? Math.min(...all) : null;
  }
  function weeklyBoard() {
    const hist = Object.entries(S.weeklyHist || {}).map(([k, v]) => [Number(k), v]).sort((a, b) => b[0] - a[0]).slice(0, 6);
    if (!hist.length && S.weekly.best === null) return "";
    const top = bestEver(), medal = (v) => (v === top ? " 🥇" : "");
    const rows = (S.weekly.best === null ? "" : `<li><b>${esc(t("This week: {b} parts", { b: S.weekly.best }))}</b>${medal(S.weekly.best)}</li>`)
      + hist.map(([k, v]) => `<li>${esc(t("Week {w}: {b} parts", { w: k % 52 + 1, b: v }))}${medal(v)}</li>`).join("");
    return `<p><b>📅 ${esc(t("Your weekly bests"))}</b></p><ul>${rows}</ul>`;
  }
  function enterWeekly() {
    const { w, p } = weeklySpec(), key = "weekly" + w;
    if (!designs[key]) {
      const d = new Design(CAT, p); d.parts = 9999;
      for (const m of S.weekly.build || []) if (!d.taken(m[0], m[1])) { d.members.push(m); d.parts -= CAT.size_cost[m[3]]; }
      designs[key] = d;
    }
    cur = newCur({ level: key, weekly: true, info: null, project: p, design: designs[key], mat: p.materials[0], size: p.sizes[1] || p.sizes[0] });
    $("card").hidden = true; $("chips").hidden = true; $("btn-bank").hidden = true; $("toolbar").hidden = false;
    $("tabs").hidden = true; $("screen-class").classList.add("weekly"); setTab("b");
    show("class"); renderClassbar(); renderChips(); renderToolbar();
    setMsg(t("Weekly challenge: parts are free. Build with as few parts as you can, then Test."));
    track("level_start", { level: "weekly", week: w });
  }

  // ---------------- build screen ----------------
  const bc = $("build"), bx = bc.getContext("2d");
  let BW = 0, BH = 0;
  function resizeBuild() {
    const r = bc.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    bc.width = Math.max(1, r.width * d); bc.height = Math.max(1, r.height * d);
    bx.setTransform(d, 0, 0, d, 0, 0); BW = r.width; BH = r.height;
  }
  function viewXf() {
    const p = cur.project, ys = p.joints.map(j => j[1]);
    const top = getComputedStyle($("buildinfo")).position === "absolute" ? 88 : 22, bottom = BH - 24;
    const s = Math.min((BW - 40) / p.span, (bottom - top) / (Math.max(...ys) - Math.min(...ys)));
    return { s, ox: (BW - p.span * s) / 2, oy: top + Math.max(...ys) * s };
  }
  function px(x, y) { const v = viewXf(); return [v.ox + x * v.s, v.oy - y * v.s]; }
  function jointAt(mx, my) {
    let best = null, bd = 22;
    cur.project.joints.forEach((j, k) => { const [x, y] = px(j[0], j[1]), d = Math.hypot(x - mx, y - my); if (d < bd) { best = k; bd = d; } });
    return best;
  }
  function memberAt(mx, my, playerOnly) {
    let best = null, bd = 12;
    cur.design.all().forEach((m, k) => {
      if (playerOnly && m[5] < 0) return;
      const [x1, y1] = px(...cur.project.joints[m[0]]), [x2, y2] = px(...cur.project.joints[m[1]]);
      const dx = x2 - x1, dy = y2 - y1, u = Math.max(0, Math.min(1, ((mx - x1) * dx + (my - y1) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x1 + u * dx - mx, y1 + u * dy - my);
      if (d < bd) { best = k; bd = d; }
    });
    return best;
  }
  function nextGuided() {
    for (const st of cur.project.steps) for (const m of st.members) if (!cur.design.taken(m[0], m[1])) return { step: st, m };
    return null;
  }
  function setMsg(m, cls = "") { cur.msg = m; cur.msgClass = cls; renderInfo(); }
  function edited() { cur.test = null; cur.fr = null; save(); renderInfo(); }
  const busy = () => cur && cur.test && cur.test.status === "running";
  // translate a design message (they come from truss.js in English)
  function tmsg(msg) {
    const m = msg.match(/^Need (\d+) parts for size (\w+)/);
    if (m) return t("Need {c} parts for size {s} - answer questions to earn parts.", { c: m[1], s: m[2] });
    return t(msg);
  }

  function renderInfo() {
    if (!cur) return;
    const p = cur.project, d = cur.design;
    let msg = cur.msg, cls = cur.msgClass;
    if (!msg) { msg = cur.guide ? guideLine() : t("Physics: {s}", { s: t(p.lesson) }); cls = ""; }
    const partsTxt = cur.weekly ? `${t("Weekly challenge")} · ${d.partsUsed()}` :
      `${t("Parts {p} (+{n} per right answer)", { p: d.parts, n: p.parts_per_correct })} · ${t("par {p} parts (used {u})", { p: p.par_parts, u: d.partsUsed() })}`;
    $("buildinfo").classList.toggle("hasmsg", !!cur.msg);
    $("buildinfo").innerHTML = `<div class="in"><div class="goal">${esc(t(p.goal))}</div>` +
      `<div class="parts">${partsTxt} · ${esc(t(p.vehicle.name))} ${(p.vehicle.mass / 1000).toFixed(1)} t` +
      `${p.impact !== 1 ? " " + t("× {n} impact", { n: p.impact }) : ""} · ${t("span {n} m", { n: p.span })}</div>` +
      `<div class="msg ${cls}">${esc(msg)}</div></div>`;
  }
  $("buildinfo").onclick = () => $("buildinfo").classList.toggle("open");     // phones show a short version; a tap opens all of it
  function guideLine() {
    const n = nextGuided();
    if (!n) return t("Guide: everything is built - press Test!");
    return t("Guide step {k}/{n}: {s} Glowing joints = next member ({m}).",
      { k: cur.project.steps.indexOf(n.step) + 1, n: cur.project.steps.length, s: t(n.step.text), m: `${matName(n.m[2])} ${n.m[3]}` });
  }

  function renderToolbar() {
    const tb = $("toolbar"), p = cur.project; tb.innerHTML = "";
    const add = (label, fn, on, cls) => { const b = document.createElement("button"); b.onclick = fn;
      const k = cls === "ico" ? label.indexOf(" ") : -1;     // on phones 🗑 and ↶ show only their picture
      if (k > 0) { b.textContent = label.slice(0, k); const w = document.createElement("span"); w.textContent = label.slice(k); b.appendChild(w); b.title = label.slice(k + 1); b.setAttribute("aria-label", b.title); } else b.textContent = label;
       if (on) b.classList.add("on"); if (cls) b.classList.add(cls); tb.appendChild(b); return b; };
    const sep = () => { const s = document.createElement("span"); s.className = "sep"; tb.appendChild(s); };
    p.materials.forEach(m => add(matName(m), () => { cur.mat = m; renderToolbar(); }, cur.mat === m));
    sep();
    p.sizes.forEach(s => add(`${s} (${CAT.size_cost[s]})`, () => { cur.size = s; renderToolbar(); }, cur.size === s));
    sep();
    add(t("🗑 Delete"), () => { cur.del = !cur.del; cur.forces = false; cur.sel = null; setMsg(cur.del ? t("Delete mode: tap a member you built to remove it (parts come back).") : ""); renderToolbar(); }, cur.del, "ico");
    add(t("↶ Undo"), undo, false, "ico");
    add(t("Clear"), () => { if (!busy()) { cur.design.clear(); cur.sel = null; setMsg(t("Cleared - all parts returned.")); edited(); } });
    sep();
    add(t("🔍 Forces"), () => { cur.forces = !cur.forces; cur.del = false; cur.sel = null; cur.fj = null; setMsg(cur.forces ? t("Forces mode: tap a joint to see the pushes and pulls on it.") : ""); renderToolbar(); }, cur.forces);
    add(t("💡 Hint"), hint);
    add(t("▶ Show me"), showMe);
    add(t("🚗 Test bridge"), startTest, false, "go");
  }
  function undo() {
    if (!busy() && cur.design.members.length) { cur.design.remove(cur.design.members.length - 1); sfx.remove(); setMsg(t("Undone - parts returned.")); edited(); }
  }
  function hint() {
    const hs = cur.project.hints;
    const give = () => { setMsg(t("Hint {k}/{n}: {s}", { k: cur.hint + 1, n: hs.length, s: t(hs[cur.hint]) })); cur.hint = (cur.hint + 1) % hs.length; };
    if (cur.hint === hs.length - 1) { track("reward_offered", { kind: "hint" }); offerReward(() => { track("reward_taken", { kind: "hint" }); give(); }); }
    else give();
  }
  function showMe() {
    if (busy()) return;
    const n = nextGuided();
    cur.guide = true; $("btn-guide").classList.add("on");
    if (!n) { setMsg(t("Everything in the guide is built. Press Test bridge!"), "good"); return; }
    const msg = cur.design.add(n.m[0], n.m[1], n.m[2], n.m[3]);
    const label = `${matName(n.m[2])} ${n.m[3]}`;
    if (msg) { setMsg(t("{msg} Next: {m} between the glowing joints.", { msg: tmsg(msg), m: label }), "bad"); return; }
    sfx.place(); cur.mat = n.m[2]; cur.size = n.m[3]; renderToolbar();
    setMsg(t("Built {m} for you. {s}", { m: label, s: t(n.step.text) }), "good"); edited();
  }

  // force arrows at a joint, with the vehicle parked mid-span (or at its spot during a test)
  function forcesAt(j) {
    cur.fj = j;
    if (cur.test && cur.test.result) { cur.fr = cur.test.result; }
    else {
      try { cur.fr = cur.design.solveAt(cur.project.span / 2 + cur.design.vehicleLength() / 2); }
      catch (e) { if (!(e instanceof UnstableStructure)) throw e; cur.fr = null; setMsg(t("The frame can wobble - build more before reading forces."), "bad"); return; }
    }
    setMsg(t("Forces at this joint with the {v} parked mid-span. Blue arrows pull (tension), red arrows push (compression). They balance: ΣF = 0.",
      { v: t(cur.project.vehicle.name) }));
  }

  bc.addEventListener("contextmenu", e => e.preventDefault());
  bc.addEventListener("pointerdown", e => {
    if (!cur || busy()) return;
    const r = bc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (cur.forces) { const j = jointAt(mx, my); if (j !== null) forcesAt(j); return; }
    if (e.button === 2 || cur.del) {
      const k = memberAt(mx, my, true);
      if (k !== null) { cur.design.remove(cur.design.all()[k][5]); sfx.remove(); setMsg(t("Removed - parts returned.")); edited(); }
      return;
    }
    const j = jointAt(mx, my);
    if (j === null) { cur.sel = null; return; }
    if (cur.sel === null) { cur.sel = j; setMsg(t("Now tap the joint at the other end.")); return; }
    if (j === cur.sel) { cur.sel = null; setMsg(""); return; }
    const msg = cur.design.add(cur.sel, j, cur.mat, cur.size);
    if (msg) { setMsg(tmsg(msg), "bad"); sfx.wrong(); }
    else { sfx.place(); setMsg(t("Built {m}.", { m: `${matName(cur.mat)} ${cur.size}` })); edited(); cur.sel = j; }
  });
  bc.addEventListener("pointermove", e => { const r = bc.getBoundingClientRect(); if (cur) cur.mouse = [e.clientX - r.left, e.clientY - r.top]; });

  function startTest() {
    if (busy()) return;
    cur.sel = null; cur.del = false; cur.forces = false; cur.fj = null; renderToolbar();
    cur.test = { x: 0, status: "running", result: null, worst: 0 };
    track("test_start", { level: cur.level });
    stepTest(0);
  }
  function stepTest(dt) {
    const tt = cur && cur.test;
    if (!tt || tt.status !== "running") return;
    const p = cur.project, end = p.span + cur.design.vehicleLength();
    // follow real time (slow phones too) but check the bridge at least every 0.5 m of travel
    const target = Math.min(end, tt.x + end / TEST_SECONDS * Math.min(dt, 1));
    do {
      tt.x = Math.min(target, tt.x + 0.5);
      let r;
      try { r = cur.design.solveAt(tt.x); }
      catch (e) {
        if (!(e instanceof UnstableStructure)) throw e;
        tt.status = "failed"; tt.result = null;
        return finishTest(false, t("Collapsed: the frame can wobble freely. Every road joint must be held up and every joint needs two members that are not in one line."));
      }
      tt.result = r; tt.worst = Math.max(tt.worst, r.maxRatio);
      if (r.failed) { tt.status = "failed"; tt.failIdx = r.worst; return finishTest(false, r.members[r.worst].explanation); }
    } while (tt.x < target);
    if (tt.x >= end) { tt.status = "passed"; finishTest(true); }
  }
  function finishTest(ok, why) {
    const p = cur.project, lvl = cur.level, used = cur.design.partsUsed(), worstPct = (cur.test.worst * 100).toFixed(0);
    if (ok && cur.weekly) {
      const everBefore = bestEver();
      const better = S.weekly.best === null || used < S.weekly.best;
      if (better) S.weekly.best = used;
      const newEver = everBefore !== null && used < everBefore;
      S.vehicles++; sfx.pass(); track("level_complete", { level: "weekly", parts: used });
      setMsg(t("Challenge passed with {u} parts! Your best this week: {b} parts.", { u: used, b: S.weekly.best }), "good");
      modal("🏆 " + esc(t("Weekly challenge")), `<p>${esc(t("Challenge passed with {u} parts! Your best this week: {b} parts.", { u: used, b: S.weekly.best }))}</p>` +
        (better ? `<p><b>${t("New personal best!")}</b></p>` : "") + (newEver ? `<p><b>🥇 ${esc(t("New best ever: {b} parts!", { b: used }))}</b></p>` : "") + weeklyBoard(), [[t("Back to the road"), () => { closeModal(); show("world"); }], [t("Keep improving"), closeModal]]);
    } else if (ok) {
      S.complete[lvl] = true; S.vehicles++;
      S.bestParts[lvl] = Math.min(S.bestParts[lvl] ?? Infinity, used);
      const st = starsOf(lvl);
      sfx.pass(); track("level_complete", { level: lvl, stars: st });
      setMsg(t("Bridge passed! The {v} crossed. Highest load {n}% of breaking.", { v: t(p.vehicle.name), n: worstPct }), "good");
      const nextLv = LV[idxOf(lvl) + 1];
      const toOpen = nextLv && !isFull(nextLv.l)
        ? t("Answer questions here: every 10 right open 10 more questions of the next class, {f} open it fully. Now {c} right.", { f: U.fullAt(LV[idxOf(lvl)]), c: Math.min(U.fullAt(LV[idxOf(lvl)]), S.doneN[lvl] || 0) }) : "";
      modal(t("🎉 Bridge passed!"), `<p style="font-size:30px;text-align:center;margin:4px" class="stars">${starText(st)}</p>
        <p>${t("The {v} crossed safely. The most loaded member reached <b>{n}%</b> of its limit.", { v: esc(t(p.vehicle.name)), n: worstPct })}</p>
        <ul><li>★ ${t("Bridge holds")}</li><li>${used <= p.par_parts ? "★" : "☆"} ${t("Built within par: {u} / {p} parts", { u: used, p: p.par_parts })}</li>
        <li>${(S.bridgeCorrect[lvl] || 0) >= BRIDGE_STAR_GOAL ? "★" : "☆"} ${t("Bridge quiz: {a} / {b} right", { a: S.bridgeCorrect[lvl] || 0, b: BRIDGE_STAR_GOAL })}</li></ul>
        ${toOpen ? `<p>📚 ${esc(toOpen)}</p>` : ""}`,
        [[t("Back to the road"), () => { closeModal(); show("world"); world.focus(lvl); }], [t("Keep improving"), closeModal]]);
    } else {
      sfx.snap(); track("game_over", { level: lvl });
      const n = nextGuided(), member = cur.test.failIdx !== undefined;
      setMsg(t("{why} Strengthen the dark red member (bigger size, stronger material) or add bracing.", { why }), "bad");
      modal(t("💥 The bridge failed"), `<p><b>${esc(why)}</b></p><p>${t(member ? "The broken member is dark red. Hover or tap any member to read its force."
        : "Nothing broke - the frame could move like a mechanism, so it needs more members.")}</p><p>${esc(t(p.hints[0]))}</p>`,
        [[t("Second chance: show the next guided member"), () => { closeModal(); track("reward_offered", { kind: "fix" });
          offerReward(() => { track("reward_taken", { kind: "fix" }); cur.guide = true; $("btn-guide").classList.add("on"); setMsg(n ? guideLine() : t("Your design is complete - make the red member bigger.")); }, "continue"); }],
         [t("Try again"), closeModal]]);
    }
    checkBadges(); save(); hud(); renderClassbar(); buildMinimap();
  }

  function memberColour(k, m) {
    const tt = cur.test;
    if (tt && tt.result) {
      const r = tt.result.members[k];
      if (r.slack) return "#64748b";
      if (r.status === FAILED) return "#7f1d1d";
      return r.status === RED ? "#ef4444" : r.status === YELLOW ? "#facc15" : "#22c55e";
    }
    const c = CAT.materials[m[2]].colour; return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function arrow(x0, y0, x1, y1, col, label) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    bx.strokeStyle = col; bx.fillStyle = col; bx.lineWidth = 3;
    bx.beginPath(); bx.moveTo(x0, y0); bx.lineTo(x1, y1); bx.stroke();
    bx.beginPath(); bx.moveTo(x1, y1); bx.lineTo(x1 - 10 * Math.cos(a - 0.4), y1 - 10 * Math.sin(a - 0.4));
    bx.lineTo(x1 - 10 * Math.cos(a + 0.4), y1 - 10 * Math.sin(a + 0.4)); bx.fill();
    bx.font = "bold 12px Segoe UI, system-ui"; bx.textAlign = "center";
    bx.fillStyle = "rgba(15,23,42,.85)"; const w = bx.measureText(label).width + 8;
    bx.fillRect(x1 + 14 * Math.cos(a) - w / 2, y1 + 14 * Math.sin(a) - 9, w, 16);
    bx.fillStyle = col; bx.fillText(label, x1 + 14 * Math.cos(a), y1 + 14 * Math.sin(a) + 3);
  }
  function drawForces() {
    if (!cur.forces || cur.fj === null || !cur.fr) return;
    const p = cur.project, j = cur.fj, [jx, jy] = px(...p.joints[j]), all = cur.design.all();
    const at = all.map((m, k) => [m, k]).filter(([m]) => m[0] === j || m[1] === j);
    const maxN = Math.max(1, ...at.map(([, k]) => Math.abs(cur.fr.members[k].N)));
    for (const [m, k] of at) {
      const N = cur.fr.members[k].N, other = m[0] === j ? m[1] : m[0];
      if (Math.abs(N) < 1) continue;
      const [ox, oy] = px(...p.joints[other]), L = Math.hypot(ox - jx, oy - jy) || 1, ux = (ox - jx) / L, uy = (oy - jy) / L;
      const len = 18 + 52 * Math.abs(N) / maxN;
      // tension pulls the joint towards the member; compression pushes it away
      if (N > 0) arrow(jx, jy, jx + ux * len, jy + uy * len, "#38bdf8", `${(N / 1000).toFixed(1)} kN`);
      else arrow(jx + ux * len, jy + uy * len, jx, jy, "#f87171", `${(-N / 1000).toFixed(1)} kN`);
    }
    bx.strokeStyle = "#facc15"; bx.lineWidth = 2; bx.beginPath(); bx.arc(jx, jy, 11, 0, 7); bx.stroke();
  }
  const SIZE_W = { S: 2, M: 3, L: 4, XL: 6 };
  function drawBuild(now) {
    if (!cur || !BW) return;
    const p = cur.project, d = cur.design, v = viewXf();
    bx.fillStyle = "#0b1120"; bx.fillRect(0, 0, BW, BH);
    const [bankL] = px(0, 0), [bankR] = px(p.span, 0), deckY = v.oy;
    bx.fillStyle = "#0c4a6e"; bx.fillRect(bankL, deckY + 6, bankR - bankL, BH - deckY);
    bx.fillStyle = "#3f3124"; bx.fillRect(0, deckY, bankL, BH - deckY); bx.fillRect(bankR, deckY, BW - bankR, BH - deckY);
    bx.fillStyle = "#65a30d"; bx.fillRect(0, deckY - 1, bankL, 3); bx.fillRect(bankR, deckY - 1, BW - bankR, 3);
    const hoverM = cur.mouse && !cur.forces ? memberAt(cur.mouse[0], cur.mouse[1], false) : null;
    d.all().forEach((m, k) => {
      const [x1, y1] = px(...p.joints[m[0]]), [x2, y2] = px(...p.joints[m[1]]);
      bx.strokeStyle = memberColour(k, m);
      bx.lineWidth = m[4] === "pylon" ? 8 : SIZE_W[m[3]] + (m[4] === "deck" ? 1 : 0);
      if (cur.test && cur.test.failIdx === k && cur.test.status === "failed") bx.lineWidth += 3;
      bx.beginPath(); bx.moveTo(x1, y1); bx.lineTo(x2, y2); bx.stroke();
      if (k === hoverM) { bx.strokeStyle = "#fff"; bx.lineWidth = 1; bx.beginPath(); bx.moveTo(x1, y1); bx.lineTo(x2, y2); bx.stroke(); }
    });
    const n = cur.guide && nextGuided();
    if (n && !busy()) {
      const [x1, y1] = px(...p.joints[n.m[0]]), [x2, y2] = px(...p.joints[n.m[1]]), pulse = 6 + 4 * Math.sin(now / 180);
      bx.setLineDash([6, 6]); bx.strokeStyle = "rgba(250,204,21,.8)"; bx.lineWidth = 2;
      bx.beginPath(); bx.moveTo(x1, y1); bx.lineTo(x2, y2); bx.stroke(); bx.setLineDash([]);
      for (const [x, y] of [[x1, y1], [x2, y2]]) { bx.fillStyle = "rgba(250,204,21,.35)"; bx.beginPath(); bx.arc(x, y, 8 + pulse, 0, 7); bx.fill(); }
    }
    if (cur.sel !== null && cur.mouse) {
      const [x, y] = px(...p.joints[cur.sel]);
      bx.strokeStyle = "#facc15"; bx.lineWidth = 1; bx.beginPath(); bx.moveTo(x, y); bx.lineTo(...cur.mouse); bx.stroke();
    }
    p.joints.forEach((j, k) => {
      const [x, y] = px(j[0], j[1]), sup = p.supports[String(k)];
      if (sup) {
        bx.fillStyle = "#94a3b8"; bx.beginPath(); bx.moveTo(x, y + 4); bx.lineTo(x - 9, y + 16); bx.lineTo(x + 9, y + 16); bx.fill();
        if (sup === "roller") { bx.beginPath(); bx.arc(x - 5, y + 19, 3, 0, 7); bx.arc(x + 5, y + 19, 3, 0, 7); bx.fill(); }
      }
      bx.fillStyle = k === cur.sel ? "#facc15" : "#f1f5f9"; bx.beginPath(); bx.arc(x, y, k === cur.sel ? 8 : 6, 0, 7); bx.fill();
      bx.strokeStyle = "#0f172a"; bx.lineWidth = 1; bx.stroke();
    });
    const tt = cur.test;
    const vx = tt ? tt.x : (cur.forces && cur.fr ? p.span / 2 + d.vehicleLength() / 2 : null);
    if (vx !== null) {
      const veh = p.vehicle, col = `rgb(${veh.colour.join(",")})`;
      for (const off of veh.axles) {
        const ax = vx - off;
        if (ax < 0 || ax > p.span) continue;
        const [x, y] = px(ax, 0);
        bx.fillStyle = col; bx.fillRect(x - 10, y - 16, 20, 12);
        bx.fillStyle = "#1e293b"; bx.beginPath(); bx.arc(x - 5, y - 3, 3, 0, 7); bx.arc(x + 5, y - 3, 3, 0, 7); bx.fill();
      }
    }
    drawForces();
    if (hoverM !== null && !busy()) {
      const m = d.all()[hoverM];
      let txt = `${matName(m[2])} ${m[4] === "pylon" ? t("pylon") : m[3]}, ${d.length(m[0], m[1]).toFixed(1)} m`;
      if (tt && tt.result) txt += ": " + tt.result.members[hoverM].explanation;
      bx.fillStyle = "rgba(15,23,42,.9)"; bx.font = "12.5px Segoe UI, system-ui";
      const w = Math.min(BW - 16, bx.measureText(txt).width + 14);
      bx.fillRect(8, BH - 30, w, 22); bx.fillStyle = "#e2e8f0"; bx.textAlign = "left"; bx.fillText(txt, 15, BH - 15, BW - 30);
    }
  }

  // ---------------- modals ----------------
  let modalKeys = null;
  function modal(title, html, buttons = []) {
    $("m-title").innerHTML = title; $("m-body").innerHTML = html;
    const f = $("m-foot"); f.innerHTML = "";
    buttons.forEach(([label, fn, cls]) => { const b = document.createElement("button"); b.innerHTML = label; b.onclick = fn; b.className = cls === undefined ? "primary" : cls; f.appendChild(b); });
    f.style.display = buttons.length ? "flex" : "none";
    $("modal").classList.add("show");
  }
  // 08-Nov-2026: the class's NCERT books (game subjects only, no Biology book). Each chapter opens NCERT's own
  // free PDF on ncert.nic.in in a new tab; nothing is copied into the game.
  function openBooks(level) {
    const list = BOOKS && BOOKS.levels[level];
    if (!list) return;
    const html = list.map(b => `<div style="margin:0 0 10px"><b>${esc(b.t)}</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">` +
      Array.from({ length: b.n }, (_, k) => `<a href="${BOOKS.base}${b.c}${String(k + 1).padStart(2, "0")}.pdf" target="_blank" rel="noopener" ` +
        `style="min-width:34px;text-align:center;padding:6px 8px;border-radius:8px;background:#1e3a5f;color:#fff;text-decoration:none">${k + 1}</a>`).join("") +
      `</div></div>`).join("");
    modal("📚 NCERT", `<p style="opacity:.8;margin:0 0 10px">📖 ncert.nic.in</p>${html}`);
    track("books_open", { level: level });
  }
  function closeModal() { $("modal").classList.remove("show"); $("modal").classList.remove("report"); modalKeys = null; }
  $("m-close").onclick = closeModal;
  $("modal").addEventListener("pointerdown", e => { if (e.target === $("modal")) closeModal(); });

  // Q&A Bank: one bank per class, one list per subject and chapter. Practice only (no parts or score);
  // the answer stays hidden until A, B, C or D is tapped.
  async function openBank() {
    const inClass = view === "class" && cur && !cur.weekly;
    const B = { level: inClass ? cur.level : (S.lastBank || LV[Math.max(0, S.start)].l), subject: inClass ? cur.subject : null, chapter: -1, page: 0, list: [], picked: new Map() };
    const per = 5, info = () => LV[idxOf(B.level)];
    const pages = () => Math.max(1, Math.ceil(B.list.length / per));
    const chip = (label, on, fn, cls = "") => { const b = document.createElement("button"); b.textContent = label; b.className = (on ? "on " : "") + cls; b.onclick = fn; return b; };
    const scrollOn = el => { const on = el.querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest", inline: "center" }); };
    function drawBars() {
      const levels = $("bk-levels"), subs = $("bk-subjects"), ch = $("bk-chapter"), lv = info();
      levels.innerHTML = ""; subs.innerHTML = "";
      LV.forEach(l => levels.appendChild(chip(bankName(l), l.l === B.level, () => setLevel(l.l))));
      const names = Object.keys(lv.subjects), ncert = lv.ncert || [];
      subs.appendChild(chip(`${t("All")} ${lv.n.toLocaleString("en-IN")}`, B.subject === null, () => setSub(null)));
      ncert.forEach(s => subs.appendChild(chip(`${sname(s)} ${lv.subjects[s]}`, B.subject === s, () => setSub(s), "ncert")));
      names.filter(s => !ncert.includes(s)).forEach(s => subs.appendChild(chip(`${s === "bridge" ? t("🌉 Bridge quiz") : sname(s)} ${lv.subjects[s]}`, B.subject === s, () => setSub(s), "plus")));
      const chapters = (lv.chapters || {})[B.subject] || [];
      ch.hidden = !chapters.length;
      ch.innerHTML = `<option value="-1">📖 ${esc(t("All"))}</option>` + chapters.map((c, k) => `<option value="${k}"${k === B.chapter ? " selected" : ""}>${esc(c)}</option>`).join("");
      scrollOn(levels); scrollOn(subs);
    }
    function drawPage() {
      const items = B.list.slice(B.page * per, B.page * per + per);
      $("bk-list").innerHTML = items.map((q, k) => {
        const v = shown(q), got = B.picked.get(q.i), open = got !== undefined;
        return `<div class="bankitem"><div class="bq">${B.page * per + k + 1}. ${B.subject === null ? `[${esc(sname(q.s))}] ` : ""}${esc(v.q)}</div>
          <div class="bopts">${v.o.map((o, i) => `<button data-q="${q.i}" data-k="${i}" ${open ? "disabled" : ""} class="${open && i === q.a ? "right" : open && i === got ? "wrong" : ""}"><b>${"ABCD"[i]}.</b> ${esc(o)}</button>`).join("")}</div>
          ${open ? `<div class="be">${esc(t("Answer: {a}", { a: v.o[q.a] }))} · ${esc(v.e)}</div>` : ""}</div>`;
      }).join("");
      $("pg").textContent = t("Page {a} of {b}", { a: (B.page + 1).toLocaleString("en-IN"), b: pages().toLocaleString("en-IN") });
      $("m-title").textContent = `📋 ${bankName(info())} (${B.list.length.toLocaleString("en-IN")})`;
      $("m-body").scrollTop = 0;
    }
    async function fill() {
      const asked = B.level;
      $("bk-list").innerHTML = `<div class="q">…</div>`;
      let all;
      try { all = await loadLevel(B.level); }
      catch (e) {
        if (asked !== B.level || !$("bk-list")) return;
        $("bk-list").innerHTML = `<div class="q">${esc(t("This class needs an internet connection the first time you open it."))}</div>` +
          `<button class="primary" id="bk-retry">${esc(t("🔄 Retry"))}</button>`;
        $("bk-retry").onclick = fill;
        return;
      }
      if (asked !== B.level || !$("bk-list")) return;
      B.list = spread(all.filter(q => (B.subject === null || q.s === B.subject) && (B.chapter < 0 || q.c === B.chapter)));
      B.page = 0;
      drawBars(); drawPage();
    }
    const setLevel = l => { B.level = l; S.lastBank = l; save(); if (!LV[idxOf(l)].subjects[B.subject]) B.subject = null; B.chapter = -1; fill(); };
    const setSub = s => { B.subject = s; B.chapter = -1; fill(); };
    const go = d => { B.page = Math.max(0, Math.min(pages() - 1, B.page + d)); drawPage(); };
    modal("📋", `<div class="bkbar" id="bk-levels"></div><div class="bkbar" id="bk-subjects"></div><select id="bk-chapter" aria-label="📖"></select><div id="bk-list"></div>`, [
      ["⏮", () => go(-1e9), ""], [t("◀ Prev"), () => go(-1)], [`<span id="pg"></span>`, () => {}, ""], [t("Next ▶"), () => go(1)], ["⏭", () => go(1e9), ""]]);
    $("bk-chapter").onchange = e => { B.chapter = +e.target.value; fill(); };
    $("bk-list").onclick = e => {
      const b = e.target.closest("button[data-q]"); if (!b) return;
      const q = +b.dataset.q, k = +b.dataset.k, item = B.list.find(x => x.i === q);
      B.picked.set(q, k); if (k === item.a) sfx.right(); else sfx.wrong();
      const top = $("m-body").scrollTop; drawPage(); $("m-body").scrollTop = top;
    };
    modalKeys = e => { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "PageDown") go(50); else if (e.key === "PageUp") go(-50); };
    await fill();
  }

  function openGuide() {
    cur.guide = !cur.guide; $("btn-guide").classList.toggle("on", cur.guide);
    if (!cur.guide) { setMsg(""); return; }
    const n = nextGuided(), nowStep = n ? cur.project.steps.indexOf(n.step) : cur.project.steps.length;
    const steps = cur.project.steps.map((s, k) => `<li class="${k < nowStep ? "done" : k === nowStep ? "now" : ""}">${esc(t(s.text))}
      <small>(${s.members.length} × ${esc(matName(s.members[0][2]))}${[...new Set(s.members.map(m => m[3]))].map(x => " " + x).join("/")})</small></li>`).join("");
    modal(esc(t("🧭 Guided build: {p}", { p: t(cur.project.name) })), `<p>${esc(t(cur.project.goal))}</p><ol class="steps">${steps}</ol>
      <p>${esc(t("On the bridge, the glowing joints show the next member. Tap them, or press ▶ Show me to place it with your parts. Stuck? 💡 Hint gives three hints in turn."))}</p>
      <p><small>${esc(t(cur.project.tip))}</small></p>`, [[t("Start building"), () => { closeModal(); renderInfo(); }]]);
    renderInfo();
  }

  async function openHandbook() {
    if (!HANDBOOK) { modal(t("📘 Engineering Handbook"), "<p>…</p>"); HANDBOOK = await (await fetch("data/handbook.json")).json(); }
    let sec = 0, query = "";
    const draw = () => {
      const bn = getLang() === "bn";
      const tabs = HANDBOOK.map((s, k) => `<button class="${k === sec && !query ? "on" : ""}" data-s="${k}">${esc(bn ? s.title_bn : s.title)}</button>`).join(" ");
      const rows = [];
      HANDBOOK.forEach((s, k) => s.items.forEach((it, i) => {
        const hit = query ? (it[0] + it[1] + it[2] + it[3]).toLowerCase().includes(query) : k === sec;
        if (hit) rows.push(`<details><summary>Q${s.first + i}. ${esc(bn ? it[2] : it[0])}</summary><p>${esc(bn ? it[3] : it[1])}</p></details>`);
      }));
      $("m-body").innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${tabs}</div>` +
        `<p><small>${esc(t("200 answers from the classic BridgeWorks levels: the physics of trusses, beams, wind, quakes and money."))}</small></p>` +
        (rows.join("") || `<p>${t("No matches.")}</p>`);
      $("m-body").querySelectorAll("button[data-s]").forEach(b => b.onclick = () => { sec = +b.dataset.s; query = ""; $("hb-q").value = ""; draw(); });
    };
    modal(t("📘 Engineering Handbook"), "", [[`<input type="search" id="hb-q" placeholder="${esc(t("Search both languages…"))}">`, () => {}, ""]]);
    $("hb-q").addEventListener("input", e => { query = e.target.value.trim().toLowerCase(); draw(); });
    draw();
  }

  function openProfile() {
    const done = nDone(S), stars = LV.reduce((a, l) => a + starsOf(l.l), 0);
    const badges = BADGES.map(([k, ic, name]) => `<div class="badge ${S.badges[k] ? "got" : ""}"><span class="ic">${S.badges[k] ? ic : "🔒"}</span>${esc(t(name))}</div>`).join("");
    const startName = S.start >= 0 ? esc(lname(LV[S.start])) : "-";   // chosen once, not changed here
    modal(`🏅 ${esc(title())}`, `<p>${esc(t("{a} of 9 bridges built · {b} of 27 stars · {c} right answers · best score {d} · 🔥 {e}-day streak",
        { a: done, b: stars, c: totalCorrect(S).toLocaleString("en-IN"), d: S.best, e: S.streak }))}</p><div class="badges">${badges}</div>
      <p style="margin-top:14px" id="pf-start">${t("My class:")} <b>${startName}</b>
      <small> ${esc(t("- your class opens fully; classes above it open 10 questions at a time."))}</small></p>
      <p><small>${esc(t("Every class above yours shows 10 questions. Every 10 right answers in the class before it open 10 more; 100 right open it fully."))}</small></p>`,
      [[t("📄 Report card"), openReport], [t("Done"), closeModal]]);
  }

  // ---------------- report card (for teachers and parents) ----------------
  function reportRows() {
    return LV.map(l => ({ name: lname(l), stars: starsOf(l.l), bridge: S.complete[l.l] ? t("built") : t("not yet"),
      right: S.correct[l.l] || 0, mastery: `${pct(coverage(l.l))}%`, quiz: S.bridgeCorrect[l.l] || 0,
      parts: S.bestParts[l.l] ?? "-" }));
  }
  function openReport() {
    const rows = reportRows(), date = new Date().toLocaleDateString(getLang() === "bn" ? "bn-IN" : "en-IN");
    const head = [t("Building"), t("Stars"), t("Bridge"), t("Right answers"), t("Covered"), t("Bridge quiz"), t("Best parts")];
    const html = `<p><b>${t("Title")}:</b> ${esc(title())} · <b>${t("Streak")}:</b> ${S.streak} · <b>${t("Total right answers")}:</b> ${totalCorrect(S)} ·
      <b>${t("Bridges built")}:</b> ${nDone(S)}/${LV.length} · <b>${t("Score")}:</b> ${S.score}</p>
      <table class="report"><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr>${rows.map(r => `<tr><td>${esc(r.name)}</td><td class="stars">${starText(r.stars)}</td>
      <td>${r.bridge}</td><td>${r.right}</td><td>${r.mastery}</td><td>${r.quiz}/${BRIDGE_STAR_GOAL}</td><td>${r.parts}</td></tr>`).join("")}</table>`;
    modal(esc(t("📄 Report card - {d}", { d: date })), html, [[t("🖨 Print / Save PDF"), () => window.print()], [t("📋 Copy text"), () => {
      const txt = [`BridgeWorks Campus - ${date}`, `${t("Title")}: ${title()} | ${t("Streak")}: ${S.streak} | ${t("Total right answers")}: ${totalCorrect(S)} | ${t("Bridges built")}: ${nDone(S)}/${LV.length}`,
        head.join("\t")].concat(rows.map(r => [r.name, starText(r.stars), r.bridge, r.right, r.mastery, `${r.quiz}/${BRIDGE_STAR_GOAL}`, r.parts].join("\t"))).join("\n");
      try { navigator.clipboard.writeText(txt).then(() => toast(t("Copied")), () => {}); } catch (e) {}
    }]]);
    $("modal").classList.add("report");
  }

  // ---------------- buttons, keys, loop ----------------
  $("btn-back").onclick = () => { save(); show("world"); if (!cur.weekly) world.focus(cur.level); };
  $("btn-bank").onclick = openBank;
  // the other game (FAILSPAN 3D <-> BridgeWorks 2D) on the player's demand; each keeps its own progress
  // hidden unless FAILSPAN is confirmed available: on stratos.games it can be held back, and the button led to a 404 (25-Dec-2026)
  const onStratos = /stratos/.test(location.hostname);
  const otherUrl = onStratos ? "/play/saiqulmodi-failspan/" : "https://saiqulmodi.github.io/FAILSPAN/";
  const showOther = on => { $("btn-other").style.display = on ? "" : "none"; };
  async function checkOther() {
    showOther(false);
    if (!navigator.onLine) return;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 5000);   // slow = stays hidden
    const opts = { cache: "no-store", signal: ctl.signal };
    try {
      // the site's own game list first, so a held-back game never logs a 404 in the console
      if (onStratos && !(await (await fetch("/games.json", opts)).json()).games.some(g => g.slug === "saiqulmodi-failspan")) return;
      // HEAD goes past sw.js (it only answers GET), so a saved copy can never count as available
      const r = await fetch(otherUrl, Object.assign({ method: "HEAD" }, opts));
      showOther(r.ok && navigator.onLine);
    } catch (e) { /* stays hidden */ } finally { clearTimeout(timer); }
  }
  checkOther();
  window.addEventListener("online", checkOther);
  window.addEventListener("offline", () => showOther(false));
  $("btn-other").onclick = () => {
    try { window.top.location.href = otherUrl; } catch (e) { location.href = otherUrl; }
  };
  $("btn-bankall").onclick = openBank;
  $("btn-guide").onclick = openGuide;
  $("btn-handbook").onclick = openHandbook;
  $("btn-profile").onclick = openProfile;
  $("btn-mute").onclick = () => { S.muted = !S.muted; if (S.muted) stopSpeech(); save(); hud(); };
  $("btn-lang").onclick = () => { S.lang = S.lang === "bn" ? "en" : "bn"; save(); applyLang(); };
  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if ($("modal").classList.contains("show")) { if (e.key === "Escape") closeModal(); else if (modalKeys) modalKeys(e); return; }
    if (view === "world") {
      if (e.key === "ArrowRight") { world.cam += 300; world.clamp(); } else if (e.key === "ArrowLeft") { world.cam -= 300; world.clamp(); }
      return;
    }
    if (view !== "class" || !cur) return;
    if (["1", "2", "3", "4"].includes(e.key)) answer(+e.key - 1);
    else if (e.key === " " || e.key === "Enter") { if (!cur.weekly) { e.preventDefault(); nextQ(); } }
    else if (e.key === "q" || e.key === "Q") openBank();
    else if (e.key === "t" || e.key === "T") startTest();
    else if (e.key === "u" || e.key === "U") undo();
    else if (e.key === "Escape") { if (cur.sel !== null) cur.sel = null; else { save(); show("world"); } }
  });
  window.addEventListener("resize", () => { hud(); if (view === "world") resizeWorld(); if (view === "class") resizeBuild(); });
  // the canvases change size when the question card or chips change, not only on window resize
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => { if (view === "class") resizeBuild(); }).observe(bc);
    new ResizeObserver(() => { if (view === "class") fitCard(); }).observe($("card"));
    new ResizeObserver(() => { if (view === "world") resizeWorld(); }).observe(wc);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(1, (now - last) / 1000); last = now;
    // weak phone: switch off decorations instead of dropping frames
    world.frameMs.push(dt * 1000); if (world.frameMs.length > 120) world.frameMs.shift();
    if (!world.lowFx && world.frameMs.length === 120 && world.frameMs.reduce((a, b) => a + b) / 120 > 34) world.lowFx = true;
    if (view === "world") drawWorld(now);
    else if (view === "class") { stepTest(dt); drawBuild(now); }
    requestAnimationFrame(frame);
  }

  async function boot() {
    S = load(); base = JSON.parse(JSON.stringify(S));
    const [lv, cat, unlock] = await Promise.all([fetch("data/levels.json").then(r => r.json()), fetch("data/projects.json").then(r => r.json()), loadUnlock()]);
    U = unlock;
    LV = lv.levels; NAMES = lv.subject_names; CAT = cat;
    // one time: players from before the new unlock rules keep exactly what they had open (saved at once)
    if (!UNLOCK_ALL && (migrateUnlock(S, hadSave) || U.update(LV, S))) save();
    fetch("data/books.json").then(r => r.json()).then(j => { BOOKS = j; }).catch(() => {});
    world.layout();
    // another tab saved: take its progress in now, keeping this tab's question and screen as they are
    window.addEventListener("storage", e => {
      if (e.key !== KEY || UNLOCK_ALL || !e.newValue) return;
      const stored = readStored(); if (!stored) return;
      const startChanged = syncFrom(stored);
      base = JSON.parse(JSON.stringify(stored));
      if (startChanged && $("screen-start").classList.contains("show")) { closeModal(); world.focus(LV[S.start].l); show("world"); }
      hud();
      if (view === "world") buildMinimap();
      if (view === "class" && cur) { renderClassbar(); renderInfo(); }
    });
    $("loading").remove(); $("app").hidden = false;
    applyLang();
    // opening theme: dominoes from Class 1 down to Expert Engineer, each smaller, then the game starts
    window.BWIntro.play({
      labels: LV.map(lname), title: "🌉 " + t("BridgeWorks Campus"), subtitle: t("The way to your destination"), skipText: t("Skip ▶"),
      click: (k, n) => tone(260 + k * 45, 0.05, "square", 0.05 * (1 - k / (n + 4))),
      freezeAt: new URLSearchParams(location.search).has("introAt") ? +new URLSearchParams(location.search).get("introAt") : null,
      onDone: () => {
        if (S.start < 0) show("start"); else { show("world"); world.focus(LV[unlockedUpTo()].l); }
        requestAnimationFrame(frame);
      },
    });
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  boot().catch(e => {
    $("loading").innerHTML = "Could not load the game. Please check your internet connection and reload.<br>" +
      "গেম লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার লোড করো।<br><button onclick=\"location.reload()\">⟳</button>";
    console.error(e);
  });
})();
