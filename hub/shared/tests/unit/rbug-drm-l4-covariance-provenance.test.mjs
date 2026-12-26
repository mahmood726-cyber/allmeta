// dosresmeta fault register, lane l4, provenance of the pinned R references under I001 and I002.
//
// I001: dosresmeta::hamling has the formulas for incidence-rate ("ir") and cumulative-incidence ("ci") data
//       swapped. I002: dosresmeta::grl solves the odds-ratio equation for "ci" data, where the reported
//       quantity is a risk ratio. shared/dose-response.js ports both verbatim, so the 724-combination corpus
//       agrees with R while both use the same reconstruction.
// This file does not test the engine's choice (the lead decides that). It pins, with formulas written out
// here and with no call to the engine's reconstruction, (a) how many pinned combinations sit in that regime
// and (b) how far the exact formulas move a pooled linear slope. The fixed-effect two-stage slope is closed
// form (per-study generalised least squares, inverse-variance pooling), so no optimiser is involved.
// Base-R values quoted below: lane evidence a4_r.R / a4_r.out (R 4.5.1, webR), which implements the same
// equations independently and agrees with this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('shared/dose-response.js', root), 'utf8'), ctx);
const DR = ctx.AlmDoseResponse;
const corpus = JSON.parse(readFileSync(new URL('dose-response-ma/validate/corpus/reference.json', root), 'utf8'));
const studiesOf = (ds) => { const by = new Map(); for (const r of ds.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, type: r.type, rows: [] }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const near = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} against ${b} (tolerance ${tol})`);

// ---- small dense linear algebra ----
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
  return x;
}
const levels = (rows) => rows.map((r) => ({ dose: r.dose, cases: r.cases, n: r.n, y: r.se ? r.logrr : 0, v: r.se ? r.se * r.se : 0 }));

// ---- exact pseudo-counts ----
// Greenland-Longnecker: totals N fixed, the sum of cases fixed, fitted cases A solve the reported contrast.
//   ir and ci: log(A/N) - log(A0/N0) = y   (a rate ratio or a risk ratio)
//   cc:        log(A/(N-A)) - log(A0/(N0-A0)) = y   (an odds ratio)
function glExact(L, type) {
  const ref = L.findIndex((l) => l.v === 0), nr = L.map((_, i) => i).filter((i) => i !== ref);
  const A = L.map((l) => l.cases), tot = A.reduce((a, b) => a + b, 0);
  for (let it = 0; it < 500; it++) {
    const A0 = tot - nr.reduce((s, k) => s + A[k], 0);
    const e = nr.map((k) => type === 'cc'
      ? L[k].y + Math.log(A0) + Math.log(L[k].n - A[k]) - Math.log(A[k]) - Math.log(L[ref].n - A0)
      : L[k].y + Math.log(A0) + Math.log(L[k].n) - Math.log(A[k]) - Math.log(L[ref].n));
    const c0 = type === 'cc' ? 1 / A0 + 1 / (L[ref].n - A0) : 1 / A0;
    const H = nr.map((k, a) => nr.map((_, b) => (a === b ? (type === 'cc' ? 1 / A[k] + 1 / (L[k].n - A[k]) : 1 / A[k]) : 0) + c0));
    const d = solve(H, e); let s = 0; nr.forEach((k, a) => { A[k] += d[a]; s += d[a] * d[a]; });
    if (s < 1e-22) break;
  }
  A[ref] = tot - nr.reduce((s, k) => s + A[k], 0);
  return L.map((l, k) => ({ A: A[k], N: l.n }));
}
// Hamling: unknown reference pair (A0, N0); every other level follows from its contrast and its variance.
//   ir: v = 1/A0 + 1/A,                A/N = exp(y) A0/N0
//   ci: v = 1/A0 - 1/N0 + 1/A - 1/N,   A/N = exp(y) A0/N0
//   cc: v = 1/A0 + 1/B0 + 1/A + 1/B,   (A/B) = exp(y) (A0/B0), B = N - A
// (A0, N0) are chosen so that the reference share p and the overall ratio z of the reconstructed table equal
// those of the reported table, as in dosresmeta (same p and z definitions).
function hamExact(L, type) {
  const ref = L.findIndex((l) => l.v === 0), cc = type === 'cc';
  const sum = (f) => L.reduce((s, l) => s + f(l), 0);
  const p0 = cc ? (L[ref].n - L[ref].cases) / sum((l) => l.n - l.cases) : L[ref].n / sum((l) => l.n);
  const z0 = cc ? sum((l) => l.n - l.cases) / sum((l) => l.cases) : sum((l) => l.n) / sum((l) => l.cases);
  const ps = ([A0, N0]) => L.map((l, k) => {
    if (k === ref) return { A: A0, N: N0 };
    const ey = Math.exp(l.y);
    if (cc) { const d = l.v - 1 / A0 - 1 / (N0 - A0), A = (1 + ey * A0 / (N0 - A0)) / d; return { A, N: A + (1 + (N0 - A0) / (A0 * ey)) / d }; }
    if (type === 'ci') { const d = l.v - 1 / A0 + 1 / N0; return { A: (1 - ey * A0 / N0) / d, N: (N0 / (A0 * ey) - 1) / d }; }
    const d = l.v - 1 / A0; return { A: 1 / d, N: (N0 / (A0 * ey)) / d };
  });
  const f = (par) => { const P = ps(par), sA = P.reduce((s, o) => s + o.A, 0), sN = P.reduce((s, o) => s + o.N, 0);
    const p1 = cc ? (P[ref].N - P[ref].A) / (sN - sA) : P[ref].N / sN, z1 = cc ? (sN - sA) / sA : sN / sA;
    return ((p1 - p0) / p0) ** 2 + ((z1 - z0) / z0) ** 2; };
  let x = [L[ref].cases, L[ref].n];
  for (let rep = 0; rep < 4; rep++) x = Array.from(DR._internal.nmmin(f, x, 4000, 1e-16).x); // generic Nelder-Mead, restarted
  return ps(x);
}
function covFrom(P, L, type) {
  const ref = L.findIndex((l) => l.v === 0);
  const s = P.map((p) => (type === 'ir' ? 1 / p.A : type === 'ci' ? 1 / p.A - 1 / p.N : 1 / p.A + 1 / (p.N - p.A)));
  const nr = L.map((_, i) => i).filter((i) => i !== ref), si = nr.map((k) => s[ref] + s[k]);
  return nr.map((ka, a) => nr.map((kb, b) => (a === b ? L[ka].v : Math.sqrt(L[ka].v * L[kb].v) * s[ref] / Math.sqrt(si[a] * si[b]))));
}
const exactCov = (L, type, cov) => (L.length === 2 ? [[L.find((l) => l.v !== 0).v]] : covFrom((cov === 'gl' ? glExact : hamExact)(L, type), L, type));
// Closed-form two-stage fixed-effect linear slope.
function fixedLinear(studies, covOf) {
  let sw = 0, swb = 0; const per = [];
  for (const st of studies) {
    const L = levels(st.rows), ref = L.find((l) => l.v === 0), nr = L.filter((l) => l.v !== 0);
    const x = nr.map((l) => l.dose - ref.dose), y = nr.map((l) => l.y), S = covOf(L, st.type);
    const Wx = solve(S, x), xWx = x.reduce((s, v, i) => s + v * Wx[i], 0), xWy = y.reduce((s, v, i) => s + v * Wx[i], 0);
    per.push({ b: xWy / xWx, v: 1 / xWx }); sw += xWx; swb += xWy;
  }
  const slope = swb / sw;
  return { slope, se: Math.sqrt(1 / sw), Q: per.reduce((s, p) => s + (p.b - slope) ** 2 / p.v, 0) };
}

test('I001/I002: the exact formulas return crude counts; the R formulas do not (40, 60, 90 cases of 100, 120, 150)', () => {
  const A = [40, 60, 90], N = [100, 120, 150];
  const mk = (type) => A.map((a, i) => ({ dose: i, cases: a, n: N[i], y: Math.log((a / N[i]) / (A[0] / N[0])),
    v: i === 0 ? 0 : (type === 'ir' ? 1 / a + 1 / A[0] : 1 / a - 1 / N[i] + 1 / A[0] - 1 / N[0]) }));
  for (const [type, cov, exact, rValue] of [['ci', 'gl', 0.015, 0.013729], ['ci', 'h', 0.015, 0.014901], ['ir', 'h', 0.025, 0.025110], ['ir', 'gl', 0.025, 0.025]]) {
    const L = mk(type), P = (cov === 'gl' ? glExact : hamExact)(L, type);
    P.forEach((p, i) => { near(p.A, A[i], 1e-6, `${type}/${cov} cases`); near(p.N, N[i], 1e-5, `${type}/${cov} totals`); });
    near(exactCov(L, type, cov)[0][1], exact, 1e-9, `${type}/${cov} exact covariance`);
    // The engine today equals dosresmeta 2.2.0 (verbatim port). If the lead's fix lands it must equal the exact value.
    const eng = DR._internal.covarLogRR(L, type, cov)[0][1];
    assert.ok(Math.abs(eng - rValue) < 5e-7 || Math.abs(eng - exact) < 5e-7, `${type}/${cov}: engine covariance ${eng} is neither dosresmeta's ${rValue} nor the exact ${exact}`);
  }
});

test('I001/I002: how much of the frozen 724-combination corpus sits in the regime', () => {
  let glci = 0, glciFit = 0, hcir = 0, hcirFit = 0, dsCi = 0, dsCiIr = 0, total = 0, fitted = 0;
  for (const ds of corpus.datasets) {
    const types = studiesOf(ds).map((s) => s.type), ci = types.includes('ci'), ir = types.includes('ir');
    if (ci) dsCi++; if (ci || ir) dsCiIr++;
    for (const f of ds.fits) {
      total++; if (f.ok) fitted++;
      if (f.covariance === 'gl' && ci) { glci++; if (f.ok) glciFit++; }
      if (f.covariance === 'h' && (ci || ir)) { hcir++; if (f.ok) hcirFit++; }
    }
  }
  assert.deepEqual([total, fitted], [724, 576]);
  assert.deepEqual([dsCi, dsCiIr], [9, 12], 'datasets with a ci study; with a ci or ir study (of 16 analysed)');
  assert.deepEqual([glci, glciFit], [319, 249], 'Greenland-Longnecker combinations on data with a ci study (I002)');
  assert.deepEqual([hcir, hcirFit], [72, 53], 'Hamling combinations on data with a ci or ir study (I001)');
});

test('I002: Greenland-Longnecker, exact risk-ratio formula against the pinned fixed-effect linear slopes (9 data sets)', () => {
  const rows = [];
  for (const ds of corpus.datasets) {
    const st = studiesOf(ds); if (!st.some((s) => s.type === 'ci')) continue;
    const ref = ds.fits.find((f) => f.model === 'linear' && f.covariance === 'gl' && f.proc === '2stage' && f.method === 'fixed');
    const ex = fixedLinear(st, (L, type) => exactCov(L, type, 'gl'));
    rows.push({ ds: ds.dataset, pinned: ref.coef[0], pinnedSe: Math.sqrt(ref.vcov[0]), exact: ex.slope, exactSe: ex.se,
      rel: Math.abs(ex.slope / ref.coef[0] - 1), inSe: Math.abs(ex.slope - ref.coef[0]) / Math.sqrt(ref.vcov[0]) });
  }
  assert.equal(rows.length, 9);
  const by = Object.fromEntries(rows.map((r) => [r.ds, r]));
  // Base R (a4_r.out): alcohol_cvd -0.00437380327 -> -0.0044798467 (2.42%); coffee_mort -0.0292886539 -> -0.0294671095 (0.61%).
  near(by.alcohol_cvd.pinned, -0.00437380327, 1e-10, 'alcohol_cvd pinned'); near(by.alcohol_cvd.exact, -0.0044798467, 2e-9, 'alcohol_cvd exact');
  near(by.alcohol_cvd.exactSe, 0.00290617, 5e-9, 'alcohol_cvd exact SE');
  near(by.coffee_mort.pinned, -0.0292886539, 1e-9, 'coffee_mort pinned'); near(by.coffee_mort.exact, -0.0294671095, 2e-9, 'coffee_mort exact');
  near(by.coffee_stroke.exact, -0.0436131322, 2e-9, 'coffee_stroke exact'); near(by.milk_mort.exact, 0.000374901308, 2e-11, 'milk_mort exact');
  const worstRel = rows.reduce((a, b) => (b.rel > a.rel ? b : a)), worstSe = rows.reduce((a, b) => (b.inSe > a.inSe ? b : a));
  assert.equal(worstRel.ds, 'alcohol_cvd'); near(worstRel.rel, 0.0242, 0.0005, 'largest relative change');
  assert.equal(worstSe.ds, 'coffee_mort'); near(worstSe.inSe, 0.0893, 0.001, 'largest change in SE units');
  assert.ok(rows.every((r) => r.rel < 0.04), 'every fixed-effect linear slope moves by less than 4%');
  assert.ok(rows.every((r) => Math.abs(r.exactSe / r.pinnedSe - 1) < 0.002), 'standard errors move by less than 0.2%');
});

test('I002: the engine reproduces its own covariance in closed form (so the comparison above is like for like)', () => {
  // Holds whichever formula the engine uses: the hand-written pooling with the engine's covariance equals fitDR.
  for (const name of ['alcohol_cvd', 'coffee_mort', 'alcohol_esoph']) {
    const ds = corpus.datasets.find((d) => d.dataset === name), st = studiesOf(ds);
    const r = DR.fitDR(st, { model: 'linear', covariance: 'gl', proc: '2stage', method: 'fixed' });
    const h = fixedLinear(st, (L, type) => DR._internal.covarLogRR(L, type, 'gl'));
    near(h.slope, r.coef[0], 1e-9 * Math.sqrt(r.vcov[0][0]), name + ' slope'); near(h.se, Math.sqrt(r.vcov[0][0]), 1e-9 * h.se, name + ' SE');
    near(h.Q, r.qtest.Q[0], 1e-7 * h.Q, name + ' Q');
  }
  // Case-control only data: the exact and the R Greenland-Longnecker formulas are the same equation.
  const es = corpus.datasets.find((d) => d.dataset === 'alcohol_esoph'), st = studiesOf(es);
  const ref = es.fits.find((f) => f.model === 'linear' && f.covariance === 'gl' && f.proc === '2stage' && f.method === 'fixed');
  // dosresmeta::grl stops its Newton iteration when the squared step is below 1e-5 cases squared, so its counts are
  // not fully converged: carried to convergence the pooled slope differs by 6.5e-5 SE here (0.0122022291 against
  // the pinned 0.0122021900). That is far below the I002 effect and is not a different formula.
  const d = Math.abs(fixedLinear(st, (L, type) => exactCov(L, type, 'gl')).slope - ref.coef[0]) / Math.sqrt(ref.vcov[0]);
  assert.ok(d < 1e-4, `alcohol_esoph: case-control data, same equation, difference ${d} SE`);
});

test('I001: Hamling, exact formulas: small slope changes, and the coffee_cancer refusals disappear', () => {
  // Base R (a4_r.out), fixed effect: milk_mort 0.000411692456 -> 0.000410886949 (0.20%); coffee_mort -0.0296427312 -> -0.0295882893 (0.18%).
  const mm = studiesOf(corpus.datasets.find((d) => d.dataset === 'milk_mort')), cm = studiesOf(corpus.datasets.find((d) => d.dataset === 'coffee_mort'));
  near(fixedLinear(mm, (L, type) => exactCov(L, type, 'h')).slope, 0.000410886949, 2e-9, 'milk_mort exact Hamling');
  near(fixedLinear(cm, (L, type) => exactCov(L, type, 'h')).slope, -0.0295882893, 2e-8, 'coffee_mort exact Hamling');
  // coffee_cancer: dosresmeta refuses every Hamling fit ("the leading minor of order 5 is not positive") because the
  // swapped formula gives negative pseudo-counts in a cumulative-incidence study. The corpus pins those refusals.
  const cc = corpus.datasets.find((d) => d.dataset === 'coffee_cancer'), st = studiesOf(cc);
  assert.ok(cc.fits.filter((f) => f.covariance === 'h').every((f) => f.ok === false), 'all 6 Hamling combinations are pinned as refusals');
  assert.equal(cc.fits.filter((f) => f.covariance === 'h').length, 6);
  for (const s of st) {
    const L = levels(s.rows); if (L.length === 2) continue;
    const P = hamExact(L, s.type); assert.ok(P.every((p) => p.A > 0 && p.N > 0 && (s.type === 'ir' || p.A < p.N)), `study ${s.id}: exact pseudo-counts are valid`);
    const S = covFrom(P, L, s.type), n = S.length;
    // positive definite: Cholesky succeeds
    const C = S.map((r) => r.slice()); for (let j = 0; j < n; j++) { for (let k = 0; k < j; k++) C[j][j] -= C[j][k] ** 2; assert.ok(C[j][j] > 0, `study ${s.id}: exact Hamling covariance is positive definite`); C[j][j] = Math.sqrt(C[j][j]);
      for (let i = j + 1; i < n; i++) { for (let k = 0; k < j; k++) C[i][j] -= C[i][k] * C[j][k]; C[i][j] /= C[j][j]; } }
  }
  near(fixedLinear(st, (L, type) => exactCov(L, type, 'h')).slope, 0.00404497811, 2e-8, 'coffee_cancer exact Hamling slope (base R 0.00404497811)');
});
