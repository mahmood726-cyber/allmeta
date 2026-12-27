// nma-dose-response-app review fixes (2026-12-11): the whole-network fit, its degrees of freedom, the dose unit,
// the Q-profile interval, Rosenberg's fail-safe N and buttons that pooled the dose arms as separate studies.
// Runs the page's own app.js in the app's Node test harness. R values: R 4.6.0, metafor 5.2-1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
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
  .replace(ANCHOR, '  window.__b12 = { I2ConfidenceInterval, FailsafeN, UNVALIDATED_CONTROLS, diagnosticsHeterogeneity, jointSolve: typeof jointSolve === "function" ? jointSolve : null, jointLinearSolve, fitNetwork, curveJacobian: typeof curveJacobian === "function" ? curveJacobian : null, jointAICc: typeof jointAICc === "function" ? jointAICc : null, guardEveryRow: typeof guardEveryRow === "function" ? guardEveryRow : null, EVERY_ROW_CONTROLS: typeof EVERY_ROW_CONTROLS === "object" ? EVERY_ROW_CONTROLS : null };\n' + ANCHOR);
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

// R (metafor 4.8-0): x <- log((dose + 2.5) / 2.5), which is 0 at dose 0 as for placebo; rma(effect, se^2, mods = study
//    dummies + x, method = "FE" / "REML"): effect at dose 10 0.851167927706125 (both), Q 19.2558984166668 on 15 df, REML
//    tau2 0.00283726561111111. Of the eight FP1 powers -0.5 has the lowest Q (9.25366520988945; effect at 10 0.960976870004678)
//    and AICc (-26.30 against -16.30 for log-linear), so auto picks it.
test('log-linear: the default (auto) and random effects give the joint fit, not a half-finished one', () => {
  const ref = fit(DRH, 'log_linear');
  near(ref.DrugA.target, 0.851167927706125, 1e-9);
  const random = fit(DRH, 'log_linear', { random: true });
  near(Math.max(...Object.values(api.state.tau2ByTreatment)), 0.00283726561111111, 1e-9, 'REML tau2');
  near(random.DrugA.target, 0.851167927706125, 1e-8, 'random effects');
  const auto = fit(DRH, 'auto');
  assert.equal(auto.DrugA.model, 'fp');
  near(auto.DrugA.target, 0.960976870004678, 1e-8, 'auto');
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

// R: h <- function(d) ((d + 2.5) / 20)^-0.5; x <- ifelse(drug, h(dose) - h(0), 0); as above: 0.960976870004678
test('fractional polynomial: the same answer whether doses are in mg or mcg', () => {
  const mg = fit(DRH, 'fp');
  near(mg.DrugA.target, 0.960976870004678, 1e-8);
  near(fit(DRH, 'fp', { unit: 1000 }).DrugA.target, mg.DrugA.target, 1e-9);
  for (const model of ['emax', 'hill', 'fp']) {
    near(fit(D3, model, { unit: 1000 }).DrugA.target, fit(D3, model).DrugA.target, 1e-5, model);
  }
});

// R: lm(effect ~ 0 + factor(study) + x) on 24 rows has 24 - 8 - 1 = 15 residual df; pchisq(19.2558984, 15, lower = FALSE) = 0.2023711597
test('diagnostics: the study offsets are taken off the degrees of freedom', () => {
  fit(DRH, 'log_linear');
  const h = b12.diagnosticsHeterogeneity(api.state.lastStats);
  assert.equal(h.df, 15);
  near(h.Qp, 0.2023711597, 1e-6);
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

test('log-linear gives the same effect in every dose unit, and the page no longer says otherwise', () => {
  const target = (unit, free) => { el('baselineToggle').checked = free; const t = fit(DRH, 'log_linear', { unit }).DrugA.target; el('baselineToggle').checked = false; return t; };
  near(target(1, false), target(1000, false), 1e-9);
  near(target(1, true), target(1000, true), 1e-9);
  const html = readFileSync(file('index.html'), 'utf8');
  assert.doesNotMatch(html, /result changes with the dose unit/);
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
// each drug, log((dose + shift) / shift)) deviance 25.3078533379, AICc -6.2078190093. Auto must compare the candidates with the covariate the user asked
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
    near(score('log_linear').aicc, -6.2078190093, 1e-6, 'log-linear + covariate AICc');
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
// R (metafor FE, fitstats AICc): log-linear AICc 185.492410243439 (Q 0.0021333287581, p 9); FP1(-0.5) 185.490293319856;
// Emax at its best ED50 5.00770892: AICc 191.5562159170 (Q 4.93640821584e-06, p 10). Q falls by 2e-3 for one more
// parameter, so a one-parameter curve wins; a score with n log(Q / n) (an estimated residual scale) picks Emax.
const K8 = 'study,treatment,dose,effect,se\n' + Array.from({ length: 8 }, (_, i) =>
  [`K${i},Placebo,0,${0.1 * i},10`, `K${i},A,5,${0.1 * i + 1 + 0.01 * Math.sin(i)},10`, `K${i},A,20,${0.1 * i + 1.6 + 0.01 * Math.cos(i)},10`].join('\n')).join('\n');
test('Auto scores with the likelihood of the given sampling variances, as metafor FE', () => {
  fit(K8, 'auto');
  assert.equal(api.state.fits.A.model, 'fp');
  assert.deepEqual([...api.state.fits.A.powers], [-0.5]);
  const data = api.state.rawData;
  const score = model => b12.jointAICc(data, b12.fitNetwork(data, model, {}, 3).fits, false, {});
  near(score('log_linear').aicc, 185.492410243439, 1e-6, 'log-linear AICc');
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

// ---- Codex review round 3: identification of each curve, ED50 / Hill slope included ----------------------------------
const csvOf = rows => 'study,treatment,dose,effect,se\n' + rows.map(r => r.join(',')).join('\n');
const fitWith = (csv, model, { fb = false, cov = false, random = false } = {}) => {
  el('baselineToggle').checked = fb; el('covariateToggle').checked = cov;
  try { return fit(csv, model, { random }); } finally { el('baselineToggle').checked = false; el('covariateToggle').checked = false; }
};

// R: lm(effect ~ 0 + factor(study) + I(dose/(ED50 + dose))) has deviance 0 (9.5e-30, 3.3e-29, 1.5e-29) at ED50 = 1, 10 and
// 50, with effects at dose 10 of 3.81818182, 0.75 and 0.42777778: the profile over ED50 is flat, only the 5-vs-20 contrast
// is identified.
test('Emax: two doses compared within studies, and nothing else, do not identify the ED50', () => {
  const csv = csvOf([0, 1, 2, 3, 4].flatMap(i => [[`S${i}`, 'A', 5, 1 + 0.1 * i, 0.1], [`S${i}`, 'A', 20, 1.5 + 0.1 * i, 0.1]]));
  for (const model of ['emax', 'hill']) {
    const r = fitWith(csv, model);
    assert.equal(r.A, undefined, `${model}: no curve`);
    // (Hill, with two doses, is already refused for too few different doses)
    assert.match(r.warnings, model === 'hill' ? /No curve for A/ : /No curve for A: the data do not identify it/, model);
  }
  assert.ok(fitWith(csv, 'log_linear').A, 'log-linear has one parameter, which the contrast identifies');
  assert.equal(fitWith(csv, 'auto').A.model, 'log_linear', 'auto chooses among the identified curves only');
});

// R: optimize over log ED50 of lm(effect ~ 0 + factor(study) + g) on S1, S2: ED50 5.00000000, Emax 2.00000000, deviance 4.8e-19,
// effect at 10 1.33333333. A's one-arm studies S3, S4 carry no information on B.
test('a curve that is not identified does not take an identified one with it', () => {
  const rows = [['S1', 'Placebo', 0, 0, 0.1], ['S1', 'B', 5, 1, 0.1], ['S2', 'Placebo', 0, 0.1, 0.1], ['S2', 'B', 20, 1.7, 0.1]];
  const alone = fitWith(csvOf(rows), 'emax');
  const both = fitWith(csvOf(rows.concat([['S3', 'A', 5, 0.5, 0.1], ['S4', 'A', 20, 1, 0.1]])), 'emax');
  for (const r of [alone, both]) {
    near(r.B.ed50, 5, 1e-4, 'ED50'); near(r.B.emax, 2, 1e-5, 'Emax'); near(r.B.target, 1.3333333333, 1e-6, 'effect at 10');
  }
  assert.equal(both.A, undefined);
  assert.match(both.warnings, /No curve for A: the data do not identify it/);
  assert.doesNotMatch(both.warnings, /No curve for[^.]*\bB\b/);
});

// Hill: three doses but only two within-study contrasts (5 v 10, 10 v 20) for three parameters. R (S/ci3/r4.R, ED50 and Emax
// profiled at a fixed Hill slope): Hill 0.5 -> deviance 2.9e-21, effect at 40 2.012411; Hill 1 -> 1.2e-20, 1.550769;
// Hill 2 -> 1.8e-16, 1.099836: every slope fits exactly and they disagree.
test('Hill: three distinct doses with two within-study contrasts do not identify the curve', () => {
  const rows = [0, 1, 2].flatMap(i => [[`S${i}a`, 'A', 5, 0.5 + i * 0.1, 0.1], [`S${i}a`, 'A', 10, 0.8 + i * 0.1, 0.1],
    [`S${i}b`, 'A', 10, 0.7 + i * 0.1, 0.1], [`S${i}b`, 'A', 20, 1.1 + i * 0.1, 0.1]]);
  const r = fitWith(csvOf(rows), 'hill');
  assert.equal(r.A, undefined);
  assert.match(r.warnings, /No curve for A: the data do not identify it/);
  assert.ok(fitWith(csvOf(rows), 'emax').A, 'Emax (2 parameters) is identified by the 2 contrasts');
});

// Placebo arms (dose 0 only) are the reference of every spline / FP fit: dropping them because a spline needs 3 doses leaves
// the drugs compared only with each other.
test('spline and FP fits keep the placebo arms in the network', () => {
  const rows = [['S1', 'Placebo', 0, 0, 0.1], ['S1', 'A', 5, 0.3, 0.1], ['S2', 'Placebo', 0, 0.1, 0.1], ['S2', 'A', 10, 0.6, 0.1],
    ['S3', 'Placebo', 0, -0.1, 0.1], ['S3', 'A', 20, 0.8, 0.1], ['S4', 'Placebo', 0, 0, 0.1], ['S4', 'A', 40, 1.05, 0.1],
    ['S5', 'Placebo', 0, 0.05, 0.1], ['S5', 'A', 30, 1.0, 0.1]];
  for (const model of ['rcs', 'fp']) {
    const r = fitWith(csvOf(rows), model);
    assert.ok(r.A, `${model}: A`);
    assert.doesNotMatch(r.warnings, /No curve for Placebo/, model);
    assert.equal(api.state.residualDf, 10 - 5 - (api.state.fits.A.betas.length), `${model}: df counts the placebo rows`);
  }
});

// Property: in random networks (seeded), every curve shown is identified -- its parameter columns (the Jacobian: Emax,
// log ED50, log Hill; or the linear dose columns) are independent of the study offsets, the covariate and the other curves
// shown -- and for Emax / Hill moving the ED50 by a factor of 2 with everything else refitted raises Q.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const logistic = (d, ed, h) => (d > 0 ? 1 / (1 + Math.pow(ed / d, h)) : 0);
function jacobian(f, d, fb) {
  if (f.model === 'emax' || f.model === 'hill') {
    const h = f.model === 'hill' ? f.hill : 1; const g = logistic(d, f.ed50, h); const s = g * (1 - g);
    return [g, -f.emax * h * s].concat(f.model === 'hill' ? [d > 0 ? f.emax * h * s * Math.log(d / f.ed50) : 0] : []);
  }
  if (f.model === 'log_linear') return [Math.log1p(d / f.shift)];
  return b12.curveJacobian(f, d, fb); // spline / FP: their dose columns (the design is the definition of the model)
}
function independent(rows, blocks, test) { // weighted, within-study centred Gram-Schmidt; true if every column of test adds rank
  const studies = [...new Set(rows.map(r => r.study))];
  const centre = col => { const m = {}, w = {}; rows.forEach((r, i) => { m[r.study] = (m[r.study] || 0) + r.w * col[i]; w[r.study] = (w[r.study] || 0) + r.w; });
    return col.map((x, i) => Math.sqrt(rows[i].w) * (x - m[rows[i].study] / w[rows[i].study])); };
  const Q = []; const add = (col, raw) => { const v = centre(col); for (let pass = 0; pass < 2; pass++) Q.forEach(q => { const d = q.reduce((a, x, i) => a + x * v[i], 0); q.forEach((x, i) => { v[i] -= d * x; }); });
    const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)); const n0 = Math.sqrt(raw.reduce((a, x, i) => a + rows[i].w * x * x, 0));
    if (!(n > 1e-6 * n0)) return false; Q.push(v.map(x => x / n)); return true; };
  void studies; blocks.forEach(c => add(c, c));
  return test.every(c => add(c, c));
}
test('property: every curve shown in a random network is identified, and its ED50 is not flat', () => {
  const R = rng(918);
  let shown = 0, dropped = 0;
  for (let trial = 0; trial < 70; trial += 1) {
    const model = ['emax', 'hill', 'log_linear', 'emax', 'hill', 'fp', 'rcs'][trial % 7];
    const fb = trial % 5 === 3; const cov = trial % 4 === 1; const random = trial % 6 === 4;
    const rows = []; const nStudies = 3 + Math.floor(R() * 5);
    for (let s = 0; s < nStudies; s += 1) {
      const arms = [];
      if (R() < 0.6) arms.push(['Placebo', 0]);
      ['A', 'B'].forEach(t => { if (R() < 0.55) arms.push([t, [1, 3, 10, 30][Math.floor(R() * 4)]]); if (R() < 0.25) arms.push([t, [2, 20][Math.floor(R() * 2)]]); });
      if (trial % 3 === 2) { arms.length = 0; arms.push(['A', 5], ['A', 20]); if (s === 0) arms.push(['Placebo', 0], ['B', 10]); } // contrast-poor designs
      if (arms.length < 1) arms.push(['A', 10]);
      const off = R() - 0.5; const c = R() * 2 - 1;
      arms.forEach(([t, d]) => {
        const truth = t === 'A' ? 1.5 * logistic(d, 6, 1.3) : t === 'B' ? 2 * logistic(d, 12, 1) : 0;
        rows.push([`R${s}`, t, d, (off + truth + 0.3 * c + 0.05 * (R() - 0.5)).toFixed(6), 0.1].concat(cov ? [c.toFixed(6)] : []));
      });
    }
    const csv = 'study,treatment,dose,effect,se' + (cov ? ',covariate' : '') + '\n' + rows.map(r => r.join(',')).join('\n');
    fitWith(csv, model, { fb, cov, random });
    const fits = api.state.fits; const data = api.state.rawData.filter(r => fits[r.treatment]);
    // with random effects the weights are 1 / (v + tau2); positive weights do not change which columns are independent
    const used = data.map(r => ({ ...r, w: 1 / r.se ** 2 }));
    const covCol = cov && Number.isFinite(api.state.covariateBeta) ? [used.map(r => r.covariate)] : [];
    const curved = Object.keys(fits).filter(t => used.some(r => r.treatment === t && r.dose > 0));
    const block = t => { const j = used.map(r => (r.treatment === t ? jacobian(fits[t], r.dose, fb) : null));
      const width = jacobian(fits[t], 1, fb).length; return Array.from({ length: width }, (_, k) => j.map(x => (x ? x[k] : 0))); };
    curved.forEach(t => {
      shown += 1;
      const others = curved.filter(u => u !== t).flatMap(block);
      const levels = fb ? Object.keys(fits).map(u => used.map(r => (r.treatment === u ? 1 : 0))) : [];
      assert.ok(independent(used, covCol.concat(levels, others), block(t)), `trial ${trial} ${model}${fb ? ' fb' : ''}${cov ? ' cov' : ''}${random ? ' RE' : ''}: ${t} shown but not identified\n${csv}`);
      if ((model === 'emax' || model === 'hill') && !random) {
        const q = f => { const j = b12.jointLinearSolve(api.state.rawData, f, fb, { useCovariate: !!covCol.length, covariateMean: api.state.covariateMean });
          return api.state.rawData.filter(r => j.fits[r.treatment]).reduce((a, r) => a + (r.effect - j.offsets.get(r.study)
            - (Number.isFinite(j.covariateBeta) && covCol.length ? j.covariateBeta * (r.covariate - api.state.covariateMean) : 0)
            - api.predictModel(j.fits[r.treatment], r.dose)) ** 2 / r.se ** 2, 0); };
        const q0 = q(fits);
        // at the upper search limit the page says the doses do not pin the curve down; only the inward move is checked
        const top = Math.max(...used.filter(r => r.treatment === t).map(r => r.dose));
        const low = Math.min(...used.filter(r => r.treatment === t && r.dose > 0).map(r => r.dose));
        const atTop = fits[t].ed50 >= 4.999 * top, atLow = fits[t].ed50 <= 0.010001 * low;
        if (atTop || atLow) assert.match(api.state.validation.warnings.join(' '), new RegExp(`search limit`), `${t} at a limit, said`);
        for (const k of [0.5, 2].filter(k => !(atTop && k > 1) && !(atLow && k < 1))) {
          const q1 = q({ ...fits, [t]: { ...fits[t], ed50: fits[t].ed50 * k } });
          assert.ok(q1 > q0 + 1e-8 * (1 + q0), `trial ${trial} ${model}: ${t} ED50 x${k} leaves Q at ${q1} (${q0})\n${csv}`);
        }
      }
    });
    dropped += api.state.treatments.filter(t => t !== 'Placebo' && !fits[t]).length;
  }
  assert.ok(shown > 20 && dropped > 3, `the generator must exercise both outcomes: shown ${shown}, dropped ${dropped}`);
});

// ---- Codex review round 4: heterogeneity of the whole-network model ---------------------------------------------------
// tau2 is one variance for every arm, estimated from the joint model (study offsets, curve and covariate profiled out), as
// metafor rma(effect, se^2, mods = <the same design>, intercept = FALSE, method = ...) -- equivalently rma.mv with
// random = ~ 1 | arm. Q, df, p and I2 are always those of the fixed-effect joint fit.
const het = (csv, model, { random = false, method = 'reml', fb = false } = {}) => {
  el('tau2Method').value = method; el('baselineToggle').checked = fb;
  try { fit(csv, model, { random }); } finally { el('baselineToggle').checked = false; el('tau2Method').value = 'reml'; }
  const h = b12.diagnosticsHeterogeneity(api.state.lastStats);
  return { tau2: api.state.globalTau2, perArm: { ...api.state.tau2ByTreatment }, Q: h.Q, df: h.df, p: h.Qp, I2: h.I2 };
};
// R (S/ci3/re.R): REML, DL and PM tau2 0.016666666667 (= 0.16 / 3 - 0.02, shared by the two arms of each contrast, so
// 1/60 each); QE 8, df 3, QEp 0.0460117057.
const R4 = 'study,treatment,dose,effect,se\n' + [-0.2, 0.2, -0.2, 0.2].map((e, i) => `S${i + 1},Placebo,0,0,0.1\nS${i + 1},A,10,${e},0.1`).join('\n');
test('random effects: tau2 is the joint estimate of the whole-network model (metafor), the same for every arm', () => {
  for (const method of ['reml', 'dl', 'pm']) {
    for (const random of [false, true]) {
      const r = het(R4, 'log_linear', { random, method });
      near(r.tau2, 1 / 60, 1e-9, `${method} RE=${random} tau2`);
      assert.ok(Object.values(r.perArm).every(t => Math.abs(t - r.tau2) < 1e-15), `${method}: one tau2 for every arm ${JSON.stringify(r.perArm)}`);
      near(r.Q, 8, 1e-9, 'Q'); assert.equal(r.df, 3); near(r.p, 0.0460117057, 1e-9, 'p'); near(r.I2, 0.625, 1e-9, 'I2');
    }
  }
});

// R (re.R), D3, log-linear (log((dose + shift) / shift), shift = half the drug's lowest dose); fixed baseline:
// REML 0.00306846563, DL 0.00254147346, PM 0.00243237723, SJ 0.0163089962, QE 25.7690052108 on 22 df; free baseline: REML / DL / PM 0, SJ 0.010196530498,
// QE 14.6306609540 on 20 df.
test('random effects: tau2 and Q match metafor on a network with heterogeneity, for every estimator', () => {
  const ref = { false: { reml: 0.00306846563062, dl: 0.00254147346261, pm: 0.00243237723011, sj: 0.0163089962415, Q: 25.7690052108, df: 22 },
    true: { reml: 0, dl: 0, pm: 0, sj: 0.010196530498, Q: 14.630660954, df: 20 } };
  for (const fb of [false, true]) {
    for (const method of ['reml', 'dl', 'pm', 'sj']) {
      for (const random of [false, true]) {
        const r = het(D3, 'log_linear', { random, method, fb });
        near(r.tau2, ref[fb][method], 1e-6 * Math.max(ref[fb][method], 1e-3), `fb=${fb} ${method} RE=${random} tau2`);
        near(r.Q, ref[fb].Q, 1e-7, `fb=${fb} ${method} RE=${random} Q`); assert.equal(r.df, ref[fb].df);
      }
    }
  }
});

// Property: tau2 does not depend on the order of the studies or on the dose unit, and Q / df / p /
// I2 are the fixed-effect values whatever the random-effects setting.
test('property: tau2 is invariant to study order and dose unit; Q is the fixed-effect Q under every setting', () => {
  const R = rng(4918);
  for (let trial = 0; trial < 12; trial += 1) {
    const model = ['log_linear', 'emax', 'fp'][trial % 3]; const fb = model === 'log_linear' && trial % 2 === 0;
    const method = ['reml', 'dl', 'pm', 'sj'][trial % 4];
    const rows = []; const nStudies = 5 + Math.floor(R() * 4);
    for (let s = 0; s < nStudies; s += 1) {
      const off = R() - 0.5; const u = () => 0.25 * (R() - 0.5);
      rows.push([`T${s}`, 'Placebo', 0, (off + u()).toFixed(5), 0.1]);
      const doses = [[2, 10], [5, 20], [10, 40], [2, 40]][s % 4];
      doses.forEach(d => rows.push([`T${s}`, 'A', d, (off + 1.4 * d / (8 + d) + u()).toFixed(5), (0.08 + 0.05 * R()).toFixed(4)]));
      if (R() < 0.5) rows.push([`T${s}`, 'B', 10 * (1 + (s % 3)), (off + 0.6 + u()).toFixed(5), 0.12]);
    }
    const csvOfRows = rs => 'study,treatment,dose,effect,se\n' + rs.map(r => r.join(',')).join('\n');
    const base = het(csvOfRows(rows), model, { random: true, method, fb });
    const fe = het(csvOfRows(rows), model, { random: false, method, fb });
    const what = `trial ${trial} ${model} ${method}`;
    assert.ok(Number.isFinite(base.tau2), `${what}: tau2 ${base.tau2}`);
    for (const k of ['Q', 'df', 'p', 'I2']) near(base[k], fe[k], 1e-9 * Math.max(1, Math.abs(fe[k])), `${what} RE ${k} = FE ${k}`);
    // study order reversed, rows of each study kept together
    const byStudy = [...new Set(rows.map(r => r[0]))].reverse().flatMap(s => rows.filter(r => r[0] === s));
    near(het(csvOfRows(byStudy), model, { random: true, method, fb }).tau2, base.tau2, 1e-8 * Math.max(base.tau2, 1e-6), `${what}: study order`);
    const scaled = rows.map(r => [r[0], r[1], r[2] * 1000, r[3], r[4]]);
    near(het(csvOfRows(scaled), model, { random: true, method, fb }).tau2, base.tau2, 1e-6 * Math.max(base.tau2, 1e-6), `${what}: dose unit`);
  }
});

// The page's own example (SAMPLE_CSV in app.js), log-linear. R (re.R): fixed baseline REML / DL / PM 0, SJ 0.00109984527,
// QE 0.427705267051 on 6 df; free baseline REML / DL / PM 0, SJ 0.000167241945, QE 0.0347085498 on 3 df.
// rma.mv(..., random = ~ 1 | arm, method = "REML") gives the same 0 (sigma2 5e-12).
test('random effects: the default example matches metafor', () => {
  const sample = readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n').match(/const SAMPLE_CSV = `([^`]+)`/)[1].trim();
  const ref = { false: { reml: 0, dl: 0, pm: 0, sj: 0.00109984526792, Q: 0.427705267051, df: 6 }, true: { reml: 0, dl: 0, pm: 0, sj: 0.000167241945, Q: 0.0347085498, df: 3 } };
  for (const fb of [false, true]) {
    for (const method of ['reml', 'dl', 'pm', 'sj']) {
      const r = het(sample, 'log_linear', { random: true, method, fb });
      near(r.tau2, ref[fb][method], 1e-6 * Math.max(ref[fb][method], 1e-3), `fb=${fb} ${method}`);
      near(r.Q, ref[fb].Q, 1e-8, `fb=${fb} Q`); assert.equal(r.df, ref[fb].df);
    }
  }
});

// ---- Codex review round 5: an ED50 / Hill slope at its search limit ---------------------------------------------------
// At a limit the fitted curve is not stationary in that direction, so its Jacobian column must not enter the
// heterogeneity design (it took up the residual: tau2 0 with Q 238 on 6 df). The parameter is held at the limit: no
// column, no residual df, and the page says so.
const B5 = [[1, 0.05], [2, 0.2], [5, 1.25], [10, 5], [1, 0.15], [2, 0.3], [5, 1.35], [10, 5.1]];
const csvB5 = 'study,treatment,dose,effect,se\n' + B5.map(([d, e], i) => `S${i},Placebo,0,0,0.1\nS${i},A,${d},${e},0.1`).join('\n');
const limitWarning = () => api.state.validation.warnings.find(w => /search limit/.test(w) && /held at that limit/.test(w));
// R (S/ci3/r5.R): ED50 fixed at the limit 5 x 10 = 50, rma(effect, se^2, mods = study dummies + d / (50 + d),
// intercept = FALSE): PM / DL / REML 0.330014936438, SJ 0.338763947308, QE 238.0104555069 on 7 df.
test('an ED50 at its search limit is held there: tau2, Q and df match metafor with ED50 fixed', () => {
  const ref = { pm: 0.330014936438, dl: 0.330014936438, reml: 0.330014936438, sj: 0.338763947308 };
  for (const method of Object.keys(ref)) {
    for (const random of [false, true]) {
      const r = het(csvB5, 'emax', { random, method });
      const what = `${method} RE=${random}`;
      near(api.state.fits.A.ed50, 50, 1e-6, `${what} ED50`);
      near(r.tau2, ref[method], 1e-6 * ref[method], `${what} tau2`);
      near(r.Q, 238.0104555069, 1e-7, `${what} Q`); assert.equal(r.df, 7, `${what} df`);
      assert.ok(limitWarning(), `${what}: the page says the ED50 is held at its limit`);
      assert.equal(api.state.lastStats.find(x => x.treatment === 'A').tau2Estimator, method, `${what}: estimator named`);
    }
  }
});

// An interior Emax keeps its ED50 column. R (r5b.R): ED50 3.9999943579 (FE optimum), rma with mods = study dummies +
// g + (-Emax g (1 - g)) at that fit: PM / DL / REML 0.031666666667, SJ 0.040376731153, QE 25 on 6 df. D3 and the default
// example (Emax) give the same numbers as before this change (d70fec88): tau2 0, Q 18.427112162033552 / 20 df and
// 0.07496839617323112 / 3 df.
const I5 = [1, 2, 5, 10, 1, 2, 5, 10].map((d, i) => [d, +(2 * d / (4 + d) + [0.25, -0.25, 0.25, -0.25, -0.25, 0.25, -0.25, 0.25][i]).toFixed(6)]);
const csvI5 = 'study,treatment,dose,effect,se\n' + I5.map(([d, e], i) => `S${i},Placebo,0,0,0.1\nS${i},A,${d},${e},0.1`).join('\n');
test('an interior ED50 is unchanged: metafor on the linearised model, and D3 / the default example as before', () => {
  const ref = { pm: 0.031666666667, dl: 0.031666666667, reml: 0.031666666667, sj: 0.040376731153 };
  for (const method of Object.keys(ref)) {
    const r = het(csvI5, 'emax', { random: false, method });
    near(api.state.fits.A.ed50, 3.9999943579, 1e-5, `${method} ED50`);
    near(r.tau2, ref[method], 1e-6 * ref[method], `${method} tau2`); near(r.Q, 25, 1e-7, 'Q'); assert.equal(r.df, 6);
    assert.ok(!limitWarning(), 'no limit warning');
  }
  const sample = readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n').match(/const SAMPLE_CSV = `([^`]+)`/)[1].trim();
  for (const [csv, Q, df] of [[D3, 18.427112162033552, 20], [sample, 0.07496839617323112, 3]]) {
    for (const method of ['reml', 'pm', 'dl']) {
      const r = het(csv, 'emax', { random: true, method });
      assert.equal(r.tau2, 0, `${method} tau2`); near(r.Q, Q, 1e-9, `${method} Q`); assert.equal(r.df, df);
    }
  }
});

// Property: seeded networks whose Emax / Hill curve ends at a search limit (ED50 at either end, or the Hill slope).
// tau2 must be the estimate for the curve with that parameter fixed (reference design built here from the doses and the
// fitted values, never from the page's own design): DL in closed form always, and PM / REML / DL by metafor when
// RSCRIPT is set. The page must warn.
const solveSym = (A, b) => {        // Gaussian elimination with partial pivoting
  const n = b.length; const M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
};
const dlReference = (y, v, X) => {   // DerSimonian-Laird for a meta-regression (as metafor rma(method = "DL"))
  const k = y.length; const p = X[0].length; const w = v.map(x => 1 / x);
  const XtWX = [...Array(p)].map((_, a) => [...Array(p)].map((__, c) => X.reduce((s, x, i) => s + w[i] * x[a] * x[c], 0)));
  const beta = solveSym(XtWX, [...Array(p)].map((_, a) => X.reduce((s, x, i) => s + w[i] * x[a] * y[i], 0)));
  const Q = y.reduce((s, yi, i) => s + w[i] * (yi - X[i].reduce((t, x, a) => t + x * beta[a], 0)) ** 2, 0);
  let trP = w.reduce((a, b) => a + b, 0);
  for (let a = 0; a < p; a++) { const col = solveSym(XtWX, [...Array(p)].map((_, c) => X.reduce((s, x, i) => s + w[i] * w[i] * x[c] * x[a], 0))); trP -= col[a]; }
  return Math.max(0, (Q - (k - p)) / trP);
};
test('property: a curve held at a search limit gets the tau2 of the curve with that parameter fixed', () => {
  const R = rng(5918); const cases = [];
  for (let trial = 0; trial < 12; trial += 1) {
    const kind = ['upper', 'lower', 'hill'][trial % 3]; const model = kind === 'hill' ? 'hill' : 'emax';
    // upper: convex in dose, random noise (ED50 runs to 5 x the top dose); lower: falling with dose (ED50 to 1% of the
    // lowest); hill: exponential in dose (a Hill curve with its ED50 at 5 x the top dose and an interior slope, so the
    // slope column stays and only the ED50 column goes). For lower and hill the heterogeneity is +-amp at each dose (pairs of
    // studies with equal SEs), which leaves the fitted curve where it is. A Hill slope at 0.1 / 100 or a Hill ED50 at the
    // low end flattens the curve so that the other columns vanish too, and the page then drops it as not identified.
    const sym = kind !== 'upper'; const doses = kind === 'hill' ? [1, 2, 3, 5, 8, 10] : [1, 2, 5, 10];
    const nStudies = sym ? 2 * doses.length : 6 + Math.floor(R() * 4); const amp = 0.1 + 0.3 * R();
    const lines = [];
    for (let s = 0; s < nStudies; s += 1) {
      const d = doses[s % doses.length]; const se = sym ? 0.1 : +(0.08 + 0.07 * R()).toFixed(4);
      const u = sym ? (s < doses.length ? amp : -amp) : 0.8 * (R() - 0.5);
      const e = kind === 'upper' ? 0.05 * d * d + u : kind === 'lower' ? 1.2 - 0.06 * d + u : 0.02 * Math.exp(0.5 * d) + u;
      lines.push(`T${s},Placebo,0,0,${se}`, `T${s},A,${d},${e.toFixed(5)},${se}`);
    }
    const csv = 'study,treatment,dose,effect,se\n' + lines.join('\n');
    const r = het(csv, model, { random: false, method: 'dl' });
    const what = `trial ${trial} ${kind}`; const f = api.state.fits.A;
    assert.ok(f, `${what}: A fitted (${api.state.validation.warnings.join(' | ')})`);
    const rows = api.state.rawData; const pos = rows.filter(x => x.treatment === 'A').map(x => x.dose);
    const lim = (x, b) => Math.abs(Math.log(x / b)) <= 1e-4;
    const ed50At = lim(f.ed50, 5 * Math.max(...pos)) || lim(f.ed50, 0.01 * Math.min(...pos));
    const hillAt = model === 'hill' && (lim(f.hill, 100) || lim(f.hill, 0.1));
    assert.ok(ed50At || hillAt, `${what}: the generator must put a parameter at a limit (ED50 ${f.ed50}, Hill ${f.hill})`);
    assert.ok(limitWarning(), `${what}: limit warning`);
    const studies = [...new Set(rows.map(x => x.study))]; const h = model === 'hill' ? f.hill : 1;
    const X = rows.map(x => {
      const g = x.dose > 0 ? 1 / (1 + Math.pow(f.ed50 / x.dose, h)) : 0;
      const c = [g]; if (!ed50At) c.push(-f.emax * h * g * (1 - g)); if (model === 'hill' && !hillAt) c.push(x.dose > 0 ? f.emax * h * g * (1 - g) * Math.log(x.dose / f.ed50) : 0);
      return studies.map(s => (x.study === s ? 1 : 0)).concat(x.treatment === 'A' ? c : c.map(() => 0));
    });
    const y = rows.map(x => x.effect); const v = rows.map(x => x.se ** 2);
    const want = dlReference(y, v, X);
    near(r.tau2, want, 1e-9 * Math.max(want, 1e-6), `${what}: DL tau2 with the parameter fixed`);
    assert.equal(r.df, y.length - X[0].length, `${what}: df`);
    for (const method of ['pm', 'reml']) cases.push({ what: `${what} ${method}`, method, y, v, X, page: het(csv, model, { random: false, method }).tau2 });
    cases.push({ what: `${what} dl`, method: 'dl', y, v, X, page: r.tau2 });
  }
  const RSCRIPT = process.env.RSCRIPT;
  if (!RSCRIPT) return;              // metafor half is opt-in, as in the b4 R checks
  const dir = mkdtempSync(join(tmpdir(), 'b12r5-'));
  try {
    // each column scaled to max |x| = 1 (tau2 does not depend on the scale of a column; metafor's rank check does:
    // a Hill curve with its ED50 at the limit has g near 1e-7 at the lowest dose and Emax in the thousands)
    const scaled = X => { const m = X[0].map((_, j) => Math.max(...X.map(r => Math.abs(r[j])))); return X.map(r => r.map((x, j) => x / m[j])); };
    cases.forEach((c, i) => { const X = scaled(c.X); writeFileSync(join(dir, `c${i}.csv`), ['y,v,' + X[0].map((_, j) => 'x' + j).join(',')].concat(c.y.map((yi, r) => [yi, c.v[r], ...X[r]].join(','))).join('\n')); });
    const script = `suppressMessages(library(metafor)); for (i in 0:${cases.length - 1}) { d <- read.csv(file.path(${JSON.stringify(dir.replace(/\\/g, '/'))}, paste0("c", i, ".csv")));
      m <- c(${cases.map(c => JSON.stringify(c.method.toUpperCase())).join(',')})[i + 1];
      f <- tryCatch(rma(d$y, d$v, mods = as.matrix(d[, -(1:2)]), intercept = FALSE, method = m, control = list(tol = 1e-15, threshold = 1e-14, maxiter = 10000)), error = function(e) { message(i, ": ", conditionMessage(e)); NULL });
      cat(sprintf("%d %.15g\\n", i, if (is.null(f)) NA else f$tau2)) }`;
    writeFileSync(join(dir, 'r.R'), script);
    const out = spawnSync(RSCRIPT, ['--vanilla', join(dir, 'r.R')], { encoding: 'utf8', timeout: 300000 });
    assert.equal(out.status, 0, out.stderr);
    const got = Object.fromEntries(out.stdout.trim().split('\n').map(l => l.trim().split(' ').map(Number)));
    assert.equal(Object.keys(got).length, cases.length, 'R returned every case');
    cases.forEach((c, i) => near(c.page, got[i], 1e-6 * Math.max(got[i], 1e-6), `${c.what}: metafor (${out.stderr.replace(/Warning message:\s*package 'metafor'[^\n]*\n/, '').trim()})`));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
