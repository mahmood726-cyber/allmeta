'use strict';
// BeyondR40.piecewisePoissonIPDMA ("Piecewise Poisson Survival IPD-MA" button and the automatic pathway).
// Before: the interval loop only added up each arm's total events and person-time, so the number of intervals did
// nothing and each trial's value was the crude ratio of the two overall rates with 0.5 added to both arms, a
// constant-hazard estimate under a "Piecewise Poisson One-Stage" label. With hazards that change over time and
// censoring that differs in timing it is pulled toward no effect (round four, 44 simulated sets: the pooled value
// moved by more than 0.25 standard errors in 24 and by up to 1.98).
// Now: within each trial a Poisson model with a separate baseline rate per interval (interval effects profiled out),
// equal to R glm(events ~ treatment + factor(interval) + offset(log(pt)), family = poisson); REML pooling as before.
// Reference: piecewise_poisson_intervals_reference.R -> piecewise_poisson_intervals_reference.json.
//   node dev/tests/piecewise_poisson_intervals.test.cjs [path/to/ipd-meta-pro.html]
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const { makeRows } = require('./piecewise_poisson_intervals_data.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, 'piecewise_poisson_intervals_reference.json'), 'utf8'));
const { run, sandbox } = loadPage(pageFile);
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + '  [' + detail + ']'); };
sandbox.__rows = makeRows();
const fit = (m) => run(`JSON.parse(JSON.stringify(BeyondR40.piecewisePoissonIPDMA(__rows, 'time', 'event', 'treatment', 'study', ${m})))`);
const res = {};
for (const m of [3, 8, 20]) {
  const a = res[m] = fit(m), r = REF.m[String(m)];
  check(m + ' intervals: horizon and pooled log hazard ratio, SE and tau2 equal R (glm per trial, rma REML)',
    Math.abs(a.tau - REF.tau) < 1e-9 && Math.abs(a.pooled.logHR - r.logHR) < 1e-6 && Math.abs(a.pooled.se - r.se) < 1e-6 && Math.abs(a.pooled.tau2 - r.tau2) < 1e-6,
    'page ' + a.pooled.logHR + ' SE ' + a.pooled.se + ' tau2 ' + a.pooled.tau2 + ' | R ' + r.logHR + ' SE ' + r.se + ' tau2 ' + r.tau2);
  let worst = 0, worstSe = 0, n = 0;
  for (const s of r.studies) {
    const p = a.studySummaries.find(q => String(q.study) === s.study);
    if (!p) { worst = Infinity; continue; }
    n++; worst = Math.max(worst, Math.abs(Math.log(p.hr) - s.yi));
    if (Number.isFinite(p.se)) worstSe = Math.max(worstSe, Math.abs(p.se - s.se)); else worstSe = Infinity;
  }
  check(m + ' intervals: each trial equals R glm Poisson with an interval factor (7 trials)', n === 7 && worst < 1e-8 && worstSe < 1e-8,
    'worst |log HR difference| ' + worst + ', worst |SE difference| ' + worstSe);
}
check('the number of intervals matters when the hazard changes over time', Math.abs(res[3].pooled.logHR - res[20].pooled.logHR) > 1e-4,
  '3 intervals ' + res[3].pooled.logHR + ', 20 intervals ' + res[20].pooled.logHR);
const s7 = res[8].studySummaries.find(q => String(q.study) === 'S7');
check('a trial with no events in one arm is kept with the 0.5 correction and is flagged', !!s7 && s7.continuityCorrected === true && s7.eventsTreated === 0,
  JSON.stringify(s7));
check('the label says what is fitted (two-stage), not "One-Stage"', /two-stage/i.test(res[8].method) && !/one-stage/i.test(res[8].method), res[8].method);
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
