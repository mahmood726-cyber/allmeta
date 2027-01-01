'use strict';
// Author R check of Pairwiseai on main 38c0eadf9 (metafor 5.2-1, meta 8.5-0): faults repaired here, each with the R value.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./r4_extract.cjs');
const PRE = 'const GAUSS_HERMITE_CACHE={}; const AlmTail=new Proxy({},{get:()=>()=>0.5});';
const NAMES = ['glmmMetaAnalysis', 'gaussHermiteNodes', 'estimateTau2_HE', 'estimateTau2_EB', 'lgamma', 'estimateTau2_DL', 'calculatePooledEstimate', 'hermitePolyAndPrev', 'sum',
  'pairwiseDLCoefficient', 'resolveGenQWeights', 'gammainc', 'gamma', 'pchisq', 'estimateTau2_GENQM', 'estimateTau2_GENQ', 'buildSPSSMatrix',
  'jacobiEigenvaluesSymmetric', 'generalizedQUpperTail', 'medianAbsoluteDeviation', 'createChiSquareSamples', 'computeInterceptProjectionStats',
  'createLCG', 'estimateTau2_ProfileLikelihood', 'profileLikelihood', 'estimateTau2_HE', 'estimateTau2_EB', 'mean'];
const m = load(NAMES, ['glmmMetaAnalysis', 'gaussHermiteNodes', 'estimateTau2_HE', 'estimateTau2_EB', 'estimateTau2_GENQM', 'estimateTau2_ProfileLikelihood', 'profileLikelihood', 'generalizedQUpperTail'], PRE);
const sq = (a) => a.map((x) => x * x);

test('single study: profile-likelihood tau2 is 0 (not identifiable), as in metafor REML', () => {
  const r = m.estimateTau2_ProfileLikelihood([0.2], sq([0.2]));
  assert.equal(r.tau2, 0);
});
test('GENQM tau2 equals the exact generalized-Q root (R: k=2 0.330659680897, k=6 0.526189280393)', () => {
  assert.ok(Math.abs(m.estimateTau2_GENQM([-0.1, 0.5], sq([0.2, 0.3])).tau2 - 0.330659680897) < 1e-8);
  assert.ok(Math.abs(m.estimateTau2_GENQM([-0.7, 0.1, 0.4, 0.9, -0.3, 1.1], sq([0.2, 0.3, 0.25, 0.22, 0.18, 0.32])).tau2 - 0.526189280393) < 1e-8);
});
test('generalized-Q upper tail equals the chi-square tail for one eigenvalue', () => {
  assert.ok(Math.abs(m.generalizedQUpperTail(3, [1]) - 0.08326451666355073) < 1e-12);
});
test('profileLikelihood estimate is the continuous REML maximum (metafor REML k=2: 0.115)', () => {
  assert.ok(Math.abs(m.profileLikelihood([-0.1, 0.5], [0.04, 0.09]).estimate - 0.115) < 1e-9);
});
test('GLMM (UM.FS, intercepts maximized outside the quadrature) agrees with metafor::rma.glmm to 1e-5 at any node count', () => {
  for (const nQuad of [15, 21, 41]) {
    const r = m.glmmMetaAnalysis([12, 20, 8, 31, 5, 18], [68, 70, 72, 69, 55, 62], [18, 17, 15, 23, 10, 21], [62, 73, 65, 77, 50, 59], { nQuad });
    assert.ok(Math.abs(r.estimate.log - -0.1566773978557442) < 1e-5, nQuad + ' mu ' + r.estimate.log);
    assert.ok(Math.abs(r.estimate.se - 0.19205538347669762) < 1e-5, nQuad + ' se ' + r.estimate.se);
    assert.ok(Math.abs(r.tau2 - 0.04436137599850778) < 1e-5, nQuad + ' tau2 ' + r.tau2);
    assert.ok(Math.abs(r.logLikelihood - -29.64046843851103) < 1e-5, nQuad + ' ll ' + r.logLikelihood);
  }
});
test('Gauss-Hermite nodes are distinct and integrate x^8 exactly (the old generator repeated roots)', () => {
  const sp = Math.sqrt(Math.PI);
  for (const n of [7, 15, 21, 41]) {
    const g = m.gaussHermiteNodes(n);
    assert.equal(new Set(g.nodes.map((x) => x.toFixed(9))).size, n);
    const m8 = g.nodes.reduce((a, x, i) => a + g.weights[i] * x ** 8, 0);
    assert.ok(Math.abs(m8 / (105 * sp / 16) - 1) < 1e-10, 'n=' + n);
  }
});
test('profile-likelihood tau2 is converged: weights match metafor to 1e-8 (k=3, tau2 at the boundary; R 47.97441364605544)', () => {
  const t = m.estimateTau2_ProfileLikelihood([-0.05, 0.18, 0.35], [0.04, 0.09, 0.0625]).tau2;
  const v = [0.04, 0.09, 0.0625], w = v.map((x) => 1 / (x + t)), sw = w.reduce((a, b) => a + b);
  assert.ok(Math.abs(100 * w[0] / sw - 47.97441364605544) < 1e-8);
});

test('GENQM with variances spread over orders of magnitude equals metafor GENQM (weights 1/v) and stays fast', () => {
  // metafor 4.8-0, rma(y, v, method = "GENQM", weights = 1/v, control = list(threshold = 1e-13, tol = 1e-13, maxiter = 10000)).
  // The Ruben series stopped early on the first set (0.0223) and ran 8.9 s to a value 2e-4 off on the second.
  const y60 = [0.3481286015594378, 0.5294230909785256, -0.20945726602803916, -0.4187993734376505, 0.5535600209841505, -0.5075603291625157, 0.2163062245817855, 0.5178402884630486, -0.16848487628158182, -0.6321269633481279, -0.2162256360752508, 0.1585775491548702, -0.038263849331997335, -0.07858028600458056, -0.41976971353869885, 0.4466449449537322, -0.13678294827695936, -0.3914349531987682, -0.3264825706137344, -0.30378382571507245, 0.050258173258043826, 0.14782538486178964, -0.5100307798711583, -0.5374767148168758, -0.31772905436810106, -0.06225972867105156, -0.21391123614739627, 0.25572386279236525, -0.2926674293121323, 0.31761463021393865, 0.2139785309555009, -0.40148178313393146, 0.09949070925358683, 0.6720109538873658, -0.01947995543014258, -0.07248343073297292, 0.18981816864106804, 0.3789914905792102, 0.1003035680623725, -0.6616437585325912, 0.5912175901466981, 0.10211043187882751, -0.2576922074658796, -0.3254311579512432, 0.7169761365512386, -0.5738438997650519, 0.17032952432055026, 0.4601974542019889, -0.6069298203801736, -0.16335686354432255, -0.22283662750851363, -0.3238361767726019, 0.06421998760197312, -0.45694531279150397, -0.2874685636488721, -0.11961445596534759, -0.40630558726843446, -0.3541654074797407, 0.6047629929380491, 0.1716432486427948];
  const v60 = [0.0008954120609673371, 0.0009382109268473439, 0.07338961996953591, 0.009900209078163535, 0.00016047784270102833, 0.00018256391462851974, 0.00982970748532673, 0.0003922207345865964, 0.007834580984492094, 0.32192765896275793, 0.833987953986998, 0.10136860574692083, 0.024981811032963375, 0.833259570319902, 0.010219755196109952, 0.0013318762791493881, 0.0005618273205398945, 0.817190562856708, 0.3712587906752185, 0.0075047521617386806, 0.3555845439824197, 0.003742698235544858, 0.00025560582444783433, 0.0002092337724196937, 0.1362459906615623, 0.0002510034681698587, 0.00040859721840716813, 0.00010233163316599573, 0.0009509925676261682, 0.018629583806757184, 0.0038954428871482254, 0.0003821569584157865, 0.00023482763559380193, 0.46966993693660364, 0.00023209023664633998, 0.00041378264350627617, 0.00021094201328476447, 0.15020738593084165, 0.001278072580731164, 0.5436039614781776, 0.054762255590639464, 0.0001475397505800224, 0.835475089832475, 0.89795142223092, 0.0006542872284567056, 0.0006618909237870007, 0.07911425874253243, 0.019121604379176, 0.0005298505621828055, 0.20871631672425864, 0.002448098693151956, 0.03783225848709515, 0.00032500655296727405, 0.022075320767344447, 0.00035716904810352014, 0.04451621055828392, 0.018682284047743785, 0.0006173677167368735, 0.0013950121294706334, 0.00039791695205723774];
  const y8 = [-0.44738334929570556, -0.8499061544425786, 0.6932540503330529, 0.4354363768361509, -0.5725380494259298, -0.4590010684914887, -0.2897802288644016, 0.2835964090190828];
  const v8 = [0.0002766854344989712, 0.0012821786298365181, 0.1955407325605452, 3.24190072516973e-05, 4.186657359482038e-05, 0.5324094430883807, 0.001431579436295591, 0.012884165148707553];
  const t0 = Date.now();
  assert.ok(Math.abs(m.estimateTau2_GENQM(y60, v60).tau2 - 0.142306920) < 1e-8);
  assert.ok(Math.abs(m.estimateTau2_GENQM(y8, v8).tau2 - 0.713872224) < 1e-8);
  assert.ok(Date.now() - t0 < 20000);
});
test('HE and EB with one study give tau2 = 0 (metafor), not NaN or a refusal', () => {
  assert.equal(m.estimateTau2_HE([0.2], [0.04]).tau2, 0);
  assert.equal(m.estimateTau2_EB([0.2], [0.04]).tau2, 0);
});
