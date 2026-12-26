// Seeded simulation for B9 stop-screening. node validation/b9-stop-screening/simulate.cjs [reps]
// Binormal ranker: relevant score ~ N(d,1), irrelevant ~ N(0,1); AUC = Phi(d/sqrt2). Screening in score order.
"use strict";
const SS = require("../../shared/stop-screening.js");
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(u) { return () => { let a = 0, b = 0; while (a === 0) a = u(); b = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); }; }
const AUC_D = { 0.5: 0, 0.7: 0.7416, 0.85: 1.4657, 0.95: 2.3262 }; // d = sqrt2 * Phi^-1(AUC)
function wilsonUpper(x, n) { if (!n) return 0; const z = 1.6449, p = x / n, d = 1 + z * z / n; return (p + z * z / (2 * n) + z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d; }
function summarise(rows) {
  const early = rows.filter(r => r.saved > 0).length, stops = rows.length, failures = rows.filter(r => r.recall < 0.95).length;
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
  return { stops, early, failures, failureRate: stops ? failures / stops : NaN, upper95: wilsonUpper(failures, stops), meanSavedPct: mean(rows.map(r => r.saved)) * 100, meanRecall: mean(rows.map(r => r.recall)) };
}
function run(o) {
  o = o || {}; const reps = o.reps || 400, N = o.N || 2000, seed = o.seed || 1;
  const prevs = o.prevs || [0.01, 0.03, 0.1, 0.25], aucs = o.aucs || [0.5, 0.7, 0.85, 0.95];
  const rules = {
    rule: L => SS.firstStop(L.labels, { N, step: 10, minScreened: 100, window: 50 }),
    ruleW100: L => SS.firstStop(L.labels, { N, step: 10, minScreened: 100, window: 100 }),
    heur50: L => { for (let n = 50; n <= L.labels.length; n++) { if (n >= 50 && L.labels.slice(n - 50, n).every(v => v === 0) && L.labels.slice(0, n).some(v => v === 1)) return { n }; } return null; },
    heur200: L => { for (let n = 200; n <= L.labels.length; n++) { if (L.labels.slice(n - 200, n).every(v => v === 0) && L.labels.slice(0, n).some(v => v === 1)) return { n }; } return null; },
    heur100: L => { for (let n = 100; n <= L.labels.length; n++) { if (L.labels.slice(n - 100, n).every(v => v === 0) && L.labels.slice(0, n).some(v => v === 1)) return { n }; } return null; }
  };
  const scenarios = [], pooledRows = {}; Object.keys(rules).forEach(k => pooledRows[k] = []);
  let si = 0;
  for (const prev of prevs) for (const auc of aucs) {
    const u = rng(seed * 100003 + (si++) * 7919), nz = normal(u), rows = {}; Object.keys(rules).forEach(k => rows[k] = []);
    let noStop = {}; Object.keys(rules).forEach(k => noStop[k] = 0);
    for (let rep = 0; rep < reps; rep++) {
      const K = Math.max(2, Math.round(prev * N)), items = [];
      for (let i = 0; i < N; i++) items.push({ rel: i < K ? 1 : 0, s: (i < K ? AUC_D[auc] : 0) + nz() });
      items.sort((a, b) => b.s - a.s);
      const labels = items.map(x => x.rel);
      for (const k of Object.keys(rules)) {
        const hit = rules[k]({ labels }); if (!hit) { noStop[k]++; continue; }
        let found = 0; for (let i = 0; i < hit.n; i++) found += labels[i];
        const rec = { recall: found / K, saved: (N - hit.n) / N }; rows[k].push(rec); pooledRows[k].push(rec);
      }
    }
    const sc = { key: { prev, auc, N, K: Math.max(2, Math.round(prev * N)) } };
    for (const k of Object.keys(rules)) { sc[k] = summarise(rows[k]); sc[k].noStop = noStop[k]; }
    scenarios.push(sc);
  }
  const pooled = {}; for (const k of Object.keys(rules)) pooled[k] = summarise(pooledRows[k]);
  return { N, reps, seed, scenarios, pooled };
}
module.exports = { run };
if (require.main === module) {
  const out = run({ reps: +process.argv[2] || 400, seed: +process.argv[3] || 20261223 });
  const f = x => Number.isNaN(x) ? "  -  " : (100 * x).toFixed(1) + "%";
  console.log("N=" + out.N + " reps/scenario=" + out.reps + " seed=" + out.seed);
  console.log("prev  AUC | rule fail (stops/reps) saved | W100 fail | heur50 fail saved | heur100 fail saved");
  for (const s of out.scenarios) console.log([s.key.prev, s.key.auc, "|", f(s.rule.failureRate), "(" + s.rule.stops + ")", s.rule.meanSavedPct.toFixed(1) + "%", "|", f(s.ruleW100.failureRate), "|", f(s.heur50.failureRate), "(" + s.heur50.stops + ")", s.heur50.meanSavedPct.toFixed(1) + "%", "|", f(s.heur100.failureRate), s.heur100.meanSavedPct.toFixed(1) + "%", "|", f(s.heur200.failureRate), s.heur200.meanSavedPct.toFixed(1) + "%", "|", s.rule.early + "/" + s.rule.stops].join(" "));
  for (const k of Object.keys(out.pooled)) console.log("POOLED", k, JSON.stringify(out.pooled[k]));
}
