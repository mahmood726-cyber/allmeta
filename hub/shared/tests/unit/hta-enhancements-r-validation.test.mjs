// HTA/src/engine/advancedEnhancements.js against R.
// Reference: hta-enhancements-r-validation.R -> hta-enhancements-r-validation.json
//   meta part: metafor 4.8.0 / meta 8.3.0 on 36 datasets (exact REML root, tau2 passed to metafor)
//   survival part: independent base-R likelihoods (optim + Newton polish), 4 censored datasets, one with a covariate
//   MCMC part: coda 0.19-4.1 and the BDA formula for R-hat
// Run: node --test hub/shared/tests/unit/hta-enhancements-r-validation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const AlmTail = createRequire(import.meta.url)(path.join(here, '../../../../shared/upper-tail.js'));
const H = loadHTA([...CORE, 'engine/advancedEnhancements.js'],
    ['HKSJAdjustment', 'ProfileLikelihoodCI', 'RoystonParmarSurvival', 'MixtureCureModel', 'MCMCDiagnostics',
     'MultivariateMetaAnalysis', 'CopasSelectionModel'], { AlmTail });
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-enhancements-r-validation.json'), 'utf8'));
const worst = () => { const w = { v: 0, id: '' }; w.rec = (d, id) => { if (!(d <= w.v)) { w.v = d; w.id = id; } }; return w; };
const check = (w, what, tol) => assert.ok(w.v <= tol, `${what}: max difference ${w.v.toExponential(2)} at ${w.id}`);

test('HKSJAdjustment equals metafor rma(test = "knha" / "adhoc") for a given tau2', () => {
    const W = { se: worst(), ci: worst(), p: worst() };
    for (const c of fx.meta.cases) {
        const studies = c.y.map((y, i) => ({ effect: y, se: c.se[i] })), S = Math.max(...c.se);
        for (const [adhoc, key] of [[true, 'adhoc'], [false, 'knha']]) {
            const a = new H.HKSJAdjustment().adjust(studies, c.reml.tau2, c.reml.b, { adhoc });
            W.se.rec(relDiff(a.se, c.reml['se_' + key]), c.id);
            W.ci.rec(Math.max(Math.abs(a.ci_lower - c.reml['ci_' + key][0]), Math.abs(a.ci_upper - c.reml['ci_' + key][1])) / S, c.id);
            W.p.rec(relDiff(a.pValue, c.reml['p_' + key]), c.id);
        }
    }
    for (const [k, w] of Object.entries(W)) check(w, 'HKSJ ' + k, 1e-9);
});

test('ProfileLikelihoodCI: restricted profile-likelihood interval for tau2 equals the uniroot reference', () => {
    const lo = worst(), hi = worst(); let n = 0, zeroLower = 0;
    for (const c of fx.meta.cases) {
        if (c.y.length < 3) continue;
        const S = Math.max(...c.se);
        const p = new H.ProfileLikelihoodCI().calculate(c.y.map((y, i) => ({ effect: y, se: c.se[i] })), c.reml.tau2);
        n++; if (c.pl[0] === 0) zeroLower++;
        lo.rec(Math.abs(p.ci_lower_tauSq - c.pl[0]) / (S * S), c.id);
        hi.rec(relDiff(p.ci_upper_tauSq, c.pl[1]), c.id);
    }
    assert.ok(n >= 30 && zeroLower >= 5 && zeroLower < n);
    check(lo, 'lower limit (in max SE^2)', 1e-8); check(hi, 'upper limit (relative)', 1e-8);
    assert.ok(relDiff(new H.ProfileLikelihoodCI().chiSquaredQuantile(0.95, 1), 3.841458820694124) < 1e-12); // qchisq(0.95, 1)
});

test('RoystonParmarSurvival: maximum likelihood equals the independent R fit on the same knots', () => {
    const W = { knots: worst(), logLik: worst(), S: worst(), cov: worst() };
    for (const s of fx.survival) for (const r of s.rp) {
        const id = `${s.id} K=${r.nKnots}`;
        const f = new H.RoystonParmarSurvival({ nKnots: r.nKnots }).fit({ times: s.time, events: s.event, covariates: s.x || [] });
        assert.equal(f.convergence, true, id);
        Array.from(f.knots).forEach((k, i) => W.knots.rec(Math.abs(k - r.knots[i]), id));
        W.logLik.rec(Math.abs(f.logLikelihood - r.logLik), id);
        s.tt.forEach((t, i) => W.S.rec(Math.abs(f.survivalFunction(t, s.x ? [0] : []) - r.S0[i]), id));
        if (s.x) {
            s.tt.forEach((t, i) => W.S.rec(Math.abs(f.survivalFunction(t, [1]) - r.S1[i]), id));
            W.cov.rec(Math.abs(f.covariateCoefficients[0] - r.covCoef), id);
        }
    }
    check(W.knots, 'knots', 1e-12); check(W.logLik, 'log-likelihood', 1e-7); check(W.S, 'S(t)', 1e-7); check(W.cov, 'covariate coefficient', 1e-6);
});

test('RoystonParmarSurvival with two knots is the Weibull model (same log-likelihood as the Weibull MLE)', () => {
    for (const s of fx.survival) {
        if (s.x) continue;
        const f = new H.RoystonParmarSurvival({ nKnots: 2 }).fit({ times: s.time, events: s.event });
        assert.ok(Math.abs(f.logLikelihood - s.weibull.logLik) < 1e-6, `${s.id}: ${f.logLikelihood} vs ${s.weibull.logLik}`);
    }
});

for (const dist of ['weibull', 'lognormal', 'loglogistic']) {
    test(`MixtureCureModel (${dist}): cure fraction, parameters, SEs and log-likelihood equal the R maximum likelihood fit`, () => {
        const R = fx.cure[dist];
        const f = new H.MixtureCureModel({ distribution: dist }).fit({ times: fx.cure.time, events: fx.cure.event });
        assert.ok(Math.abs(f.modelFit.logLikelihood - R.logLik) < 1e-6, `logLik ${f.modelFit.logLikelihood} vs ${R.logLik}`);
        assert.ok(relDiff(f.cureFraction.estimate, R.pi) < 1e-5, `pi ${f.cureFraction.estimate} vs ${R.pi}`);
        assert.ok(relDiff(f.distribution.scale, R.scale) < 1e-5, `scale ${f.distribution.scale} vs ${R.scale}`);
        assert.ok(relDiff(f.distribution.shape, R.shape) < 1e-5, `shape ${f.distribution.shape} vs ${R.shape}`);
        assert.ok(relDiff(f.cureFraction.se, R.se_pi) < 1e-3, `se pi ${f.cureFraction.se} vs ${R.se_pi}`);
        assert.ok(relDiff(f.distribution.se_scale, R.se_scale) < 1e-3, `se scale ${f.distribution.se_scale} vs ${R.se_scale}`);
        assert.ok(relDiff(f.distribution.se_shape, R.se_shape) < 1e-3, `se shape ${f.distribution.se_shape} vs ${R.se_shape}`);
        // median of the uncured: S_u(median) = 1/2
        const med = f.uncuredMedian;
        // the lognormal survival at its scale exp(mu) is exactly 1/2
        const Su = dist === 'weibull' ? Math.exp(-Math.pow(med / R.scale, R.shape))
            : dist === 'lognormal' ? 0.5 + (Math.log(med) - Math.log(R.scale))
            : 1 / (1 + Math.pow(med / R.scale, R.shape));
        assert.ok(Math.abs(Su - 0.5) < 1e-4, `uncured median ${med}`);
    });
}

test('MCMCDiagnostics.gelmanRubin is the BDA R-hat (not coda\'s df-corrected psrf); the others are reported', (t) => {
    for (const m of fx.mcmc) {
        const d = new H.MCMCDiagnostics().analyze(m.chains);
        assert.ok(relDiff(d.gelmanRubin.rhat, m.rhat_bda) < 1e-12, m.id);
        t.diagnostic(`${m.id}: R-hat ${d.gelmanRubin.rhat.toFixed(5)} (coda psrf ${m.coda_psrf.toFixed(5)}); ESS ${d.effectiveSampleSize.ess} (coda, summed over chains ${m.coda_ess_sum.toFixed(1)}, on the concatenated chain ${m.coda_ess_concat.toFixed(1)}); Geweke z ${d.geweke.z.toFixed(4)} (coda on the concatenated chain ${m.coda_geweke_z_concat.toFixed(4)})`);
    }
});

test('MCMCDiagnostics multivariate psrf equals the Brooks & Gelman (1998) formula computed in R', (t) => {
    for (const c of fx.mpsrf) {
        const obj = {}; c.chains.forEach((ch, q) => { obj['p' + q] = ch; });
        const r = new H.MCMCDiagnostics().analyze(obj);
        assert.ok(relDiff(r.mpsrf.mpsrf, c.mpsrf_brooks_gelman) < 1e-10, `p = ${c.p}: ${r.mpsrf.mpsrf} vs ${c.mpsrf_brooks_gelman}`);
        // coda::gelman.diag multiplies the eigenvalue by (1 + 1/Nvar) where Brooks & Gelman have (m + 1)/m
        t.diagnostic(`p = ${c.p}: page ${r.mpsrf.mpsrf.toFixed(5)}, coda::gelman.diag ${c.mpsrf_coda.toFixed(5)}`);
    }
});

test('reported, not asserted: MultivariateMetaAnalysis against mvmeta, CopasSelectionModel against metasens', (t) => {
    const v = fx.mvmeta;
    const f = new H.MultivariateMetaAnalysis().fit(v.y1.map((y, i) => ({ outcome1: { effect: y, se: v.se1[i] }, outcome2: { effect: v.y2[i], se: v.se2[i] }, correlation: 0.5 })));
    t.diagnostic(`multivariate: page ${Array.from(f.pooledEffects).map(p => `${p.effect.toFixed(4)} (SE ${p.se.toFixed(4)})`).join(', ')}; mvmeta REML ${v.coef.map((b, i) => `${b.toFixed(4)} (SE ${v.se[i].toFixed(4)})`).join(', ')}`);
    const c = fx.copas;
    const g = new H.CopasSelectionModel().fit(c.y.map((y, i) => ({ effect: y, se: c.se[i] })));
    t.diagnostic(`Copas: page adjusted ${g.adjusted.effect.toFixed(4)} (SE ${g.adjusted.se.toFixed(4)}); metasens::copas ${c.copas_adjusted.toFixed(4)} (SE ${c.copas_se.toFixed(4)}); unadjusted random effects in R ${c.random.toFixed(4)}`);
});
