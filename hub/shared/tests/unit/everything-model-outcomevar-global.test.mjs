// fitOutcomeVar must return the highest maximum of the likelihood, not the nearest one. On small data the likelihood of
// the separate-variances model can have two maxima. Before 26 Dec 2026 the search ran from one start and returned the
// lower one on the sets below (metafor 4.8 rma.mv, struct = "DIAG", method = "ML", stops there too from its default start).
// The likelihood is written here from its definition: V = diag(v) + tau2_o J within a study and outcome, GLS beta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/everything-model.js');

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return { x: M.map((r, i) => r[n] / r[i]), logDet: M.reduce((s, r, i) => s + Math.log(Math.abs(r[i])), 0) };
}
function logLik(rows, tau2) { // tau2: { outcome: value }
  const outs = [...new Set(rows.map(r => r.outcome))], times = [...new Set(rows.map(r => r.time))].slice(1);
  const X = rows.map(r => [...outs.map(o => +(o === r.outcome)), ...times.map(t => +(t === r.time))]), p = X[0].length;
  const V = rows.map((a, i) => rows.map((b, j) => (i === j ? a.vi : 0) + (a.study === b.study && a.outcome === b.outcome ? tau2[a.outcome] : 0)));
  const y = rows.map(r => r.yi), WX = X[0].map((_, c) => solve(V, X.map(r => r[c])).x), Wy = solve(V, y);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), colX = c => X.map(r => r[c]);
  const beta = solve(Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => dot(colX(a), WX[b]))), Array.from({ length: p }, (_, a) => dot(colX(a), Wy.x))).x;
  const e = y.map((v, i) => v - dot(X[i], beta));
  return { ll: -0.5 * (rows.length * Math.log(2 * Math.PI) + Wy.logDet + dot(e, solve(V, e).x)), beta };
}
const R = a => a.map(([study, outcome, time, yi, vi]) => ({ study: 's' + study, outcome: 'o' + outcome, time: 't' + time, yi, vi }));
const SETS = {
  'one outcome, five studies': { rows: R([[0, 0, 0, 2, 16], [1, 0, 0, 3, 8], [2, 0, 0, 0, 0.01], [3, 0, 0, 3, 4], [4, 0, 0, -3, 1]]), tau2: { o0: 0 }, mu: { o0: -0.017252002464571783 } },
  'two outcomes, a': { rows: R([[0, 0, 0, 1, 0.5], [0, 1, 1, 1, 0.25], [1, 0, 0, 2, 0.04], [1, 1, 0, 0, 0.04], [2, 0, 1, -1, 0.25], [2, 1, 1, 0, 0.04], [3, 0, 1, -2, 0.5]]), tau2: { o0: 2.343, o1: 0 }, mu: { o0: 0.04228, o1: 0.04633 } },
  'two outcomes, b': { rows: R([[0, 0, 0, -3, 0.25], [0, 1, 1, 0, 0.25], [1, 0, 1, 2, 0.05], [1, 1, 0, -3, 1], [1, 1, 1, -1, 0.1], [2, 0, 1, 2, 0.5], [2, 1, 0, 0, 0.05]]), tau2: { o0: 0, o1: 4.833 }, mu: { o0: -2.346, o1: -3.063 } },
};
for (const [name, s] of Object.entries(SETS)) test(`fitOutcomeVar returns the highest maximum: ${name}`, () => {
  const f = E.fitOutcomeVar(s.rows); assert.equal(f.ok, true); assert.equal(f.converged, true);
  const known = logLik(s.rows, s.tau2), at = Object.fromEntries(f.outcomes.map(o => [o, f.tau2_by_outcome[o].tau2]));
  assert.ok(Math.abs(logLik(s.rows, at).ll - f.log_likelihood) < 1e-8, 'the reported log-likelihood is that of the reported variances');
  assert.ok(f.log_likelihood >= known.ll - 1e-6, `${f.log_likelihood} is below ${known.ll}`);
  for (const o in s.mu) assert.ok(Math.abs(f.mu[o].estimate - s.mu[o]) < 1e-3, `${o}: ${f.mu[o].estimate}`);
  // no point of a grid over the variances does better
  const g = [0, 0.01, 0.03, 0.1, 0.3, 1, 2, 3, 5, 10, 30], outs = f.outcomes;
  const walk = (i, t) => { if (i === outs.length) assert.ok(logLik(s.rows, t).ll <= f.log_likelihood + 1e-9, JSON.stringify(t)); else g.forEach(v => walk(i + 1, { ...t, [outs[i]]: v })); };
  walk(0, {});
});

test('with one outcome in one period, the separate-variances fit and the shared fit are the same model and agree', () => {
  const rows = SETS['one outcome, five studies'].rows, a = E.fit(rows), b = E.fitOutcomeVar(rows);
  assert.ok(Math.abs(a.mu.o0.estimate - b.mu.o0.estimate) < 1e-6 && Math.abs(a.mu.o0.se - b.mu.o0.se) < 1e-6, `${a.mu.o0.estimate} ${b.mu.o0.estimate}`);
});
