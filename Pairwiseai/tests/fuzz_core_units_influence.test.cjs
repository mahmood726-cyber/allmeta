'use strict';
// Random-data check of the pooling engine against R (336 data sets, metafor 4.8-0 in webR, 1 Jan 2027). Two faults:
//  1. PM, PMM, ML, BMM, GENQM and the profile-likelihood tau2 depended on the UNIT of the outcome (absolute stopping
//     rules of 1e-8, a fixed search bracket, a start of 0.01). The same studies entered in other units, or simply very
//     precise studies, gave a different answer.
//  2. The influence panel held tau2 fixed and used its own residual formula; metafor's influence() refits the model.
// R values below: rma(y, v, method = ., control = list(threshold = 1e-14, tol = 1e-14, maxiter = 10000)) and
// influence(rma(y, v, method = "REML")) on dat.bcg (log risk ratios).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { grab } = require('./r4_extract.cjs');
globalThis.__pwHetCI = require(path.join(__dirname, '..', '..', 'shared', 'heterogeneity-ci.js'));
globalThis.__pwMaCore = require(path.join(__dirname, '..', '..', 'shared', 'ma-core.js'));
const PRE = 'const AlmHetCI=globalThis.__pwHetCI, AlmMaCore=globalThis.__pwMaCore, window={AlmMaCore:globalThis.__pwMaCore}, AlmTail=new Proxy({},{get:()=>()=>0.5});' +
  'const CONFIG={REML_DAMPING:.7}; const AppState={settings:{tau2Method:"REML"}}; function estimateTau2(e,t){return estimateTau2_REML(e,t)} function summarizeInfluence(){return {}}';
const WANT = ['sum', 'mean', 'qchisq', 'pchisq', 'gammainc', 'gamma', 'lgamma', 'tau2GeneralisedQRoot', 'tau2MaximumLikelihood', 'estimateTau2_DL', 'estimateTau2_PM', 'estimateTau2_PMM',
  'estimateTau2_ML', 'estimateTau2_BMM', 'estimateTau2_GENQ', 'estimateTau2_GENQM', 'estimateTau2_ProfileLikelihood', 'estimateTau2_REML', 'estimateTau2_REML_local',
  'pairwiseDLCoefficient', 'resolveGenQWeights', 'jacobiEigenvaluesSymmetric', 'generalizedQUpperTail', 'medianAbsoluteDeviation', 'createChiSquareSamples',
  'computeInterceptProjectionStats', 'createLCG', 'buildSPSSMatrix', 'calculatePooledEstimate', 'calculateInfluenceDiagnostics'];
const src = WANT.map((n) => { try { return grab(n); } catch (e) { return ''; } }).join('\n');   // helpers added by the repair are absent before it
const m = new Function(PRE + '\n' + src + '\nreturn {estimateTau2_PM,estimateTau2_PMM,estimateTau2_ML,estimateTau2_BMM,estimateTau2_GENQM,estimateTau2_ProfileLikelihood,estimateTau2_REML,calculateInfluenceDiagnostics};')();

const y = [-0.889311333920205449, -1.585388657201430629, -1.348073148299693269, -1.441551190021305384, -0.217547322211295580, -0.786115585818863982, -1.620898223598391752, 0.011952333523840508, -0.469417648738149396, -1.371344803472784424, -0.339358828338390595, 0.445913400571378737, -0.017313948216879815];
const v = [0.3255847650039613295, 0.1945811213981438470, 0.4153679653679653860, 0.0200100319022475728, 0.0512101721696308632, 0.0069056184559087574, 0.2230172475723151693, 0.0039615792978177295, 0.0564342104632489655, 0.0730247936130289099, 0.0124122139715597199, 0.5325058452001527609, 0.0714046596839862935];
const R = { PM: 0.318068452205024, ML: 0.280028137268644, PMM: 0.343387906895807, BMM: 0.280028137268644, GENQM: 0.382809496481085 };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

for (const name of Object.keys(R)) {
  test(name + ' tau2 equals R at the original scale and follows the unit of the outcome exactly (y*c gives tau2*c^2)', () => {
    const f = m['estimateTau2_' + name];
    assert.ok(rel(f(y, v).tau2, R[name]) < 1e-8, name + ' ' + f(y, v).tau2 + ' vs R ' + R[name]);
    for (const c of [1e-4, 1e-2, 1e3]) {
      const r = f(y.map((x) => x * c), v.map((x) => x * c * c));
      assert.ok(r.converged !== false, name + ' reported not converged at scale ' + c);
      assert.ok(rel(r.tau2, R[name] * c * c) < 1e-8, name + ' at scale ' + c + ': ' + r.tau2 + ' vs ' + R[name] * c * c);
    }
  });
}
test('R itself, same data entered in hundredths: PM 3.18068452203508e-05, ML 2.80028137269565e-05, PMM 3.43387906895671e-05', () => {
  const ys = y.map((x) => x * 0.01), vs = v.map((x) => x * 1e-4);
  assert.ok(rel(m.estimateTau2_PM(ys, vs).tau2, 3.18068452203508e-05) < 1e-8);
  assert.ok(rel(m.estimateTau2_ML(ys, vs).tau2, 2.80028137269565e-05) < 1e-8);
  assert.ok(rel(m.estimateTau2_PMM(ys, vs).tau2, 3.43387906895671e-05) < 1e-8);
});
test('profile-likelihood tau2 (the REML maximum, R 0.313243258136481) does not depend on the unit', () => {
  assert.ok(rel(m.estimateTau2_ProfileLikelihood(y, v).tau2, 0.313243258136481) < 1e-5);
  for (const c of [1e-4, 1e-2, 1e3]) {
    const r = m.estimateTau2_ProfileLikelihood(y.map((x) => x * c), v.map((x) => x * c * c));
    assert.ok(rel(r.tau2, 0.313243258136481 * c * c) < 1e-5, 'scale ' + c + ': ' + r.tau2);
  }
});
test('influence panel equals metafor influence() for a REML model (tau2 re-estimated without each study)', () => {
  const Rinf = {
    stud_resid: [-0.218142485736, -1.29179018551, -0.754719765748, -1.45120066425, 0.847710577597, -0.117999490556, -1.30372705936, 1.45008052457, 0.4076131684, -1.12773877628, 0.669079176797, 1.28984096809, 1.18790289288],
    dffits: [-0.0407075475013, -0.343587709851, -0.160361504016, -0.52005098847, 0.270745218217, -0.0190063483273, -0.336157503751, 0.477460007374, 0.141548473009, -0.348694699477, 0.231504512883, 0.252619894829, 0.354860899253],
    cooks_d: [0.00171654134162, 0.113249701414, 0.0259803310403, 0.229481639116, 0.0762314446186, 0.000413496268598, 0.108741619531, 0.199177591739, 0.0219984308192, 0.117017835239, 0.0580781559532, 0.0634334162557, 0.122812903951],
    cov_ratio: [1.11644898615, 1.01019229175, 1.06699581106, 0.965126485136, 1.13802335406, 1.24071642704, 1.00771140826, 1.0010701389, 1.19676223795, 1.0505273251, 1.18597909185, 1.02585693499, 1.06504067848],
    dfbetas: [-0.0402658891702, -0.345862309951, -0.159655276646, -0.51381338732, 0.271084262192, -0.0192286805312, -0.338703872106, 0.471373883729, 0.141892189166, -0.348659750571, 0.233001917026, 0.253522002519, 0.354815829343],
    tau2_loo: [0.336156701804, 0.292583083996, 0.320737929649, 0.262758148091, 0.327803260442, 0.359554070377, 0.293025869767, 0.273182929387, 0.349452009805, 0.298724504633, 0.340488287793, 0.308162214795, 0.303733366367],
  };
  const d = m.calculateInfluenceDiagnostics(y, v, m.estimateTau2_REML(y, v).tau2).diagnostics;
  for (const key of Object.keys(Rinf)) for (let i = 0; i < y.length; i++) {
    assert.ok(Math.abs(d[i][key] - Rinf[key][i]) < 1e-6 * Math.max(1, Math.abs(Rinf[key][i])), key + ' study ' + (i + 1) + ': ' + d[i][key] + ' vs R ' + Rinf[key][i]);
  }
});
