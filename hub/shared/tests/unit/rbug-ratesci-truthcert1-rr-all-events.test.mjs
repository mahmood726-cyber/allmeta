// TruthCert1: a study in which every participant of one arm had the event has a zero cell (no non-events). The input table
// marks it "continuity correction will be applied" and the odds ratio got it, but the risk ratio did not: 10/10 v 3/29 gave
// log RR 2.2687 (variance 0.2989). Found with the all-events tables of the ratesci 1.1.1 bench (rows RS12, RS16, RS18).
// Reference: metafor 4.8-0, escalc(measure = "RR", ai = c(7,10,5), n1i = c(7,10,56), ci = c(0,3,0), n2i = c(11,29,29)) and
// rma(method = "DL") on it, in webR (R 4.5.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const { ctx: c } = loadPage('Truthcert1/TruthCert-PairwisePro-v1.0-production.html', { shared: ['shared/upper-tail.js', 'shared/ma-core.js',
  'shared/heterogeneity-ci.js', 'Truthcert1/app.min.js'], pick: s => s.includes('function pairwiseStudyYears('), globals: { Plotly: {}, performance: { now: () => 0 } } });
const set = (k, v) => vm.runInContext(`AppState.settings.${k}=${JSON.stringify(v)}`, c);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
const effects = (rows, m) => { set('dataType', 'binary'); set('effectMeasure', m); return c.pwUsable(c.convertToEffectSizes(rows.map(([a, n1, x, n2], i) =>
  ({ index: i, name: 'S' + i, valid: true, events_t: a, n_t: n1, events_c: x, n_c: n2 })), m)); };
const EDGE = [[7, 7, 0, 11], [10, 10, 3, 29], [5, 56, 0, 29]];

test('risk ratio with an all-events arm: effects, variances and DL pool equal metafor', () => {
  const es = effects(EDGE, 'RR'), y = es.map(e => e.yi), v = es.map(e => e.vi);
  [3.1135153092, 2.1019143975, 1.7560413866].forEach((r, i) => near(y[i], r, 1e-9, 'yi ' + i));
  [1.9250000000, 0.2567099567, 2.1309409888].forEach((r, i) => near(v[i], r, 1e-9, 'vi ' + i));
  const t = c.estimateTau2(y, v, 'DL').tau2, p = c.calculatePooledEstimate(y, v, t);
  near(t, 0, 1e-12, 'tau2'); near(p.theta, 2.1762759522, 1e-9, 'pooled'); near(p.se, 0.4524838864, 1e-9, 'SE');
});
test('risk ratio with an all-events arm: exchanging the arms changes only the sign', () => {
  const a = effects(EDGE, 'RR'), b = effects(EDGE.map(([x, n1, y, n2]) => [y, n2, x, n1]), 'RR');
  a.forEach((e, i) => { near(b[i].yi, -e.yi, 1e-12, 'yi'); near(b[i].vi, e.vi, 1e-12, 'vi'); });
});
test('odds ratio on the same tables, and a risk ratio without zero cells, are as before', () => {
  effects(EDGE, 'OR').forEach((e, i) => near(e.yi, [5.8435444170, 5.0689042022, 1.8407037285][i], 1e-9, 'log OR'));
  const [e] = effects([[10, 20, 10, 40]], 'RR');
  near(e.yi, Math.log(2), 1e-12, 'log RR'); near(e.vi, 1 / 10 - 1 / 20 + 1 / 10 - 1 / 40, 1e-12, 'variance');
});
