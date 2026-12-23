"use strict";
// Fail-first tests for shared/trust-checks.js (B9 INSPECT-SR computable checks) and its wiring in inspect-sr/index.html.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const T = require("../shared/trust-checks.js");
const root = path.resolve(__dirname, "..");

function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Independent brute force: which reported means (d decimals) can n whole-number scores produce? Enumerate the SUM.
function bruteGrim(n, d, lo, hi, items) {
  const N = n * (items || 1), p = 10 ** d, ok = new Set();
  for (let S = N * lo; S <= N * hi; S++) {
    const num = 2 * S * p;                       // S/N*p = num/(2N)
    const down = Math.floor(num / (2 * N)), rem = num - down * 2 * N;   // exact integer division
    if (rem * 2 < 2 * N) ok.add(down); else if (rem * 2 > 2 * N) ok.add(down + 1); else { ok.add(down); ok.add(down + 1); } // tie: either convention
  }
  return ok;
}

test("GRIM is exact: matches brute-force enumeration of sums for every reportable mean (n 1..80, 1-2 decimals, scale 0-10)", () => {
  let cells = 0;
  for (const d of [1, 2]) for (let n = 1; n <= 80; n++) {
    const ok = bruteGrim(n, d, 0, 10, 1);
    for (let M = 0; M <= 10 * 10 ** d; M++) {
      const got = T.grim(M / 10 ** d, n, d, { lo: 0, hi: 10 }).consistent;
      assert.equal(got, ok.has(M), `n=${n} d=${d} mean=${M / 10 ** d}`);
      cells++;
    }
  }
  assert.ok(cells > 10000);
});
test("GRIM multi-item scales (items = 4) match brute force; textbook cases", () => {
  for (let n = 1; n <= 30; n++) { const ok = bruteGrim(n, 2, 1, 7, 4); for (let M = 100; M <= 700; M++) assert.equal(T.grim(M / 100, n, 2, { items: 4, lo: 1, hi: 7 }).consistent, ok.has(M), `n=${n} M=${M}`); }
  assert.equal(T.grim(5.19, 28, 2).consistent, false);   // Brown & Heathers style: 28 integers cannot give 5.19
  assert.equal(T.grim(5.18, 28, 2).consistent, true);    // 145/28 = 5.1786
});

// brute force the attainable (mean, sd) pairs of n integers in [0,K]
function bruteSet(n, K) {
  const out = []; (function rec(i, min, vals) { if (i === n) { const s = vals.reduce((a, b) => a + b, 0), m = s / n, v = vals.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1); out.push([m, Math.sqrt(v)]); return; } for (let x = min; x <= K; x++) { vals.push(x); rec(i + 1, x, vals); vals.pop(); } })(0, 0, []);
  return out;
}
test("GRIMMER is SOUND: every (mean, SD) pair attainable by whole-number data is accepted (n 2..7, scale 0-6, 1-2 decimals)", () => {
  let tested = 0;
  for (let n = 2; n <= 7; n++) for (const [m, s] of bruteSet(n, 6)) for (const [dM, dS] of [[1, 2], [2, 2], [1, 1]]) {
    const mr = +m.toFixed(dM), sr = +s.toFixed(dS);
    assert.equal(T.grimmer(mr, sr, n, dM, dS, { lo: 0, hi: 6 }).consistent, true, `n=${n} mean=${mr} sd=${sr}`);
    tested++;
  }
  assert.ok(tested > 5000);
});
test("GRIMMER completeness against brute force is high but not exact (honest bound)", () => {
  let imposs = 0, caught = 0;
  for (let n = 3; n <= 6; n++) {
    const att = bruteSet(n, 5), has = (mr, sr, dM, dS) => att.some(([m, s]) => Math.abs(m - mr) <= 0.5 * 10 ** -dM + 1e-9 && Math.abs(s - sr) <= 0.5 * 10 ** -dS + 1e-9);
    for (let M = 0; M <= 50; M++) for (let S = 0; S <= 300; S += 3) {
      const mr = M / 10, sr = S / 100; if (!has(mr, sr, 1, 2)) { imposs++; if (!T.grimmer(mr, sr, n, 1, 2, { lo: 0, hi: 5 }).consistent) caught++; }
    }
  }
  assert.ok(imposs > 1000);
  assert.ok(caught / imposs > 0.9, `caught ${caught}/${imposs}`);
});
test("SD bound for a scale equals the brute-force maximum SD (Popoviciu is tight at the extremes)", () => {
  for (const n of [4, 6, 8]) {
    let mx = 0; for (const [m, s] of bruteSet(n, 4)) if (Math.abs(m - 2) < 1e-12) mx = Math.max(mx, s);
    const b = T.sdBounds(2, 0, n, 2, 2, { lo: 0, hi: 4 });
    assert.ok(Math.abs(b.maxSd - mx) < 1e-9, `n=${n} brute ${mx} bound ${b.maxSd}`);
    assert.equal(T.sdBounds(2, mx, n, 2, 4, { lo: 0, hi: 4 }).ok, true);
    assert.equal(T.sdBounds(2, mx + 0.1, n, 2, 2, { lo: 0, hi: 4 }).ok, false);
  }
  assert.equal(T.sdBounds(12, 3, 20, 1, 1, { lo: 0, hi: 10 }).ok, false);   // mean outside the scale
});
test("SD vs reported min-max range", () => {
  assert.equal(T.sdRange(5, 10, 3, 9, 2, 0).ok, false);   // range 6 allows SD <= 6*sqrt(10/36)=3.16
  assert.equal(T.sdRange(3, 10, 3, 9, 2, 0).ok, true);
  assert.equal(T.sdRange(0.2, 10, 0, 10, 2, 0).ok, false); // range 10 needs SD >= 10/sqrt(18)=2.36
});

test("t distribution anchors (tables: t.975 with df 5, 10, 30)", () => {
  assert.ok(Math.abs(T.tCrit(5) - 2.570582) < 1e-5); assert.ok(Math.abs(T.tCrit(10) - 2.228139) < 1e-5); assert.ok(Math.abs(T.tCrit(30) - 2.042272) < 1e-5);
  assert.ok(Math.abs(T.tTwoSidedP(1.959964, 1e7) - 0.05) < 1e-5);
});

test("baselineP: equal groups give p = 1; known Welch case; proportions", () => {
  assert.ok(Math.abs(T.baselineP({ m1: 50, sd1: 10, n1: 40, m0: 50, sd0: 10, n0: 40 }) - 1) < 1e-9);
  // t = 2/sqrt(2*100/40)= 0.894, df 78 -> p ~ 0.374 (independent: normal approx 0.371)
  const p = T.baselineP({ m1: 52, sd1: 10, n1: 40, m0: 50, sd0: 10, n0: 40 }); assert.ok(p > 0.36 && p < 0.39, String(p));
  const pb = T.baselineP({ ev1: 30, n1: 100, ev0: 30, n0: 100 }); assert.ok(Math.abs(pb - 1) < 1e-9);
});
test("Carlisle: uniform p values keep alpha, extreme sets are flagged in the right direction", () => {
  const r = prng(7); let fa = 0; const R = 4000;
  for (let i = 0; i < R; i++) if (T.carlisle(Array.from({ length: 8 }, r)).flag) fa++;
  assert.ok(fa / R < 0.02, "false alarm " + fa / R);
  const sim = T.carlisle([0.97, 0.99, 0.95, 0.93, 0.98, 0.96, 0.9, 0.99]); assert.equal(sim.flag, true); assert.equal(sim.direction, "too similar");
  const dif = T.carlisle([0.001, 0.004, 0.0002, 0.03, 0.002]); assert.equal(dif.flag, true); assert.equal(dif.direction, "too different");
  assert.equal(T.carlisle([0.3]).applicable, false);
});

test("effect vs data: sign flip, mismatch, adjusted tolerance; binary OR", () => {
  const base = { m1: 12.4, sd1: 5, n1: 60, m0: 15.1, sd0: 5.2, n0: 58, est: -2.7, lo: -4.5, hi: -0.9 };
  assert.equal(T.effectVsData(base).flag, false);
  assert.equal(T.effectVsData({ ...base, est: 2.7, lo: 0.9, hi: 4.5 }).code, "SIGN_FLIP");
  assert.equal(T.effectVsData({ ...base, est: -1.5, lo: -3.3, hi: 0.3 }).code, "EST_MISMATCH");
  assert.equal(T.effectVsData({ ...base, est: -1.5, lo: -3.3, hi: 0.3 }, { adjusted: true }).flag, false);
  const b = { ev1: 20, n1: 100, ev0: 35, n0: 100, est: 0.4, measure: "OR" };  // OR = 20*65/(80*35)=0.464
  assert.equal(T.effectVsData({ ...b, est: 0.46 }).flag, false);
  assert.equal(T.effectVsData({ ...b, est: 2.15 }).code, "SIGN_FLIP");
});
test("SE entered as SD is flagged through the CI; ANCOVA-narrower CI is not", () => {
  const r = { m1: 30, sd1: 10, n1: 100, m0: 25, sd0: 10, n0: 100, est: 5, lo: 2.2, hi: 7.8 };   // implied SE 1.414, CI SE 1.43
  assert.equal(T.seSdConfusion(r).flag, false);
  assert.equal(T.seSdConfusion({ ...r, sd1: 1, sd0: 1 }).flag, true);          // SE typed as SD in both arms
  assert.equal(T.seSdConfusion({ ...r, lo: 2.9, hi: 7.1 }).flag, false);       // adjusted analysis, CI ~0.75 as wide
});
test("check(): clean row is silent; planted GRIM/GRIMMER/sign/baseline errors give the right codes", () => {
  const clean = { label: "A", m1: 4.1, m1Raw: "4.10", sd1: 1.2, sd1Raw: "1.20", n1: 30, m0: 3.5, m0Raw: "3.50", sd0: 1.3, sd0Raw: "1.30", n0: 30 };
  const clean2 = { ...clean, m1: 4.1, m1Raw: "4.10" };
  assert.ok(T.grim(4.1, 30, 2).consistent);
  const g = T.check([{ ...clean, m1: 4.11, m1Raw: "4.11" }], { lo: 1, hi: 7 });
  assert.ok(g.some((x) => x.code === "GRIM_FAIL"), JSON.stringify(g));
  const sdbad = T.check([{ ...clean, sd1: 4.9, sd1Raw: "4.90" }], { lo: 1, hi: 7 });
  assert.ok(sdbad.some((x) => x.code === "SD_IMPOSSIBLE_FOR_SCALE"));
  assert.ok(T.check([{ ...clean2, est: 0.6, lo: 0.1, hi: 1.1 }], {}).every((x) => x.code !== "SIGN_FLIP"));
  assert.ok(T.check([{ ...clean2, est: -0.6, estRaw: "-0.60", lo: -1.1, hi: -0.1 }], {}).some((x) => x.code === "SIGN_FLIP"));
  const base = Array.from({ length: 8 }, (_, i) => ({ m1: 50 + i * 0.01, sd1: 10, n1: 100, m0: 50, sd0: 10, n0: 100 }));
  assert.ok(T.check([], { baseline: base }).some((x) => x.code === "BASELINE_TOO_SIMILAR"));
  assert.deepEqual(T.check([], { baseline: base.slice(0, 1) }), []);
  assert.equal(T.CHECK_FOR.GRIM_FAIL, "4.8");
});

test("benchmark RESULTS exist and report per-check catch and false-alarm rates", () => {
  const f = path.join(root, "validation", "b9-trust-checks", "RESULTS.md");
  assert.ok(fs.existsSync(f), "RESULTS.md missing");
  const t = fs.readFileSync(f, "utf8");
  for (const w of ["GRIM", "GRIMMER", "Carlisle", "sign", "false-alarm", "scrutiny"]) assert.match(t, new RegExp(w, "i"));
  const j = JSON.parse(fs.readFileSync(path.join(root, "validation", "b9-trust-checks", "results.json"), "utf8"));
  assert.equal(j.N, 500);
});

test("wired into inspect-sr: script loaded, panel present, labelled controls, 390px-safe CSS, existing pooling untouched", () => {
  const h = fs.readFileSync(path.join(root, "inspect-sr", "index.html"), "utf8");
  assert.match(h, /<script src="\.\.\/shared\/benford-v1\.js"><\/script>/);
  assert.match(h, /<script src="\.\.\/shared\/data-checks\.js"><\/script>/);
  assert.match(h, /<script src="\.\.\/shared\/trust-checks\.js"><\/script>/);
  assert.match(h, /id="tc-outcome"/); assert.match(h, /id="tc-baseline"/); assert.match(h, /id="tc-out"[^>]*role="status"/);
  assert.match(h, /<label[^>]*for="tc-outcome"/); assert.match(h, /<label[^>]*for="tc-baseline"/);
  assert.match(h, /\.tc textarea\s*\{[^}]*max-width:\s*100%/);
  assert.match(h, /AlmMaCore\.pool/);
});

test("page behaviour: typing rows into the panel renders flags, bad lines and persistence fields", () => {
  const vm = require("node:vm");
  const els = {}, el = () => ({ value: "", innerHTML: "", textContent: "", checked: false, style: {}, addEventListener(t, f) { (this.l = this.l || {})[t] = f; }, setAttribute() {}, getAttribute() { return null; } });
  const document = { getElementById: (id) => els[id] || (els[id] = el()), getElementsByName: () => [], querySelectorAll: () => [], createElement: el, body: el() };
  const saved = []; const sb = { document, console, Math, JSON, Date, localStorage: { getItem() { return null; }, setItem(k, v) { saved.push(v); } }, confirm() { return false; } };
  sb.window = sb; vm.createContext(sb);
  for (const f of ["ma-core", "benford-v1", "data-checks", "trust-checks"]) vm.runInContext(fs.readFileSync(path.join(root, "shared", f + ".js"), "utf8"), sb);
  for (const m of fs.readFileSync(path.join(root, "inspect-sr", "index.html"), "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], sb);
  const type = (id, v) => { els[id].value = v; els[id].l.input({ target: els[id] }); };
  type("tc-outcome", "PHQ, 8.41, 4.10, 52, 9.90, 4.30, 50, 1.5, -0.3, 3.3\nbroken");
  type("tc-lo", "0"); type("tc-hi", "27");
  const h = els["tc-out"].innerHTML;
  assert.match(h, /GRIM_FAIL/); assert.match(h, /SIGN_FLIP/); assert.match(h, /Line 2 not read/); assert.match(h, /check 4\.8/);
  assert.ok(saved.some((s) => s.includes("8.41")), "panel input persisted");
  type("tc-outcome", "PHQ, 8.40, 4.10, 52, 9.90, 4.30, 50");
  assert.match(els["tc-out"].innerHTML, /No flags/);
  type("tc-outcome", "<img src=x onerror=1>, 8.41, 4.10, 52, 9.90, 4.30, 50"); // label is not echoed as HTML
  assert.ok(!/<img/.test(els["tc-out"].innerHTML));
});
