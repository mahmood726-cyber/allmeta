// nma-dose-response-app review fixes (2026-12-11): the whole-network fit, its degrees of freedom, the dose unit,
// the Q-profile interval, Rosenberg's fail-safe N and buttons that pooled the dose arms as separate studies.
// Runs the page's own app.js in the app's Node test harness. R values: R 4.6.0, metafor 5.2-1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = createRequire(import.meta.url)(file('tests/limitations-helper.cjs'));

// 8 studies: placebo and one drug at 5 and 20
const DRH = `study,treatment,dose,effect,se
S0,Placebo,0,0.0123,0.1
S0,DrugA,5,0.7847,0.1
S0,DrugA,20,1.1748,0.1
S1,Placebo,0,0.1058,0.1
S1,DrugA,5,0.9336,0.1
S1,DrugA,20,1.3730,0.1
S2,Placebo,0,0.4686,0.1
S2,DrugA,5,1.0791,0.1
S2,DrugA,20,1.6945,0.1
S3,Placebo,0,-0.2116,0.1
S3,DrugA,5,0.4111,0.1
S3,DrugA,20,0.9842,0.1
S4,Placebo,0,0.0664,0.1
S4,DrugA,5,0.8334,0.1
S4,DrugA,20,1.3452,0.1
S5,Placebo,0,0.6701,0.1
S5,DrugA,5,1.4903,0.1
S5,DrugA,20,1.6966,0.1
S6,Placebo,0,0.0613,0.1
S6,DrugA,5,0.7033,0.1
S6,DrugA,20,1.2172,0.1
S7,Placebo,0,0.3919,0.1
S7,DrugA,5,1.0818,0.1
S7,DrugA,20,1.3755,0.1`;
// 12 studies, placebo and two drugs at several doses
const D3 = `study,treatment,dose,effect,se
S1,Placebo,0,0.1200,0.1
S1,DrugA,2,0.0724,0.12
S1,DrugA,10,1.0328,0.15
S2,Placebo,0,0.1475,0.1
S2,DrugB,1,0.5841,0.12
S2,DrugB,9,1.0977,0.15
S3,Placebo,0,-0.1867,0.1
S3,DrugA,5,0.5929,0.12
S3,DrugA,20,1.1864,0.15
S4,Placebo,0,-0.1977,0.1
S4,DrugB,3,0.3060,0.12
S4,DrugB,27,0.6323,0.15
S5,Placebo,0,0.1982,0.1
S5,DrugA,10,0.9810,0.12
S5,DrugA,40,1.6758,0.15
S6,Placebo,0,0.2595,0.1
S6,DrugB,9,0.9098,0.12
S6,DrugB,27,1.3596,0.15
S7,Placebo,0,-0.2500,0.1
S7,DrugA,2,0.0124,0.12
S7,DrugA,40,1.3476,0.15
S8,Placebo,0,-0.2554,0.1
S8,DrugB,1,0.0612,0.12
S8,DrugB,3,0.1283,0.15
S9,Placebo,0,0.3477,0.1
S9,DrugA,5,0.8073,0.12
S9,DrugA,10,1.1306,0.15
S10,Placebo,0,0.2590,0.1
S10,DrugB,3,0.5427,0.12
S10,DrugB,9,0.9793,0.15
S11,Placebo,0,-0.1684,0.1
S11,DrugA,20,0.9447,0.12
S11,DrugA,40,1.1992,0.15
S12,Placebo,0,-0.1947,0.1
S12,DrugB,1,0.2419,0.12
S12,DrugB,27,0.9553,0.15`;
// metafor: escalc("RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
const BCG_Y = [-0.8893113339, -1.5853886572, -1.3480731483, -1.4415511900, -0.2175473222, -0.7861155858, -1.6208982236, 0.0119523335, -0.4694176487, -1.3713448035, -0.3393588283, 0.4459134006, -0.0173139482];
const BCG_V = [0.3255847650, 0.1945811214, 0.4153679654, 0.0200100319, 0.0512101722, 0.0069056185, 0.2230172476, 0.0039615793, 0.0564342105, 0.0730247936, 0.0124122140, 0.5325058452, 0.0714046597];
const BCG = 'study,treatment,dose,effect,se\n' + BCG_Y.map((y, i) => `T${i + 1},BCG,1,${y},${Math.sqrt(BCG_V[i])}`).join('\n');

const ANCHOR = '  init();\n})();';
const source = readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n')
  .replace(ANCHOR, '  window.__b12 = { I2ConfidenceInterval, FailsafeN, UNVALIDATED_CONTROLS, diagnosticsHeterogeneity, jointSolve, fitNetwork, jointAICc: typeof jointAICc === "function" ? jointAICc : null, guardEveryRow: typeof guardEveryRow === "function" ? guardEveryRow : null, EVERY_ROW_CONTROLS: typeof EVERY_ROW_CONTROLS === "object" ? EVERY_ROW_CONTROLS : null };\n' + ANCHOR);
const page = await load(source);
const { __p61: api, __b12: b12 } = page.ctx;
const el = id => page.document.getElementById(id);
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a}, expected ${b}`);
const inUnit = (csv, f) => csv.split('\n').map((l, i) => { const x = l.split(','); if (i) x[2] *= f; return x.join(','); }).join('\n');

function fit(csv, model, { random = false, target = 10, unit = 1 } = {}) {
  api.state.rawData = api.parseCSV(inUnit(csv, unit));
  el('modelSelect').value = model;
  el('randomEffectsToggle').checked = random;
  el('targetDose').value = String(target * unit);
  el('referenceSelect').value = 'Placebo';
  page.ctx.seedNmaRng(42);
  api.updateAnalysis();
  const out = { q: Object.values(api.state.fits).reduce((a, f) => a + f.sse, 0), warnings: api.state.validation.warnings.join(' ') };
  api.state.lastStats.forEach(r => { out[r.treatment] = r; });
  return out;
}

// R: x <- ifelse(drug, log(dose + 2.5), 0); m <- lm(effect ~ 0 + factor(study) + x, weights = 1/se^2)
//    effect at dose 10 = coef(m)["x"] * log(12.5) = 0.938; deviance 9.65 on 15 df
test('log-linear: the default (auto) and random effects with tau2 = 0 give the joint fit, not a half-finished one', () => {
  const ref = fit(DRH, 'log_linear');
  near(ref.DrugA.target, 0.93756, 5e-5);
  const random = fit(DRH, 'log_linear', { random: true });
  assert.equal(Math.max(...Object.values(api.state.tau2ByTreatment)), 0);
  near(random.DrugA.target, ref.DrugA.target, 1e-8, 'random effects');
  const auto = fit(DRH, 'auto');
  assert.equal(auto.DrugA.model, 'log_linear');
  near(auto.DrugA.target, ref.DrugA.target, 1e-8, 'auto');
});

// R: f <- function(p) deviance(lm(effect ~ 0 + factor(study) + I(drug * dose/(exp(p) + dose)), weights = 1/se^2)); optimize over p
test('Emax: ED50 and effect are the joint least-squares fit', () => {
  const r = fit(DRH, 'emax');
  near(r.DrugA.target, 0.9640615, 2e-5);
  near(r.q, 9.0917, 1e-3, 'Q');
  // R (two drugs): deviance 18.42711216; ED50 14.14834031 and 3.713799222; effect at 10: 0.8495544659 and 0.8064810014
  const d = fit(D3, 'emax');
  near(d.q, 18.42711216, 1e-6, 'Q');
  near(d.DrugA.ed50, 14.14834, 1e-3); near(d.DrugB.ed50, 3.7137992, 1e-4);
  near(d.DrugA.target, 0.8495544659, 1e-6); near(d.DrugB.target, 0.8064810014, 1e-6);
});

// R: optim over log ED50 and log Hill of the same lm(): DrugA ED50 9.373421191, Hill 1.342900416, effect at 10 0.8807813152
test('Hill: the joint fit matches R where the doses identify the curve, and says so where they do not', () => {
  const r = fit(D3, 'hill');
  near(r.DrugA.ed50, 9.373421, 1e-4); near(r.DrugA.hill, 1.3429004, 1e-5); near(r.DrugA.target, 0.8807813152, 1e-5);
  // DrugB: R runs off to ED50 11677
  assert.match(r.warnings, /do not pin down the curve for DrugB/);
  // two doses, three parameters: no answer rather than an arbitrary one
  const two = fit(DRH, 'hill');
  assert.equal(two.DrugA, undefined);
  assert.match(two.warnings, /No curve for DrugA/);
});

// R: x <- ifelse(drug, sqrt((dose + 2.5) / 20), 0); lm() as above: 0.869795658, deviance 10.31931222
test('fractional polynomial: the same answer whether doses are in mg or mcg', () => {
  const mg = fit(DRH, 'fp');
  near(mg.DrugA.target, 0.869795658, 1e-6);
  near(fit(DRH, 'fp', { unit: 1000 }).DrugA.target, mg.DrugA.target, 1e-9);
  for (const model of ['emax', 'hill', 'fp']) {
    near(fit(D3, model, { unit: 1000 }).DrugA.target, fit(D3, model).DrugA.target, 1e-5, model);
  }
});

// R: lm(effect ~ 0 + factor(study) + x) on 24 rows has 24 - 8 - 1 = 15 residual df; pchisq(9.65, 15, lower = FALSE) = 0.84
test('diagnostics: the study offsets are taken off the degrees of freedom', () => {
  fit(DRH, 'log_linear');
  const h = b12.diagnosticsHeterogeneity(api.state.lastStats);
  assert.equal(h.df, 15);
  near(h.Qp, 0.84, 0.01);
  fit(D3, 'emax');
  assert.equal(b12.diagnosticsHeterogeneity(api.state.lastStats).df, 20); // 36 rows - 12 studies - 2 x (Emax, ED50)
});

// metafor: confint(rma(yi, vi, data = bcg, method = "DL")): I^2 92.1173 [81.9177, 97.6781], tau^2 [0.1197, 1.1115] (its uniroot stops at about 1e-4)
test('Q-profile interval for I2', () => {
  const r = new b12.I2ConfidenceInterval(BCG_Y, BCG_V.map(Math.sqrt)).qProfile();
  near(r.I2, 0.921173, 1e-5); near(r.lower, 0.819177, 1e-4); near(r.upper, 0.976781, 1e-4);
  near(r.tau2CI[0], 0.1197, 5e-5); near(r.tau2CI[1], 1.1115, 5e-5);
  // homogeneous data: the interval starts at 0
  assert.equal(new b12.I2ConfidenceInterval([0.1, 0.12, 0.11, 0.1], [0.2, 0.2, 0.2, 0.2]).qProfile().lower, 0);
});

// metafor: fsn(yi, vi, data = bcg, type = "Rosenberg") -> 370
test("Rosenberg's fail-safe N", () => {
  assert.equal(new b12.FailsafeN(BCG_Y, BCG_V.map(Math.sqrt)).rosenberg().failsafeN, 370);
  assert.equal(new b12.FailsafeN([0.01, -0.02], [0.3, 0.3]).rosenberg().failsafeN, 0);
});

test('buttons whose numbers do not match R are switched off', () => {
  for (const id of ['runSatterthwaite', 'runKenwardRoger', 'run3PSM', 'runBootstrapI2', 'runPETPEESE', 'runPETPEESESelection', 'runPermutation']) {
    assert.ok(b12.UNVALIDATED_CONTROLS[id], id);
    assert.equal(el(id).disabled, true, id);
  }
});

test('buttons that pool one effect per study refuse dose arms and still run on one row per study', () => {
  const buttons = { runPCurve: 'pcurveResult', runRosenthal: 'failsafeResult', runOrwin: 'failsafeResult', runRosenberg: 'failsafeResult',
    runExcessSig: 'excessSigResult', runRadialPlot: 'radialResult', runHarbord: 'harbordResult', runQProfile: 'i2ciResult',
    runVIF: 'mrDiagResult', runMRResiduals: 'mrDiagResult' };
  for (const [id, out] of Object.entries(buttons)) {
    api.state.rawData = api.parseCSV(DRH);
    el(out).textContent = '';
    el(id).click();
    assert.match(el(out).textContent, /^Not run: this method pools one effect per study/, id);
  }
  api.state.rawData = api.parseCSV(BCG);
  el('runRosenberg').click();
  assert.match(el('failsafeResult').textContent, /370/);
});

test('a failed parse leaves nothing of the old data on the page', () => {
  for (const bad of ['', 'study,treatment,dose,effect,se', 'a,b\n1,2']) {
    fit(DRH, 'log_linear');
    assert.ok(api.state.lastStats.length && api.state.inconsistency && api.state.networkMetrics);
    el('csvInput').value = bad;
    el('parseCsv').click();
    assert.deepEqual([api.state.rawData.length, api.state.data.length, api.state.lastStats.length, api.state.lastCurves.length], [0, 0, 0, 0], bad);
    assert.ok(Number.isNaN(api.state.globalTau2));
    for (const key of ['inconsistency', 'designByTreatment', 'networkMetrics', 'loopMetrics']) assert.equal(api.state[key], null, key);
    assert.equal(el('summaryBody').innerHTML, '');
    assert.equal(el('tau2Result').textContent, 'Load data first.');
  }
});

test('one shared guard stops every-row handlers on dose arms', () => {
  // every handler of the advanced block that reads every row is under the guard (or is refused altogether)
  const guarded = Object.values(b12.EVERY_ROW_CONTROLS).flat();
  const block = source.slice(source.indexOf('CUTTING-EDGE STATISTICAL METHODS (2018-2025) EVENT HANDLERS'));
  const found = [...block.matchAll(/dom\.(run\w+)\.addEventListener\("click", (?:async )?\(\) => \{\n([^\n]*)\n/g)].filter(m => !/refuseUnvalidated|refuseArms/.test(m[2])).map(m => m[1]);
  assert.ok(found.length > 20);
  assert.deepEqual(found.filter(id => !guarded.includes(id)), []);
  let ran = 0, handler;
  const button = { addEventListener: (type, fn) => { handler = fn; } };
  b12.guardEveryRow(button, 'failsafeResult');
  button.addEventListener('click', () => { ran += 1; });
  api.state.rawData = api.parseCSV(DRH);
  el('failsafeResult').textContent = '';
  handler({});
  assert.equal(ran, 0);
  assert.match(el('failsafeResult').textContent, /^Not run: this method pools one effect per study/);
  api.state.rawData = api.parseCSV(BCG);
  handler({});
  assert.equal(ran, 1);
});

test('the page says that log-linear depends on the dose unit, which is so only with the free baseline off', () => {
  const target = (unit, free) => { el('baselineToggle').checked = free; const t = fit(DRH, 'log_linear', { unit }).DrugA.target; el('baselineToggle').checked = false; return t; };
  assert.ok(Math.abs(target(1, false) - target(1000, false)) > 0.02);
  near(target(1, true), target(1000, true), 1e-9);
  const html = readFileSync(file('index.html'), 'utf8');
  assert.match(html, /id="modelSelect">[\s\S]{0,700}With Free baseline off, the log-linear result changes with the dose unit/);
});

// R: for (p in log(c(.806, 5, 10, 50))) deviance(lm(effect ~ 0 + factor(study) + I(drug * dose/(exp(p) + dose)), weights = 1/se^2))
//    is 2.989124 for every ED50: one dose above 0 does not identify the curve.
test('Emax with one dose above 0 (two with a free baseline) gives no curve', () => {
  const one = `study,treatment,dose,effect,se
S1,Placebo,0,0.1,0.1
S1,DrugA,10,0.8,0.1
S2,Placebo,0,0.0,0.1
S2,DrugA,10,0.9,0.12
S3,Placebo,0,0.2,0.1
S3,DrugA,10,0.75,0.1
S4,Placebo,0,-0.1,0.1
S4,DrugA,10,0.7,0.15`;
  const r = fit(one, 'emax');
  assert.equal(api.state.fits.DrugA, undefined);
  assert.match(r.warnings, /No curve for DrugA/);
  el('baselineToggle').checked = true;
  const two = one + '\nS5,Placebo,0,0.05,0.1\nS5,DrugA,20,1.0,0.1';
  fit(two, 'emax');
  assert.equal(api.state.fits.DrugA, undefined, 'free baseline, doses 0, 10, 20');
  el('baselineToggle').checked = false;
  assert.ok(fit(two, 'emax').DrugA, 'no free baseline, doses 10 and 20');
  assert.ok(fit(DRH, 'emax').DrugA);
});

// R: fsn(yi, vi, type = "Rosenthal")$fsnum -> 598 on dat.bcg (log RR); 4 for y = .3 .5 .2, v = .04 .09 .05; 2 for y = .2 .21 .19 .2, v = .04 .05 .04 .06
test("Rosenthal's fail-safe N matches metafor (one-tailed alpha, rounded up)", () => {
  assert.equal(new b12.FailsafeN(BCG_Y, BCG_V.map(Math.sqrt)).rosenthal().failsafeN, 598);
  assert.equal(new b12.FailsafeN([0.3, 0.5, 0.2], [0.04, 0.09, 0.05].map(Math.sqrt)).rosenthal().failsafeN, 4);
  assert.equal(new b12.FailsafeN([0.2, 0.21, 0.19, 0.2], [0.04, 0.05, 0.04, 0.06].map(Math.sqrt)).rosenthal().failsafeN, 2);
});

// 12 studies with placebo AND both drugs, so the two curves are coupled through the study offsets (Codex review of #918)
const C2 = 'study,treatment,dose,effect,se\n' + Array.from({ length: 12 }, (_, i) => {
  const d = [1, 3, 10, 30][i % 4], e = [2, 20, 5, 40][i % 4], b = (i % 3 - 1) * 0.4;
  return [`C${i},Placebo,0,${b},5`, `C${i},DrugA,${d},${b + 2 * d / (8 + d) + 0.1 * Math.sin(i)},0.1`,
    `C${i},DrugB,${e},${b + 3 * e / (15 + e) + 0.1 * Math.cos(i)},0.1`].join('\n');
}).join('\n');

// R: optim (Nelder-Mead then BFGS, 16 starts) over log ED50A, log ED50B of
//    deviance(lm(effect ~ 0 + factor(study) + I(A * dose/(ED50A + dose)) + I(B * dose/(ED50B + dose)), weights = 1/se^2))
//    -> deviance 5.6349417246, ED50 6.69648252 and 13.35463120, effect at 10: 1.1741905508 and 1.2589601218
test('Emax: curves that share studies are searched until the joint fit has converged', () => {
  const r = fit(C2, 'emax');
  near(r.q, 5.6349417246, 1e-7, 'Q');
  near(r.DrugA.ed50, 6.69648252, 1e-4, 'ED50 A'); near(r.DrugB.ed50, 13.3546312, 1e-4, 'ED50 B');
  near(r.DrugA.target, 1.1741905508, 1e-6, 'A at 10'); near(r.DrugB.target, 1.2589601218, 1e-6, 'B at 10');
});

// D3 with covariate sin(2i) (row i = 1..36) added to the effect. R (metafor 5.2-1, S/ci3/aicc.R):
// rma(effect, se^2, mods = study dummies + curve columns + cov, method = "FE") at the best ED50s, AICc as fitstats() with the
// searched ED50s counted in p: Emax deviance 18.1602014323, AICc 0.6445290851; log-linear (shift = half the lowest dose of
// each drug) deviance 31.8782600109, AICc 0.3625876638. Auto must compare the candidates with the covariate the user asked
// for, on the likelihood with the given sampling variances (no residual scale), as R does.
test('Auto chooses the model with the covariate in the fit and in the parameter count', () => {
  assert.ok(b12.jointAICc, 'jointAICc');
  const csv = D3.split('\n').map((l, i) => {
    if (!i) return l + ',covariate';
    const x = l.split(','); const c = Math.sin(2 * i); x[3] = String(Number(x[3]) + c); return x.join(',') + ',' + c;
  }).join('\n');
  el('covariateToggle').checked = true;
  try {
    fit(csv, 'auto');
    assert.equal(api.state.useCovariate, true);
    const data = api.state.rawData;
    const options = { useCovariate: true, covariateMean: api.state.covariateMean };
    const score = model => b12.jointAICc(data, b12.fitNetwork(data, model, { useCovariate: true }, 3).fits, false, options);
    const emax = score('emax');
    near(emax.joint.rss, 18.1602014323, 1e-6, 'Emax + covariate Q');
    near(emax.aicc, 0.6445290851, 1e-5, 'Emax + covariate AICc');
    near(score('log_linear').aicc, 0.3625876638, 1e-6, 'log-linear + covariate AICc');
    const picked = b12.jointAICc(data, api.state.fits, false, options).aicc;
    for (const model of ['log_linear', 'emax', 'hill', 'rcs', 'fp']) {
      const other = score(model).aicc;
      if (Number.isFinite(other)) assert.ok(picked <= other + 1e-6, `auto AICc ${picked} > ${model} ${other}`);
    }
  } finally {
    el('covariateToggle').checked = false;
  }
});

// Codex review round 2: 8 studies, SE 10; placebo 0.1i, A at 5: 0.1i + 1 + 0.01 sin(i), A at 20: 0.1i + 1.6 + 0.01 cos(i).
// R (metafor FE, fitstats AICc, S/ci3/aicc.R): log-linear AICc 185.4903488053 (Q 7.18906456912e-05, p 9);
// Emax at its best ED50 5.00770892: AICc 191.5562159170 (Q 4.93640821584e-06, p 10). Q falls by 7e-5 for one more
// parameter, so log-linear wins; a score with n log(Q / n) (an estimated residual scale) picks Emax.
const K8 = 'study,treatment,dose,effect,se\n' + Array.from({ length: 8 }, (_, i) =>
  [`K${i},Placebo,0,${0.1 * i},10`, `K${i},A,5,${0.1 * i + 1 + 0.01 * Math.sin(i)},10`, `K${i},A,20,${0.1 * i + 1.6 + 0.01 * Math.cos(i)},10`].join('\n')).join('\n');
test('Auto scores with the likelihood of the given sampling variances, as metafor FE', () => {
  fit(K8, 'auto');
  assert.equal(api.state.fits.A.model, 'log_linear');
  const data = api.state.rawData;
  const score = model => b12.jointAICc(data, b12.fitNetwork(data, model, {}, 3).fits, false, {});
  near(score('log_linear').aicc, 185.4903488053, 1e-6, 'log-linear AICc');
  const emax = score('emax');
  near(emax.aicc, 191.556215917, 1e-5, 'Emax AICc');
  near(emax.joint.fits.A.ed50, 5.00770892, 1e-3, 'Emax ED50');
});

// Codex review round 2: one arm per study and no free baseline -- each study offset takes its only arm, so no curve is
// identified (R: lm(effect ~ 0 + factor(study) + g) gives g = NA). The page must say so, not report Emax = 0, effect 0, Q 0.
test('a curve the whole-network fit cannot identify is not reported as an estimated zero', () => {
  const csv = 'study,treatment,dose,effect,se\nS1,A,5,0.5,0.1\nS2,A,10,0.8,0.1\nS3,A,20,1.1,0.1\nS4,A,40,1.4,0.1';
  for (const model of ['emax', 'log_linear', 'auto']) {
    const r = fit(csv, model);
    assert.equal(api.state.fits.A, undefined, model);
    assert.equal(r.A, undefined, `${model}: no result row`);
    assert.match(r.warnings, /No curve for A: the data do not identify it/, model);
  }
  // the same doses with a placebo arm in every study are identified
  const ok = fit(csv.split('\n').map((l, i) => (i ? `${l}\n${l.split(',')[0]},Placebo,0,0,0.1` : l)).join('\n'), 'emax');
  assert.ok(ok.A && Number.isFinite(ok.A.target) && ok.A.target !== 0);
});
