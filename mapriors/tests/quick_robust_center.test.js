// node mapriors/tests/quick_robust_center.test.js [page]
// Requirement: in "Quick normal approximation" mode the continuous robust MAP prior w * N(mu, map_var) +
// (1 - w) * N(vague_mu, vague_var) centres its vague component on the MAP mean, as RBesT robustify() does for a
// normal mixture (its default mean is the prior mean) and as this page's own RBesT-model mode does
// (robustify(mix, weight, summary(mix).mean, ...)). Before this test the vague component was centred at 0
// ("mirrors the binary case", but 0 is not a reference value for a mean on an arbitrary scale): on the built-in UC
// example (means about 5) its vague component sat 3 vague-SDs below the data, the robust mean was 4.10 instead of
// 5.12 and every robust number changed if the outcome was shifted by a constant.
// Checks: the robust mean equals metafor's REML mu (real Rscript); robust mean, SD, interval and ESS are
// translation-equivariant (shift every study mean by c: the robust mean shifts by c, the rest is unchanged).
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


const UC = [[5.2, 2.1, 121], [4.8, 2.3, 123], [5.5, 1.9, 149], [5.1, 2.0, 112], [4.9, 2.2, 189], [5.3, 1.8, 158]];
const HET = [[12.0, 4.0, 40], [18.5, 5.0, 35], [9.0, 3.5, 60], [15.2, 4.5, 50], [21.0, 6.0, 30]];
function fit(rows, shift, w) {
  const a = load({ endpointType: 'continuous', engineMode: 'quick', confLevel: '0.95' });
  a.sandbox.__data = rows.map(([mean, sd, n], i) => ({ trial: 'S' + i, mean: mean + shift, sd, n }));
  return a.run(`studies = __data; mapResult = deriveMAPContinuous(${w}, 0.95);
    ({ mu: mapResult.mu, robust_mu: mapResult.robust_mu, robust_se: mapResult.robust_se, robust_lower: mapResult.robust_lower,
       robust_upper: mapResult.robust_upper, ess_robust: mapResult.ess_robust, ess_map: mapResult.ess_map, vague_mu: mapResult.vague_mu })`);
}
const rCode = ['suppressPackageStartupMessages(library(metafor))'];
for (const [nm, rows] of [['UC', UC], ['HET', HET]]) {
  rCode.push('d <- rbind(' + rows.map(r => 'c(' + r.join(',') + ')').join(',') + ')');
  rCode.push('f <- rma(d[,1], d[,2]^2 / d[,3], method = "REML", control = list(threshold = 1e-12, maxiter = 1000))');
  rCode.push(`cat("${nm}", sprintf("%.17g", as.numeric(f$b)), "\\n")`);
}
const rf = path.join(os.tmpdir(), 'mapriors_robust_' + process.pid + '.R');
fs.writeFileSync(rf, rCode.join('\n'));
const rr = spawnSync(RSCRIPT, ['--vanilla', rf], { encoding: 'utf8', timeout: 300000 }); fs.unlinkSync(rf);
if (rr.status !== 0) { console.log('FAIL Rscript/metafor not available (set RSCRIPT): ' + (rr.stderr || rr.error)); process.exit(1); }
const R = {};
for (const line of rr.stdout.split(/\r?\n/)) { const p = line.trim().split(/\s+/); if (p.length === 2) R[p[0]] = Number(p[1]); }

const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
for (const [nm, rows] of [['UC', UC], ['HET', HET]]) for (const w of [0.8, 0.5]) {
  check(`${nm} w=${w}: robust mean = metafor REML mu (vague component centred on the MAP mean)`, () => {
    const f = fit(rows, 0, w);
    assert.ok(rel(f.robust_mu, R[nm]) < 1e-9, 'robust mean ' + f.robust_mu + ', metafor mu ' + R[nm] + ' (vague mean ' + f.vague_mu + ')');
  });
  for (const c of [100, -37.5]) check(`${nm} w=${w}: shifting every mean by ${c} shifts the robust mean and interval by ${c}; robust SD and ESS unchanged`, () => {
    const f0 = fit(rows, 0, w), f1 = fit(rows, c, w), bad = [];
    if (rel(f1.robust_mu - c, f0.robust_mu) > 1e-9) bad.push('robust mean ' + f0.robust_mu + ' -> ' + f1.robust_mu);
    if (rel(f1.robust_lower - c, f0.robust_lower) > 1e-9 || rel(f1.robust_upper - c, f0.robust_upper) > 1e-9)
      bad.push('robust interval [' + f0.robust_lower + ', ' + f0.robust_upper + '] -> [' + f1.robust_lower + ', ' + f1.robust_upper + ']');
    if (rel(f1.robust_se, f0.robust_se) > 1e-9) bad.push('robust SD ' + f0.robust_se + ' -> ' + f1.robust_se);
    if (rel(f1.ess_robust, f0.ess_robust) > 1e-9) bad.push('robust ESS ' + f0.ess_robust + ' -> ' + f1.ess_robust);
    if (rel(f1.ess_map, f0.ess_map) > 1e-9) bad.push('MAP ESS ' + f0.ess_map + ' -> ' + f1.ess_map + ' (control)');
    assert.ok(!bad.length, bad.join('; '));
  });
}

// Codex review of #842: with both components centred on the MAP mean the mixture variance is w*map_var + (1-w)*vague_var.
// The second-moment form w*(v1+mu^2)+(1-w)*(v2+mu^2)-mu^2 cancels catastrophically at large means: two studies with
// mean 1e8, SD 1, n 100 and w = 0.8 gave robust_var 0 (SD floored to 0.0316) instead of 0.204 (SD 0.451664).
check('large offset (means 1e8): robust SD is the mixture SD sqrt(w*map_var + (1-w)*vague_var), no cancellation', () => {
  const rows = [[1e8, 1, 100], [1e8, 1, 100]];
  const a = load({ endpointType: 'continuous', engineMode: 'quick', confLevel: '0.95' });
  a.sandbox.__data = rows.map(([mean, sd, n], i) => ({ trial: 'S' + i, mean, sd, n }));
  const f = a.run(`studies = __data; mapResult = deriveMAPContinuous(0.8, 0.95);
    ({ robust_se: mapResult.robust_se, map_se: mapResult.map_se })`);
  const want = Math.sqrt(0.8 * 0.005 + 0.2 * 1);
  assert.ok(rel(f.robust_se, want) < 1e-12, 'robust SD ' + f.robust_se + ', mixture SD ' + want);
  const f0 = fit([[0, 1, 100], [0, 1, 100]], 0, 0.8), f1 = fit(rows, 0, 0.8);
  assert.ok(rel(f1.robust_se, f0.robust_se) < 1e-12, 'robust SD at mean 0 ' + f0.robust_se + ', at mean 1e8 ' + f1.robust_se);
});
// Codex review of #842: the SD was floored at sqrt(0.001) = 0.0316, seven times too large for an outcome on a small scale.
check('change of units: the robust SD scales with the outcome (no floor)', () => {
  const f = fit([[5, 0.01, 100], [5, 0.01, 100]], 0, 0.8);
  assert.ok(rel(f.robust_se, Math.sqrt(0.8 * 0.0000005 + 0.2 * 0.0001)) < 1e-9, 'robust SD ' + f.robust_se);
  const u = fit(UC, 0, 0.8), m = fit(UC.map(([a, s, n]) => [a / 1000, s / 1000, n]), 0, 0.8);
  assert.ok(rel(m.robust_se * 1000, u.robust_se) < 1e-6, m.robust_se + ' vs ' + u.robust_se);
});
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
