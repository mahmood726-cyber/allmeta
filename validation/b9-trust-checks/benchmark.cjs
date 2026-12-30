"use strict";
// Seeded-error benchmark for shared/trust-checks.js. Run: node validation/b9-trust-checks/benchmark.cjs
// Writes results.json next to this file. Fixed seeds; no network.
const fs = require("node:fs"), path = require("node:path");
const T = require("../../shared/trust-checks.js");
const DC = require("../../shared/data-checks.js");
const CD = require("../../shared/canonical-datasets.js");
const N = 500, CLEAN = 2000;

function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
const pct = (x, n) => Math.round(1000 * x / n) / 10;
const rate = (x, n) => ({ x, n, pct: pct(x, n) });

// ---- clean simulated integer-scale trial ----
function makeTrial(r, o) {
  o = o || {};
  const hi = [10, 27, 40, 100][Math.floor(r() * 4)], lo = 0;
  const n1 = Math.round(Math.exp(Math.log(o.nLo || 6) + r() * (Math.log(o.nHi || 400) - Math.log(o.nLo || 6)))), n0 = Math.max(8, Math.round(n1 * (0.85 + 0.3 * r())));
  const sd = hi * (0.12 + 0.13 * r()), mu0 = hi * (0.3 + 0.4 * r()), d = o.d !== undefined ? o.d : 0.3 + 0.25 * normal(r);
  const draw = (n, mu) => { const x = []; for (let i = 0; i < n; i++) x.push(Math.min(hi, Math.max(lo, Math.round(mu + sd * normal(r))))); return x; };
  const stat = (x) => { const n = x.length, m = x.reduce((a, b) => a + b, 0) / n, v = x.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1); return { n, m, sd: Math.sqrt(v), S: x.reduce((a, b) => a + b, 0) }; };
  const a = stat(draw(n1, mu0 + d * sd)), b = stat(draw(n0, mu0));
  const dM = r() < 0.5 ? 1 : 2, dS = r() < 0.5 ? 1 : 2;
  const md = a.m - b.m, se = Math.sqrt(a.sd ** 2 / a.n + b.sd ** 2 / b.n);
  const df = se ** 4 / ((a.sd ** 2 / a.n) ** 2 / (a.n - 1) + (b.sd ** 2 / b.n) ** 2 / (b.n - 1)), tc = T.tCrit(df);
  const t = { lo, hi, dM, dS, a, b, md, se, tc, d, eff: md / ((a.sd + b.sd) / 2) };
  t.row = build(t, {});
  return t;
}
function build(t, ov) {
  const f = (v, d) => v.toFixed(d), p = (s) => +s;
  const m1 = ov.m1 !== undefined ? ov.m1 : f(t.a.m, t.dM), m0 = f(t.b.m, t.dM), s1 = ov.sd1 !== undefined ? ov.sd1 : f(t.a.sd, t.dS), s0 = ov.sd0 !== undefined ? ov.sd0 : f(t.b.sd, t.dS);
  const est = ov.est !== undefined ? ov.est : f(t.md, 2), lo = ov.lo !== undefined ? ov.lo : f(t.md - t.tc * t.se, 2), hi = ov.hi !== undefined ? ov.hi : f(t.md + t.tc * t.se, 2);
  return { m1: p(m1), m1Raw: m1, sd1: p(s1), sd1Raw: s1, n1: ov.n1 !== undefined ? ov.n1 : t.a.n, m0: p(m0), m0Raw: m0, sd0: p(s0), sd0Raw: s0, n0: t.b.n, est: p(est), estRaw: est, lo: p(lo), loRaw: lo, hi: p(hi), hiRaw: hi };
}
const codes = (rows, o) => new Set(T.check([rows], o).map((x) => x.code));
const opt = (t, x) => Object.assign({ lo: t.lo, hi: t.hi }, x || {});
const R = {};

// ---- clean false alarms, per check ----
{
  const r = prng(101), c = {}; let tot = 0;
  for (let i = 0; i < CLEAN; i++) { const t = makeTrial(r); tot++; for (const k of codes(t.row, opt(t))) c[k] = (c[k] || 0) + 1; }
  R.cleanOutcome = { trials: tot, flagsByCode: c, anyFlag: rate(Object.values(c).reduce((a, b) => a + b, 0), tot) };
}
// ---- GRIM: planted mean typos ----
{
  const r = prng(202), byN = { "n<10": [0, 0, 0], "10-99": [0, 0, 0], ">=100": [0, 0, 0] }; let caught = 0, trulyImp = 0, caughtImp = 0, dcCaught = 0, anyCaught = 0;
  const bf = new Map();
  for (let i = 0; i < N; i++) {
    const t = makeTrial(r), unit = 10 ** -t.dM, k = (1 + Math.floor(r() * 3)) * (r() < 0.5 ? -1 : 1);
    const wrong = Math.min(t.hi, Math.max(0, t.a.m + k * unit)).toFixed(t.dM), row = build(t, { m1: wrong });
    // brute-force truth: does any integer sum on [0,hi] give this mean at this rounding?
    const key = [t.a.n, t.dM, t.hi].join("|"); if (!bf.has(key)) { const p = 10 ** t.dM, s = new Set(); for (let S = 0; S <= t.a.n * t.hi; S++) { const num = 2 * S * p, dn = Math.floor(num / (2 * t.a.n)), rem = num - dn * 2 * t.a.n; if (rem * 2 < 2 * t.a.n) s.add(dn); else if (rem * 2 > 2 * t.a.n) s.add(dn + 1); else { s.add(dn); s.add(dn + 1); } } bf.set(key, s); }
    const imp = !bf.get(key).has(Math.round(+wrong * 10 ** t.dM)), cs = codes(row, opt(t)), g = cs.has("GRIM_FAIL"), bucket = t.a.n < 10 ? "n<10" : t.a.n < 100 ? "10-99" : ">=100";
    if (g) caught++; if (imp) trulyImp++; if (imp && g) caughtImp++; if (cs.has("GRIM_FAIL") || cs.has("GRIMMER_FAIL")) anyCaught++;
    if (DC.check("continuous", [Object.assign({}, row, { integerScale: true })]).some((x) => x.code === "GRIM")) dcCaught++;
    byN[bucket][0]++; if (g) byN[bucket][1]++; if (imp) byN[bucket][2]++;
  }
  R.grim = { planted: N, caught: rate(caught, N), trulyImpossibleByBruteForce: trulyImp, caughtOfTrulyImpossible: rate(caughtImp, trulyImp), caughtByExistingDataChecksGRIM: rate(dcCaught, N), caughtByGrimOrGrimmer: rate(anyCaught, N),
    byN: Object.fromEntries(Object.entries(byN).map(([k, v]) => [k, { planted: v[0], caught: rate(v[1], v[0]), trulyImpossible: v[2] }])) };
}
// ---- GRIMMER: planted SD typos (mean untouched) ----
{
  const r = prng(303), byN = { "n<10": [0, 0], "10-99": [0, 0], ">=100": [0, 0] }; let caught = 0;
  for (let i = 0; i < N; i++) {
    const t = makeTrial(r), unit = 10 ** -t.dS, k = (1 + Math.floor(r() * 3)) * (r() < 0.5 ? -1 : 1), wrong = Math.max(unit, t.a.sd + k * unit).toFixed(t.dS);
    const g = codes(build(t, { sd1: wrong }), opt(t)).has("GRIMMER_FAIL"), b = t.a.n < 10 ? "n<10" : t.a.n < 100 ? "10-99" : ">=100";
    byN[b][0]++; if (g) { caught++; byN[b][1]++; }
  }
  // small-n exhaustive truth: scale 0-10, n 3..6; brute force every multiset
  const att = {}; for (let n = 3; n <= 6; n++) { const out = []; (function rec(i, min, v) { if (i === n) { const s = v.reduce((a, b) => a + b, 0), m = s / n; out.push([m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1))]); return; } for (let x = min; x <= 10; x++) { v.push(x); rec(i + 1, x, v); v.pop(); } })(0, 0, []); att[n] = out; }
  const rr = prng(304); let imp = 0, hit = 0, sound = 0, seen = 0;
  for (let i = 0; i < N; i++) {
    const n = 3 + Math.floor(rr() * 4), [m, s] = att[n][Math.floor(rr() * att[n].length)], k = (1 + Math.floor(rr() * 3)) * (rr() < 0.5 ? -1 : 1);
    const mr = +m.toFixed(1), sr = +Math.max(0.01, s + k * 0.01).toFixed(2), possible = att[n].some(([mm, ss]) => Math.abs(mm - mr) <= 0.05 + 1e-9 && Math.abs(ss - sr) <= 0.005 + 1e-9), g = !T.grimmer(mr, sr, n, 1, 2, { lo: 0, hi: 10 }).consistent;
    seen++; if (possible && g) sound++; if (!possible) { imp++; if (g) hit++; }
  }
  R.grimmer = { planted: N, caught: rate(caught, N), byN: Object.fromEntries(Object.entries(byN).map(([k, v]) => [k, { planted: v[0], caught: rate(v[1], v[0]) }])),
    smallNExhaustive: { planted: seen, trulyImpossibleByBruteForce: imp, caughtOfTrulyImpossible: rate(hit, imp), falseRejectionsOfPossible: sound } };
}
// ---- SD/SE swap ----
{
  const r = prng(404), both = [0, 0], one = [0, 0], lowN = [0, 0], dcFound = [0, 0];
  for (let i = 0; i < N; i++) {
    const t = makeTrial(r), s1 = (t.a.sd / Math.sqrt(t.a.n)).toFixed(t.dS), s0 = (t.b.sd / Math.sqrt(t.b.n)).toFixed(t.dS);
    const bothC = codes(build(t, { sd1: s1, sd0: s0 }), opt(t)), oneC = codes(build(t, { sd1: s1 }), opt(t));
    both[0]++; if (bothC.has("SE_SD_CONFUSION")) both[1]++; one[0]++; if (oneC.has("SE_SD_CONFUSION")) one[1]++;
    if (t.a.n < 30) { lowN[0]++; if (bothC.has("SE_SD_CONFUSION")) lowN[1]++; }
    // existing data-checks: review set of 10 clean trials + this one with both SDs swapped
    const set = []; for (let j = 0; j < 9; j++) { const u = makeTrial(r); set.push(u.row); } set.push(build(t, { sd1: s1, sd0: s0 }));
    dcFound[0]++; if (DC.check("continuous", set).some((x) => x.code === "SD_TOO_SMALL" && x.rows.indexOf(10) >= 0)) dcFound[1]++;
  }
  R.seSdSwap = { bothArmsSwapped: { planted: both[0], caught: rate(both[1], both[0]) }, bothArmsSwappedN_lt_30: { planted: lowN[0], caught: rate(lowN[1], lowN[0]) }, oneArmSwapped: { planted: one[0], caught: rate(one[1], one[0]) },
    existingDataChecksSD_TOO_SMALL_in_review_of_10_bothArms: rate(dcFound[1], dcFound[0]) };
}
// ---- sign flip and mismatch ----
{
  const r = prng(505), bk = { "|d|<0.1": [0, 0], "0.1-0.3": [0, 0], ">=0.3": [0, 0] }; let caught = 0, anyc = 0;
  for (let i = 0; i < N; i++) {
    const t = makeTrial(r), f = (v) => (-v).toFixed(2), row = build(t, { est: f(t.md), lo: f(t.md + t.tc * t.se), hi: f(t.md - t.tc * t.se) }), cs = codes(row, opt(t));
    const a = Math.abs(t.eff), b = a < 0.1 ? "|d|<0.1" : a < 0.3 ? "0.1-0.3" : ">=0.3"; bk[b][0]++; if (cs.has("SIGN_FLIP")) { caught++; bk[b][1]++; } if (cs.has("SIGN_FLIP") || cs.has("EST_MISMATCH")) anyc++;
  }
  // clean ANCOVA-style: est = MD + N(0, 0.3 SE); without and with the adjusted switch
  const ra = prng(506); let faNo = 0, faAdj = 0, faSignNo = 0;
  for (let i = 0; i < CLEAN; i++) { const t = makeTrial(ra), e = (t.md + 0.3 * t.se * normal(ra)).toFixed(2), row = build(t, { est: e }); const c1 = codes(row, opt(t)), c2 = codes(row, opt(t, { adjusted: true })); if (c1.has("SIGN_FLIP") || c1.has("EST_MISMATCH")) faNo++; if (c1.has("SIGN_FLIP")) faSignNo++; if (c2.has("SIGN_FLIP") || c2.has("EST_MISMATCH")) faAdj++; }
  R.signFlip = { planted: N, caughtSignFlip: rate(caught, N), caughtSignOrMismatch: rate(anyc, N), byAbsStandardisedEffect: Object.fromEntries(Object.entries(bk).map(([k, v]) => [k, { planted: v[0], caught: rate(v[1], v[0]) }])),
    cleanAdjustedAnalyses: { trials: CLEAN, falseAlarmAnyEffectFlag_adjustedSwitchOff: rate(faNo, CLEAN), falseAlarmSignFlipOnly_adjustedSwitchOff: rate(faSignNo, CLEAN), falseAlarm_adjustedSwitchOn: rate(faAdj, CLEAN) } };
}
// ---- fabricated baselines (Carlisle-style) ----
{
  const out = {};
  function baseline(r, k, shrink, rho, n) {
    const rows = []; const f = normal(r);
    for (let v = 0; v < k; v++) {
      const mu = 30 + 40 * r(), sd = 5 + 10 * r(), z = Math.sqrt(rho) * f + Math.sqrt(1 - rho) * normal(r), se = sd * Math.sqrt(2 / n);
      const d = shrink === 1 ? z * se : shrink * se * normal(r), sd1 = sd * (1 + normal(r) / Math.sqrt(2 * (n - 1))), sd0 = sd * (1 + normal(r) / Math.sqrt(2 * (n - 1)));
      const a1 = (mu + d / 2).toFixed(1), a0 = (mu - d / 2).toFixed(1); rows.push({ m1: +a1, m1Raw: a1, sd1: +sd1.toFixed(1), n1: n, m0: +a0, m0Raw: a0, sd0: +sd0.toFixed(1), n0: n });
    }
    return rows;
  }
  for (const k of [4, 8, 12, 20]) {
    const r = prng(600 + k), o = { k };
    let fa = 0, faC = 0, fa05 = 0, similar30 = 0, similar60 = 0;
    for (let i = 0; i < CLEAN; i++) { const n = 40 + Math.floor(r() * 200); if (T.carlisle(baseline(r, k, 1, 0, n).map(T.baselineP), { alpha: 0.01 }).flag) fa++; if (T.carlisle(baseline(r, k, 1, 0, n).map(T.baselineP), { alpha: 0.05 }).flag) fa05++; if (T.carlisle(baseline(r, k, 1, 0.5, n).map(T.baselineP), { alpha: 0.01 }).flag) faC++; }
    for (let i = 0; i < N; i++) { const n = 40 + Math.floor(r() * 200); if (T.carlisle(baseline(r, k, 0.1, 0, n).map(T.baselineP), { alpha: 0.01 }).flag) similar30++; if (T.carlisle(baseline(r, k, 0.3, 0, n).map(T.baselineP), { alpha: 0.01 }).flag) similar60++; }
    out["k=" + k] = { cleanFalseAlarm_independent_alpha01: rate(fa, CLEAN), cleanFalseAlarm_independent_alpha05: rate(fa05, CLEAN), cleanFalseAlarm_rho05_alpha01: rate(faC, CLEAN), planted_differences_shrunk_to_0p1_of_expected_caught: rate(similar30, N), planted_shrunk_to_0p3_caught: rate(similar60, N) };
  }
  // too-different fabrication: arms differ by 2.5x expected
  const r2 = prng(650); out.tooDifferent_k8_x2p5 = (() => { let c = 0; for (let i = 0; i < N; i++) { const n = 40 + Math.floor(r2() * 200), rows = baseline(r2, 8, 2.5, 0, n); if (T.carlisle(rows.map(T.baselineP), { alpha: 0.01 }).flag) c++; } return rate(c, N); })();
  R.carlisle = out;
}
// ---- SD impossible for the scale ----
{
  const r = prng(707); let c = 0, imp = 0, hit = 0;
  for (let i = 0; i < N; i++) { const t = makeTrial(r), mult = 2 + 2 * r(), sd = (t.a.sd * mult).toFixed(t.dS), row = build(t, { sd1: sd }), g = codes(row, opt(t)).has("SD_IMPOSSIBLE_FOR_SCALE"); if (g) c++; const mx = T.sdBounds(t.a.m, 0, t.a.n, t.dM, t.dS, { lo: t.lo, hi: t.hi }).maxSd; if (+sd > mx + 0.005) { imp++; if (g) hit++; } }
  R.sdScale = { planted: N, caught: rate(c, N), trulyAboveBound: imp, caughtOfTrulyAboveBound: rate(hit, imp) };
}
// ---- real fixtures: published 2x2 data in the repo (OR reported to 2 decimals) ----
{
  const rows = []; Object.values(CD.DATASETS).forEach((d) => { (d.binary_2x2 || []).forEach((s) => { if (s.n_T > 0 && s.n_C > 0) rows.push({ ev1: s.events_T, n1: s.n_T, ev0: s.events_C, n0: s.n_C }); }); });
  const withEst = (s, e) => Object.assign({}, s, { est: +e.toFixed(2), estRaw: e.toFixed(2), measure: "OR" });
  const orOf = (s) => { const z = s.ev1 === 0 || s.ev0 === 0 || s.n1 === s.ev1 || s.n0 === s.ev0, cc = z ? 0.5 : 0; return ((s.ev1 + cc) * (s.n0 - s.ev0 + cc)) / ((s.n1 - s.ev1 + cc) * (s.ev0 + cc)); };
  const noZero = rows.filter((s) => s.ev1 > 0 && s.ev0 > 0 && s.n1 > s.ev1 && s.n0 > s.ev0 && Math.abs(Math.log(orOf(s))) > 0.05);
  let fa = 0; rows.forEach((s) => { if (T.effectVsData(withEst(s, orOf(s))).flag) fa++; });
  const r = prng(808); let flip = 0, mism = 0;
  for (let i = 0; i < N; i++) { const s = noZero[Math.floor(r() * noZero.length)], e = orOf(s); if (T.effectVsData(withEst(s, 1 / e)).code === "SIGN_FLIP") flip++; const m = e * (1.3 + 0.7 * r()) * (r() < 0.5 ? 1 : 1); if (T.effectVsData(withEst(s, m)).flag) mism++; }
  R.realBinaryFixtures = { source: "shared/canonical-datasets.js binary_2x2 (published 2x2 tables)", trialsTotal: rows.length, trialsWithNoZeroCellAndOR_not_1: noZero.length, cleanFalseAlarm: rate(fa, rows.length), plantedSignFlip_OR_to_1_over_OR: rate(flip, N), plantedEstimateInflated_x1p3_to_x2: rate(mism, N) };
}
R.N = N; R.cleanTrials = CLEAN; R.generator = "integer-scale trials (scale 0-10/27/40/100, n 6-400 per arm, d ~ N(0.3, 0.25), 1-2 decimals); seeds fixed";
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(R, null, 2));
console.log(JSON.stringify(R, null, 2));
