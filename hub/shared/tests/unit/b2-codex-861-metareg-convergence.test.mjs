// Codex review of PR #861 (meta-regression estimator panel): ordinary 8-study REML fits were refused with
// "Fisher scoring did not converge in 10000 iterations" where metafor fits them. The stopping rule was
// |change| <= 1e-14 (tau^2 + min vi): below the rounding of the REML score, so Fisher scoring could cycle between
// neighbouring doubles (or approach the root by a slowly damped alternation) and never meet it.
// Fixed: |change| <= 1e-12 (tau^2 + vh), vh the harmonic mean of vi.
//
// Data: 8 studies of the pinned corpus (limit-ma/validate/corpus/corpus.json; rows by 0-based index), moderator
// x = 1..8 (study number), the panel's defaults (REML, z test). R 4.5.1, metafor 4.8-0 (webR):
//   rma(yi, sei = sei, mods = ~ x, method = "REML", control = list(threshold = 1e-12, maxiter = 10000))
//                                  tau2                  intrcpt               x                     se(x)
//   dat.mcdaniel1994::002 rows 2,16,45,53,81,89,146,158
//                                  0.0019837642074396473 0.27803167981896937   -0.0092913979945028514 0.019173636467694613
//   dat.crisafulli2020::001 rows 2,8,11,12,20,21,23,25
//                                  0.002289930824293517  -8.3662330400787948   -0.022011309144242208  0.026598379838772748
//   dat.dagostino1998::002 rows 0,11,14,25,31,33,49,64
//                                  0.0023552302314345241 0.26624653378934798   -0.016657137402383403  0.024464946927167736
//   dat.nielweise2007::001 rows 0-7 (the first 8 studies)
//                                  0.039767637622868723  -1.740708182751957    0.14140404723318761    0.19015630872866759
//   (with metafor's default control the last one stops: "Fisher scoring algorithm did not converge").
// Where metafor's Fisher scoring itself does not converge (threshold 1e-12, maxiter 10000 and default control),
// the panel still refuses, e.g. dat.cohen1981::001 rows 0,3,6,11,15,16,17,18 with x = 1..8:
//   rma(...) -> Error: Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies.
// Over 192 such inputs (k = 8 corpus subsets and synthetic, REML), the panel now fits exactly the 122 that metafor
// fits (tau^2 to 4.8e-10, slope to 5.4e-12) and refuses the 70 that metafor refuses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const E = require('../../../../meta-regression/estimator-panel.js');
const corpus = JSON.parse(readFileSync(new URL('../../../../limit-ma/validate/corpus/corpus.json', import.meta.url), 'utf8'));

function input(id, rows) {
  const d = corpus.find((c) => c.id === id);
  assert.ok(d, id);
  const se = rows.map((i) => d.se[i]);
  return { yi: rows.map((i) => d.te[i]), vi: se.map((s) => s * s), sei: se, mods: rows.map((_, j) => [j + 1]), names: ['x'], method: 'REML', test: 'z' };
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-3, Math.abs(b));

const CASES = [
  ['dat.mcdaniel1994::002', [2, 16, 45, 53, 81, 89, 146, 158], [0.0019837642074396473, 0.27803167981896937, -0.0092913979945028514, 0.019173636467694613]],
  ['dat.crisafulli2020::001', [2, 8, 11, 12, 20, 21, 23, 25], [0.002289930824293517, -8.3662330400787948, -0.022011309144242208, 0.026598379838772748]],
  ['dat.dagostino1998::002', [0, 11, 14, 25, 31, 33, 49, 64], [0.0023552302314345241, 0.26624653378934798, -0.016657137402383403, 0.024464946927167736]],
  ['dat.nielweise2007::001', [0, 1, 2, 3, 4, 5, 6, 7], [0.039767637622868723, -1.740708182751957, 0.14140404723318761, 0.19015630872866759]]
];

for (const [id, rows, [tau2, b0, b1, se1]] of CASES) {
  test(`k = 8 REML fit that metafor fits is fitted, and equals rma(): ${id}`, () => {
    let r;
    assert.doesNotThrow(() => { r = E.fit(input(id, rows)); });
    assert.ok(rel(r.tau2, tau2) < 1e-8, `tau2 ${r.tau2} vs R ${tau2}`);
    assert.ok(rel(r.coef[0].estimate, b0) < 1e-8, `intrcpt ${r.coef[0].estimate} vs R ${b0}`);
    assert.ok(rel(r.coef[1].estimate, b1) < 1e-8, `x ${r.coef[1].estimate} vs R ${b1}`);
    assert.ok(rel(r.coef[1].se, se1) < 1e-8, `se(x) ${r.coef[1].se} vs R ${se1}`);
  });
}

test('where metafor\'s Fisher scoring does not converge either, the panel still refuses', () => {
  assert.throws(() => E.fit(input('dat.cohen1981::001', [0, 3, 6, 11, 15, 16, 17, 18])), /Fisher scoring did not converge/);
});

// Codex re-review: the exported R call hard-coded threshold 1e-12 and fails ("did not converge") on cost-sized effects
// (100 to 500), since metafor compares the absolute tau^2 step with it. Same data-scaled rule as #881/#885:
// threshold = tol = 1e-12 * max(1, range(yi)^2, max(sei^2)). R 4.5.1 / metafor 4.8 (webR) on 20 random cost-sized
// meta-regressions (k 6-11, yi 100-500, sei 10-70) x REML/ML/PM/EB: old control failed 23 of 80, new control 0 of 80,
// and R's tau^2 and slope match the panel to 1.2e-8 relative.
test('exported R control scales with the data; unit-scale data keep 1e-12', () => {
  const big = { yi: [120, 340, 480, 210, 305, 150], sei: [20, 35, 50, 15, 40, 25], mods: [[1], [2], [3], [4], [5], [6]], names: ['x'], method: 'REML', test: 'z' };
  big.vi = big.sei.map((s) => s * s);
  assert.match(E.rCall(big), /control = list\(threshold = 1\.3e-7, tol = 1\.3e-7, maxiter = 10000\)/);
  const unit = { yi: [0.1, -0.2, 0.3], sei: [0.2, 0.1, 0.3], mods: [[1], [2], [3]], names: ['x'], method: 'REML', test: 'z' };
  unit.vi = unit.sei.map((s) => s * s);
  assert.match(E.rCall(unit), /control = list\(threshold = 1e-12, tol = 1e-12, maxiter = 10000\)\)/);
});
