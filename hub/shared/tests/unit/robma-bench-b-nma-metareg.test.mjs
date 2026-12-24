// RoBMA 5.0.0 fault-register benchmark, lane B: network meta-regression (nma-meta-reg page engine and HTA Pro).
// Fault classes tested: F1 (covariate centred in a design without a global intercept), F4 (effects at a covariate value).
// Verdict pinned here: on these inputs the engines do NOT show the RoBMA fault. Centring only moves the treatment
// effects (which act as the intercepts), slopes / tau2 / Q do not depend on the origin of the covariate, the table of
// effects is labelled with the centring value, and effects at a chosen covariate value undo the centring.
//
// Independent reference (not the page's code): python 3 + numpy 2.5.3, 24 Dec 2026. For each model the design matrix
// was built by hand on the UNCENTRED covariate (and again centred at the row mean, 0 and 950: same fit), GLS
// b = (X' S^-1 X)^-1 X' S^-1 y with S = diag(se^2) + tau2 * G (G = 1 on the diagonal, 0.5 between the two baseline
// contrasts of the three-arm study), tau2 by golden-section search on the REML / ML profile -2 log-likelihood
// (log|S| + r' S^-1 r [+ log|X' S^-1 X|]). HTA: plain weighted least squares on the uncentred design
// y = X d0 + Z b x, effect at x0 = d0 + b x0 with its delta-method SE. R/metafor was not available in the container.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const NMR = require('../../../../shared/nma-meta-regression.js');
const AlmTail = require('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a}, reference ${b}`);

// 4 treatments, 14 two-arm studies and one three-arm study (M1, all three contrasts supplied), covariate near 1000.
const T = ['A', 'B', 'C', 'D'];
const ROWS = [{"studyId":"S1","trtA":"A","trtB":"B","yi":0.4981,"sei":0.2164,"covariate":1001},{"studyId":"S2","trtA":"A","trtB":"B","yi":-0.107,"sei":0.1034,"covariate":982},{"studyId":"S3","trtA":"A","trtB":"B","yi":0.9771,"sei":0.2889,"covariate":1028},{"studyId":"S4","trtA":"A","trtB":"C","yi":0.1222,"sei":0.2223,"covariate":970},{"studyId":"S5","trtA":"A","trtB":"C","yi":-0.1392,"sei":0.2323,"covariate":1002},{"studyId":"S6","trtA":"A","trtB":"C","yi":-0.6068,"sei":0.2791,"covariate":1020},{"studyId":"S7","trtA":"B","trtB":"C","yi":-0.6155,"sei":0.2773,"covariate":977},{"studyId":"S8","trtA":"B","trtB":"C","yi":-0.8841,"sei":0.2992,"covariate":1002},{"studyId":"S9","trtA":"A","trtB":"D","yi":0.5994,"sei":0.295,"covariate":1007},{"studyId":"S10","trtA":"A","trtB":"D","yi":0.5142,"sei":0.2417,"covariate":1016},{"studyId":"S11","trtA":"C","trtB":"D","yi":-0.2333,"sei":0.2077,"covariate":971},{"studyId":"S12","trtA":"B","trtB":"D","yi":0.6491,"sei":0.1679,"covariate":1020},{"studyId":"S13","trtA":"B","trtB":"D","yi":0.499,"sei":0.2753,"covariate":982},{"studyId":"S14","trtA":"C","trtB":"D","yi":1.5628,"sei":0.164,"covariate":1011},{"studyId":"M1","trtA":"A","trtB":"B","yi":0.61,"sei":0.2,"covariate":1012},{"studyId":"M1","trtA":"A","trtB":"C","yi":-0.42,"sei":0.22,"covariate":1012},{"studyId":"M1","trtA":"B","trtB":"C","yi":-1.03,"sei":0.21,"covariate":1012}];
// numpy reference at the row mean of the covariate (1000.8125): coefficients b = [B, C, D at the mean, slopes],
// tau2, and the effect of B and D vs A at covariate 980 (SE for B).
const REF = {"independent|REML":{"tau2":0.04086469178072233,"b":[0.35304205633540264,-0.3946422720556827,0.6380629469853554,0.015948020130962116,-0.012531298545037262,0.02408953133482863],"se":[0.11779479716784337,0.12799456676158688,0.14549238141824,0.006932063839961447,0.006937016807865027,0.008482927087814793],"predB":0.021123887359753568,"seB":0.18430289005740746,"predD":0.13669957607923444},"independent|ML":{"tau2":1.3357370765021415e-16,"b":[0.31721358462380583,-0.403133723438045,0.6438835214751131,0.01839543097540444,-0.01191339746291214,0.02693667519797806],"se":[0.0769001722833451,0.09356056442608368,0.1049623162753494,0.0044484557728217185,0.0050726708075906225,0.006050056187654149],"predB":-0.06564132255179905,"seB":0.09836306264293206,"predD":0.08326396891719468},"independent|FE":{"tau2":0,"b":[0.3172135846238056,-0.40313372343804543,0.6438835214751132,0.018395430975404463,-0.011913397462912131,0.0269366751979781],"se":[0.0769001722833449,0.09356056442608356,0.10496231627534927,0.004448455772821704,0.0050726708075906155,0.006050056187654141],"predB":-0.06564132255179977,"seB":0.09836306264293158,"predD":0.08326396891719401},"common|REML":{"tau2":0.21874116015559109,"b":[0.38547154993765087,-0.23941827706151125,0.6497068475345414,0.0021159827708502783],"se":[0.21042464035777272,0.2114844414884594,0.24948504287331874,0.01002887492148093],"predB":0.34143265851932947,"seB":0.31678038534716885,"predD":0.60566795611622},"common|ML":{"tau2":0.1546730897245579,"b":[0.3764982336956805,-0.23912395793634458,0.650030537941424,0.0022816417761242673],"se":[0.18294273603844347,0.18506871940868644,0.21768701030185783,0.008738584472525844],"predB":0.32901156423009414,"seB":0.273799386138876,"predD":0.6025438684758376},"common|FE":{"tau2":0,"b":[0.22060704093780492,-0.26303772972803996,0.6577775066954464,0.007010404757394159],"se":[0.07503341443811436,0.09138501042272175,0.10041045766796934,0.0037867904650365353],"predB":0.074702991924539,"seB":0.09298491794637123,"predD":0.5118734576821805}};

for (const assumption of ['independent', 'common']) for (const method of ['REML', 'ML', 'FE']) {
  test(`nma-meta-reg ${assumption} slopes, ${method}: effects at the mean, slopes, tau2 and predictions equal the uncentred GLS reference`, () => {
    const r = REF[`${assumption}|${method}`];
    const f = NMR.fit(ROWS, T, { method, assumption, predictAt: [980, 1000, 1030] });
    near(f.xMean, 1000.8125, 1e-9, 'centring value');
    const page = ['B', 'C', 'D'].map(t => f.beta_at_mean[t].estimate).concat((assumption === 'independent' ? ['B', 'C', 'D'] : ['common']).map(k => f.gamma[k].estimate));
    page.forEach((v, i) => near(v, r.b[i], 2e-6 * Math.max(1, Math.abs(r.b[i])), `coefficient ${i}`));
    const pse = ['B', 'C', 'D'].map(t => f.beta_at_mean[t].se).concat((assumption === 'independent' ? ['B', 'C', 'D'] : ['common']).map(k => f.gamma[k].se));
    pse.forEach((v, i) => near(v, r.se[i], 2e-6 * r.se[i] + 1e-9, `SE ${i}`));
    near(f.tau2, r.tau2, 2e-7, 'tau2');
    near(f.predictions[0].perTreatment.B.estimate, r.predB, 2e-6, 'B vs A at covariate 980');
    near(f.predictions[0].perTreatment.B.se, r.seB, 2e-6, 'SE of B vs A at covariate 980');
    near(f.predictions[0].perTreatment.D.estimate, r.predD, 2e-6, 'D vs A at covariate 980');
  });
}

test('nma-meta-reg consistency models: adding a constant to the covariate changes only the centring value', () => {
  for (const assumption of ['independent', 'common']) for (const method of ['REML', 'FE']) {
    const base = NMR.fit(ROWS, T, { method, assumption, predictAt: [980, 1030] });
    for (const shift of [-1000, 5000]) {
      const g = NMR.fit(ROWS.map(r => ({ ...r, covariate: r.covariate + shift })), T, { method, assumption, predictAt: [980 + shift, 1030 + shift] });
      near(g.xMean, base.xMean + shift, 1e-9, 'x-bar');
      near(g.tau2, base.tau2, 1e-9, 'tau2'); near(g.QE, base.QE, 1e-7, 'QE');
      for (const k of Object.keys(base.gamma)) near(g.gamma[k].estimate, base.gamma[k].estimate, 1e-9, `slope ${k}`);
      for (const t of ['B', 'C', 'D']) {
        near(g.beta_at_mean[t].estimate, base.beta_at_mean[t].estimate, 1e-8, `${t} at the mean`);
        base.predictions.forEach((p, i) => { near(g.predictions[i].perTreatment[t].estimate, p.perTreatment[t].estimate, 1e-8, `${t} prediction ${i}`); near(g.predictions[i].perTreatment[t].se, p.perTreatment[t].se, 1e-8, `${t} prediction SE ${i}`); });
      }
    }
  }
});

test('nma-meta-reg UMIE: the covariate is not centred (the model depends on its origin) and the page says effects are at covariate 0', () => {
  const f = NMR.fit(ROWS, T, { method: 'FE', model: 'umie', assumption: 'independent', predictAt: [980] });
  assert.equal(f.xCentre, 0);
  // d0 really is the effect at covariate 0: the prediction at x for a comparison with the reference is d0 + slope * x
  const p = f.predictions[0].perComparison['B vs A'];
  near(p.estimate, f.d0.B.estimate + 980 * f.gamma['B vs A'].estimate, 1e-9, 'B vs A at 980');
  const html = fs.readFileSync(new URL('../../../../nma-meta-reg/index.html', import.meta.url), 'utf8');
  assert.match(html, /d̂ at covariate 0 \(UMIE: effects are consistent at covariate 0\)/);
  assert.match(html, /β̂ at the mean covariate \(x̄\)/);
  assert.match(html, /The model centres the covariate at the mean of retained rows, so the beta table reports treatment effects at that mean/);
});

test('nma-meta-reg refuses slopes that the data cannot identify instead of reporting a number', () => {
  const two = ROWS.filter(r => r.studyId !== 'M1');
  assert.throws(() => NMR.fit(two.map(r => ({ ...r, covariate: 1000 })), T, {}), /Insufficient variation/);                       // same value in every study
  assert.throws(() => NMR.fit(two.map(r => (r.trtA === 'D' || r.trtB === 'D') ? { ...r, covariate: 1000 } : r), T, {}), /D not identifiable/);   // constant where D is studied
  const loneD = two.filter(r => r.trtA !== 'D' && r.trtB !== 'D').concat([two.find(r => r.trtB === 'D')]);
  assert.throws(() => NMR.fit(loneD, T, {}), /D not identifiable/);                                                              // D in a single study
  assert.ok(Number.isFinite(NMR.fit(loneD, T, { assumption: 'common' }).gamma.common.estimate));                                // a common slope is still identified
});

// ---- HTA Pro: NetworkMetaAnalysis.runNetworkMetaRegression (rma(yi, vi, mods = ~ 0 + X + Z:xc)) ----
const HTA_ROWS = [{"study":"S1","treatment":"P","n":171,"mean":10.838,"sd":2.43},{"study":"S1","treatment":"X","n":107,"mean":11.113,"sd":2.26},{"study":"S2","treatment":"P","n":174,"mean":10.219,"sd":2.342},{"study":"S2","treatment":"X","n":180,"mean":11.135,"sd":2.447},{"study":"S3","treatment":"P","n":160,"mean":10.709,"sd":2.122},{"study":"S3","treatment":"X","n":126,"mean":11.113,"sd":2.499},{"study":"S4","treatment":"P","n":101,"mean":10.965,"sd":2.23},{"study":"S4","treatment":"Y","n":146,"mean":11.441,"sd":2.63},{"study":"S5","treatment":"P","n":174,"mean":10.911,"sd":2.552},{"study":"S5","treatment":"Y","n":184,"mean":11.204,"sd":2.751},{"study":"S6","treatment":"X","n":100,"mean":10.867,"sd":2.07},{"study":"S6","treatment":"Y","n":129,"mean":10.959,"sd":2.327},{"study":"S7","treatment":"X","n":112,"mean":10.337,"sd":2.472},{"study":"S7","treatment":"Y","n":147,"mean":11.345,"sd":2.737},{"study":"S8","treatment":"P","n":149,"mean":10.244,"sd":2.092},{"study":"S8","treatment":"Z","n":174,"mean":11.62,"sd":2.075},{"study":"S9","treatment":"P","n":95,"mean":10.419,"sd":2.768},{"study":"S9","treatment":"Z","n":186,"mean":11.334,"sd":2.808},{"study":"S10","treatment":"Y","n":162,"mean":10.734,"sd":2.928},{"study":"S10","treatment":"Z","n":198,"mean":10.436,"sd":2.346},{"study":"S11","treatment":"X","n":90,"mean":10.082,"sd":2.257},{"study":"S11","treatment":"Z","n":137,"mean":10.891,"sd":2.445},{"study":"S12","treatment":"P","n":87,"mean":10.262,"sd":2.015},{"study":"S12","treatment":"X","n":185,"mean":10.907,"sd":2.123}];
const HTA_COV = {"S1":2021,"S2":2020,"S3":2017,"S4":2034,"S5":2028,"S6":2024,"S7":2016,"S8":2026,"S9":2014,"S10":2006,"S11":2001,"S12":2032};
// numpy WLS on the UNCENTRED design (covariate about 2020): slopes, effects at the study mean, at 2005 and at 0, residual Q
const HTA_REF = {"mean":2019.9166666666667,"ref":{"common":{"slopes":[-0.0026660306343262354],"slopeSe":[0.007063729633783222],"atMean":[[0.2042390580761073,0.05573498162871931],[0.3484865390549871,0.07344759501125349],[0.4301829255218181,0.06751660321504348]],"at2005":[[0.24400734837147384,0.1379759369109828],[0.38825482935035366,0.16031041843120047],[0.46995121581718463,0.14143501302973457]],"at0":[[5.589398770195576,14.291149198889196],[5.733646251174456,14.311936264951859],[5.815342637641287,14.288899216044417]],"Q":23.12458679599837},"treatment":{"slopes":[0.01318531396672843,-0.013150663829802357,0.01377205774844225],"slopeSe":[0.008473153277816614,0.007670690155374625,0.009738197307753018],"atMean":[[0.18824121489542364,0.05756826414698172],[0.32017514707005634,0.07531317115330341],[0.5333684617794686,0.0806387170698622]],"at2005":[[-0.008439718441609782,0.15372073647819648],[0.5163392158646092,0.16732539386489284],[0.32793526703187065,0.15210026132830357]],"at0":[[-26.444994221732113,17.13232539531977],[26.883420194618335,15.534633890397002],[-27.28504051859484,19.655123834596967]],"Q":7.69023017773172}}};
function hta(interaction, centre) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'P' });
  e.setData(HTA_ROWS, 'continuous');
  return e.runNetworkMetaRegression(HTA_COV, { interaction, ...(centre === undefined ? {} : { centre }) });
}

for (const interaction of ['common', 'treatment']) {
  test(`HTA network meta-regression (${interaction}): the reported effects are the effects at the centring value, whatever it is`, () => {
    const ref = HTA_REF.ref[interaction];
    for (const centre of [undefined, 0, 2005]) {
      const r = hta(interaction, centre);
      const want = centre === undefined ? ref.atMean : centre === 0 ? ref.at0 : ref.at2005;
      near(r.centre, centre === undefined ? HTA_REF.mean : centre, 1e-9, 'centring value');
      r.effects.forEach((e, j) => { assert.ok(Math.abs(e.mean - want[j][0]) <= 1e-7 * want[j][1], `effect ${j} at centre ${r.centre}: page ${e.mean}, reference ${want[j][0]}`); near(e.se / want[j][1], 1, 1e-8, `SE ${j}`); });
      r.interactions.forEach((e, j) => { assert.ok(Math.abs(e.mean - ref.slopes[j]) <= 1e-7 * ref.slopeSe[j], `slope ${j}`); near(e.se / ref.slopeSe[j], 1, 1e-8, `slope SE ${j}`); });
      near(r.Q, ref.Q, 1e-7, 'residual Q');
      // effects at a chosen covariate value undo the centring
      r.effectsAt(2005).forEach((e, j) => { assert.ok(Math.abs(e.mean - ref.at2005[j][0]) <= 1e-7 * ref.at2005[j][1], `effect ${j} at 2005 (centre ${r.centre})`); near(e.se / ref.at2005[j][1], 1, 1e-8, `SE ${j} at 2005`); });
      r.effectsAt(0).forEach((e, j) => { assert.ok(Math.abs(e.mean - ref.at0[j][0]) <= 1e-7 * ref.at0[j][1], `effect ${j} at 0 (centre ${r.centre})`); });
    }
  });
}

test('HTA network meta-regression: the page labels the effects with the centring value, and refuses a covariate that does not vary', () => {
  const ui = fs.readFileSync(new URL('../../../../HTA/src/ui/advancedSynthesis.js', import.meta.url), 'utf8');
  assert.match(ui, /centred at its mean over studies \(\$\{this\.fmt\(reg\.centre\)\}\)/);
  assert.match(ui, /Treatment effects below apply at the centring value/);
  assert.match(ui, /\$\{e\.treatment\} vs \$\{reg\.reference\} at covariate \$\{this\.fmt\(reg\.centre\)\}/);
  const constant = Object.fromEntries(Object.keys(HTA_COV).map(k => [k, 7]));
  const run = (centre) => { const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'P' }); e.setData(HTA_ROWS, 'continuous'); return e.runNetworkMetaRegression(constant, { interaction: 'common', ...(centre === undefined ? {} : { centre }) }); };
  assert.throws(() => run(), /does not vary/);
  assert.throws(() => run(5), /not estimable/);   // a centring value away from the constant must not make the slope look estimable
});
