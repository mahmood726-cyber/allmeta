// R-bug bench, lane nm-comp: network meta-regression engine (shared/nma-meta-regression.js, used by nma-meta-reg).
// Pins that the engine does not show these specific fault classes on the tested inputs: results that depend on row
// order, on which treatment a contrast row names first, on how treatment names sort, or on the unit of the effect;
// a reference change that gives anything but the difference of the same fitted effects (arm-level input).
// Register rows (netmeta_issue_register.csv): 44, 71, 72, 83, 84, 85, 86, 87.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/nma-meta-regression.js');

function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const T = ['A', 'B', 'C', 'D'];
const DESIGNS = [['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B', 'C'], ['A', 'B'], ['A', 'C'], ['A', 'D'], ['B', 'D'], ['A', 'B'], ['C', 'D'], ['A', 'C'], ['A', 'B'], ['A', 'B', 'D'], ['B', 'C']];
function makeArms() {
  const r = lcg(11), arms = [];
  DESIGNS.forEach((d, i) => {
    const cov = 40 + Math.round(r() * 30);
    d.forEach((t) => arms.push({ studyId: 'S' + String(30 - i), treatment: t,
      mean: ({ A: 0, B: -0.3, C: -0.5, D: 0.2 })[t] + (cov - 55) * ({ A: 0, B: 0.01, C: -0.01, D: 0.02 })[t] + (r() - 0.5) * 1.2,
      sd: 1 + r() * 0.3, n: 40 + Math.round(r() * 60), covariate: cov }));
  });
  return arms;
}
const ARM_ROWS = E.armsToContrasts(makeArms(), { type: 'continuous', sm: 'MD' }).rows;
const MULTI = new Set(ARM_ROWS.filter((x) => ARM_ROWS.filter((y) => y.studyId === x.studyId).length > 1).map((x) => x.studyId));
// two-arm studies only, as plain contrast rows (no arm variances)
const CONTRAST_ROWS = ARM_ROWS.filter((x) => !MULTI.has(x.studyId)).map(({ armVar, ...x }) => x);
const SOURCES = { 'arm-level': ARM_ROWS, 'two-arm contrasts': CONTRAST_ROWS };
function vec(f, map = (x) => x) {
  const g = Object.keys(f.gamma).length === 1 ? Object.values(f.gamma) : T.slice(1).map((t) => f.gamma[map(t)]);
  return T.slice(1).flatMap((t) => [f.beta_at_mean[map(t)].estimate, f.beta_at_mean[map(t)].se]).concat(g.flatMap((x) => [x.estimate, x.se]), [f.tau2, f.QE]);
}
const maxRel = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i]) / Math.max(1e-3, Math.abs(x))));
const eachSetting = (fn) => { for (const src of Object.keys(SOURCES)) for (const method of ['FE', 'REML', 'ML']) for (const assumption of ['independent', 'common']) fn(SOURCES[src], { method, assumption }, `${src} ${method} ${assumption}`); };
const scaleRow = (x, c) => Object.assign({}, x, { yi: x.yi * c, sei: x.sei * c }, x.armVar ? { armVar: Object.fromEntries(Object.entries(x.armVar).map(([k, v]) => [k, v * c * c])) } : {});

test('the fixture has multi-arm studies in the arm-level source and none in the contrast source', () => {
  assert.ok(MULTI.size === 2 && CONTRAST_ROWS.length === 12 && ARM_ROWS.length > 12);
});

test('row order and the direction a contrast is written in do not change any result', () => {
  eachSetting((rows, o, label) => {
    const v0 = vec(E.fit(rows, T, o)); const r = lcg(5); let worst = 0;
    for (let k = 0; k < 6; k++) {
      worst = Math.max(worst, maxRel(v0, vec(E.fit(shuffle(rows, r), T, o))));
      // flipping a row: the other treatment first, the effect negated (two-arm rows only; a multi-arm row keeps its baseline)
      const flipped = rows.map((x) => (MULTI.has(x.studyId) || r() < 0.5 ? x : Object.assign({}, x, { trtA: x.trtB, trtB: x.trtA, yi: -x.yi })));
      worst = Math.max(worst, maxRel(v0, vec(E.fit(flipped, T, o))));
    }
    assert.ok(worst < 1e-7, `${label}: max relative difference ${worst}`);
  });
});

test('renaming treatments so that their sort order reverses moves each result with its name', () => {
  const map = { A: 'zz ref', B: 'y(b)', C: 'x+c', D: '10' };
  eachSetting((rows, o, label) => {
    const v0 = vec(E.fit(rows, T, o));
    const ren = rows.map((x) => Object.assign({}, x, { trtA: map[x.trtA], trtB: map[x.trtB] }, x.armVar ? { armVar: Object.fromEntries(Object.entries(x.armVar).map(([k, v]) => [map[k], v])) } : {}));
    const d = maxRel(v0, vec(E.fit(ren, T.map((t) => map[t]), o), (t) => map[t]));
    assert.ok(d < 1e-7, `${label}: max relative difference ${d}`);
  });
});

test('the unit of the effect (x 1e-4 to x 1e5) rescales effects, slopes and tau2 and nothing else', () => {
  eachSetting((rows, o, label) => {
    const v0 = vec(E.fit(rows, T, o));
    for (const c of [1e-4, 1e-2, 100, 1e5]) {
      const v = vec(E.fit(rows.map((x) => scaleRow(x, c)), T, o)).map((x, i, a) => (i === a.length - 1 ? x : i === a.length - 2 ? x / c / c : x / c));
      const d = maxRel(v0, v);
      assert.ok(d < 1e-6, `${label} x${c}: max relative difference ${d}`);
    }
  });
});

test('arm-level input: another reference gives the differences of the same fitted effects', () => {
  for (const method of ['FE', 'REML', 'ML']) {
    const a = E.fit(ARM_ROWS, T, { method }), b = E.fit(ARM_ROWS, ['B', 'A', 'C', 'D'], { method });
    for (const t of ['C', 'D']) {
      const derived = a.beta_at_mean[t].estimate - a.beta_at_mean.B.estimate;
      assert.ok(Math.abs(b.beta_at_mean[t].estimate - derived) < 1e-6, `${method} ${t} vs B: ${b.beta_at_mean[t].estimate} against ${derived}`);
    }
    assert.ok(Math.abs(b.beta_at_mean.A.estimate + a.beta_at_mean.B.estimate) < 1e-6 && Math.abs(b.beta_at_mean.A.se - a.beta_at_mean.B.se) < 1e-6, method);
  }
});
