// HTA Pro, second half of src/engine/frontierMeta.js (DistributionalCEA ... MediationAnalysisHTA) against R.
// Reference: hta-frontier-b-r-validation.R (R 4.5.1, base R + stats; see its header for what is a package
// function and what is an independent base-R implementation). None of these classes is called by the page;
// they are exercised here through their public methods where one exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, readFixture, relDiff } from './_hta_load.mjs';

const fx = readFixture('hta-frontier-b-r-validation.json');
const C = loadHTA(['../../shared/upper-tail.js', 'engine/frontierMeta.js'],
  ['DistributionalCEA', 'RWEIntegration', 'AdvancedSurvivalMethods', 'PreferenceElicitation', 'BayesianDecisionAnalysis',
   'ATMPOrphanMethods', 'PrecisionMedicineHTA', 'MissingDataMethods', 'GeneralizabilityTransportability', 'MediationAnalysisHTA']);
const worst = {};
// scale: for a difference of two larger numbers, the size of those numbers (the error is relative to them)
const close = (label, got, want, tol, scale = 0) => {
  const d = (got === want) ? 0 : (scale ? Math.abs(got - want) / Math.max(scale, Math.abs(want)) : (Math.abs(want) < 1e-9 ? Math.abs(got - want) : relDiff(got, want)));
  worst[label] = Math.max(worst[label] || 0, Number.isFinite(d) ? d : Infinity);
  assert.ok(d <= tol, `${label}: page ${got} vs R ${want} (diff ${d})`);
};
test.after(() => { for (const [k, v] of Object.entries(worst)) console.log(`max diff ${k}: ${v.toExponential(2)}`); });

test('DistributionalCEA: Gini, Atkinson, EDE, welfare and equity-adjusted totals match R', () => {
  const d = new C.DistributionalCEA();
  for (const c of fx.dcea) {
    const effects = c.gain.map((g, i) => ({ subgroup: 'g' + i, qalyGain: g, cost: c.cost[i] }));
    const pop = { subgroups: c.base.map((b, i) => ({ subgroup: 'g' + i, baselineQALE: b })) };
    const r = d.distributionalAnalysis(effects, pop, { inequalityAversion: c.eps, wtp: c.wtp });
    const m = r.inequalityMetrics;
    close('dcea.gini', m.baseline.gini, c.gini0, 1e-10); close('dcea.gini', m.postIntervention.gini, c.gini1, 1e-10);
    close('dcea.atkinson', m.baseline.atkinson, c.atk0, 1e-9); close('dcea.atkinson', m.postIntervention.atkinson, c.atk1, 1e-9);
    close('dcea.ede', m.baseline.ede, c.ede0, 1e-11); close('dcea.ede', m.postIntervention.ede, c.ede1, 1e-11);
    close('dcea.nmb', r.standardCEA.nmb, c.nmb, 1e-10);
    close('dcea.edeQALY', r.equityAdjustedCEA.edeQALY, c.edeQALY, 1e-11, c.ede1 * c.base.length);
    close('dcea.equityAdjustedNMB', r.equityAdjustedCEA.equityAdjustedNMB, c.eqNMB, 1e-11, c.ede1 * c.base.length * c.wtp);
    if (c.eps === 0) close('dcea.eps0 equals standard NMB', r.equityAdjustedCEA.equityAdjustedNMB, r.standardCEA.nmb, 1e-11, c.ede1 * c.base.length * c.wtp);
    const post = c.base.map((b, i) => b + c.gain[i]);
    close('dcea.swf', d.socialWelfareAnalysis(post, { swfType: 'atkinson', inequalityAversion: c.eps }).socialWelfare, c.swfAtk, 1e-11);
    close('dcea.swf', d.socialWelfareAnalysis(post, { swfType: 'isoelastic', inequalityAversion: c.eps }).socialWelfare, c.swfIso, 1e-11);
  }
});

test('RWEIntegration.externalControlAdjustment: propensity model, IPTW means, SMD, ESS, AUC match R glm', () => {
  const e = new C.RWEIntegration();
  const names = ['age', 'male', 'ldl', 'ecog'];
  for (const c of fx.rwe) {
    const cov = names.slice(0, c.p);
    const rows = (m) => m.map((r) => { const o = { survival: r[c.p] }; cov.forEach((n, j) => { o[n] = r[j]; }); return o; });
    const r = e.externalControlAdjustment(rows(c.trial), rows(c.rwe), { covariates: cov });
    c.coef.forEach((b, j) => close('rwe.ps coefficient', r.propensityScoreModel.coefficients[j], b, 1e-6));
    close('rwe.auc', r.propensityScoreModel.auc, c.auc, 1e-9);
    close('rwe.weighted outcome', r.treatmentEffect.trialOutcome, c.trialMean, 1e-7);
    close('rwe.weighted outcome', r.treatmentEffect.rweOutcome, c.rweMean, 1e-7);
    close('rwe.weighted outcome', r.treatmentEffect.difference, c.trialMean - c.rweMean, 1e-7, c.trialMean);
    cov.forEach((n, j) => {
      close('rwe.smd before', r.diagnostics.smdBeforeWeighting[n], c.smd0[j], 1e-11, 1);
      close('rwe.smd after', r.diagnostics.smdAfterWeighting[n], c.smd1[j], 1e-7, 1);
    });
    close('rwe.ess', r.diagnostics.effectiveSampleSize.trial, c.essTrial, 1e-7);
    close('rwe.ess', r.diagnostics.effectiveSampleSize.rwe, c.essRwe, 1e-7);
  }
});

test('AdvancedSurvivalMethods.rmstAnalysis: RMST, SE, difference, CI, p and ratio CI match R', () => {
  const s = new C.AdvancedSurvivalMethods();
  for (const c of fx.rmst) {
    const data = c.time.map((t, i) => ({ time: t, event: c.event[i], treatment: c.group[i] }));
    const r = s.rmstAnalysis(data, c.tauGiven ? { restrictionTime: c.tau } : {});
    close('rmst.tau', r.tau, c.tau, 1e-12);
    const g0 = r.byGroup.find((g) => g.group === 0), g1 = r.byGroup.find((g) => g.group === 1);
    close('rmst.rmst', g0.rmst, c.rmst0, 1e-10); close('rmst.rmst', g1.rmst, c.rmst1, 1e-10);
    close('rmst.se', g0.se, c.se0, 1e-9); close('rmst.se', g1.se, c.se1, 1e-9);
    close('rmst.difference', r.difference.estimate, c.diff, 1e-10, c.rmst0);
    close('rmst.difference se', r.difference.se, c.seDiff, 1e-9);
    close('rmst.difference ci', r.difference.ci95[0], c.ci[0], 1e-8, c.seDiff); close('rmst.difference ci', r.difference.ci95[1], c.ci[1], 1e-8, c.seDiff);
    close('rmst.p', r.difference.pValue, c.p, 1e-7);
    close('rmst.ratio', r.ratio.estimate, c.ratio, 1e-10);
    close('rmst.ratio ci', r.ratio.ci95[0], c.ratioCI[0], 1e-8); close('rmst.ratio ci', r.ratio.ci95[1], c.ratioCI[1], 1e-8);
  }
});

test('PreferenceElicitation._fitConditionalLogit: coefficients, SE, logLik, AIC, BIC, McFadden R2 match R', () => {
  const p = new C.PreferenceElicitation();
  const names = ['eff', 'cost', 'mode', 'risk'];
  for (const c of fx.clogit) {
    const att = names.slice(0, c.k);
    const data = c.set.map((s, i) => { const o = { choiceSet: s, chosen: c.chosen[i] }; att.forEach((n, j) => { o[n] = c.x[i][j]; }); return o; });
    const m = p._fitConditionalLogit(data, att);
    att.forEach((n, j) => { close('clogit.coef', m.coefficients[n], c.coef[j], 1e-6); close('clogit.se', m.se[n], c.se[j], 1e-6); });
    close('clogit.logLik', m.logLik, c.logLik, 1e-9); close('clogit.aic', m.aic, c.aic, 1e-9); close('clogit.bic', m.bic, c.bic, 1e-9);
    close('clogit.mcfaddenR2', m.mcfaddenR2, c.r2, 1e-8);
  }
});

test('BayesianDecisionAnalysis: Black-Scholes option value and discounted population match R', () => {
  const b = new C.BayesianDecisionAnalysis();
  for (const c of fx.bs) {
    close('bs.call', b._blackScholesOption(c.S, c.K, c.T, c.r, c.sigma, 'call'), c.call, 1e-9);
    close('bs.put', b._blackScholesOption(c.S, c.K, c.T, c.r, c.sigma, 'put'), c.put, 1e-9);
  }
  for (const c of fx.small) close('bda.effective population', b._calculateEffectivePopulation(c.size, c.horizon, c.discount, c.delay), c.effpop, 1e-12);
});

test('small closed forms: correlation, PPV/NPV, Rubin, pooling, ESS, mediator correlations match R', () => {
  const a = new C.ATMPOrphanMethods(), pm = new C.PrecisionMedicineHTA(), md = new C.MissingDataMethods();
  const g = new C.GeneralizabilityTransportability(), me = new C.MediationAnalysisHTA();
  for (const c of fx.small) {
    close('atmp.pearson r', a._analyzeCorrelation(c.x, c.y).correlation, c.r, 1e-11);
    close('precision.ppv', pm._calculatePPV(c.sens, c.spec, c.prev), c.ppv, 1e-13);
    close('precision.npv', pm._calculateNPV(c.sens, c.spec, c.prev), c.npv, 1e-13);
    const rr = md._rubinsRules(c.q.map((q, i) => ({ estimate: q, se: c.u[i] })));
    close('rubin.estimate', rr.estimate, c.qbar, 1e-13); close('rubin.se', rr.se, c.rubinSE, 1e-12);
    const rct = { estimate: c.rct[0], se: c.rct[1] }, obs = { estimate: c.obs[0], se: c.obs[1] };
    const sb = g._selectiveBorrowing(rct, obs, { compatible: true });
    close('transport.inverse-variance pool', sb.estimate, c.ivw[0], 1e-11); close('transport.inverse-variance pool', sb.se, c.ivw[1], 1e-12);
    const bf = g._bayesianFusion(rct, obs, {});
    close('transport.normal-normal posterior', bf.estimate, c.fusion[0], 1e-11); close('transport.normal-normal posterior', bf.se, c.fusion[1], 1e-12);
    close('transport.ess', g._effectiveSampleSize(c.w), c.ess, 1e-13);
    const rows = c.x.map((x, i) => ({ a: x, b: c.y[i], c: c.m3[i] }));
    const M = me._mediatorCorrelations(rows, ['a', 'b', 'c']).matrix;
    close('mediation.correlation matrix', M[0][1], c.cor3[0], 1e-11); close('mediation.correlation matrix', M[0][2], c.cor3[1], 1e-11);
    close('mediation.correlation matrix', M[1][2], c.cor3[2], 1e-11); close('mediation.correlation matrix', M[2][1], c.cor3[2], 1e-11);
  }
});
