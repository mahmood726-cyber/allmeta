'use strict';
// H adapters: monolith / legacy apps that keep their own pooling engine in a bundle.
// The app's own functions are called in the order its analysis routine calls them; the HTML shell
// (DOM-bound) is not executed except where stated.
module.exports = function (ctx) {
  const { fx, H } = ctx;
  const keepBlocks = (re) => (name, code) => (re.test(code) ? code : '');
  // runAnalysis sequence shared by the Pairwise Pro bundles (Pairwiseai/app.js, Truthcert1/app.min.js):
  // u = estimateTau2(yi, vi, method); h = calculatePooledEstimate(yi, vi, u, method);
  // pi.standard = predictionInterval_Standard(h.theta, h.se, tau2, k)   (runAnalysis)
  const pairwisePro = (third) => (n, p) => {
    const f = fx(n); const E = p.evaluate;
    if (f.k < 2) return { notRun: 'runAnalysis refuses k < 2 ("At least 2 valid studies")' };
    const u = E('estimateTau2')(f.yi, f.vi, 'REML');
    // Pairwiseai passes (yi, vi, u, method); Truthcert1 passes (yi, vi, tau2), as each runAnalysis does.
    const h = third === 'u' ? E('calculatePooledEstimate')(f.yi, f.vi, u, 'REML') : E('calculatePooledEstimate')(f.yi, f.vi, u.tau2);
    const pi = E('predictionInterval_Standard')(h.theta, h.se, u.tau2, f.k);
    return { mu: h.theta, se: h.se, tau2: u.tau2, piLo: pi.lower, piHi: pi.upper, df: pi.df };
  };
  return {
    'HTA': { kind: 'H', input: 'studies {effect, se}; REML, predictionInterval true (the UI default "ma-pred-int" = true)', method: 'REML',
      via: 'HTA/src/engine/metaMethods.js MetaAnalysisMethods#calculatePooledEffect, as HTA/src/ui/advancedSynthesis.js calls it; heterogeneity.predictionInterval',
      load: () => H.loadPage('HTA', { scripts: ['../shared/upper-tail.js', '../shared/ma-core.js', 'src/engine/metaMethods.js'] }),
      run(n, p) { const f = fx(n); const M = new p.g.MetaAnalysisMethods({ method: 'REML', predictionInterval: true });
        const r = M.calculatePooledEffect(f.yi.map((y, i) => ({ effect: y, se: Math.sqrt(f.vi[i]) })));
        if (!r) return { notRun: 'null result' };
        const pi = r.heterogeneity.predictionInterval;
        return { mu: r.random.effect, se: r.random.se, tau2: r.heterogeneity.tauSquared, piLo: pi && pi.lower, piHi: pi && pi.upper }; } },

    'Pairwiseai': { kind: 'H', input: 'yi, vi arrays; REML', method: 'REML',
      via: 'Pairwiseai/app.js (bundle inlined by the linked TruthCert-PairwisePro / pairwise-pro-v2_2 pages): estimateTau2 -> calculatePooledEstimate -> predictionInterval_Standard, the runAnalysis sequence',
      note: 'at 2161cd4b predictionInterval_Standard defaulted to df = max(1, k - 2) and the estimator-ensemble PI passed "k-2"; both are k - 1 since new/pi-fixes',
      load: () => H.loadPage('Pairwiseai', { scripts: ['../shared/upper-tail.js', 'app.js'] }), run: pairwisePro('u') },

    'Truthcert1': { kind: 'H', input: 'yi, vi arrays; REML', method: 'REML',
      via: 'Truthcert1/app.min.js (loaded by TruthCert-PairwisePro-v1.0-production.html): estimateTau2 -> calculatePooledEstimate -> predictionInterval_Standard',
      load: () => H.loadPage('Truthcert1', { scripts: ['../shared/upper-tail.js', '../shared/ma-core.js', '../shared/heterogeneity-ci.js', 'app.min.js'] }), run: pairwisePro('tau2') },

    'IPD-Meta-Pro': { kind: 'H', input: 'effects, variances (study-level, second stage); REML', method: 'REML',
      via: 'IPD-Meta-Pro/ipd-meta-pro.html inline MetaAnalysis.randomEffectsREML -> MetaAnalysis.predictionInterval (the two-stage pooling routine; only the Stats and MetaAnalysis script blocks are executed)',
      load: () => H.loadPage('IPD-Meta-Pro', { page: 'ipd-meta-pro.html' }),
      run(n, p) { const f = fx(n); const M = p.evaluate('MetaAnalysis'); const r = M.randomEffectsREML(f.yi, f.vi);
        if (!r) return { notRun: 'null result' };
        const pi = M.predictionInterval(r, 0.95);
        return { mu: r.pooled, se: Math.sqrt(r.variance), tau2: r.tau2, piLo: pi.lower, piHi: pi.upper }; } },

    'living-meta': { kind: 'H', input: 'yi, vi arrays; REML', method: 'REML',
      via: 'living-meta/living-meta-complete.html inline LMA.metaAnalysis(yi, vi, { method: "REML" })',
      load: () => H.loadPage('living-meta', { page: 'living-meta-complete.html' }),
      run(n, p) { const f = fx(n); const r = p.evaluate('LMA').metaAnalysis(f.yi, f.vi, { method: 'REML' });
        if (!r) return { notRun: 'null result' };
        return { mu: r.estimate, se: r.se, tau2: r.tau2, piLo: r.pi_lower ?? r.piLower ?? (r.pi && r.pi.lower) ?? null, piHi: r.pi_upper ?? r.piUpper ?? (r.pi && r.pi.upper) ?? null }; } },
  };
};
