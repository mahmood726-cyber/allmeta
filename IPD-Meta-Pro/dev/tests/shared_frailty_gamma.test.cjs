'use strict';
// fitFrailtyModel ("Shared Frailty Cox Model": the frailty scenario of the page's Live WebR Validation panel, which
// compares it with R coxph(... + frailty(study, distribution = "gamma")), and dev/build-scripts/benchmark_one_stage_against_r.py).
// Before: the inner fit had a wrong-signed second derivative and used the raw time as the cumulative hazard, so its
// standard error was always about 1e-6, every fit was judged unstable, and the function returned a Cox model that
// ignores the studies, with frailty variance 0 (45 of 45 simulated sets in round four). That only agrees with R when
// the studies share one baseline hazard, which is the case in all three benchmark data sets (R theta 5e-9).
// Now: gamma shared frailty by EM on the marginal likelihood, frailty variance by profile likelihood.
// Checks: (1) a set where the studies differ in baseline hazard and in the share treated, so ignoring the studies is
// confounded: frailty variance and log hazard ratio against an independent fit of the same marginal likelihood
// (hard-checks/round4-ipd-2027-01-01/gf.cjs; R's survival package was not available where this was written), and the
// value must sit with the stratified Cox estimate, not the unstratified one; (2) the time unit does not matter;
// (3) the three benchmark data sets still agree with the stored R coxph frailty values.
//   node dev/tests/shared_frailty_gamma.test.cjs [path/to/ipd-meta-pro.html]
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run, sandbox } = loadPage(pageFile);
run('showNotification = function(){};');
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + '  [' + detail + ']'); };

function makeRows(unit) {
  let s = 777; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const z = [0.3, 0.5, 0.8, 1.2, 2.0, 3.5], pTrt = [0.2, 0.3, 0.45, 0.55, 0.7, 0.8], rows = [];
  for (let k = 0; k < 6; k++) for (let i = 0; i < 150; i++) {
    const trt = rnd() < pTrt[k] ? 1 : 0;
    const t = Math.pow(-Math.log(1 - rnd()) / (0.02 * z[k] * Math.exp(-0.5 * trt)), 1 / 1.3), c = 4 + 26 * rnd();
    rows.push({ study: 'T' + (k + 1), treatment: trt, time: (Math.round(Math.min(t, c) * 100) / 100 + 0.01) * unit, event: t <= c ? 1 : 0 });
  }
  return rows;
}
const fit = (rows) => { sandbox.__d = rows; return run("JSON.parse(JSON.stringify(fitFrailtyModel(__d, 'time', 'event', 'treatment', 'study')))"); };
const REF = { logHR: -0.280480727863112, theta: 0.6643167727613831, cox: 0.3155389775843792, strat: -0.28815331063875155, stratSe: 0.11060397707493286 };   // gf.cjs; Cox fits by survref.cjs
const a = fit(makeRows(1)), b = Math.log(a.hr);
check('heterogeneous trials: frailty variance is estimated, not 0', a.theta > 0.1 && Math.abs(a.theta - REF.theta) < 2e-4 && !/fallback/i.test(a.model),
  'page theta ' + a.theta + ' (' + a.model + ') | reference ' + REF.theta);
check('heterogeneous trials: log hazard ratio equals the gamma-frailty maximum-likelihood value', Math.abs(b - REF.logHR) < 1e-5,
  'page ' + b + ' | reference ' + REF.logHR + ' | Cox ignoring the trials ' + REF.cox + ' | Cox stratified by trial ' + REF.strat + ' (SE ' + REF.stratSe + ')');
check('the value sits with the stratified Cox estimate, not with the Cox model that ignores the trials',
  Math.abs(b - REF.strat) < 0.5 * REF.stratSe && Math.abs(b - REF.cox) > 2 * REF.stratSe, 'page ' + b);
check('standard error is within 10% of the stratified Cox one', Math.abs(a.se / REF.stratSe - 1) < 0.10, 'page SE ' + a.se + ' | stratified Cox SE ' + REF.stratSe);
const d = fit(makeRows(30.4375));
check('time unit (months to days) changes nothing', Math.abs(Math.log(d.hr) - b) < 1e-6 && Math.abs(d.theta - a.theta) < 1e-5 && Math.abs(d.se - a.se) < 1e-6,
  'months ' + b + ' theta ' + a.theta + ' | days ' + Math.log(d.hr) + ' theta ' + d.theta);
const B = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'benchmarks', 'latest_one_stage_r_benchmark.json'), 'utf8'));
for (const ds of Object.keys(B.app.frailty)) {
  sandbox.__d = B.app.frailty[ds].rows;
  const f = run("JSON.parse(JSON.stringify(fitFrailtyModel(__d, 'time_months', 'event', 'treatment', 'study_id')))"), r = B.reference.frailty[ds];
  check(ds + ': agrees with the stored R coxph frailty fit (R theta 5e-9)',
    Math.abs(f.hr - r.hr) < 1e-6 && Math.abs(f.se - r.se) < 1e-6 && f.theta < 1e-3, 'page HR ' + f.hr + ' SE ' + f.se + ' theta ' + f.theta + ' | R HR ' + r.hr + ' SE ' + r.se);
}
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
