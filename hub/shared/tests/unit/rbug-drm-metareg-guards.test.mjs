// dose-response-ma meta-regression: three requests that cannot be honoured were not said in words
// (dosresmeta 2.2.0 fault register I129, and the neighbours of I013/I014 and I024).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const DR = createRequire(import.meta.url)('../../../../shared/dose-response.js');
const page = dosePage();
const rows = page.exampleRows;
const studies = cov => { const by = new Map();
  for (const line of rows) { const p = line.split(',').map(s => s.trim()); if (!by.has(p[0])) by.set(p[0], { id: p[0], rows: [], mod: cov(p[0]) });
    by.get(p[0]).rows.push({ dose: +p[1], cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] }); }
  return [...by.values()]; };

// I129: dosresmeta gives R's raw error ("the leading minor of order 2 is not positive"; "singular matrix 'a' in solve").
// The page gave "Cannot read properties of null (reading 'length')" (REML, ML) or "singular matrix in least squares
// (rank-deficient design)" (fixed effect, method of moments).
test('I129: the same covariate value in every study is refused in words, for every method and curve', () => {
  const same = rows.map(l => l + ', 3').join('\n');
  for (const method of ['REML', 'ML', 'MM', 'FE']) for (const shape of ['linear', 'quadratic']) {
    const r = page.run({ data: same, mod: true, method, shape });
    assert.equal(r.last, null);
    assert.match(r.messages, /meta-regression needs a covariate that differs between studies \(every study has covariate 3\)/, `${method} ${shape}: ${r.messages}`);
    assert.doesNotMatch(r.messages, /Cannot read|null|singular/);
  }
  for (const method of ['reml', 'ml', 'mm', 'fixed']) { // the engine itself returns the refusal; it does not throw
    const f = DR.fitDR(studies(() => 3), { mod: true, method });
    assert.equal(f.ok, false); assert.match(f.error, /covariate that differs between studies/);
  }
  assert.equal(DR.fitDR(studies(id => (id === '1' ? 2 : 3)), { mod: true }).ok, true, 'two different values are enough');
});

// Found in draft #1733: values that differ only in their last digits pass the check above, and REML and ML then ended in
// "Cannot read properties of null (reading 'length')".
test('a covariate that differs only in its last digits is refused in words; publication years are fitted', () => {
  const ids = [...new Set(rows.map(l => l.split(',')[0].trim()))], by = f => id => f(ids.indexOf(id));
  for (const method of ['REML', 'ML', 'MM', 'FE']) for (const shape of ['linear', 'quadratic']) for (const f of [i => 1e8 + i / 1000, i => (i === 5 ? 3 + 1e-12 : 3)]) {
    const r = page.run({ data: rows.map(l => l + ', ' + by(f)(l.split(',')[0].trim())).join('\n'), mod: true, method, shape });
    assert.equal(r.last, null, `${method} ${shape}`);
    assert.match(r.messages, /ML/.test(method) ? /covariate barely differs between studies/ : /singular matrix/, `${method} ${shape}: ${r.messages}`);
    assert.doesNotMatch(r.messages, /Cannot read/);
  }
  for (const method of ['reml', 'ml']) {
    const zero = DR.fitDR(studies(by(i => i)), { mod: true, method }), years = DR.fitDR(studies(by(i => 2001 + i)), { mod: true, method });
    assert.equal(years.ok, true, years.error); assert.ok(Math.abs(zero.coef[1] - years.coef[1]) < 1e-7, 'the slope on the covariate does not depend on its origin');
  }
});

// I013/I014 neighbour: dosresmeta's one-stage meta-regression is a different and incomplete model. The engine dropped
// the covariate without a word when asked for it with the one-stage approach (ok: true, mod: false, no warning).
// The page never asks (it unticks and disables the box); other callers of fitDR could.
test('a covariate asked for with the one-stage approach is refused, not dropped silently', () => {
  for (const method of ['reml', 'ml', 'fixed']) {
    const f = DR.fitDR(studies(id => +id), { mod: true, proc: '1stage', method, model: 'quadratic' });
    assert.equal(f.ok, false, `one-stage ${method}`);
    assert.match(f.error, /meta-regression is available for the two-stage approach only/);
  }
  const plain = DR.fitDR(studies(id => +id), { proc: '1stage', method: 'fixed', model: 'quadratic' });
  assert.equal(plain.ok, true); assert.equal(plain.coef.length, 2);
  const onPage = page.run({ data: rows.map(l => l + ', ' + l.split(',')[0].trim()).join('\n'), mod: true, proc: '1stage', method: 'FE' });
  assert.ok(onPage.last, 'the page still fits: it switches the covariate off itself'); assert.equal(onPage.covariateChecked, false); assert.equal(onPage.last.metaRegression, false);
});

// I024 neighbour: with 2 studies and a covariate the model has as many coefficients as study estimates. The restricted
// likelihood is then flat in the between-study variance, and the page (like dosresmeta, checked in webR: Psi = 0.001)
// reported the optimiser's starting value 0.001 as tau2 and built the standard errors on it, without a word.
test('two studies and a covariate with random effects: the fit says that tau2 cannot be estimated (numbers unchanged)', () => {
  const two = rows.filter(l => ['1', '6'].includes(l.split(',')[0].trim())).map(l => l + ', ' + (l.split(',')[0].trim() === '1' ? 0 : 1)).join('\n');
  const reml = page.run({ data: two, mod: true, method: 'REML' });
  assert.ok(Math.abs(reml.last.Psi[0][0] - 0.001) < 1e-12, 'REML tau2 is still the starting value, as in dosresmeta');
  assert.ok(Math.abs(reml.last.beta[0] - 0.01083506) < 5e-7 && Math.abs(reml.last.beta[1] - -0.02089324) < 5e-7, 'coefficients as dosresmeta (0.01083506, -0.02089324)');
  for (const method of ['REML', 'ML', 'MM']) {
    const r = page.run({ data: two, mod: true, method });
    assert.match(r.messages, /as many coefficients as study estimates.*between-study variance cannot be estimated/, `${method}: ${r.messages}`);
    assert.ok(r.last.warnings.some(w => /cannot be estimated/.test(w)), 'the exported results carry the warning');
  }
  assert.doesNotMatch(page.run({ data: two, mod: true, method: 'FE' }).messages, /cannot be estimated/, 'fixed effect has no between-study variance');
  const six = rows.map(l => l + ', ' + l.split(',')[0].trim()).join('\n');
  assert.doesNotMatch(page.run({ data: six, mod: true }).messages, /cannot be estimated/, 'six studies: no warning');
});
