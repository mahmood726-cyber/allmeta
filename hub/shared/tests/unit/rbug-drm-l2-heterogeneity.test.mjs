// dosresmeta 2.2.0 fault register, lane l2, topics Heterogeneity, Wald test, Meta-regression, Methods
// (I013, I014, I025, I068, I070, I078, I079, I130, I134, I151-I160, I163, I164, I167, I173).
// The engine (shared/dose-response.js) is compared with base-R matrix algebra written out by hand, not with
// dosresmeta: rbug-drm-l2-byhand-reference.R (R 4.5.1; no dosresmeta, no mixmeta; independent within-study
// covariance, so no number in the reference comes from the engine) -> rbug-drm-l2-byhand-reference.json.
// The per-coefficient Q df (I023) and Q at 0 df (I024) are NOT pinned here: they are fixed separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const require = createRequire(import.meta.url);
const DR = require('../../../../shared/dose-response.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-drm-l2-byhand-reference.json', import.meta.url), 'utf8'));
const page = dosePage();
const Z = { 1: 1, 2: 3, 3: 2, 4: 5, 5: 9, 6: 4 }; // the study covariate of the reference script
const studies = (() => {
  const by = new Map();
  for (const line of page.exampleRows) { const p = line.split(',').map(s => s.trim()); if (!by.has(p[0])) by.set(p[0], { id: p[0], rows: [], mod: Z[p[0]] });
    by.get(p[0]).rows.push({ dose: +p[1], cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] }); }
  return [...by.values()];
})();
const rel = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${label}: engine ${a}, by hand ${b}`);
const fit = (ref, o) => { const r = DR.fitDR(studies, { model: ref.model, covariance: 'indep', mod: ref.mod, ...o }); assert.ok(r.ok, r.error); return r; };

for (const ref of REF) {
  const name = `${ref.model}${ref.mod ? ' with a covariate' : ''}`;

  test(`${name}: study coefficients, pooled fixed-effect fit, Q, I2, log-likelihood and AIC equal the by-hand values`, () => {
    const r = fit(ref, { proc: '2stage', method: 'fixed' });
    r.perStudy.forEach((p, i) => p.beta.forEach((b, j) => rel(b, ref.perStudy[i][j], 1e-10, `study ${i + 1} coefficient ${j + 1}`)));
    r.coef.forEach((b, j) => { rel(b, ref.coef[j], 1e-10, `coefficient ${j + 1}`); rel(Math.sqrt(r.vcov[j][j]), ref.se[j], 1e-10, `SE ${j + 1}`); });
    rel(r.qtest.Q[0], ref.Q, 1e-10, 'Q'); assert.equal(r.qtest.df[0], ref.df); rel(r.qtest.p[0], ref.p, 1e-9, 'p of Q'); rel(r.I2, ref.I2, 1e-9, 'I2');
    r.qtest.Q.slice(1).forEach((q, j) => rel(q, ref.Qj[j], 1e-10, `Q of coefficient ${j + 1}`));
    rel(r.logLik, ref.logLik, 1e-10, 'log-likelihood'); rel(r.aic, ref.aic, 1e-10, 'AIC (one parameter per coefficient)');
  });

  // I025 and neighbours: the page offers the overall test and, without a covariate, the test of the terms after the first.
  test(`${name}: Wald tests and their degrees of freedom`, () => {
    const r = fit(ref, { proc: '2stage', method: 'fixed' });
    rel(r.wald.chi2, ref.wald, 1e-9, 'Wald chi2'); assert.equal(r.wald.df, ref.waldDf); rel(r.wald.p, ref.waldP, 1e-9, 'Wald p');
    if (ref.nonlin === null) assert.equal(r.waldNonlin, undefined, 'no non-linearity test for a linear curve or with a covariate');
    else { rel(r.waldNonlin.chi2, ref.nonlin, 1e-9, 'non-linearity chi2'); assert.equal(r.waldNonlin.df, 1); }
  });

  // I078, I079, I155-neighbours: gof() is always the fixed-effect fit to all points, whatever was estimated.
  test(`${name}: goodness of fit (deviance, df, p, R2, adjusted R2) is the same by-hand value for every estimation method`, () => {
    for (const o of [{ proc: '2stage', method: 'fixed' }, { proc: '2stage', method: 'reml' }, { proc: '2stage', method: 'mm' }]) {
      const g = fit(ref, o).gof;
      rel(g.D, ref.gof.D, 1e-10, 'deviance'); assert.equal(g.df, ref.gof.df); rel(g.p, ref.gof.p, 1e-9, 'p'); rel(g.R2, ref.gof.R2, 1e-10, 'R2'); rel(g.R2adj, ref.gof.R2adj, 1e-10, 'adjusted R2');
    }
  });

  // I013, I068, I070: with a covariate every dose term has its own interaction (2q coefficients) and predictions are x'b at the covariate value.
  test(`${name}: predictions at doses 5, 20, 45 against 10${ref.mod ? ' at covariate 4; one interaction per dose term' : ''}`, () => {
    const r = fit(ref, { proc: '2stage', method: 'fixed' }), q = ref.model === 'linear' ? 1 : 2;
    assert.equal(r.coef.length, ref.mod ? 2 * q : q);
    const p = r.predict([5, 20, 45], 10, ref.mod ? 4 : undefined);
    p.forEach((v, i) => { rel(v.logRR, ref.pred[i], 1e-10, `log RR at ${v.dose}`); rel(v.se, ref.predSe[i], 1e-10, `SE at ${v.dose}`); });
  });

  if (!ref.mod) test(`${name}: one-stage fixed effect (coefficients, log-likelihood, AIC)`, () => {
    const r = fit(ref, { proc: '1stage', method: 'fixed' });
    r.coef.forEach((b, j) => rel(b, ref.oneStage.coef[j], 1e-10, `coefficient ${j + 1}`));
    rel(r.logLik, ref.oneStage.logLik, 1e-10, 'log-likelihood'); rel(r.aic, ref.oneStage.aic, 1e-10, 'AIC');
    assert.equal(r.qtest, null, 'no Q test for the one-stage approach');
  });

  // Linear curve: one variance parameter, so R finds the exact maximum by a one-dimensional search.
  if (ref.model === 'linear') for (const method of ['ml', 'reml']) for (const proc of ref.mod ? ['2stage'] : ['2stage', '1stage']) {
    test(`${name}, ${proc} ${method}: tau2, coefficients and log-likelihood are at the by-hand maximum`, () => {
      const exact = ref[method + (proc === '2stage' ? '2' : '1')];
      for (const polish of [false, true]) {
        const r = fit(ref, { proc, method, polish });
        // dosresmeta's stopping rule (the default) is reltol sqrt(eps) on the log-likelihood; the polished fit goes to the maximum
        rel(r.logLik, exact.logLik, polish ? 1e-9 : 1e-7, 'log-likelihood'); assert.ok(r.logLik <= exact.logLik + 1e-9, 'not above the maximum');
        assert.ok(Math.abs(r.Psi[0][0] - exact.tau2) <= (polish ? 1e-4 : 2e-2) * exact.tau2, `tau2 ${r.Psi[0][0]} against ${exact.tau2}`);
        r.coef.forEach((b, j) => assert.ok(Math.abs(b - exact.coef[j]) <= (polish ? 1e-5 : 2e-3) * exact.se[j], `coefficient ${j + 1}: ${b} against ${exact.coef[j]}`));
        rel(r.aic, -2 * r.logLik + 2 * (r.coef.length + 1), 1e-12, 'AIC counts the coefficients and one variance');
      }
    });
  }
}

// I134: dosresmeta's one-stage REML log-likelihood leaves out the +0.5 log det(X'X) that mixmeta (two-stage) includes.
// The engine reproduces both, so the two restricted log-likelihoods of the same linear model differ by a constant
// that depends on the unit of the dose. Pinned as it is today; the page labels are the subject of a separate fix.
test('I134 (shared, as dosresmeta): one-stage and two-stage REML log-likelihoods of the linear model differ by known constants', () => {
  const ref = REF.find(r => r.model === 'linear' && !r.mod);
  const one = fit(ref, { proc: '1stage', method: 'reml', polish: true }), two = fit(ref, { proc: '2stage', method: 'reml', polish: true });
  rel(one.Psi[0][0], two.Psi[0][0], 1e-4, 'same tau2'); rel(one.coef[0], two.coef[0], 1e-6, 'same slope');
  rel(one.logLik, ref.reml1.logLik, 1e-9, 'one-stage restricted log-likelihood (dosresmeta constant)');
  rel(two.logLik, ref.reml2.logLik, 1e-9, 'two-stage restricted log-likelihood (mixmeta constant)');
  assert.ok(Math.abs(ref.reml1.halfLogDetXtX - 4.91579516273) < 1e-9);
});

// I154, I163, I164, I173: 1 - pchisq() and 2 * (1 - pnorm()) lose everything below 1e-16; the page's tail is computed directly.
test('I154, I164, I173: very small p-values keep their precision and are shown as "< 0.0001", never as 0', () => {
  const up = DR._internal.pchisqUpper;
  rel(up(400, 1) / 5.50724823721247e-89, 1, 1e-9, 'upper tail of chi2 = 400 on 1 df (R: pchisq(400, 1, lower.tail = FALSE))');
  rel(up(90, 3) / 2.19057011928531e-19, 1, 1e-9, 'upper tail of chi2 = 90 on 3 df');
  const big = page.exampleRows.map(l => { const p = l.split(','); if (p[5].trim()) { p[4] = ' ' + (-0.02 * +p[1]); p[5] = ' 0.1'; } return p.join(','); });
  const r = page.run({ data: big.join('\n'), cov: 'indep', method: 'FE' });
  assert.ok(r.last.wald.p > 0 && r.last.wald.p < 1e-20, `exported Wald p ${r.last.wald.p}`);
  assert.match(r.tests, /Wald test, all dose coefficients = 0 χ² = [\d.]+, df = 1, p < 0\.0001/);
  assert.doesNotMatch(r.coefficients + r.tests, /p = 0\.0000|\b0\.0000\b/);
});

// I130, I167: mixmeta labels the pooled slope "(Intercept)" and the interaction by the moderator only.
// I157-I160: log-likelihood, AIC and the estimation method are printed as NA or blank for some methods.
test('I130, I158-I160, I167: terms are named by dose term; the method is always named; no log-likelihood row for method of moments', () => {
  const mod = page.exampleRows.map(l => l + ', ' + Z[l.split(',')[0].trim()]);
  const r = page.run({ data: mod.join('\n'), shape: 'quadratic', mod: true });
  assert.deepEqual(r.last.terms, ['dose', 'dose²', 'dose × covariate', 'dose² × covariate']);
  for (const [method, label] of [['REML', 'REML'], ['ML', 'ML'], ['MM', 'method of moments'], ['FE', 'fixed effect'], ['PM', 'Paule–Mandel'], ['DL', 'DerSimonian–Laird']]) {
    const x = page.run({ method });
    assert.ok(x.headline.includes('two-stage, ' + label + ', Greenland–Longnecker covariance'), x.headline);
    assert.equal(/Log-likelihood/.test(x.tests), ['REML', 'ML', 'FE'].includes(method), `${method}: log-likelihood row`);
    assert.doesNotMatch(x.tests + x.headline, /\bNA\b|NaN|undefined/);
  }
});

// I126 (a moderator that varies within a study is accepted silently), I013/I014 (one-stage meta-regression is a different, incomplete model)
test('I013, I014, I126: the covariate must be one number per study, and is switched off visibly for the one-stage approach', () => {
  const mod = page.exampleRows.map(l => l + ', ' + Z[l.split(',')[0].trim()]);
  const vary = mod.slice(); vary[1] = page.exampleRows[1] + ', 7';
  assert.match(page.run({ data: vary.join('\n'), mod: true }).messages, /Row 2 \(study 1\), covariate: must be the same throughout this study/);
  const blank = mod.slice(); for (let i = 0; i < 5; i++) blank[i] = page.exampleRows[i];
  assert.match(page.run({ data: blank.join('\n'), mod: true }).messages, /Row 1 \(study 1\), covariate: a number is required for meta-regression/);
  const one = page.run({ data: mod.join('\n'), mod: true, proc: '1stage', method: 'FE' });
  assert.equal(one.covariateChecked, false); assert.equal(one.covariateDisabled, true);
  assert.equal(one.last.metaRegression, false); assert.equal(one.last.beta.length, 1); assert.doesNotMatch(one.headline, /meta-regression/);
  const fp = DR.fitDR(studies, { model: 'fp', powers: [0, 1], mod: true });
  assert.equal(fp.ok, false); assert.match(fp.error, /meta-regression is not available for fractional polynomials/);
});
