'use strict';
// IPD-Meta-Pro, Beyond-R feature 14 "P-Curve Robust" (BeyondR40.pCurveRobust): the verdicts contradict the tests.
// RED on purpose: this file documents the fault and carries no fix (the right replacement is a decision).
//
// Found while checking allmeta's p-curve code against fault classes seen in publication-bias R packages
// (test bookkeeping: a statistic read in the wrong direction).
//
//  1. "flatness" is a chi-square test of uniformity over five bins. A SMALL p-value rejects uniformity, so the
//     curve is NOT flat; the code prints "Flat (concerning)" for a small p-value and "Not flat" for a large one.
//  2. evidentialValue = rightSkewP < 0.05 && flatTestP > 0.05. A clearly right-skewed curve is not uniform, so
//     flatTestP is small and evidentialValue comes out false while the interpretation line of the same object
//     says "evidential value present".
//  3. "33% power test": pp = min(1, p / 0.33), which is not a probability under 33% power (Simonsohn, Nelson &
//     Simmons 2014: pp33 = 1 - S(obs) / S(crit) at the non-centrality that gives 33% power). On an exactly flat
//     curve it reports z = 4.87, p = 5.7e-7, "Evidence even at 33% power"; with any p below about 1e-16 its z is
//     infinite.
//
// Reference: the same p-values in allmeta's p-curve page (p-curve/index.html, PCurveEngine.analyze, which is pinned
// to the published formulas and puniform): its Stouffer right-skew test and its 33%-power flatness test.
//   node dev/tests/pcurve_robust_verdicts.test.cjs [path/to/ipd-meta-pro.html]
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run } = loadPage(pageFile);

// reference engine: the p-curve page's own inline script
function pcurveEngine() {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'p-curve', 'index.html'), 'utf8');
  const els = {};
  const makeEl = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, addEventListener() {}, click() {}, setAttribute() {}, getAttribute() { return null; }, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', getElementById(id) { return els[id] || (els[id] = makeEl(id)); }, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement: () => makeEl(''), body: makeEl('body'), head: makeEl('head') };
  const ctx = vm.createContext({ document, console, Math, JSON, Number, String, Array, Object, isFinite, parseFloat, parseInt });
  vm.runInContext('var window = this;', ctx);
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
  return ctx.PCurveEngine;
}
const E = pcurveEngine();
const pOf = (z) => 2 * E.pnormR(Math.abs(z), false, false);
const robust = (zs) => run('BeyondR40.pCurveRobust([' + zs.map((z) => '{yi:' + z + ',vi:1}').join(',') + '])');

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  [' + detail + ']')); };

// A. ten studies, every two-sided p below .01: as right-skewed as a p-curve gets
{
  const zs = [3, 3.5, 4, 4.5, 3.2, 3.8, 4.2, 2.9, 3.1, 3.6], ref = E.analyze(zs.map(pOf), 'z', NaN), r = robust(zs);
  check('A reference: right skew is significant and the curve is not flatter than 33% power', ref.skew_full_p < 1e-6 && ref.flat_full_p > 0.99, JSON.stringify([ref.skew_full_p, ref.flat_full_p]));
  check('A the right-skew test of the feature agrees (binomial, 10 of 10 below .025)', Math.abs(r.tests.rightSkew.pValue - Math.pow(0.5, 10)) < 1e-12, String(r.tests.rightSkew.pValue));
  check('A a curve that rejects uniformity (chi-square p = ' + r.tests.flatness.pValue.toExponential(1) + ') is not called flat', !/^Flat/.test(r.tests.flatness.conclusion), r.tests.flatness.conclusion);
  check('A evidentialValue is true when the interpretation says "evidential value present"', r.evidentialValue === true && /evidential value present/.test(r.interpretation), 'evidentialValue ' + r.evidentialValue + ', interpretation "' + r.interpretation + '"');
}
// B. an exactly flat curve: ten p-values evenly spread over (0, .05)
{
  const ps = Array.from({ length: 10 }, (_, i) => 0.0025 + 0.005 * i), zs = ps.map((p) => E.qnormR(p / 2, false)), ref = E.analyze(ps, 'z', NaN), r = robust(zs);
  check('B reference: no right skew (p = ' + ref.skew_full_p.toFixed(3) + ') and flatter than 33% power (p = ' + ref.flat_full_p.toFixed(4) + ')', ref.skew_full_p > 0.3 && ref.flat_full_p < 0.05, JSON.stringify([ref.skew_full_p, ref.flat_full_p]));
  check('B a curve with exactly two p-values in each of the five bins is not called "Not flat"', !/^Not flat/.test(r.tests.flatness.conclusion), r.tests.flatness.conclusion + ' (chi-square ' + r.tests.flatness.chiSquare + ', p ' + r.tests.flatness.pValue + ')');
  check('B the 33%-power test does not report evidence on a flat curve', !/^Evidence/.test(r.tests.power33.conclusion) && !(r.tests.power33.pValue < 0.05), 'z ' + r.tests.power33.z + ', p ' + r.tests.power33.pValue + ', "' + r.tests.power33.conclusion + '"; reference 33%-power test p ' + ref.flat_full_p);
}
// C. very small p-values: the statistic must stay finite
{
  const zs = [6, 7, 8, 9, 6.5, 7.5, 8.5, 5.8, 4, 4.5], r = robust(zs);
  check('C the 33%-power statistic is a finite number for z up to 9', Number.isFinite(r.tests.power33.z), String(r.tests.power33.z));
  check('C all ten studies are counted', r.nSignificant === 10, String(r.nSignificant));
}
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
