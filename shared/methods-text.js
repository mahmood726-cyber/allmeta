/* shared/methods-text.js - writes the statistical-synthesis paragraph of a methods section from the settings an
 * analysis actually used, in PRISMA 2020 / MOOSE wording, with the references for each method named.
 *
 * Rules the writer keeps (each has a test):
 *  - every sentence comes from a field you supplied; a method you did not use is never mentioned;
 *  - numbers are only echoed from `result`, never computed or rounded up to look better;
 *  - items a reviewer or journal will ask for and that are missing are listed in `missing` instead of invented;
 *  - claims that need data (publication bias with k < 10, "no heterogeneity" from I2 alone) are not written.
 * It computes nothing statistical itself. Browser: window.AlmMethodsText. Node: module.exports.
 */
(function (global) {
  'use strict';
  var REFS = {
    prisma: 'Page MJ, McKenzie JE, Bossuyt PM, et al. The PRISMA 2020 statement. BMJ 2021;372:n71.',
    moose: 'Stroup DF, Berlin JA, Morton SC, et al. Meta-analysis of observational studies in epidemiology (MOOSE). JAMA 2000;283:2008-12.',
    handbook: 'Higgins JPT, Thomas J, Chandler J, et al., eds. Cochrane Handbook for Systematic Reviews of Interventions, version 6.5. Cochrane, 2024.',
    metafor: 'Viechtbauer W. Conducting meta-analyses in R with the metafor package. J Stat Softw 2010;36(3):1-48.',
    reml: 'Viechtbauer W. Bias and efficiency of meta-analytic variance estimators in the random-effects model. J Educ Behav Stat 2005;30:261-93.',
    dl: 'DerSimonian R, Laird N. Meta-analysis in clinical trials. Control Clin Trials 1986;7:177-88.',
    pm: 'Paule RC, Mandel J. Consensus values and weighting factors. J Res Natl Bur Stand 1982;87:377-85.',
    hksj: 'Hartung J, Knapp G. On tests of the overall treatment effect in meta-analysis with normally distributed responses. Stat Med 2001;20:1771-82.',
    intHout: 'IntHout J, Ioannidis JPA, Borm GF. The Hartung-Knapp-Sidik-Jonkman method for random effects meta-analysis is straightforward and considerably outperforms the standard DerSimonian-Laird method. BMC Med Res Methodol 2014;14:25.',
    pi: 'Higgins JPT, Thompson SG, Spiegelhalter DJ. A re-evaluation of random-effects meta-analysis. J R Stat Soc A 2009;172:137-59.',
    egger: 'Egger M, Davey Smith G, Schneider M, Minder C. Bias in meta-analysis detected by a simple, graphical test. BMJ 1997;315:629-34.',
    i2: 'Higgins JPT, Thompson SG. Quantifying heterogeneity in a meta-analysis. Stat Med 2002;21:1539-58.',
    cd: 'Kronthaler F, Held L. Confidence-distribution Edgington random-effects meta-analysis. arXiv:2510.12301 (title as listed on arXiv should be checked before submission).'
  };
  var MEAS = { OR: 'odds ratios', RR: 'risk ratios', RD: 'risk differences', HR: 'hazard ratios', MD: 'mean differences', SMD: "standardised mean differences (Hedges' g)",
    ZCOR: "Fisher's z-transformed correlations", PLO: 'logit-transformed proportions', PRAW: 'untransformed proportions', PFT: 'Freeman-Tukey double-arcsine transformed proportions', GEN: 'the supplied effect sizes' };
  var EST = { REML: ['restricted maximum likelihood (REML)', 'reml'], DL: ['the DerSimonian-Laird method', 'dl'], PM: ['the Paule-Mandel method', 'pm'], ML: ['maximum likelihood', null], SJ: ['the Sidik-Jonkman method', null], HE: ['the Hedges method', null] };

  function num(x, d) { return (typeof x === 'number' && isFinite(x)) ? x.toFixed(d == null ? 2 : d) : null; }
  function has(x) { return x !== undefined && x !== null && x !== ''; }

  function write(spec) {
    spec = spec || {};
    var used = {}, missing = [], warnings = [], out = [], sentences = [];
    function say(id, text, refs, item) { sentences.push({ id: id, text: text, item: item || null }); (refs || []).forEach(function (r) { used[r] = true; }); }
    var guideline = spec.guideline || 'PRISMA';
    var k = spec.k, meas = spec.measure, name = MEAS[meas] || null;
    if (!(k >= 1)) { missing.push('number of studies (k)'); }
    if (!name) { missing.push('effect measure'); name = MEAS.GEN; }
    var logScale = spec.scale === 'log' || meas === 'OR' || meas === 'RR' || meas === 'HR';
    // model
    var model = spec.model;
    if (!model) { missing.push('model (random- or common-effect)'); }
    else if (model === 'fixed' || model === 'common') {
      say('model', 'We pooled ' + (k >= 1 ? (spec.countText || k + ' studies') : 'the studies') + ' with a common-effect (inverse-variance) model on ' + (logScale ? 'the log scale, ' : '') + name + '.', ['handbook'], 'PRISMA 13d');
      if (k >= 2) warnings.push('A common-effect model assumes one true effect; say why that was reasonable, or use a random-effects model.');
    } else {
      var e = EST[spec.estimator] || null;
      if (!spec.estimator) missing.push('between-study variance estimator');
      else if (!e) { warnings.push('Estimator "' + spec.estimator + '" is not one this writer knows, so it is named without a reference.'); }
      say('model', 'We pooled ' + (k >= 1 ? (spec.countText || k + ' studies') : 'the studies') + ' with a random-effects model on ' + (logScale ? 'the log scale, ' : '') + name +
        (spec.estimator ? ', estimating the between-study variance (tau-squared) by ' + (e ? e[0] : spec.estimator) : '') + '.', e && e[1] ? [e[1]] : [], 'PRISMA 13d');
    }
    if (spec.independence) say('independence', spec.independence, [], 'PRISMA 13d');
    // CI method
    if (spec.ci === 'hksj') say('ci', 'Confidence intervals for the pooled effect use the Hartung-Knapp-Sidik-Jonkman adjustment with a t distribution on k-1 degrees of freedom.', ['hksj', 'intHout'], 'PRISMA 13d');
    else if (spec.ci === 'hksj-floor') say('ci', 'Confidence intervals for the pooled effect use the modified Hartung-Knapp-Sidik-Jonkman adjustment (the variance multiplier is not allowed to fall below 1, as in metafor test="adhoc") with a t distribution on k-1 degrees of freedom.', ['hksj', 'intHout'], 'PRISMA 13d');
    else if (spec.ci === 'wald') say('ci', 'Confidence intervals for the pooled effect are Wald-type (normal approximation).', [], 'PRISMA 13d');
    else if (spec.ci === 'cd-edgington') say('ci', 'Because of the small number of studies, the pooled effect and its interval come from the confidence-distribution Edgington method, which carries the uncertainty in tau-squared into the interval (Monte Carlo, seed ' + (has(spec.seed) ? spec.seed : 'not recorded') + ').', ['cd'], 'PRISMA 13d');
    else if (model && model !== 'fixed' && model !== 'common') missing.push('confidence interval method');
    if (spec.ci === 'wald' && k <= 5 && model !== 'fixed') warnings.push('Wald intervals are known to be too narrow with few studies; consider Hartung-Knapp.');
    if (spec.prediction) say('pi', 'The 95% prediction interval, the range expected for the effect in a new study, uses a t distribution on k-1 degrees of freedom.', ['pi'], 'PRISMA 13d');
    // heterogeneity
    if (spec.heterogeneity) say('het', 'Heterogeneity is reported as tau-squared and I-squared.', ['i2'], 'PRISMA 13e');
    else missing.push('how heterogeneity was assessed (PRISMA 13e)');
    // data preparation
    if (spec.zeroCells && spec.zeroCells.studies > 0) say('zero', 'In ' + (spec.zeroCells.countText || spec.zeroCells.studies + ' stud' + (spec.zeroCells.studies > 1 ? 'ies' : 'y')) + ' with a zero cell, ' + (has(spec.zeroCells.correction) ? spec.zeroCells.correction + ' was added to the cells' : 'a continuity correction was applied') + (spec.zeroCells.onlyZero ? ' of those studies only' : '') + '.', [], 'PRISMA 13b');
    if (spec.excluded && spec.excluded.length) say('excl', spec.excluded.length + ' row' + (spec.excluded.length > 1 ? 's were' : ' was') + ' left out of the synthesis because the data could not be used (' + spec.excluded.join(', ') + ').', [], 'PRISMA 13b');
    // subgroup / meta-regression / sensitivity
    if (spec.subgroup) say('sub', 'Subgroups were compared by ' + spec.subgroup + '.', [], 'PRISMA 13e');
    if (spec.metaRegression) say('mreg', 'Study-level moderators were examined by random-effects meta-regression' + (spec.ci === 'hksj' || spec.ci === 'hksj-floor' ? ' with the same Hartung-Knapp adjustment' : '') + '.', [], 'PRISMA 13e');
    if (spec.sensitivity && spec.sensitivity.length) say('sens', 'Robustness was examined by ' + spec.sensitivity.join('; ') + '.', [], 'PRISMA 13f');
    else missing.push('sensitivity analyses (PRISMA 13f), or a statement that none were done');
    // reporting bias
    if (spec.pubBias) {
      var pb = spec.pubBias;
      if (k >= 10 && pb.test === 'egger') say('pb', 'Small-study effects were assessed with a funnel plot and Egger\'s regression test.', ['egger'], 'PRISMA 14');
      else if (k >= 10) say('pb', 'Small-study effects were assessed with a funnel plot' + (pb.test ? ' and ' + pb.test : '') + '.', [], 'PRISMA 14');
      else { warnings.push('Only ' + k + ' studies: tests for small-study effects are not recommended with fewer than 10 (Cochrane Handbook, chapter 13), so none is written into the methods.'); }
    } else missing.push('how reporting bias was assessed (PRISMA 14), or why not');
    // software
    if (spec.software && spec.software.name) {
      var sw = spec.software.name + (spec.software.version ? ' ' + spec.software.version : '');
      say('sw', 'Analyses were done with ' + sw + (spec.rVerified ? '; the pooled estimate, interval, tau-squared and I-squared were checked against R (metafor ' + (spec.rVerified.metaforVersion || '') + ').' : '.'), spec.rVerified ? ['metafor'] : [], 'PRISMA 13d');
    } else missing.push('software and version');
    if (spec.rVerified === false) warnings.push('Not checked against R in this session; the paragraph does not say it was.');
    // results sentence
    var r = spec.result, results = null;
    if (r && has(r.estimate) && has(r.lo) && has(r.hi)) {
      // r.backTransform: 'fisher' (z -> r) or 'logit' (-> proportion). Without it the numbers are echoed on the analysis scale,
      // so a reader comparing this sentence with a back-transformed result elsewhere on the page would see two different 'pooled' values.
      var bt = r.backTransform === 'fisher' ? Math.tanh : r.backTransform === 'logit' ? function (x) { return 1 / (1 + Math.exp(-x)); } : null;
      var onScale = function (x) { return bt ? bt(x) : (logScale && r.onLogScale ? Math.exp(x) : x); };
      // Two decimals, more for a narrow interval: an HR of 0.996 (0.992 to 0.9995) read "1.00 (95% CI 0.99 to 1.00)" and an
      // effect of 0.0012 (0.0006 to 0.0018) "0.00 (95% CI 0.00 to 0.00)". A width below 0.05 is shown with two figures.
      var width = Math.abs(onScale(r.hi) - onScale(r.lo));
      var dp = width > 1e-14 && width > 1e-9 * Math.max(Math.abs(onScale(r.lo)), Math.abs(onScale(r.hi))) && width < 0.05 ? Math.min(15, Math.ceil(-Math.log10(width)) + 1) : 2;
      var scaleMag = Math.max(Math.abs(onScale(r.lo)), Math.abs(onScale(r.hi)), Math.abs(onScale(r.estimate)));
      // A limit strictly on one side of the null must not be printed AS the null (1.00 to 1.28): add decimals until it is not.
      var nv = bt ? (r.backTransform === 'fisher' ? 0 : null) : (logScale && r.onLogScale ? 1 : 0), cl = onScale(r.lo), ch = onScale(r.hi);
      if (nv !== null && isFinite(cl) && isFinite(ch) && (cl > nv || ch < nv)) { while (dp < 15 && (Number(cl.toFixed(dp)) === nv || Number(ch.toFixed(dp)) === nv)) dp++; }
      var f = function (x) { var v = onScale(x); if (isFinite(v) && v !== 0 && Math.abs(v) < 1e-12 * scaleMag) v = 0; return bt && v !== 0 && Math.abs(v) < 0.001 && isFinite(v) ? v.toPrecision(2) : num(v, Math.max(dp, bt ? 3 : 2)); };
      var label = bt ? (r.backTransform === 'fisher' ? 'correlation' : 'proportion') : (meas && meas !== 'GEN' ? meas : 'effect');
      results = (k >= 1 ? 'Across ' + (spec.countText || k + ' studies') + ', the pooled ' : 'The pooled ') + label + ' was ' + f(r.estimate) + ' (95% CI ' + f(r.lo) + ' to ' + f(r.hi) + ')' +
        (has(r.tau2) ? '; tau-squared ' + (r.tau2 > 0 && r.tau2 < 0.0005 ? r.tau2.toPrecision(2) : num(r.tau2, 3)) + (bt ? ' (on the ' + (r.backTransform === 'fisher' ? "Fisher's z" : 'logit') + ' scale)' : '') : '') + (has(r.I2) ? ', I-squared ' + num(r.I2, 0) + '%' : '') +
        (r.piLo != null && r.piHi != null ? '; 95% prediction interval ' + f(r.piLo) + ' to ' + f(r.piHi) : '') + '.';
    }
    var refKeys = Object.keys(used).concat(guideline === 'MOOSE' ? ['moose'] : guideline === 'both' ? ['prisma', 'moose'] : ['prisma']);
    var paragraph = sentences.map(function (s) { return s.text; }).join(' ');
    return { paragraph: paragraph, sentences: sentences, results: results, missing: missing, warnings: warnings,
      references: refKeys.filter(function (x, i) { return refKeys.indexOf(x) === i && REFS[x]; }).map(function (x) { return { id: x, text: REFS[x] }; }) };
  }
  var api = { write: write, REFS: REFS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmMethodsText = api;
})(typeof window !== 'undefined' ? window : globalThis);
