// Extracts predictionInterval_Standard from every live Pairwise Pro build (app.js, app.min.js and the HTML builds,
// including -optimized and pairwise-pro-v2_2_evalue (5), which the PI audit harness could not load), runs it with the
// Student-t quantile of shared/ma-core.js, and prints the df and implied quantile for k = 1, 2, 3, 10, 13 as JSON.
// The default must be t with k-1 df (Cochrane Handbook v6.5) and no interval for k < 2 (docs/pi-audit).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html', 'pairwise-pro-v2_2_evalue (5).html'];

const core = vm.createContext({ Math, Number, Array, Object, isFinite, isNaN, NaN, Infinity });
core.window = core; core.globalThis = core;
vm.runInContext(fs.readFileSync(path.join(root, '..', 'shared', 'ma-core.js'), 'utf8'), core);
const qt = core.AlmMaCore._qt;

function extract(t, name) {
  const i = t.search(new RegExp('function ' + name + '\\s*\\('));
  if (i < 0) return null;
  const j = t.indexOf('{', t.indexOf(')', i));
  let d = 0, q = null;
  for (let k = j; k < t.length; k++) {
    const c = t[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) return t.slice(i, k + 1); }
  }
  return null;
}

const out = {};
for (const b of BUILDS) {
  const src = extract(fs.readFileSync(path.join(root, b), 'utf8'), 'predictionInterval_Standard');
  if (!src) { out[b] = { error: 'function not found' }; continue; }
  const ctx = vm.createContext({ qt, Math, NaN });
  vm.runInContext(src + '\nthis.__f = predictionInterval_Standard;', ctx);
  const runs = {};
  for (const k of [1, 2, 3, 10, 13]) {
    const theta = 0.2, se = 0.1, tau2 = 0.05;
    const r = ctx.__f(theta, se, tau2, k);
    const half = (r.upper - r.lower) / 2;
    runs[k] = { df: r.df, finite: Number.isFinite(r.lower) && Number.isFinite(r.upper),
      q: Number.isFinite(half) ? half / Math.sqrt(tau2 + se * se) : null, q_ref: k >= 2 ? qt(0.975, k - 1) : null };
  }
  out[b] = runs;
}
process.stdout.write(JSON.stringify(out));
