// dosresmeta register I090: hamling() never checks optim's convergence code or what is left of the
// objective. shared/dose-response.js ported that: Nelder-Mead can stop far from a solution and the counts
// were used without a word. The counts are left as dosresmeta's (no number changes); the fit now warns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../../../shared/dose-response.js', import.meta.url), 'utf8');
const context = vm.createContext({});
const anchor = '_internal: { nmmin:';
assert.ok(source.includes(anchor));
vm.runInContext(source.replace(anchor, '_internal: { hamlingCounts: hamlingCounts, nmmin:'), context);
const DR = context.AlmDoseResponse;

// Cumulative-incidence study from a simulation of 6,000 adjusted studies (lane l1): the search ends with
// objective 3.92, although counts meeting both conditions exist (objective < 1e-16 after restarts).
const stuck = [[0, 60, 215, 0, 0], [1, 219, 817, 0.06326480673629448, 0.02575070729034024], [2, 268, 783, 0.4747951726498988, 0.015485449103273777],
  [3, 271, 899, -0.12080614532995318, 0.024902751883622003], [4, 235, 980, -0.2536068095948641, 0.026738620448335346], [5, 234, 960, -0.22633522962573838, 0.02942710685425296]];
const rowsOf = (t, type) => t.map(([dose, cases, n, y, v]) => ({ dose, cases, n, logrr: y, se: v ? Math.sqrt(v) : null, type }));
const levelsOf = (t) => t.map(([dose, cases, n, y, v]) => ({ dose, cases, n, y, v }));

// The two conditions of Hamling et al. (2008), computed here from the returned counts.
function mismatch(L, P, type) {
  const cc = type === 'cc', ref = L.findIndex((l) => l.v === 0), sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const p0 = cc ? (L[ref].n - L[ref].cases) / sum(L, (l) => l.n - l.cases) : L[ref].n / sum(L, (l) => l.n);
  const z0 = cc ? sum(L, (l) => l.n - l.cases) / sum(L, (l) => l.cases) : sum(L, (l) => l.n) / sum(L, (l) => l.cases);
  const p1 = cc ? (P[ref].N - P[ref].A) / sum(P, (o) => o.N - o.A) : P[ref].N / sum(P, (o) => o.N);
  const z1 = cc ? sum(P, (o) => o.N - o.A) / sum(P, (o) => o.A) : sum(P, (o) => o.N) / sum(P, (o) => o.A);
  return { share: Math.abs(p1 - p0) / p0, ratio: Math.abs(z1 - z0) / z0 };
}

test('I090 plant: the returned counts miss the conditions by far, yet are positive and pass every check', () => {
  const L = levelsOf(stuck), P = DR._internal.hamlingCounts(L, 'ci'), m = mismatch(L, Array.from(P), 'ci');
  assert.ok(Array.from(P).every((o) => o.A > 0 && o.N > o.A));
  assert.ok(m.share > 0.5 || m.ratio > 0.5, `share off by ${m.share}, ratio off by ${m.ratio}`);
});

test('I090: the fit says which study, and by how much', () => {
  for (const proc of ['1stage', '2stage']) {
    const r = DR.fitDR([{ id: 'Stuck', rows: rowsOf(stuck, 'ci') }], { covariance: 'h', proc, method: 'fixed' });
    assert.equal(r.ok, true, r.error);
    const w = r.warnings.filter((x) => /Hamling search stopped/.test(x));
    assert.equal(w.length, 1, JSON.stringify(r.warnings));
    assert.match(w[0], /^Study Stuck: /); assert.match(w[0], /up to \d+(\.\d+)?%/); assert.match(w[0], /dosresmeta uses the same counts without a warning/);
  }
});

test('I090 control: the numbers are unchanged, and a solved study gets no warning', () => {
  const r = DR.fitDR([{ id: 'Stuck', rows: rowsOf(stuck, 'ci') }], { covariance: 'h', proc: '1stage', method: 'fixed' });
  assert.equal(r.coef[0], MAIN.coef); assert.equal(r.vcov[0][0], MAIN.v); // origin/main at 0426cb1
  // crude case-control counts: Hamling returns them exactly
  const A = [40, 60, 90], N = [100, 120, 150], odds = (k) => A[k] / (N[k] - A[k]), s = (k) => 1 / A[k] + 1 / (N[k] - A[k]);
  const rows = A.map((a, k) => ({ dose: k * 10, cases: a, n: N[k], logrr: k ? Math.log(odds(k) / odds(0)) : 0, se: k ? Math.sqrt(s(k) + s(0)) : null, type: 'cc' }));
  const ok = DR.fitDR([{ id: 'Crude', rows }], { covariance: 'h' });
  assert.equal(ok.ok, true); assert.equal(ok.warnings.filter((x) => /Hamling/.test(x)).length, 0);
  // Greenland-Longnecker and independent covariance never carry the warning
  for (const covariance of ['gl', 'indep']) assert.equal(DR.fitDR([{ id: 'Stuck', rows: rowsOf(stuck, 'ci') }], { covariance }).warnings.filter((x) => /Hamling/.test(x)).length, 0);
});
const MAIN = {"coef":-0.09755050605161004,"v":0.000782867334274761};
