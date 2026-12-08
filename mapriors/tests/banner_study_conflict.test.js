// node mapriors/tests/banner_study_conflict.test.js [page]
// Requirement: the prior-data conflict banner shown after Derive names a historical study as conflicting only when
// that study is out of line with the others, judged as R does it: metafor rstudent() of the REML fit, the
// studentized deleted residual z_i = (y_i - mu_(-i)) / sqrt(v_i + tau2_(-i) + SE(mu_(-i))^2) (Viechtbauer & Cheung
// 2010), flagged when |z_i| > qnorm(0.975). Before this test the banner used z_i = |y_i - map_mu| / map_se: it left
// out the study's own sampling variance v_i (computed as studySE and never used), so with little heterogeneity every
// small study could look like a conflict, and the study itself pulls tau and map_se up, so a real outlier could be
// missed: five homogeneous arms of 30 patients (rstudent |z| at most 1.21) named 2/30 as conflicting (z = 3.43), and
// a 30/100 arm among arms of about 10/100 (rstudent z = 4.73) was not named.
// R oracle (real Rscript): metafor rstudent(rma(yi, vi, method = "REML")) on the yi/vi of the page's own result.
// Only the named studies and their z are compared, not the colour (the colour also uses the Cochran Q p-value).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const RSCRIPT = process.env.RSCRIPT || 'Rscript';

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
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, TextEncoder, crypto: require('crypto').webcrypto,
    Blob: function () {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { sandbox, el, run: s => vm.runInContext(s, sandbox) };
}

let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); } };


const CASES = [
  ['H1 five homogeneous arms of 30 (no study is out of line)', 'binary', [[3, 30], [6, 30], [2, 30], [5, 30], [4, 30]]],
  ['H2 one outlying arm (30/100 among about 10/100)', 'binary', [[10, 100], [12, 100], [11, 100], [30, 100], [9, 100], [13, 100]]],
  ["H3 built-in Crohn's example", 'binary', [[15, 80], [22, 120], [18, 95], [25, 150], [12, 70], [30, 175], [20, 110], [28, 160]]],
  ['H4 k = 2, far apart', 'binary', [[5, 100], [40, 100]]],
  ['H5 k = 2, close', 'binary', [[8, 60], [10, 60]]],
  ['H6 continuous, heterogeneous', 'continuous', [[12.0, 4.0, 40], [18.5, 5.0, 35], [9.0, 3.5, 60], [15.2, 4.5, 50], [21.0, 6.0, 30]]],
  ['H7 continuous, one outlier among precise studies', 'continuous', [[5.2, 2.1, 121], [4.8, 2.3, 123], [5.5, 1.9, 149], [5.1, 2.0, 112], [6.9, 2.2, 189], [5.3, 1.8, 158]]],
];
function pageRun(type, rows) {
  const a = load({ endpointType: type, engineMode: 'quick', wSlider: '20', confLevel: '0.95' });
  a.sandbox.__data = type === 'binary' ? rows.map(([events, n], i) => ({ trial: 'S' + (i + 1), events, n, rate: events / n }))
    : rows.map(([mean, sd, n], i) => ({ trial: 'S' + (i + 1), mean, sd, n }));
  a.run('studies = __data; mapResult = ' + (type === 'binary' ? 'deriveMAPBinary' : 'deriveMAPContinuous') + '(0.8, 0.95); runAutoConflictDetection();');
  const html = a.run("document.getElementById('pdcAutoBanner').innerHTML");
  const named = {};
  for (const m of html.matchAll(/"(S\d+)"[^(]*\(z=(-?[\d.]+)\)/g)) named[m[1]] = parseFloat(m[2]);
  return { html, named, yi: a.run('mapResult.yi'), vi: a.run('mapResult.vi') };
}
const runs = CASES.map(([, type, rows]) => pageRun(type, rows));
const rCode = ['suppressPackageStartupMessages(library(metafor))'];
runs.forEach((p, i) => {
  rCode.push(`f <- rma(c(${p.yi.map(x => x.toPrecision(17)).join(',')}), c(${p.vi.map(x => x.toPrecision(17)).join(',')}), method = "REML", control = list(threshold = 1e-12, maxiter = 1000))`);
  rCode.push(`cat("c${i}", sprintf("%.17g", rstudent(f)$z), "\\n")`);
});
const rf = path.join(os.tmpdir(), 'mapriors_banner_' + process.pid + '.R');
fs.writeFileSync(rf, rCode.join('\n'));
const rr = spawnSync(RSCRIPT, ['--vanilla', rf], { encoding: 'utf8', timeout: 300000 }); fs.unlinkSync(rf);
if (rr.status !== 0) { console.log('FAIL Rscript/metafor not available (set RSCRIPT): ' + (rr.stderr || rr.error)); process.exit(1); }
const R = {};
for (const line of rr.stdout.split(/\r?\n/)) { const p = line.trim().split(/\s+/); if (/^c\d+$/.test(p[0])) R[p[0]] = p.slice(1).map(Number); }
const Z = 1.959963984540054;   // qnorm(0.975)

CASES.forEach(([name], i) => check(name + ': studies named in the banner = metafor rstudent |z| > 1.96, with its |z| to 2 decimals', () => {
  const p = runs[i], z = R['c' + i];
  assert.ok(z && z.length === p.yi.length, 'no R result');
  const want = {};
  z.forEach((v, j) => { if (Math.abs(v) > Z) want['S' + (j + 1)] = Math.abs(v); });
  const got = Object.keys(p.named).sort(), exp = Object.keys(want).sort();
  assert.deepStrictEqual(got, exp, 'page names ' + JSON.stringify(p.named) + '; R |z| > 1.96: ' + JSON.stringify(want) + ' (R z: ' + z.map(v => v.toFixed(3)).join(', ') + ')');
  for (const s of exp) assert.ok(Math.abs(p.named[s] - want[s]) <= 0.005 + 1e-9, s + ' page z ' + p.named[s] + ', R ' + want[s]);
}));
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
