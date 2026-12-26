'use strict';
// The Bayesian panel's priors are fixed in the units of the outcome: effect ~ N(0, priorSD^2) (box, default 10) and
// tau ~ half-normal / half-Cauchy / uniform with scale 1 (not shown). For an outcome in large units (systolic
// pressure 142, 138, 151, 146, 135 mmHg) the page showed 138.1 with "PASS" where the random-effects estimate is
// 142.0: that is the exact posterior under those priors, but nothing told the user the priors were doing it.
// The fit is unchanged; a visible caution is added when the data are large against either prior.
//   node dev/tests/bayes_prior_unit_caution.test.cjs [path/to/ipd-meta-pro.html]
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run } = loadPage(pageFile);
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + '  [' + detail + ']'); };
const call = (e, v, o) => { try { return run('BayesianMCMC.priorScaleCaution(' + JSON.stringify(e) + ',' + JSON.stringify(v) + ',' + JSON.stringify(o) + ')'); } catch (err) { return 'THROWS ' + err.message; } };
const opt = { priorMuMean: 0, priorMuSD: 10, priorTauType: 'halfnormal', priorTauScale: 1 };
const bp = call([142, 138, 151, 146, 135], [2.56, 4, 9, 6.25, 3.24], opt);
check('blood pressure (mmHg), default priors: caution names the effect prior', typeof bp === 'string' && /effect prior/i.test(bp) && /units of the outcome/i.test(bp), String(bp).slice(0, 160));
check('blood pressure: caution names the heterogeneity prior too (spread 6 against scale 1)', typeof bp === 'string' && /heterogeneity prior/i.test(bp), String(bp).slice(0, 220));
const walk = call([400, 380, 430, 410], [400, 625, 900, 500], opt);
check('six-minute walk (m): caution', typeof walk === 'string' && walk.length > 0 && !/^THROWS/.test(walk), String(walk).slice(0, 80));
const lor = call([-0.35, -0.2, -0.5, 0.1, -0.3], [0.04, 0.02, 0.09, 0.05, 0.03], opt);
check('log odds ratios, default priors: no caution', lor === '', JSON.stringify(lor));
const wide = call([142, 138, 151, 146, 135], [2.56, 4, 9, 6.25, 3.24], { priorMuMean: 0, priorMuSD: 1000, priorTauType: 'halfnormal', priorTauScale: 100 });
check('blood pressure with wide priors: no caution', wide === '', JSON.stringify(wide));
const tauOnly = call([1, 9, -6, 4, 12], [0.25, 0.25, 0.25, 0.25, 0.25], { priorMuMean: 0, priorMuSD: 100, priorTauType: 'halfcauchy', priorTauScale: 1 });
check('spread large against the tau prior only: heterogeneity caution, no effect-prior caution', typeof tauOnly === 'string' && /heterogeneity prior/i.test(tauOnly) && !/effect prior is/i.test(tauOnly), String(tauOnly).slice(0, 160));
check('no markup in the caution text', ![bp, walk, tauOnly].some(s => /[<>]/.test(String(s))), 'plain text');
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
