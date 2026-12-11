// node mapriors/tests/quick_pool_zero_events.test.js [page]
// Requirement: the binary "Quick normal approximation" REML pool equals metafor
//   rma(escalc("PLO", xi = events, ni = n), method = "REML")
// (escalc defaults add = 1/2, to = "only0": 0.5 is added to BOTH the events and the non-events of a study
// with 0 or all events, so that study's n becomes n + 1; other studies are untouched), to 1e-9 for the pooled
// logit mean and its SE and 1e-6 for tau^2. Before this test the page added 0.5 to the events only and kept n,
// so with a zero-event study tau was 0.1635 against metafor's 0.1690 (bug hunt row N7, 4 Dec 2026).
// Runs real Rscript with metafor; fails closed if Rscript or metafor is missing.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const RSCRIPT = process.env.RSCRIPT || 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe';
if (!fs.existsSync(RSCRIPT)) { console.log('FAIL Rscript not found at ' + RSCRIPT + ' (set RSCRIPT)'); process.exit(1); }

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values) {
  const els = new Map();
  const el = id => { if (!els.has(id)) { const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: {}, disabled: false };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const alerts = [];
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert: m => alerts.push(m), console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, TextEncoder, crypto: require('crypto').webcrypto,
    Blob: function () {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { sandbox, alerts, run: s => vm.runInContext(s, sandbox) };
}
// [events, n] per study. Every case except the first two contains a study with 0 or all events
// (the first two are controls: no correction applies, and they matched metafor before the fix too).
const CASES = {
  crohns_demo: [[15, 80], [22, 120], [18, 95], [25, 150], [12, 70], [30, 175], [20, 110], [28, 160]],
  hetero_no_zero: [[2, 100], [30, 90], [8, 120], [45, 100]],
  one_zero_N7: [[0, 40], [3, 50], [1, 45], [6, 60], [2, 38]],
  zero_and_all: [[0, 40], [3, 55], [7, 60], [60, 60], [9, 70]],
  two_zeros: [[0, 25], [0, 30], [4, 40], [2, 35], [5, 50], [1, 28]],
  all_events: [[50, 50], [38, 40], [45, 47], [60, 60], [33, 36]],
  all_zero: [[0, 30], [0, 40], [0, 25]],
  k2_zero_all: [[0, 20], [15, 15]],
  slow_reml: [[33, 33], [22, 22], [11, 11], [1665, 1672], [37, 37], [7, 7]],   // scoring needs more than 50 steps
  zero_hetero: [[0, 100], [20, 60], [5, 90], [40, 80]],
};
function pageFit(rows) {
  const app = load({ endpointType: 'binary', engineMode: 'quick', wSlider: '20', confLevel: '0.95', tauCommSlider: '50' });
  app.sandbox.__data = rows.map(([events, n], i) => ({ trial: 'S' + i, events, n, rate: events / n }));
  app.run('studies = __data; mapResult = deriveMAPBinary(0.8, 0.95);');
  const r = app.run('({ mu: mapResult.mu, se_mu: mapResult.se_mu, tau2: mapResult.tau2 })');
  assert.ok(Number.isFinite(r.mu) && Number.isFinite(r.tau2), 'page did not derive a pool; alerts: ' + app.alerts.join(' | '));
  return r;
}
const rCode = ['suppressPackageStartupMessages(library(metafor))'];
for (const [nm, rows] of Object.entries(CASES)) {
  rCode.push(`d <- rbind(${rows.map(r => 'c(' + r.join(',') + ')').join(',')})`);
  rCode.push('e <- escalc("PLO", xi = d[,1], ni = d[,2])');
  rCode.push('f <- rma(yi, vi, data = e, method = "REML", control = list(threshold = 1e-12, maxiter = 1000))');
  rCode.push(`cat("${nm}", sprintf("%.15e", c(as.numeric(coef(f)), f$se, f$tau2)), "\\n")`);
}
rCode.push('cat("metafor", as.character(packageVersion("metafor")), "\\n")');
const f = path.join(os.tmpdir(), 'mapriors_zero_' + process.pid + '.R');
fs.writeFileSync(f, rCode.join('\n'));
const rr = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 300000 }); fs.unlinkSync(f);
if (rr.status !== 0) { console.log('FAIL Rscript/metafor: ' + (rr.stderr || rr.error)); process.exit(1); }
const R = {};
for (const line of rr.stdout.split(/\r?\n/)) {
  const p = line.trim().split(/\s+/);
  if (p[0] in CASES) R[p[0]] = p.slice(1).map(Number); else if (p[0] === 'metafor') console.log('metafor ' + p[1]);
}
let passed = 0, total = 0;
for (const nm of Object.keys(CASES)) {
  total++;
  try {
    assert.ok(R[nm] && R[nm].length === 3 && R[nm].every(Number.isFinite), 'no R result for ' + nm);
    const p = pageFit(CASES[nm]), [mu, se, tau2] = R[nm];
    const dmu = Math.abs(p.mu - mu), dse = Math.abs(p.se_mu - se), dt = Math.abs(p.tau2 - tau2);
    const msg = `page mu ${p.mu.toFixed(10)} se ${p.se_mu.toFixed(10)} tau2 ${p.tau2.toFixed(8)} | metafor ${mu.toFixed(10)} ${se.toFixed(10)} ${tau2.toFixed(8)} | |d| ${dmu.toExponential(2)} ${dse.toExponential(2)} ${dt.toExponential(2)}`;
    assert.ok(dmu < 1e-9 && dse < 1e-9 && dt < 1e-6, msg);
    passed++; console.log('PASS ' + nm + ': ' + msg);
  } catch (e) { console.log('FAIL ' + nm + ': ' + e.message); }
}
// Codex review of #799: escalc keeps the corrected non-events (n - x + 0.5); taking them as (n + 1) - (x + 0.5) loses the
// 0.5 at very large counts (it gave variances 2 and 1, or NaN). 0/n and n/n mirror each other: both v = 2 + 1/(n + 0.5), mu = 0.
for (const n of [4503599627370496, 9007199254740991]) {
  total++;
  try {
    const p = pageFit([[0, n], [n, n]]);
    assert.ok(Math.abs(p.mu) < 1e-9 && Number.isFinite(p.se_mu), `n ${n}: mu ${p.mu} se ${p.se_mu}`);
    if (n === 4503599627370496) assert.ok(Math.abs(p.se_mu - 36.73680057) < 1e-6, 'se ' + p.se_mu);
    passed++; console.log('PASS n = ' + n);
  } catch (e) { console.log('FAIL n = ' + n + ': ' + e.message); }
}
console.log(`${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
