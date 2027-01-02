'use strict';
// Round 3 of the R checks (96 random data sets, metafor 4.8-0 in webR, 1 Jan 2027). Five faults on the Pairwise page:
//  1. The Bias panel's step-model card showed an inverse-weighted mean with weights read off the observed p-value counts,
//     under the title "Vevea-Hedges Step Model". It now shows the fixed-weight maximum-likelihood fit the page already has.
//  2. "Copas Sensitivity Bounds" said "robust" when every scenario with selection on the standard error had been dropped.
//  3. The influence summary's DFBETAS, studentized residual and Cook's distance were not metafor's.
//  4. The QG estimator changed with the unit of the outcome (MAD + 1e-4) and subtracted n - 1 whatever the weights.
//  5. "Test for Subgroup Differences" was the common-effect Q_total - Q_within beside random-effects subgroup rows.
// R values: influence(rma(y, v, method = "REML")) and rma(y, v, method = "GENQ", weights = a), a = Huber weight / v.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { grab } = require('./r4_extract.cjs');
globalThis.__pwHetCI = require(path.join(__dirname, '..', '..', 'shared', 'heterogeneity-ci.js'));
globalThis.__pwMaCore = require(path.join(__dirname, '..', '..', 'shared', 'ma-core.js'));
globalThis.__pwTail = require(path.join(__dirname, '..', '..', 'shared', 'upper-tail.js'));
const PRE = 'const AlmHetCI=globalThis.__pwHetCI, AlmMaCore=globalThis.__pwMaCore, AlmTail=globalThis.__pwTail, window={AlmMaCore:globalThis.__pwMaCore};' +
  'const CONFIG={REML_DAMPING:.7}; const AppState={settings:{tau2Method:"REML"}};';
const WANT = ['sum', 'mean', 'pnorm', 'qnorm', 'normalCDF', 'pchisq', 'qchisq', 'gammainc', 'gamma', 'lgamma', 'estimateTau2_DL', 'estimateTau2_REML', 'estimateTau2_REML_local',
  'calculatePooledEstimate', 'interpretI2', 'calculateI2_CI', 'calculateI2_CI_QProfile', 'calculateI2Metafor', 'calculateHeterogeneity', 'resolveGenQWeights', 'tau2GeneralisedQRoot', 'tau2MaximumLikelihood', 'qt', 'pt', 'tCDF', 'betainc', 'incompleteBeta', 'lbeta', 'pairwiseDLCoefficient', 'estimateTau2_QG', 'influenceDiagnostics', 'copasSelectionSensitivityBounds'];
const src = WANT.map((n) => { try { return grab(n); } catch (e) { return ''; } }).join('\n');
const m = new Function(PRE + '\n' + src + '\nconst pooledEstimate_RE = calculatePooledEstimate;\n' + grab('subgroupAnalysis') + '\nconst estimateTau2 = (yy, vv, method) => method === "DL" ? estimateTau2_DL(yy, vv) : estimateTau2_REML(yy, vv);\nreturn {estimateTau2_QG,influenceDiagnostics,copasSelectionSensitivityBounds,subgroupAnalysis};')();

const y = [-0.41802152876481974, -0.49797789543370496, 0.8808057291815959, -1.4108081562385726, -0.7640825846086129];
const v = [0.054952739611680027, 0.1565085823195121, 0.0109342937899618, 0.14528307651003158, 0.12197636395639867];
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('QG equals the generalised-Q estimate with its own Huber weights (metafor GENQ 0.837424807436897) and follows the unit of the outcome', () => {
  const r = m.estimateTau2_QG(y, v);
  assert.ok(rel(r.tau2, 0.837424807436897) < 1e-9, 'tau2 ' + r.tau2);
  for (const c of [1e-3, 1e-2, 100]) {
    const s = m.estimateTau2_QG(y.map((x) => x * c), v.map((x) => x * c * c));
    assert.ok(rel(s.tau2, r.tau2 * c * c) < 1e-9, 'scale ' + c + ': ' + s.tau2 + ' vs ' + r.tau2 * c * c);
  }
});

test('influence summary equals metafor influence(): DFBETAS 1.87364659527818, rstudent 4.32978858943582, Cook 0.705618676746837, one study flagged', () => {
  const r = m.influenceDiagnostics(y, v, ['a', 'b', 'c', 'd', 'e']);
  assert.ok(rel(r.summary.maxDFBETAS, 1.87364659527818) < 1e-6, 'max DFBETAS ' + r.summary.maxDFBETAS);
  assert.ok(rel(Math.max(...r.studies.map((s) => Math.abs(s.residual_std))), 4.32978858943582) < 1e-6);
  assert.ok(rel(Math.max(...r.studies.map((s) => s.cooksD)), 0.705618676746837) < 1e-6);
  assert.equal(r.summary.nInfluential, 1);
  assert.ok(rel(r.summary.thetaRange[0], -0.724914130110378) < 1e-6 && rel(r.summary.thetaRange[1], -0.151014460989393) < 1e-6);   // unchanged: leave-one-out range
});

test('Copas-type bounds are not reported as robust when no scenario with selection on the standard error was examined', () => {
  const r = m.copasSelectionSensitivityBounds(y, v);   // standard errors 0.10 to 0.40: every gamma1 > 0 scenario leaves the grid
  assert.ok(r.sensitivityContour.every((p) => p.gamma1 === 0));
  assert.equal(r.notAssessed, true);
  assert.equal(r.bounds.lower, undefined);
  assert.ok(!/robust to/i.test(r.robustness), r.robustness);
  const big = m.copasSelectionSensitivityBounds(y, v.map((x) => x * 100));   // standard errors 1 to 4: scenarios survive
  assert.ok(big.sensitivityContour.some((p) => p.gamma1 > 0));
  assert.ok(Number.isFinite(big.bounds.lower) && Number.isFinite(big.bounds.upper) && big.bounds.upper >= big.bounds.lower);
});

test('the Bias panel step model is the fixed-weight maximum-likelihood fit, not the heuristic reweighting', () => {
  const add = fs.readFileSync(path.join(__dirname, '..', 'expert_upgrade_additions.js'), 'utf8');
  const a = add.indexOf('function tcInstallPairwiseGapClosures(');
  let d = 0, end = -1;
  for (let k = add.indexOf('{', a); k < add.length; k++) { if (add[k] === '{') d++; else if (add[k] === '}' && --d === 0) { end = k + 1; break; } }
  let heuristicCalls = 0;
  const fit = { available: true, method: 'fixed weights, maximum likelihood', unadjusted: { theta: 0.5, se: 0.1, tau2: 0.02 },
    adjusted: { theta: 0.4, se: 0.12, ci_lower: 0.1648, ci_upper: 0.6352, tau2: 0.03 }, interpretation: 'what-if' };
  const win = { selectionModel: () => ({ legacy: true }), veveaHedgesSelection: (yy, vv, sev) => { assert.equal(sev, 'moderate'); return fit; } };
  new Function('window', 'tcEnhancedSelectionModel', 'tcSafeAppState', 'tcEnhancedRobustBayesianMA', 'tcRenderRoBMAMinimal', 'tcRunRoBMAEnhanced', 'tcNotify',
    add.slice(a, end) + '\ntcInstallPairwiseGapClosures();')(win, () => { heuristicCalls++; return { type: 'step', adjusted: { theta: 9, se: 9 } }; }, () => null, () => null, () => null, () => null, () => null);
  const r = win.selectionModel(y, v, 'step');
  assert.equal(heuristicCalls, 0);
  assert.equal(r.fixedWeights, true);
  assert.equal(r.adjusted.theta, 0.4);
  assert.equal(r.adjusted.se, 0.12);
  assert.equal(r.unadjusted.theta, 0.5);
  assert.ok(Math.abs(r.changePct - 20) < 1e-9);
  assert.deepEqual(r.selectionWeights.map((w) => w.weight), [1, 0.75, 0.6]);
  win.veveaHedgesSelection = () => ({ available: false, reason: 'too few studies' });
  const na = win.selectionModel(y, v, 'step');
  assert.equal(na.adjusted.theta, undefined);
  assert.match(na.interpretation, /too few studies/);
});

test('subgroup test is the random-effects one for the rows shown (meta::metagen Q.b.random, separate tau2)', () => {
  // 20 studies with very unequal variances; meta 8 in webR: metagen(y, sqrt(v), subgroup = g, method.tau = ..., tau.common = FALSE)
  const ys = [-0.15790515169117972, -0.3447110616938598, -0.9658111210794732, -0.1444324287587223, 0.5110641354834177, 0.3275719080476442, 0.2611818252978799, -0.0069942943723855944, -0.0639262098755406, -0.049928729008298055, 0.10899869562886191, -0.1470659816621776, -0.07566106034472103, -1.4040902070498842, 0.7578888062923608, -0.03776374642128692, -0.19762981919261777, 1.161291762120963, 0.2661473069157818, 0.7100474576749465];
  const vs = [0.0000019312247293825604, 0.9059606066645252, 0.633002956022562, 0.01555330836771371, 0.0000010045649217098845, 0.000004997622843893453, 0.0409173531506342, 0.0195332503505201, 0.017688772260034416, 0.00912628978248921, 0.0000218541947490474, 0.0002004105772191878, 0.011338686394847863, 0.2507544021169851, 0.003657583697902722, 0.040915195333786895, 0.007088096952546613, 0.11636300613771536, 0.005844867485226381, 0.00006977493593618963];
  const g = ['C', 'B', 'C', 'C', 'B', 'C', 'A', 'C', 'C', 'A', 'C', 'A', 'B', 'A', 'B', 'C', 'B', 'B', 'C', 'A'];
  const st = g.map((subgroup) => ({ subgroup }));
  const reml = m.subgroupAnalysis(st, ys, vs, 'REML').test, dl = m.subgroupAnalysis(st, ys, vs, 'DL').test;
  assert.ok(rel(reml.Q_between, 1.78867572984267) < 1e-6, 'REML Q_between ' + reml.Q_between); // was 120248.47, p = 0
  assert.ok(rel(reml.p_value, 0.408878241656548) < 1e-6, 'REML p ' + reml.p_value);
  assert.ok(rel(dl.Q_between, 2.85857466386233) < 1e-6, 'DL Q_between ' + dl.Q_between);
  assert.ok(rel(dl.p_value, 0.23947953085766) < 1e-6, 'DL p ' + dl.p_value);
  assert.equal(reml.df_between, 2);
  // the common-effect partition is kept under its own name and is exact: Q_total = Q_within + Q_between_common
  assert.ok(rel(reml.Q_between_common + reml.Q_within, reml.Q_total) < 1e-12);
  // a single-study subgroup enters with its own variance, as in meta
  const one = m.subgroupAnalysis([{ subgroup: 'A' }, { subgroup: 'C' }, { subgroup: 'C' }], [0.2, -0.7, -0.8], [0.01, 0.1, 0.2], 'DL').test;
  const wC = 1 / 0.1 + 1 / 0.2, tC = (-0.7 / 0.1 - 0.8 / 0.2) / wC, wA = 100, mu = (wA * 0.2 + wC * tC) / (wA + wC);
  assert.ok(rel(one.Q_between, wA * (0.2 - mu) ** 2 + wC * (tC - mu) ** 2) < 1e-12, 'single-study subgroup ' + one.Q_between);
});
