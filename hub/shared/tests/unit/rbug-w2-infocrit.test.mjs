// R-package bug bench, wave 2. Bug class: information criteria with the wrong parameter count or likelihood constant
// (metafor audit rows M07, M12, M13). Engines that wave 1 did not test numerically:
//   shared/dta-bivariate.js  (dta-sroc, hsroc: Reitsma model)        against mada::reitsma  (logLik, df, AIC, BIC)
//   meta-regression/plus-engine.js (two or three moderators, ML)      against metafor::rma(method = "ML") fitstats
// Reference: rbug-w2-infocrit-reference.json, written by rbug-w2-infocrit-reference.R in webR (R 4.5.1, mada 0.5.12,
// metafor 4.8-0 with a tight Fisher-scoring threshold). Other pages' criteria are already pinned against R in
// dta-glmm-lme4, dta-cutoffs-r, dta-phm-r, crossed-ma-metafor, crossed-ma-struct-r, b1-rare-events-umrs,
// b2-multilevel-likelihood, metareg-multimodel-r and multivariate-ma/tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
require('../../../../meta-regression/plus-engine.js');
const P = globalThis.AlmMetaPlus;
const FX = JSON.parse(readFileSync(new URL('./rbug-w2-infocrit-reference.json', import.meta.url), 'utf8'));
const stats = { dta: 0, metareg: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

test('dta-bivariate: logLik, AIC, BIC and the parameter count equal mada::reitsma (3 data sets, REML and ML)', () => {
  assert.equal(FX.dta.length, 6);
  for (const d of FX.dta) {
    const rows = d.TP.map((t, i) => ({ tp: t, fn: d.FN[i], fp: d.FP[i], tn: d.TN[i] }));
    const f = B.fit(rows, { method: d.method });
    assert.equal(f.df, d.df, `${d.set} ${d.method}: parameters`);
    assert.equal(f.df, 5, 'two means, two variances and one covariance');
    for (const [k, ref] of [['logLik', d.logLik[0]], ['AIC', d.AIC[0]], ['BIC', d.BIC[0]]]) {
      const diff = Math.abs(f[k] - ref); bump('dta', diff);
      assert.ok(diff < 1e-9, `${d.set} ${d.method} ${k}: ${f[k]} vs mada ${ref}`);
    }
    // definitions: AIC = -2 logLik + 2 df; BIC uses the 2k observed logits
    assert.ok(Math.abs(f.AIC - (-2 * f.logLik + 2 * 5)) < 1e-12);
    assert.ok(Math.abs(f.BIC - (-2 * f.logLik + 5 * Math.log(2 * rows.length))) < 1e-12);
    // the criteria do not depend on the order of the studies
    const g = B.fit(rows.slice().reverse(), { method: d.method });
    assert.ok(Math.abs(g.AIC - f.AIC) < 1e-9 && Math.abs(g.BIC - f.BIC) < 1e-9, `${d.set} ${d.method}: row order`);
  }
});

const m = FX.mr, mods = m.yi.map((_, i) => [m.ablat[i], m.year[i]]);
const run = (c, interaction) => P.compute({ yi: m.yi.map(y => y * c), vi: m.vi.map(v => v * c * c), mods, names: ['ablat', 'year'], interaction });

test('meta-regression (several moderators, ML): logLik, AIC, BIC equal metafor fitstats; one parameter per coefficient plus tau2', () => {
  const r = run(1, false);
  assert.equal(r.status, 'ok');
  for (const [fit, ref, p] of [[r.full, m.full, 3], [r.reduced, m.reduced, 2]]) {
    assert.equal(ref[6], p + 1, 'metafor parms');
    for (const [k, j] of [['logLik', 0], ['AIC', 2], ['BIC', 3]]) {
      const diff = Math.abs(fit[k] - ref[j]); bump('metareg', diff);
      assert.ok(diff < 1e-9, `${k}: ${fit[k]} vs metafor ${ref[j]}`);
    }
    assert.ok(Math.abs(fit.AIC - (-2 * fit.logLik + 2 * (p + 1))) < 1e-12);
    assert.ok(Math.abs(fit.BIC - (-2 * fit.logLik + (p + 1) * Math.log(m.yi.length))) < 1e-12);
  }
  const ri = run(1, true);
  for (const [k, j] of [['logLik', 0], ['AIC', 2], ['BIC', 3]]) {
    const diff = Math.abs(ri.full[k] - m.inter[j]); bump('metareg', diff);
    assert.ok(diff < 1e-8, `interaction ${k}: ${ri.full[k]} vs metafor ${m.inter[j]}`);
  }
});

test('meta-regression (several moderators, ML): the likelihood-ratio test is unit-free and AIC moves by exactly 2k log(c)', () => {
  const base = run(1, false), k = m.yi.length;
  for (const c of [1e-6, 1e-4, 1e-3, 1e-2, 1e2, 1e3, 1e5, 1e6]) {
    const r = run(c, false);
    assert.equal(r.status, 'ok', `scale ${c}: ${r.reason}`);
    assert.ok(Math.abs(r.full.tau2 / (c * c) / base.full.tau2 - 1) < 1e-9, `tau2 at scale ${c}`);
    assert.ok(Math.abs(r.comparison.LRT - base.comparison.LRT) < 1e-9, `LRT at scale ${c}`);
    assert.ok(Math.abs(r.comparison.pval - base.comparison.pval) < 1e-10, `LRT p at scale ${c}`);
    // a density of y*c carries the Jacobian c^-k, so logLik falls by k log c and every criterion rises by 2k log c
    for (const key of ['AIC', 'BIC']) assert.ok(Math.abs(r.full[key] - base.full[key] - 2 * k * Math.log(c)) < 1e-8, `${key} at scale ${c}`);
    assert.ok(Math.abs((r.full.AIC - r.reduced.AIC) - (base.full.AIC - base.reduced.AIC)) < 1e-9, `AIC difference at scale ${c}`);
  }
});

test('information criteria: largest differences from R (printed for the record)', () => {
  console.log('rbug-w2-infocrit max absolute differences vs R:', JSON.stringify(stats));
});
