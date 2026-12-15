// Extracts predictionInterval_Standard from every live Pairwise Pro build (app.js, app.min.js and the HTML builds,
// including -optimized and pairwise-pro-v2_2_evalue (5), which the PI audit harness could not load), runs it with
// THAT BUILD'S OWN Student-t quantile (qt and every function it calls, extracted from the same file), and prints the
// df, the implied quantile and R's qt(0.975, k-1) for k = 1, 2, 3, 10, 13 as JSON. The default must be t with k-1 df
// (Cochrane Handbook v6.5), match R, and give no interval for k < 2 (docs/pi-audit).
// Codex/agy review of #808: an earlier version injected shared/ma-core.js's qt, which hid the wrong qt() of
// -optimized and v2_2_evalue (5) (qt(.975, 9) = 2.4906, R 2.2622).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html', 'pairwise-pro-v2_2_evalue (5).html'];
// R 4.3.3 / 4.6.0: qt(0.975, df)
const R_QT = { 1: 12.7062047361746941, 2: 4.3026527297494619, 9: 2.2621571627982049, 12: 2.1788128296672284 };
const GLOBALS = new Set(['Math', 'Number', 'isFinite', 'isNaN', 'Array', 'Object', 'Error', 'String', 'parseFloat',
  'parseInt', 'if', 'for', 'while', 'return', 'function', 'switch', 'catch']);

function endOf(t, i) {
  const j = t.indexOf('{', t.indexOf(')', i));
  let d = 0, q = null;
  for (let k = j; k < t.length; k++) {
    const c = t[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && t[k + 1] === '/') { k = t.indexOf('\n', k); if (k < 0) return -1; continue; }
    if (c === '/' && t[k + 1] === '*') { k = t.indexOf('*/', k + 2) + 1; if (k <= 0) return -1; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) return k + 1; }
  }
  return -1;
}
// The last standalone declaration of each name wins (page-global functions), and the functions it calls are
// collected recursively from the same file.
function collect(t, roots) {
  const src = new Map(), todo = [...roots];
  while (todo.length) {
    const n = todo.pop();
    if (src.has(n)) continue;
    let last = null;
    for (const m of t.matchAll(new RegExp('(?<![\\w$.])function ' + n.replace(/\$/g, '\\$') + '\\s*\\(', 'g'))) {
      const e = endOf(t, m.index);
      if (e < 0) continue;
      const s = t.slice(m.index, e);
      try { new vm.Script(s); last = s; } catch (_) { /* embedded in a string */ }
    }
    if (!last) { if (roots.includes(n)) return null; continue; }
    src.set(n, last);
    for (const m of last.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) if (!GLOBALS.has(m[1]) && !src.has(m[1])) todo.push(m[1]);
  }
  return [...src.values()].join('\n');
}

const out = {};
for (const b of BUILDS) {
  const text = fs.readFileSync(path.join(root, b), 'utf8');
  const src = collect(text, ['predictionInterval_Standard', 'qt']);
  if (!src) { out[b] = { error: 'function not found' }; continue; }
  const sb = { Math, Number, isFinite, isNaN, NaN, Infinity, Array, Object, Error, TypeError, RangeError, JSON,
    Float64Array, Map, Set, Symbol, console: { log() {}, warn() {}, error() {}, info() {} } };
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  // An HTML build's qt may call a shared engine it loads (AlmStats, AlmTail): load those, in page order.
  for (const m of text.matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"/g)) {
    try { vm.runInContext(fs.readFileSync(path.join(root, '..', 'shared', m[1]), 'utf8'), ctx); } catch (_) { /* DOM-only script */ }
  }
  vm.runInContext(src + '\nthis.__f = predictionInterval_Standard; this.__qt = qt;', ctx);
  const runs = {};
  for (const k of [1, 2, 3, 10, 13]) {
    const theta = 0.2, se = 0.1, tau2 = 0.05;
    const r = ctx.__f(theta, se, tau2, k);
    const half = (r.upper - r.lower) / 2;
    runs[k] = { df: r.df, finite: Number.isFinite(r.lower) && Number.isFinite(r.upper),
      q: Number.isFinite(half) ? half / Math.sqrt(tau2 + se * se) : null,
      q_page: k >= 2 ? ctx.__qt(0.975, k - 1) : null, q_ref: k >= 2 ? R_QT[k - 1] : null };
  }
  out[b] = runs;
}
process.stdout.write(JSON.stringify(out));
