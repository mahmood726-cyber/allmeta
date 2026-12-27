// nma-pro-v2 transitivity check: the Kruskal-Wallis balance test of a covariate across comparisons gave tied values
// their mean rank but did not divide H by the tie correction 1 - sum(t^3 - t)/(N^3 - N). With repeated publication
// years H was too small, so an imbalanced covariate could be labelled "Balanced" (the page calls p > 0.1 balanced).
// Runs TransitivityDashboard.analyze of nma-pro-v2/nma-pro-v8.0.html. Reference: R 4.x base stats::kruskal.test
//   kruskal.test(list(c(2019,2019,2019,2020), c(2019,2020,2020,2020), c(2020,2020,2020,2021)))  # H 5.2625, p 0.071988420449
//   kruskal.test(list(c(2018,2019,2019,2020), c(2019,2020,2020,2021), c(2020,2020,2021,2021)))  # H 5.286821705426, p 0.071118281410
//   kruskal.test(list(c(2015,2015,2015,2016,2016), c(2016,2016,2016,2017,2017), c(2015,2016,2016,2017,2017)))  # H 4.9, p 0.086293586499
//   kruskal.test(list(c(1,2,3,4), c(2.5,3.5,4.5,5.5), c(6,7,8,9)))  # no ties: H 8.346153846154, p 0.015404787780
//   kruskal.test(list(c(2020,2020), c(2020,2020), c(2020,2020)))    # all equal: H NaN, p NaN
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = rel => fileURLToPath(new URL(`../../../../${rel}`, import.meta.url));
const html = readFileSync(file('nma-pro-v2/nma-pro-v8.0.html'), 'utf8').replace(/\r\n/g, '\n');

function load() {
  const main = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('const Stats='));
  const pb = main.indexOf('const PublicationBias='), end = main.indexOf('\n};', pb) + 3;
  assert.ok(pb > 0 && end > pb);
  const c = vm.createContext({ setTimeout, console: { log() {}, warn() {} }, document: { getElementById: () => null, addEventListener() {} } });
  c.window = c;
  vm.runInContext(readFileSync(file('shared/upper-tail.js'), 'utf8'), c);
  const i = main.indexOf('const TransitivityDashboard={'); assert.ok(i > 0);
  const td = main.slice(i, main.indexOf('\n}};', i) + 4);
  return vm.runInContext(`${main.slice(0, end)}\n${td}\n;({TransitivityDashboard})`, c);
}
const { TransitivityDashboard } = load();
function year(groups) {
  const studies = [];
  groups.forEach((vals, gi) => vals.forEach(v => studies.push({ treatment1: 'T0', treatment2: 'T' + (gi + 1), year: v })));
  return TransitivityDashboard.analyze(studies).covariateTests.find(c => c.covariate === 'year');
}
const close = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}`);

const TIED = [
  ['years 2019-2021, heavy ties', [[2019, 2019, 2019, 2020], [2019, 2020, 2020, 2020], [2020, 2020, 2020, 2021]], 5.2625, 0.071988420449],
  ['years 2018-2021', [[2018, 2019, 2019, 2020], [2019, 2020, 2020, 2021], [2020, 2020, 2021, 2021]], 5.286821705426, 0.071118281410],
  ['five studies per comparison', [[2015, 2015, 2015, 2016, 2016], [2016, 2016, 2016, 2017, 2017], [2015, 2016, 2016, 2017, 2017]], 4.9, 0.086293586499],
];
for (const [name, g, H, p] of TIED) {
  test('tied values: H and p match R kruskal.test (' + name + ')', () => {
    const t = year(g);
    close(t.statistic, H, 1e-9, 'H'); close(t.pValue, p, 1e-9, 'p'); assert.equal(t.df, 2);
    assert.equal(t.balanced, false, 'p ' + t.pValue + ' is below the page cut of 0.1');
  });
}

test('no ties: unchanged, matches R', () => {
  const t = year([[1, 2, 3, 4], [2.5, 3.5, 4.5, 5.5], [6, 7, 8, 9]]);
  close(t.statistic, 8.346153846154, 1e-9, 'H'); close(t.pValue, 0.015404787780, 1e-9, 'p');
});

test('every value equal: no statistic and no "Balanced" verdict (R gives NaN)', () => {
  const t = year([[2020, 2020], [2020, 2020], [2020, 2020]]);
  assert.equal(t.statistic, null); assert.equal(t.pValue, null); assert.equal(t.balanced, null);
  assert.match(t.message, /All values are equal/);
});

test('more than 26 comparison groups: df = groups - 1 and a finite p (pinned)', () => {
  const t = year(Array.from({ length: 30 }, (_, i) => [1900 + 2 * i, 1901 + 2 * i + 60 * (i % 2)]));
  assert.equal(t.df, 29); close(t.statistic, 36.459016393442624, 1e-9, 'H'); assert.ok(t.pValue > 0 && t.pValue < 1);
});
