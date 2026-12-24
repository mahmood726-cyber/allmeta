// RoBMA 5.0.0 fault-register benchmark, lane B: centring of covariates and doses.
// Fault class F1: a covariate is centred (or standardised) and then (a) fitted without an intercept, (b) reported
// "at 0" when it is at the mean, (c) back-transformed wrongly, (d) not un-centred in predictions, or (e) gives
// different answers with and without centring where the model says they are the same. F4: predictions at covariate values.
// Pages tested: multivariate-ma (meta-regression), dose-response-ma (shared/dose-response.js), transportability,
// nma-dose-response-app (covariate option).
// Verdict pinned here: on these inputs none of them shows the fault.
//
// Independent references (python 3 + numpy 2.5.3, 24 Dec 2026; R was not available in the container), all on the
// UNCENTRED covariate / raw dose:
//   multivariate-ma  fixed-effect bivariate GLS, X_i = I_2 (x) [1, year_i], b = (sum X' S^-1 X)^-1 sum X' S^-1 y
//   dose-response    stacked WLS without intercept on [d - d_ref] (linear) and [d - d_ref, d^2 - d_ref^2] (quadratic),
//                    independent covariance; with the covariate: [d - d_ref, (d - d_ref) * covariate]
//   transportability weighted regression y ~ 1 + x, weights 1/(se^2 + tau2), tau2 from the Paule-Mandel equation
//                    Q_res(tau2) = k - 2 by bisection, Knapp-Hartung factor max(1, Q/(k-2)), t(k-2) interval
//   nma-dose-response-app  WLS with one indicator per study, log(dose + 50) per drug (the page's log-linear curve,
//                    shift 50 = half the lowest dose) and the covariate, weights 1/se^2
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a}, reference ${b}`);
globalThis.window = globalThis;

// ---------------- multivariate-ma meta-regression ----------------
globalThis.AlmStats = require('../../../../shared/stats-qt.js');
require('../../../../shared/multivariate-ma.js');
require('../../../../multivariate-ma/metareg.js');
const MR = globalThis.AlmMvMetareg;
// 14 studies, two outcomes, moderator = calendar year (1995 to 2023): far from 0 relative to its spread
const MV = {"y":[[0.8896,-0.4067],[1.0702,-0.8714],[0.9413,-0.441],[1.2884,-0.4073],[1.3257,-0.9295],[1.1775,-0.3551],[1.423,-0.6908],[1.1493,-0.5351],[1.4248,-0.4543],[1.1665,-0.598],[1.7206,-0.4416],[1.5149,-0.9752],[0.952,-1.0975],[1.4886,-1.0205]],"S":[[[0.0249,0.0113],[0.0113,0.0318]],[[0.0212,0.0103],[0.0103,0.0314]],[[0.0342,0.0139],[0.0139,0.0352]],[[0.0267,0.0132],[0.0132,0.0409]],[[0.0305,0.014],[0.014,0.0401]],[[0.0216,0.0127],[0.0127,0.0464]],[[0.0215,0.0122],[0.0122,0.043]],[[0.031,0.0152],[0.0152,0.0468]],[[0.0227,0.0105],[0.0105,0.0305]],[[0.0356,0.0138],[0.0138,0.0333]],[[0.027,0.0147],[0.0147,0.05]],[[0.0377,0.0163],[0.0163,0.0438]],[[0.0341,0.0162],[0.0162,0.0483]],[[0.0276,0.0126],[0.0126,0.036]]],"X":[[1998],[1998],[2001],[2004],[2004],[2006],[2009],[2011],[2012],[2016],[2018],[2020],[2019],[2024]]};
const MV_FIXED = {"beta":[-33.63992560549734,0.017367040966082013,24.915541755367478,-0.012722325021602494],"se":[10.931037351263697,0.005440087648230147,12.606065605133516,0.0062732609998501845],"Q":40.028621484453424};

test('multivariate-ma meta-regression: intercepts are the outcome means at moderator 0 (uncentred), as hand GLS', () => {
  const f = MR.fit({ y: MV.y, S: MV.S, X: MV.X, names: ['year'] }, { method: 'FIXED' });
  assert.equal(f.status, 'ok');
  assert.deepEqual(f.coef.map(c => c.term), ['(Intercept)', 'year', '(Intercept)', 'year']);
  f.beta.forEach((b, i) => { assert.ok(Math.abs(b - MV_FIXED.beta[i]) <= 1e-6 * MV_FIXED.se[i], `coefficient ${i}: page ${b}, reference ${MV_FIXED.beta[i]}`); near(f.coef[i].se / MV_FIXED.se[i], 1, 1e-7, `SE ${i}`); });
  near(f.het.Q, MV_FIXED.Q, 1e-6, 'Q');
});

test('multivariate-ma meta-regression: the internal centring of the optimiser does not reach the reported fit', () => {
  for (const method of ['REML', 'ML', 'FIXED']) {
    const base = MR.fit({ y: MV.y, S: MV.S, X: MV.X, names: ['year'] }, { method });
    for (const shift of [-2000, 100000]) {
      const g = MR.fit({ y: MV.y, S: MV.S, X: MV.X.map(x => [x[0] + shift]), names: ['year'] }, { method });
      for (const j of [1, 3]) near(g.beta[j], base.beta[j], 2e-8, `${method} slope ${j} (shift ${shift})`);
      // only the intercept moves, by exactly slope * shift
      // (the final GLS is on the raw moderator: at 100000 +/- 15 it keeps about 7 digits, see the lane report)
      for (const j of [0, 2]) near(g.beta[j], base.beta[j] - base.beta[j + 1] * shift, 1e-7 + 5e-9 * Math.abs(shift), `${method} intercept ${j} (shift ${shift})`);
      for (const a of [0, 1]) for (const b of [0, 1]) near(g.Psi[a][b], base.Psi[a][b], 1e-8, `${method} Psi[${a}][${b}]`);
      near(g.het.Q, base.het.Q, 1e-6, `${method} Q`); near(g.logLik, base.logLik, 1e-6, `${method} log-likelihood`);
    }
  }
});

// ---------------- dose-response-ma (shared/dose-response.js) ----------------
const DR = require('../../../../shared/dose-response.js');
// 9 studies whose reference doses are 0, 5, 10, 2, 0, 8, 12, 3, 6; covariate 50..74
const DR_STUDIES = [{"id":"D0","mod":50,"rows":[{"dose":0,"logrr":0,"se":null},{"dose":6,"logrr":0.1445,"se":0.0963},{"dose":15,"logrr":0.1919,"se":0.0987},{"dose":30,"logrr":0.0581,"se":0.1122}]},{"id":"D1","mod":53,"rows":[{"dose":5,"logrr":0,"se":null},{"dose":12,"logrr":0.129,"se":0.092},{"dose":22,"logrr":0.335,"se":0.0967},{"dose":35,"logrr":0.1701,"se":0.109}]},{"id":"D2","mod":56,"rows":[{"dose":10,"logrr":0,"se":null},{"dose":18,"logrr":0.1318,"se":0.1165},{"dose":29,"logrr":0.208,"se":0.0808},{"dose":40,"logrr":0.1362,"se":0.079}]},{"id":"D3","mod":59,"rows":[{"dose":2,"logrr":0,"se":null},{"dose":11,"logrr":0.2782,"se":0.0749},{"dose":23,"logrr":0.5212,"se":0.1043},{"dose":32,"logrr":0.5718,"se":0.1186}]},{"id":"D4","mod":62,"rows":[{"dose":0,"logrr":0,"se":null},{"dose":10,"logrr":0.3586,"se":0.1154},{"dose":23,"logrr":0.8105,"se":0.0695},{"dose":30,"logrr":0.9074,"se":0.1123}]},{"id":"D5","mod":65,"rows":[{"dose":8,"logrr":0,"se":null},{"dose":19,"logrr":0.2775,"se":0.1131},{"dose":33,"logrr":0.6297,"se":0.0707},{"dose":38,"logrr":0.7961,"se":0.1099}]},{"id":"D6","mod":68,"rows":[{"dose":12,"logrr":0,"se":null},{"dose":24,"logrr":0.4084,"se":0.1182},{"dose":39,"logrr":0.6557,"se":0.0814},{"dose":42,"logrr":0.7592,"se":0.0663}]},{"id":"D7","mod":71,"rows":[{"dose":3,"logrr":0,"se":null},{"dose":16,"logrr":0.7004,"se":0.0865},{"dose":32,"logrr":1.1384,"se":0.1079},{"dose":33,"logrr":1.2177,"se":0.1121}]},{"id":"D8","mod":74,"rows":[{"dose":6,"logrr":0,"se":null},{"dose":20,"logrr":0.8723,"se":0.103},{"dose":37,"logrr":1.373,"se":0.1174},{"dose":36,"logrr":1.386,"se":0.0792}]}];

test('dose-response: doses are measured from each study reference as f(d) - f(d_ref), not f(d - d_ref); predictions undo it', () => {
  const lin = DR.fitDR(DR_STUDIES, { model: 'linear', covariance: 'indep', proc: '1stage', method: 'fixed' });
  near(lin.coef[0], 0.026208238533, 1e-10, 'linear slope'); near(Math.sqrt(lin.vcov[0][0]), 0.000777393049, 1e-10, 'linear slope SE');
  const q = DR.fitDR(DR_STUDIES, { model: 'quadratic', covariance: 'indep', proc: '1stage', method: 'fixed' });
  near(q.coef[0], 0.035992614482, 1e-10, 'quadratic: dose'); near(q.coef[1], -0.000249170147, 1e-11, 'quadratic: dose^2');
  near(Math.sqrt(q.vcov[0][0]), 0.002939526726, 1e-10, 'SE dose'); near(Math.sqrt(q.vcov[1][1]), 0.0000721931083, 1e-11, 'SE dose^2');
  // log RR at doses 10, 25, 40 against reference dose 5 (numpy: L = [d - 5, d^2 - 25])
  const p = q.predict([10, 25, 40], 5);
  [[0.161275311400, 0.009583506892], [0.570350201567, 0.020513421683], [0.867298525685, 0.030823623355]].forEach((r, i) => { near(p[i].logRR, r[0], 1e-9, `quadratic log RR ${i}`); near(p[i].se, r[1], 1e-9, `quadratic SE ${i}`); });
  const pl = lin.predict([10, 25, 40], 5);
  [0.131041192665, 0.524164770661, 0.917288348656].forEach((r, i) => near(pl[i].logRR, r, 1e-9, `linear log RR ${i}`));
  // two-stage pooling of the same quadratic gives the same fixed-effect answer
  const q2 = DR.fitDR(DR_STUDIES, { model: 'quadratic', covariance: 'indep', proc: '2stage', method: 'fixed' });
  near(q2.coef[0], q.coef[0], 1e-10, 'two-stage dose'); near(q2.coef[1], q.coef[1], 1e-11, 'two-stage dose^2');
});

test('dose-response meta-regression: the covariate is not centred; predictions at a covariate value do not depend on its origin', () => {
  const fit = (shift, method) => DR.fitDR(DR_STUDIES.map(s => ({ ...s, mod: s.mod + shift })), { model: 'linear', covariance: 'indep', proc: '2stage', method, mod: true });
  const f = fit(0, 'fixed');
  near(f.coef[0], -0.080944279737, 1e-9, 'dose coefficient at covariate 0'); near(f.coef[1], 0.00167789632954, 1e-10, 'dose x covariate');
  const at62 = f.predict([10, 25], 5, 62);
  near(at62[0].logRR, 0.115426463471, 1e-9, 'log RR 10 vs 5 at covariate 62'); near(at62[0].se, 0.004013825392, 1e-9, 'its SE'); near(at62[1].logRR, 0.461705853885, 1e-9, 'log RR 25 vs 5 at covariate 62');
  for (const method of ['fixed', 'reml']) {
    const base = fit(0, method).predict([10, 25], 5, 62);
    for (const shift of [-60, 1000]) {
      const g = fit(shift, method);
      near(g.coef[1], fit(0, method).coef[1], 1e-8, `${method} interaction (shift ${shift})`);
      g.predict([10, 25], 5, 62 + shift).forEach((p, i) => { near(p.logRR, base[i].logRR, 2e-8, `${method} prediction ${i} (shift ${shift})`); near(p.se, base[i].se, 2e-8, `${method} prediction SE ${i} (shift ${shift})`); });
    }
  }
  // the page predicts at the mean covariate of the studies when the box is blank, and says so
  const html = fs.readFileSync(new URL('../../../../dose-response-ma/index.html', import.meta.url), 'utf8');
  assert.match(html, /Predictions and curve are at covariate = /);
  assert.match(html, /the mean of the studies; type a covariate value to change it/);
});

// ---------------- transportability ----------------
require('../../../../shared/ma-core.js');
const TR = require('../../../../shared/transportability-v1.js');
const TR_D = {"xs":[61.2,64.5,58.9,70.1,66.3,73.8,59.4,68,62.7],"est":[-0.05,-0.45,-0.02,-0.62,-0.2,-0.91,-0.35,-0.3,-0.48],"se":[0.11,0.09,0.14,0.12,0.08,0.16,0.1,0.13,0.09]};

test('transportability: the fit is centred internally, the transported effect is at the target on the original scale', () => {
  const run = (shift) => TR.transport({ studies: TR_D.xs.map((x, i) => ({ label: 'S' + i, x: x + shift, est: TR_D.est[i], se: TR_D.se[i] })), target: 80 + shift });
  const f = run(0);
  near(f.tau2, 0.02455019780814, 1e-10, 'Paule-Mandel tau2');
  near(f.slope.est, -0.03990708304866, 1e-10, 'slope'); near(f.slope.se, 0.01446663089928, 1e-10, 'slope SE');
  near(f.transported.est, -0.97412251357847, 1e-9, 'effect at modifier 80'); near(f.transported.se, 0.23026293762122, 1e-9, 'its SE');
  near(f.transported.ciLo, -1.51860784012061, 1e-8, 'lower limit'); near(f.transported.ciHi, -0.42963718703633, 1e-8, 'upper limit');
  near(f.trialMean, 64.71550474443715, 1e-9, 'precision-weighted trial mean of the modifier'); near(f.atTrialMean.est, -0.36416289205783, 1e-9, 'effect at the trial mean');
  assert.equal(f.transported.x, 80);
  for (const shift of [-65, 10000]) {
    const g = run(shift);
    near(g.tau2, f.tau2, 1e-10, 'tau2'); near(g.slope.est, f.slope.est, 1e-10, 'slope');
    near(g.transported.est, f.transported.est, 1e-9, `transported (shift ${shift})`); near(g.transported.se, f.transported.se, 1e-9, 'SE');
    near(g.trialMean, f.trialMean + shift, 1e-8, 'trial mean'); assert.equal(g.transported.x, 80 + shift);
  }
});

// ---------------- nma-dose-response-app: covariate option ----------------
const appFile = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = require(appFile('tests/limitations-helper.cjs'));
const page = await load(fs.readFileSync(appFile('app.js'), 'utf8').replace(/\r\n/g, '\n'));
const api = page.ctx.__p61, el = id => page.document.getElementById(id);
// 12 studies (8 with placebo, 4 with two doses of one drug only), doses 100 to 540, arm-level covariate 40 to 70
const NDR = "study,treatment,dose,effect,se,covariate\nT1,Placebo,0,2.0247,0.106,47.1\nT1,DrugA,150,3.0734,0.112,62\nT1,DrugA,400,3.7358,0.086,47.3\nT2,Placebo,0,2.0823,0.13,65.6\nT2,DrugB,200,2.7420,0.085,61.5\nT2,DrugB,400,3.0691,0.115,50.8\nT3,Placebo,0,2.1618,0.125,55\nT3,DrugA,100,2.2690,0.102,46.6\nT3,DrugA,400,3.2647,0.084,41.5\nT4,Placebo,0,2.7902,0.121,66.1\nT4,DrugB,150,2.5573,0.11,42\nT4,DrugB,400,3.2822,0.098,44.8\nT5,Placebo,0,3.0543,0.108,54.9\nT5,DrugA,200,3.9532,0.108,59.3\nT5,DrugA,400,4.5405,0.106,44.5\nT6,Placebo,0,4.0105,0.096,65.4\nT6,DrugB,100,3.9799,0.092,54.2\nT6,DrugB,400,4.6410,0.099,51.6\nT7,Placebo,0,3.7488,0.114,66.3\nT7,DrugA,150,3.7802,0.11,42.4\nT7,DrugA,400,5.3911,0.127,69.4\nT8,Placebo,0,0.5755,0.101,50.7\nT8,DrugB,200,1.3822,0.125,62.5\nT8,DrugB,400,1.2974,0.104,58.2\nT9,DrugA,150,2.2241,0.089,58\nT9,DrugA,480,3.3712,0.127,54.2\nT10,DrugB,150,3.1104,0.122,69.4\nT10,DrugB,500,3.8067,0.13,53.4\nT11,DrugA,150,5.2055,0.127,55.1\nT11,DrugA,520,6.6455,0.104,46.6\nT12,DrugB,150,2.8794,0.129,48.4\nT12,DrugB,540,3.7916,0.12,63.9";
function ndr(csv, useCov) {
  api.state.rawData = api.parseCSV(csv);
  el('modelSelect').value = 'log_linear'; el('randomEffectsToggle').checked = false; el('targetDose').value = '250'; el('referenceSelect').value = 'Placebo';
  el('covariateToggle').checked = useCov;
  page.ctx.seedNmaRng(42); api.updateAnalysis();
  return { A: api.state.fits.DrugA.slope, B: api.state.fits.DrugB.slope, beta: api.state.covariateBeta, mean: api.state.covariateMean };
}
const shiftCov = (csv, d) => csv.split('\n').map((l, i) => { if (!i) return l; const p = l.split(','); if (p[5] !== '') p[5] = String(+p[5] + d); return p.join(','); }).join('\n');

test('nma-dose-response-app covariate: the weighted-mean centring only moves the study offsets (same fit with 1000 added)', () => {
  const f = ndr(NDR, true);
  // numpy WLS: study indicators + log(dose + 50) per drug + covariate (uncentred)
  near(f.beta, 0.011755428446073, 1e-9, 'covariate slope'); near(f.A, 0.222890294561293, 1e-8, 'DrugA curve slope'); near(f.B, 0.115831532765478, 1e-8, 'DrugB curve slope');
  const g = ndr(shiftCov(NDR, 1000), true);
  near(g.beta, f.beta, 1e-9, 'covariate slope after the shift'); near(g.A, f.A, 1e-9, 'DrugA after the shift'); near(g.B, f.B, 1e-9, 'DrugB after the shift');
  near(g.mean, f.mean + 1000, 1e-7, 'centring value');
});

test('nma-dose-response-app covariate: a row with no covariate value is fitted at the weighted mean of the others (pinned, see lane report)', () => {
  const miss = NDR.split('\n').map((l, i) => (i && (i - 1) % 5 === 0) ? l.replace(/,[^,]*$/, ',') : l).join('\n');
  const f = ndr(miss, true);
  // numpy: the same WLS with the missing values replaced by the 1/se^2-weighted mean of the observed ones
  near(f.beta, -0.002198563107511, 1e-9, 'covariate slope'); near(f.A, 0.208912350807738, 1e-8, 'DrugA'); near(f.B, 0.098006124951864, 1e-8, 'DrugB');
  const g = ndr(shiftCov(miss, 1000), true);
  near(g.beta, f.beta, 1e-9, 'unchanged by the origin of the covariate'); near(g.A, f.A, 1e-9, 'DrugA');
});
