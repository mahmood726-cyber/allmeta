'use strict';
// The network model of the page (fitReferenceNetworkModel, used by runNetworkMetaAnalysis) must not depend on
// the unit of the outcome: multiplying every effect and standard error by c must multiply every estimate and
// standard error by c and nothing else.
//   node dev/tests/network_unit_free.test.cjs [path/to/ipd-meta-pro.html]
// Reference (c = 1): netmeta 3.4-0, common-effect model,
//   netmeta(TE, se, t2, t1, s, sm = "MD", reference.group = "A") on the nine two-arm studies below.
// Bug class: netmeta register rows 1 and 2 (results that change with the scale of the data because of an
// absolute constant in the solver). Here the constants were a ridge of 1e-8 added to the diagonal of X'WX
// and a floor of 1e-12 on the variance of a comparison.
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run } = loadPage(pageFile);
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + detail + ']' : '')); };
const val = e => { try { return JSON.parse(run('JSON.stringify(' + e + ')')); } catch (err) { return { THROW: err.message }; } };

const DATA = [
  ['s1', 'A', 'B', 3.3, 0.82], ['s2', 'A', 'B', 0.3, 0.52], ['s3', 'A', 'C', 5.4, 0.97],
  ['s4', 'B', 'C', 0.2, 0.65], ['s5', 'A', 'D', 3.9, 0.70], ['s6', 'C', 'D', -3.4, 0.86],
  ['s7', 'B', 'D', 0.3, 0.60], ['s8', 'A', 'C', 1.3, 0.51], ['s9', 'B', 'C', 5.2, 0.98]
];
// effect of treatment2 against treatment1 in the data; the page's rows carry effect = treatment1 - treatment2
const rows = c => DATA.map(d => ({ study: d[0], treatment1: d[2], treatment2: d[1], effect: d[3] * c, variance: d[4] * d[4] * c * c, se: d[4] * c }));
const NETMETA = { B: 1.270943959969610, C: 2.907404336141162, D: 1.889077708200789, seB: 0.345048722785356, seC: 0.358580770370256, seD: 0.449914688154328, seCD: 0.478238757116541 };
const fit = c => val('(function(){var r=fitReferenceNetworkModel(' + JSON.stringify(rows(c)) + ',["A","B","C","D"],"A");if(!r)return null;' +
  'var p=function(a,b){return r.pairwiseEffects[networkPairKey(a,b)];};' +
  'return {B:r.basicEffects.B,C:r.basicEffects.C,D:r.basicEffects.D,seB:p("B","A").se,seC:p("C","A").se,seD:p("D","A").se,seCD:p("C","D").se};})()');
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

const base = fit(1) || {};
for (const k of Object.keys(NETMETA)) check('c = 1 equals netmeta: ' + k, typeof base[k] === 'number' && rel(base[k], NETMETA[k]) < 1e-6, 'page ' + base[k] + ' netmeta ' + NETMETA[k]);

for (const c of [1e-8, 1e-6, 1e-4, 1e-2, 1e2, 1e3, 1e4, 1e5, 1e6]) {
  const g = fit(c) || {};
  let worst = 0, worstKey = '';
  for (const k of Object.keys(NETMETA)) {
    const d = typeof g[k] === 'number' && Number.isFinite(g[k]) ? rel(g[k] / c, NETMETA[k]) : Infinity;
    if (d > worst) { worst = d; worstKey = k; }
  }
  check('scale ' + c + ': estimates and standard errors scale with the data', worst < 1e-6,
    'largest relative difference ' + worst.toExponential(2) + ' at ' + worstKey + ' (page/c ' + (g[worstKey] / c) + ', expected ' + NETMETA[worstKey] + ')');
}
console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
