// Sparse one-stage RCS fits against dosresmeta::dosresmeta + Hmisc::rcspline.eval.
// Regenerate: Rscript dose-response-ma/validate/sparse-one-stage-spline.R
// Fail-first demonstration: node <this-file> --mutate
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const DR = createRequire(import.meta.url)('../../../../shared/dose-response.js');
const reference = JSON.parse(read('dose-response-ma/validate/sparse-one-stage-spline.json'));
const tolerance = 1e-6; // Absolute, deterministic fixed-effect GLS; no optimizer.
const mutate = process.argv.includes('--mutate');
function close(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= tolerance,
    `${label}: page=${actual}, R=${expected}, absDiff=${Math.abs(actual - expected)}, tolerance=${tolerance}`);
}
function inputs(refs, reverse) {
  const doses = [[2, 5], [4, 8], [6, 10], [7, 12]];
  const effects = [[.12, .31], [.18, .27], [.22, .14], [.15, -.08]];
  const ses = [[.12, .16], [.14, .18], [.13, .17], [.15, .19]];
  const rows = refs.flatMap((ref, i) => [
    { id: `synthetic-${i + 1}`, dose: ref, logrr: 0, se: 0 },
    ...doses[i].map((dose, j) => ({ id: `synthetic-${i + 1}`, dose, logrr: effects[i][j], se: ses[i][j] }))
  ]);
  return reverse ? rows.reverse() : rows;
}
const cases = [
  { name: 'zero-reference', refs: [0, 0, 0, 0] },
  { name: 'shifted-references', refs: [1, 2, 3, 4] },
  { name: 'reversed-rows', refs: [1, 2, 3, 4], reverse: true }
];
assert.deepEqual(reference.cases.map(c => c.name), cases.map(c => c.name));
assert.match(read('dose-response-ma/index.html'), /<script src="\.\.\/shared\/dose-response\.js"><\/script>/);
for (const [i, c] of cases.entries()) test(`sparse one-stage spline: ${c.name}`, () => {
  const ref = reference.cases[i], rows = inputs(c.refs, c.reverse);
  assert.deepEqual(rows, ref.rows, 'independently written Node/R inputs must match');
  assert.deepEqual(ref.knots, [0, 3, 6, 10]);
  assert.deepEqual(ref.grid, [0, 1, 2, 5, 9, 12]);
  assert.equal(ref.xref, c.refs[0]);
  const ids = [...new Set(rows.map(r => r.id))];
  const studies = ids.map(id => ({ id, rows: rows.filter(r => r.id === id) }));
  const opts = { model: 'rcs', knots: [0, 3, 6, 10], covariance: 'indep', proc: '1stage', method: 'fixed' };
  const fit = DR.fitDR(studies, opts);
  assert.ok(fit.ok, fit.error);
  assert.equal(fit.proc, '1stage');
  assert.equal(fit.method, 'fixed');
  assert.equal(fit.k, 4);
  assert.equal(fit.q, 3);
  assert.equal(fit.nobs, 8);
  assert.deepEqual(fit.excluded, []);
  assert.ok(fit.studies.every(s => s.nNonRef < fit.q), 'each study alone is underdetermined');
  assert.equal(ref.two_stage_refused, true);
  const twoStage = DR.fitDR(studies, { ...opts, proc: '2stage' });
  assert.equal(twoStage.ok, false);
  assert.match(twoStage.error, /one-stage/i);
  // Deliberately perturb the returned coefficient (no source mutation or disk write).
  if (mutate) fit.coef[0] += .01;
  assert.equal(fit.coef.length, ref.coef.length);
  fit.coef.forEach((v, j) => close(v, ref.coef[j], `coef[${j}]`));
  assert.equal(fit.vcov.length, ref.vcov.length);
  fit.vcov.forEach((row, j) => {
    assert.equal(row.length, ref.vcov[j].length);
    row.forEach((v, k) => close(v, ref.vcov[j][k], `vcov[${j}][${k}]`));
  });
  close(fit.logLik, ref.logLik, 'logLik');
  const pred = fit.predict([0, 1, 2, 5, 9, 12], c.refs[0]);
  assert.equal(pred.length, ref.prediction.logRR.length);
  pred.forEach((p, j) => {
    close(p.logRR, ref.prediction.logRR[j], `prediction[${j}]`);
    close(p.se, ref.prediction.se[j], `prediction SE[${j}]`);
  });
});
