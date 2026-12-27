// dosresmeta 2.2.0 register I001 (Hamling "ir"/"ci" equations exchanged) and I002 (Greenland-Longnecker "ci"
// solves the odds-ratio equation). shared/dose-response.js ports both verbatim and keeps them as the default;
// opts.exactCovariance switches to the equations of the design entered.
// Right answers here are closed forms or base-R matrix algebra (rbug-drm-covariance-ci-ir-reference.R), never
// dosresmeta's own grl()/hamling().
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx;
for (const f of ['../../../../shared/ma-core.js', '../../../../shared/dose-response.js']) vm.runInContext(read(f), ctx);
const DR = ctx.AlmDoseResponse, I = DR._internal;
const R = JSON.parse(read('./rbug-drm-covariance-ci-ir-reference.json'));
const plain = (x) => JSON.parse(JSON.stringify(x));

// crude table -> rows: log relative risks and variances computed from the counts themselves
const sOf = (a, n, type) => type === 'cc' ? 1 / a + 1 / (n - a) : type === 'ir' ? 1 / a : 1 / a - 1 / n;
const lOf = (a, n, type) => type === 'cc' ? Math.log(a / (n - a)) : Math.log(a / n);
function crude(A, N, type, ref = 0) {
  return A.map((a, k) => ({ dose: k, cases: a, n: N[k], y: k === ref ? 0 : lOf(a, N[k], type) - lOf(A[ref], N[ref], type),
    v: k === ref ? 0 : sOf(a, N[k], type) + sOf(A[ref], N[ref], type) }));
}
const COHORTS = [
  [[40, 60, 90], [100, 120, 150]],                                   // the register's example (high risk)
  [[40, 60], [100, 120]],                                            // 2 levels
  [[5, 9, 14, 30], [1000, 1200, 900, 1500]],                         // low risk, 4 levels
  [[300, 280, 310, 250, 400], [400, 350, 500, 300, 420]],            // very high risk, 5 levels
  [[12, 20, 33, 41, 18, 9], [5000, 6100, 7000, 6500, 3000, 1200]],   // low risk, 6 levels
  [[2, 5, 3], [50, 60, 40]],                                         // sparse
  [[95, 97, 99], [100, 110, 105]],                                   // risk near 1
];
const studiesOf = (rows) => { const by = new Map(); for (const r of rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); } return [...by.values()]; };

test('fail-first evidence: the default (dosresmeta 2.2.0) reconstruction does not return crude counts for ci (GL, Hamling) and ir (Hamling)', () => {
  const [A, N] = COHORTS[0];
  const off = (type, cov, exact) => I.covarLogRR(crude(A, N, type), type, cov, exact)[0][1];
  // exact off-diagonal covariance of two log risk (rate) ratios sharing a reference: the reference term
  const exactCi = 1 / 40 - 1 / 100, exactIr = 1 / 40;
  assert.ok(Math.abs(off('ci', 'gl') - 0.013728589958516476) < 1e-14, 'GL ci, as dosresmeta: ' + off('ci', 'gl'));
  assert.ok(Math.abs(off('ci', 'h') - 0.014901467734721436) < 1e-12, 'Hamling ci, as dosresmeta: ' + off('ci', 'h'));
  assert.ok(Math.abs(off('ir', 'h') - 0.025109826339342393) < 1e-12, 'Hamling ir, as dosresmeta: ' + off('ir', 'h'));
  assert.ok(Math.abs(off('ci', 'gl') - exactCi) > 1e-3 && Math.abs(off('ci', 'h') - exactCi) > 9e-5 && Math.abs(off('ir', 'h') - exactIr) > 1e-4);
  // dosresmeta's own counts for these (repro.R section 1): 45.4/61.2/83.3; 73.2/103.3/172.7; 21.8/35.1/46.0
  const cnt = (type, cov, want) => (cov === 'h' ? I.hamlingCounts : I.grlCounts)(crude(A, N, type), type).forEach((p, k) =>
    assert.ok(Math.abs(p.A - want[k]) < 1e-3, type + ' ' + cov + ' cases as dosresmeta: ' + p.A + ' v ' + want[k]));
  cnt('ci', 'gl', [45.44886, 61.22045, 83.32834]);
  cnt('ci', 'h', [73.24659, 103.29703, 172.65399]);
  cnt('ir', 'h', [21.76283, 35.08409, 46.02911]);
  // corrected
  for (const cov of ['gl', 'h']) {
    assert.ok(Math.abs(off('ci', cov, true) - exactCi) < 1e-12, cov + ' ci corrected');
    assert.ok(Math.abs(off('ir', cov, true) - exactIr) < 1e-12, cov + ' ir corrected');
  }
});

test('corrected reconstruction returns crude counts to 1e-9 for cc/ir/ci x GL/Hamling, 2 to 6 levels, low and high risk, any reference row', () => {
  let n = 0;
  for (const [A, N] of COHORTS) for (const type of ['cc', 'ir', 'ci']) for (const cov of ['gl', 'h']) for (const ref of [0, A.length - 1]) {
    const L = crude(A, N, type, ref), P = (cov === 'h' ? I.hamlingCounts : I.grlCounts)(L, type, true), tag = [A.join('/'), type, cov, 'ref ' + ref].join(' ');
    P.forEach((p, k) => {
      assert.ok(Math.abs(p.A - A[k]) <= 1e-9 * A[k], tag + ': cases ' + p.A + ' v ' + A[k]);
      assert.ok(Math.abs(p.N - N[k]) <= 1e-9 * N[k], tag + ': n ' + p.N + ' v ' + N[k]);
    });
    if (A.length > 2) {
      const S = I.covarLogRR(L, type, cov, true), want = sOf(A[ref], N[ref], type);
      for (let a = 0; a < S.length; a++) for (let b = 0; b < S.length; b++) if (a !== b) assert.ok(Math.abs(S[a][b] - want) <= 1e-9 * want, tag + ': covariance ' + S[a][b] + ' v ' + want);
    }
    n++;
  }
  assert.equal(n, 84);
});

test('corrected reconstruction satisfies the design equations for adjusted (non-crude) estimates', () => {
  // adjusted log RRs and inflated variances: the counts are no longer the entered ones, but must reproduce
  // each reported log RR and variance and keep the margins each method holds fixed
  const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), msg + ': ' + a + ' v ' + b);
  for (const [A, N] of [COHORTS[0], COHORTS[2], COHORTS[4]]) for (const type of ['ir', 'ci']) {
    const L = crude(A, N, type).map((l, k) => k ? { ...l, y: l.y + 0.08 * k - 0.1, v: l.v * 1.25 } : l), tag = A.join('/') + ' ' + type;
    const H = I.hamlingCounts(L, type, true), G = I.grlCounts(L, type, true);
    const sN = N.reduce((a, b) => a + b, 0), sA = A.reduce((a, b) => a + b, 0);
    for (let k = 1; k < L.length; k++) {
      near(Math.log((H[k].A / H[k].N) / (H[0].A / H[0].N)), L[k].y, 1e-9, tag + ' Hamling log RR row ' + k);
      near(sOf(H[k].A, H[k].N, type) + sOf(H[0].A, H[0].N, type), L[k].v, 1e-9, tag + ' Hamling variance row ' + k);
      // rate data under Greenland-Longnecker are not changed by the option and keep dosresmeta's stopping rule
      // (squared step in the counts < 1e-5: with 5 to 30 cases the log rate ratio is met to about 1.4e-4 only)
      near(Math.log((G[k].A / G[k].N) / (G[0].A / G[0].N)), L[k].y, type === 'ci' ? 1e-9 : 1e-3, tag + ' GL log RR row ' + k);
      assert.equal(G[k].N, N[k]);
    }
    near(G.reduce((a, p) => a + p.A, 0), sA, type === 'ci' ? 1e-12 : 1e-4, tag + ' GL keeps the total number of cases');
    const hN = H.reduce((a, p) => a + p.N, 0), hA = H.reduce((a, p) => a + p.A, 0);
    near(H[0].N / hN, N[0] / sN, 1e-7, tag + ' Hamling keeps the reference share');
    near(hN / hA, sN / sA, 1e-7, tag + ' Hamling keeps the overall ratio');
  }
});

test('default results are unchanged: pinned numbers from origin/main, and the option off equals no option', () => {
  const cvd = studiesOf(R.data.alcohol_cvd), crc = studiesOf(R.data.alcohol_crc);
  const fit = (st, o) => DR.fitDR(st, o);
  // the optimiser stops within its tolerance; its starting point is not part of what is pinned
  const pin = (x, y) => assert.ok(Math.abs(x / y - 1) < 1e-6, `${x} and ${y}`);
  const a = fit(cvd, { model: 'linear', covariance: 'gl', proc: '2stage', method: 'reml' });
  pin(a.coef[0], -0.0043654117596153294); pin(Math.sqrt(a.vcov[0][0]), 0.005889230132764277);
  const b = fit(cvd, { model: 'linear', covariance: 'h', proc: '2stage', method: 'reml' });
  pin(b.coef[0], -0.004566883068304149); pin(Math.sqrt(b.vcov[0][0]), 0.005949346449849405);
  const c = fit(crc, { model: 'linear', covariance: 'h', proc: '2stage', method: 'reml' });
  pin(c.coef[0], 0.0064075966275922115); pin(Math.sqrt(c.vcov[0][0]), 0.001356577266135451);
  for (const st of [cvd, crc]) for (const covariance of ['gl', 'h', 'indep']) for (const model of ['linear', 'quadratic']) for (const proc of ['2stage', '1stage']) {
    const o = { model, covariance, proc, method: 'fixed' }, x = fit(st, o), y = fit(st, { ...o, exactCovariance: false });
    assert.deepEqual(plain([x.coef, x.vcov, x.qtest, x.gof]), plain([y.coef, y.vcov, y.qtest, y.gof]));
    assert.equal(x.covarianceReconstruction, covariance === 'indep' ? 'none' : 'dosresmeta-2.2.0');
  }
  // dosresmeta's REML estimates for the same fits (rbug-drm-covariance-ci-ir-reference.R, its own reconstruction)
  for (const f of R.fits.filter((f) => f.model)) {
    const r = fit(studiesOf(R.data[f.dataset]), { model: f.model, covariance: f.covariance, proc: '2stage', method: 'reml' });
    const q = r.coef.length;
    r.coef.forEach((v, i) => assert.ok(Math.abs(v - f.dosresmetaReml2.coef[i]) <= 1e-3 * Math.sqrt(f.dosresmetaReml2.vcov[i * q + i]), [f.dataset, f.covariance, f.model].join(' ') + ': default equals dosresmeta'));
  }
  // legacy fit() (Paule-Mandel / DerSimonian-Laird path)
  const pm = DR.fit(cvd.map((s) => s.rows), { method: 'PM' });
  assert.equal(pm.slope, DR.fit(cvd.map((s) => s.rows), { method: 'PM', exactCovariance: false }).slope);
  assert.equal(pm.slope, -0.004281813251090922);
});

test('studies the correction does not concern are bit-identical with the option on', () => {
  const cvd = studiesOf(R.data.alcohol_cvd), crc = studiesOf(R.data.alcohol_crc);
  const ccOnly = cvd.filter((s) => s.rows[0].type === 'cc');
  for (const [st, covariance] of [[ccOnly, 'gl'], [ccOnly, 'h'], [crc, 'gl'], [cvd, 'indep']]) for (const model of ['linear', 'quadratic']) {
    const o = { model, covariance, proc: '2stage', method: 'reml' }, x = DR.fitDR(st, o), y = DR.fitDR(st, { ...o, exactCovariance: true });
    assert.deepEqual(plain(y.covarianceAffected), []);
    assert.deepEqual(plain([y.coef, y.vcov, y.Psi, y.qtest]), plain([x.coef, x.vcov, x.Psi, x.qtest]));
  }
  assert.equal(DR.fitDR(crc, { covariance: 'gl', exactCovariance: true }).covarianceReconstruction, 'corrected');
  assert.deepEqual(plain(DR.fitDR(cvd, { covariance: 'gl' }).covarianceAffected), [5, 6]);
  assert.equal(DR.fitDR(crc, { covariance: 'h' }).covarianceAffected.length, 8);
});

test('corrected option equals the base-R reference on alcohol_cvd (ci studies) and alcohol_crc (ir studies)', () => {
  // Tolerances in standard errors. alcohol_crc + Hamling is all rate data, so every study is solved to
  // convergence: 1e-9. alcohol_cvd also holds case-control studies, which keep dosresmeta's stopping rules
  // (GL: squared step < 1e-5; Hamling: Nelder-Mead to sqrt(eps)) while the R reference iterates them fully.
  const tol = { 'alcohol_crc/h': 1e-9, 'alcohol_cvd/gl': 1e-6, 'alcohol_cvd/h': 5e-5 };
  let n = 0;
  for (const f of R.fits.filter((f) => f.model)) {
    const t = tol[f.dataset + '/' + f.covariance]; if (!t) continue;
    for (const [key, proc, method] of [['fixed2', '2stage', 'fixed'], ['fixed1', '1stage', 'fixed'], ['reml2', '2stage', 'reml']]) {
      const r = DR.fitDR(studiesOf(R.data[f.dataset]), { model: f.model, covariance: f.covariance, proc, method, exactCovariance: true });
      assert.equal(r.ok, true, r.error); assert.equal(r.covarianceReconstruction, 'corrected');
      const q = r.coef.length, ref = f[key], se = r.coef.map((_, i) => Math.sqrt(ref.vcov[i * q + i])), tt = key === 'reml2' ? Math.max(t, 1e-5) : t;
      r.coef.forEach((v, i) => assert.ok(Math.abs(v - ref.coef[i]) <= tt * se[i], [f.dataset, f.covariance, f.model, key, 'coef', i, v, ref.coef[i]].join(' ')));
      r.vcov.flat().forEach((v, i) => assert.ok(Math.abs(v - ref.vcov[i]) <= tt * Math.max(...se) ** 2, [f.dataset, f.covariance, f.model, key, 'vcov', i].join(' ')));
      n++;
    }
  }
  assert.equal(n, 18);
});

test('size of the change on dosresmeta\'s own data (two-stage REML)', () => {
  const change = (ds, covariance, model) => {
    const st = studiesOf(R.data[ds]), o = { model, covariance, proc: '2stage', method: 'reml' }, a = DR.fitDR(st, o), b = DR.fitDR(st, { ...o, exactCovariance: true });
    const se = a.coef.map((_, i) => Math.sqrt(a.vcov[i][i]));
    return { a: a.coef[0], b: b.coef[0], inSE: Math.max(...a.coef.map((c, i) => Math.abs(b.coef[i] - c) / se[i])), se: Math.max(...se.map((s, i) => Math.abs(Math.sqrt(b.vcov[i][i]) - s) / s)) };
  };
  // alcohol_cvd (2 of 6 studies cumulative incidence), Greenland-Longnecker, linear: slope -0.004365 -> -0.004536
  const c1 = change('alcohol_cvd', 'gl', 'linear');
  assert.ok(Math.abs(c1.a - (-0.0043654118)) < 1e-9 && Math.abs(c1.b - (-0.0045357821)) < 1e-6, JSON.stringify(c1));
  assert.ok(c1.inSE > 0.028 && c1.inSE < 0.030 && c1.se > 0.005 && c1.se < 0.006, JSON.stringify(c1));
  // alcohol_crc (8 rate studies), Hamling, linear: slope 0.0064076 -> 0.0064013
  const c2 = change('alcohol_crc', 'h', 'linear');
  assert.ok(Math.abs(c2.a - 0.0064075966) < 1e-9 && Math.abs(c2.b - 0.0064012777) < 1e-6, JSON.stringify(c2));
  assert.ok(c2.inSE > 0.004 && c2.inSE < 0.006, JSON.stringify(c2));
  // quadratic, Hamling: the larger changes
  const c3 = change('alcohol_crc', 'h', 'quadratic'), c4 = change('alcohol_cvd', 'h', 'quadratic');
  assert.ok(c3.inSE > 0.01 && c3.inSE < 0.1, JSON.stringify(c3));
  assert.ok(c4.inSE > 0.005 && c4.inSE < 0.1, JSON.stringify(c4));
});

test('legacy fit() (Paule-Mandel / DerSimonian-Laird) follows the same option', () => {
  const cvd = studiesOf(R.data.alcohol_cvd).map((s) => s.rows);
  for (const method of ['PM', 'DL']) {
    const a = DR.fit(cvd, { method }), b = DR.fit(cvd, { method, exactCovariance: true });
    assert.ok(Math.abs(b.slope - a.slope) > 1e-5 && Math.abs(b.slope - a.slope) < 5e-4, method + ' ' + a.slope + ' ' + b.slope);
  }
  // crude ci table: the old Greenland-Longnecker helper returns the counts only with the option
  const lv = crude([40, 60, 90], [100, 120, 150], 'ci').map((l) => ({ ...l, ref: l.v === 0 }));
  assert.ok(Math.abs(DR._grl(lv, 'ci').Ax[0] - 60) > 1);
  const g = DR._grl(lv, 'ci', true); assert.ok(Math.abs(g.Ax[0] - 60) < 1e-9 && Math.abs(g.Ax[1] - 90) < 1e-9 && Math.abs(g.A0 - 40) < 1e-9);
});

test('high-risk crude cohorts that dosresmeta\'s Hamling refuses are fitted by the corrected one', () => {
  const [A, N] = COHORTS[3];
  for (const type of ['ir', 'ci']) {
    assert.throws(() => I.covarLogRR(crude(A, N, type), type, 'h'), /covariance reconstruction failed/);
    assert.doesNotThrow(() => I.covarLogRR(crude(A, N, type), type, 'h', true));
  }
});

test('valid cumulative-incidence and rate data whose Newton steps leave the valid range are fitted (Codex on #1700)', () => {
  // counts 15, 65, 70 of 100 give these log risk ratios; the entered counts are all 50. Slope and SE: independent GLS.
  const y = [0, 1.466337068793427, 1.540445040947149], se = [0, 0.24910094751181108, 0.24688535993934704];
  const L = () => y.map((v, k) => ({ dose: 10 * k, cases: 50, n: 100, y: v, v: se[k] * se[k] }));
  const A = I.grlCounts(L(), 'ci', true).map(p => p.A);
  [15, 65, 70].forEach((a, k) => assert.ok(Math.abs(A[k] - a) < 1e-9, A.join()));
  const S = I.covarLogRR(L(), 'ci', 'gl', true), x = [10, 20], det = S[0][0] * S[1][1] - S[0][1] * S[1][0];
  const W = [[S[1][1] / det, -S[0][1] / det], [-S[1][0] / det, S[0][0] / det]];
  const xW = [0, 1].map(j => x[0] * W[0][j] + x[1] * W[1][j]), info = xW[0] * x[0] + xW[1] * x[1];
  assert.ok(Math.abs((xW[0] * y[1] + xW[1] * y[2]) / info - 0.0328196) < 1e-7);
  assert.ok(Math.abs(Math.sqrt(1 / info) - 0.00832030) < 1e-8);
  // rates: the same ratios with person-time 100 each have the same solution
  I.grlCounts(L(), 'ir', true).forEach((p, k) => assert.ok(Math.abs(p.A - [15, 65, 70][k]) < 1e-3, 'ir ' + p.A));
});
