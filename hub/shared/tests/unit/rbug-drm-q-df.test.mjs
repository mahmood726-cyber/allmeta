// dosresmeta 2.2.0 register I023 (per-coefficient Q tests: df = studies - dose terms) and I024 (p = 0 at 0 df).
// twoStage() keeps dosresmeta's df and p (the 724-combination parity corpus compares them) and adds
// qtest.dfPredictors / qtest.pPredictors: df = studies - predictors as mixmeta::qtest, no p-value without df.
// R numbers: rbug-drm-q-df-reference.R (dosresmeta::qtest and mixmeta::qtest on the same study coefficients).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx;
for (const f of ['../../../../shared/ma-core.js', '../../../../shared/dose-response.js']) vm.runInContext(read(f), ctx);
const DR = ctx.AlmDoseResponse;
const R = JSON.parse(read('./rbug-drm-q-df-reference.json'));
const plain = (x) => JSON.parse(JSON.stringify(x));
const studiesOf = (c) => { const by = new Map(); for (const r of c.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [], mod: c.mod ? c.mod[r.id - 1] : undefined }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const fitCase = (c) => DR.fitDR(studiesOf(c), { model: c.model === 'quadratic' ? 'quadratic' : 'rcs', knots: c.knots.length ? c.knots : undefined, covariance: 'gl', proc: '2stage', method: 'fixed', mod: !!c.mod });
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('R reference holds the faults: dosresmeta df = k - dose terms, mixmeta df = k - predictors, dosresmeta p = 0 at 0 df', () => {
  assert.equal(R.dosresmeta, '2.2.0'); assert.equal(R.mixmeta, '1.2.2'); assert.equal(R.cases.length, 7);
  const c = R.cases[0];
  assert.deepEqual([c.name, c.model, c.k], ['alcohol_cvd', 'quadratic', 6]);
  assert.deepEqual(c.dosresmeta.df, [10, 4, 4]); assert.deepEqual(c.mixmeta.df, [10, 5, 5]);
  const z = R.cases.filter((c) => c.dosresmeta.df.some((d) => d === 0));
  assert.equal(z.length, 2);
  for (const c of z) c.dosresmeta.df.forEach((d, i) => { if (d === 0) { assert.equal(c.dosresmeta.p[i], 0); assert.ok(c.dosresmeta.Q[i] > 0.2); assert.ok(c.mixmeta.p[i] > 0.04); } });
});

test('existing qtest fields are unchanged: Q, df and p equal dosresmeta::qtest, including p = 0 at 0 df', () => {
  for (const c of R.cases) {
    const r = fitCase(c); assert.equal(r.ok, true, c.name + ': ' + r.error);
    assert.deepEqual(plain(r.qtest.df), c.dosresmeta.df, c.name);
    r.qtest.Q.forEach((q, i) => assert.ok(rel(q, c.dosresmeta.Q[i]) < 1e-9, c.name + ' Q ' + i));
    r.qtest.p.forEach((p, i) => { if (c.dosresmeta.df[i] > 0) assert.ok(Math.abs(p - c.dosresmeta.p[i]) < 1e-9, c.name + ' p ' + i);
      // 0 df: dosresmeta prints 0; the engine's old field is 0 for Q >= 2 and NaN below (unchanged from main, no longer displayed)
      else { assert.equal(c.dosresmeta.p[i], 0); assert.ok(r.qtest.Q[i] >= 2 ? p === 0 : Number.isNaN(p), c.name + ' old p at 0 df: ' + p); } });
  }
  // pinned from origin/main (alcohol_cvd, quadratic, fixed effect, Greenland-Longnecker)
  const r = fitCase(R.cases[0]);
  assert.deepEqual(plain(r.qtest.Q), [35.11773038121883, 18.491780858294852, 17.408597786185748]);
  assert.deepEqual(plain(r.qtest.df), [10, 4, 4]);
  assert.deepEqual(plain(r.qtest.p), [0.00011921823135063727, 0.0009888046805559003, 0.0016096638334189466]);
  assert.equal(r.I2, 71.52435567035374);
});

test('new fields equal mixmeta::qtest: alcohol_cvd quadratic, alcohol_crc 4-knot spline, with and without a covariate', () => {
  let n = 0;
  for (const c of R.cases) {
    const r = fitCase(c), q = r.qtest;
    assert.deepEqual(plain(q.dfPredictors), c.mixmeta.df, c.name + (c.mod ? ' + covariate' : ''));
    q.pPredictors.forEach((p, i) => { assert.ok(Math.abs(p - c.mixmeta.p[i]) < 1e-9, c.name + ' p ' + i + ': ' + p + ' v ' + c.mixmeta.p[i]); n++; });
    assert.equal(q.dfPredictors[0], q.df[0]); assert.equal(q.pPredictors[0], q.p[0]); // the test of all coefficients is the same
    for (let j = 1; j < q.Q.length; j++) assert.equal(q.dfPredictors[j], c.k - (c.mod ? 2 : 1));
  }
  assert.equal(n, 3 + 4 + 3 + 4 + 3 + 3 + 4);
  const q = fitCase(R.cases[0]).qtest;
  assert.deepEqual(plain(q.dfPredictors), [10, 5, 5]);
  assert.ok(Math.abs(q.pPredictors[1] - 0.0023892097) < 1e-9 && Math.abs(q.pPredictors[2] - 0.0037866589) < 1e-9);
});

test('no p-value without degrees of freedom in the new fields', () => {
  // 2 studies, covariate, quadratic: as many coefficients as study estimates (overall df 0)
  const c = R.cases[4], st = studiesOf(c).map((s, i) => ({ ...s, mod: i }));
  const sat = DR.fitDR(st, { model: 'quadratic', covariance: 'gl', proc: '2stage', method: 'fixed', mod: true });
  assert.equal(sat.ok, true, sat.error);
  assert.deepEqual(plain(sat.qtest.df), [0, 0, 0]); assert.deepEqual(plain(sat.qtest.dfPredictors), [0, 0, 0]);
  assert.deepEqual(plain(sat.qtest.pPredictors), [null, null, null]);
  sat.qtest.Q.forEach((q) => assert.ok(Math.abs(q) < 1e-20));
  // 2 studies, quadratic: dosresmeta's per-coefficient df is 0 and its p is 0; with df = k - 1 = 1 there is a p-value
  const r = fitCase(c);
  assert.deepEqual(plain(r.qtest.df), [2, 0, 0]); assert.deepEqual(plain(r.qtest.p.slice(1)), [0, 0]);
  assert.deepEqual(plain(r.qtest.dfPredictors), [2, 1, 1]);
  assert.ok(r.qtest.pPredictors[1] > 0.045 && r.qtest.pPredictors[1] < 0.046);
  // one-stage and linear fits: nothing per coefficient
  assert.equal(DR.fitDR(studiesOf(R.cases[0]), { model: 'quadratic', proc: '1stage', method: 'fixed' }).qtest, null);
  const lin = DR.fitDR(studiesOf(R.cases[0]), { model: 'linear', method: 'fixed' }).qtest;
  assert.deepEqual(plain(lin.dfPredictors), [5]); assert.equal(lin.pPredictors[0], lin.p[0]);
});

test('expected value of the per-coefficient Q under homogeneity lies in [k - 1, k): closed form on real study covariances', () => {
  // E[Q_j] = k - V_jj * sum_i 1/S_i[j][j], V = (sum_i S_i^-1)^-1 (b_i ~ N(beta, S_i), fixed-effect GLS fit)
  const inv2 = (m) => { const d = m[0][0] * m[1][1] - m[0][1] * m[1][0]; return [[m[1][1] / d, -m[0][1] / d], [-m[1][0] / d, m[0][0] / d]]; };
  const r = fitCase(R.cases[0]), S = r.perStudy.map((p) => p.cov), k = S.length;
  const W = S.map(inv2).reduce((a, w) => [[a[0][0] + w[0][0], a[0][1] + w[0][1]], [a[1][0] + w[1][0], a[1][1] + w[1][1]]], [[0, 0], [0, 0]]), V = inv2(W);
  for (const j of [0, 1]) {
    const e = k - V[j][j] * S.reduce((a, m) => a + 1 / m[j][j], 0);
    assert.ok(e >= k - 1 - 1e-9 && e < k, 'E[Q] = ' + e);
    assert.ok(e > r.qtest.df[j + 1] + 1, 'dosresmeta df ' + r.qtest.df[j + 1] + ' is below E[Q] = ' + e + ' by more than 1');
    assert.ok(Math.abs(e - r.qtest.dfPredictors[j + 1]) < 1, 'df = k - 1 is within 1 of E[Q] = ' + e);
  }
});
