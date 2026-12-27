// Related-package register, lane dta: neighbour of mada rows 178/180 (AUC by a rule that is not an area) and of
// altmeta row 221 (a made-up AUC when the real one cannot be had). Found while probing 2 and 3 studies.
//
// HTA/src/engine/frontierMeta.js, DTAMetaAnalysis. With 4 or more studies bivariate() and hsroc() use the shared
// Reitsma engine. With 2 or 3 studies (the HTA screen accepts 2) they fall back to moment calculations, and the
// "AUC" was expit(intercept / sqrt(1 + slope^2)), which is not the area under any curve:
//   hsroc(): the fallback is the regression D = Lambda + Theta * S (D = logit Se + logit Sp, S = logit Se - logit Sp,
//     0.5 added to every cell), i.e. the curve logit Se = Lambda/(1 - Theta) + (1 + Theta)/(1 - Theta) * logit FPR.
//     Its area is an integral. For a flat line (Theta = 0, odds ratio D = exp(Lambda)) the area is
//     D/(D-1)^2 * (D - 1 - ln D) (Walter 2002): 0.9201 for ln D = 3.525, where the old formula gave 0.9714.
//     With 2 studies Theta can be far outside (-1, 1); then the line is not a rising ROC curve and there is no area.
//   bivariate(): the "slope" is (mean logit Se - mean logit Sp)/2, which is not a slope of anything. Decision needed
//     (see the todo test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const F = require('../../../../HTA/src/engine/frontierMeta.js');
const expit = (x) => 1 / (1 + Math.exp(-x));
const rows = (a) => a.map((r, i) => ({ id: 's' + i, test: 'A', tp: r[0], fp: r[1], fn: r[2], tn: r[3] }));
// independent area under logit Se = a + b logit FPR: midpoint rule in t = logit FPR
function area(a, b) { let s = 0; const N = 2e6, T = 45, h = 2 * T / N; for (let i = 0; i < N; i++) { const t = -T + (i + 0.5) * h, e = expit(t); s += expit(a + b * t) * e * (1 - e); } return s * h; }
const walter = (D) => D / ((D - 1) * (D - 1)) * (D - 1 - Math.log(D));

test('the reference integral reproduces the closed form for a constant odds ratio', () => {
  for (const D of [2, 9, Math.exp(3.525)]) assert.ok(Math.abs(area(Math.log(D), 1) - walter(D)) < 1e-9);
  assert.ok(Math.abs(walter(Math.exp(3.525)) - 0.9201) < 5e-5 && Math.abs(expit(3.525) - 0.9714) < 5e-5);
});

test('hsroc() with 3 studies: AUC is the area under the fitted line, not expit(Lambda / sqrt(1 + Theta^2))', () => {
  // three studies with the same odds ratio at three thresholds: (TP+.5)(TN+.5)/((FN+.5)(FP+.5)) is 9 for each
  const data = rows([[89.5, 49.5, 9.5, 49.5], [74.5, 24.5, 24.5, 74.5], [49.5, 9.5, 49.5, 89.5]]);
  const r = new F.DTAMetaAnalysis().hsroc(data);
  assert.ok(Math.abs(r.parameters.Lambda - Math.log(81 / 9)) < 1e-9 && Math.abs(r.parameters.Theta) < 1e-9, JSON.stringify(r.parameters));
  assert.ok(Math.abs(r.srocCurve.auc - walter(9)) < 1e-8, `AUC ${r.srocCurve.auc}, area of the constant-odds-ratio curve ${walter(9)} (old formula ${expit(Math.log(9))})`);
});

// Second review (REVIEW_C #1640, nit 1): the earlier "sloped line" data set had Theta = 1.61, so only the NaN branch
// ran and a wrong slope (b = 1) or a wrong intercept (a = Lambda) still passed. These four 2-study sets all have
// |Theta| < 1 and a slope well away from 1. Columns: studies, Theta (3 dp), old value, area from the review's own
// integral in FPR (9 dp). The area is also recomputed here by the midpoint rule above.
const SLOPED = [
  [[[80, 40, 20, 160], [60, 10, 40, 190]], -0.223, 0.9357, 0.862863768],
  [[[80, 40, 20, 160], [79, 20, 21, 180]], -0.860, 0.8885, 0.812409151],
  [[[80, 40, 20, 160], [60, 39, 40, 161]], 0.937, 0.8817, 0.805357041],
  [[[0, 0, 10, 20], [5, 1, 5, 20]], 0.470, 0.9701, 0.919919846],
];
// Lambda and Theta by hand for two studies: the line through the two points (S_i, D_i), 0.5 added to every cell
function twoPointLine(a) {
  const pt = a.map(([tp, fp, fn, tn]) => { const lse = Math.log((tp + 0.5) / (fn + 0.5)), lsp = Math.log((tn + 0.5) / (fp + 0.5)); return [lse - lsp, lse + lsp]; });
  const theta = (pt[1][1] - pt[0][1]) / (pt[1][0] - pt[0][0]);
  return { theta, lambda: pt[0][1] - theta * pt[0][0] };
}

for (const [cells, thetaRev, oldVal, areaRev] of SLOPED) {
  test(`hsroc() sloped fallback line, studies ${JSON.stringify(cells)}: AUC is the area under the line with slope (1 + Theta)/(1 - Theta)`, () => {
    const r = new F.DTAMetaAnalysis().hsroc(rows(cells));
    const L = r.parameters.Lambda, T = r.parameters.Theta, hand = twoPointLine(cells);
    assert.ok(Math.abs(T) < 1, `Theta ${T} must be inside (-1, 1) or the sloped branch is not tested`);
    assert.ok(Math.abs(T - hand.theta) < 1e-9 && Math.abs(L - hand.lambda) < 1e-9, `Lambda ${L}, Theta ${T}; by hand ${hand.lambda}, ${hand.theta}`);
    assert.ok(Math.abs(T - thetaRev) < 5e-4, `Theta ${T}`);
    const a = hand.lambda / (1 - hand.theta), b = (1 + hand.theta) / (1 - hand.theta), want = area(a, b);
    assert.ok(Math.abs(want - areaRev) < 5e-9, `midpoint ${want}, review ${areaRev}`);
    assert.ok(Math.abs(r.srocCurve.auc - want) < 1e-7, `AUC ${r.srocCurve.auc}, area ${want}`);
    // the data must tell a right slope and intercept from wrong ones, and from the old formula
    assert.ok(Math.abs(area(a, 1) - want) > 0.005, 'slope 1 gives a clearly different area');
    assert.ok(Math.abs(area(hand.lambda, b) - want) > 0.005, 'intercept Lambda gives a clearly different area');
    assert.ok(Math.abs(expit(L / Math.sqrt(1 + T * T)) - oldVal) < 5e-5 && Math.abs(oldVal - want) > 0.04, 'old formula value');
    assert.match(String(r.srocCurve.aucNote), /^Area under/);
  });
}

test('hsroc() with 3 studies and Theta outside (-1, 1): no area', () => {
  const r2 = new F.DTAMetaAnalysis().hsroc(rows([[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170]]));
  assert.ok(Math.abs(r2.parameters.Theta - 1.612) < 5e-4, `Theta ${r2.parameters.Theta}`);
  assert.ok(Number.isNaN(r2.srocCurve.auc), `AUC must be NaN, got ${r2.srocCurve.auc}`);
});

test('hsroc() with 2 studies and a slope outside (-1, 1): no area is reported (NaN), with the reason', () => {
  const r = new F.DTAMetaAnalysis().hsroc(rows([[80, 40, 20, 160], [95, 5, 5, 95]]));
  assert.ok(Math.abs(r.parameters.Theta) >= 1, `Theta ${r.parameters.Theta}`);
  assert.ok(Number.isNaN(r.srocCurve.auc), `AUC ${r.srocCurve.auc} (was 0.504 by the old formula)`);
  assert.match(String(r.srocCurve.aucNote || ''), /not a rising curve/);
});

// Second review (REVIEW_C #1640, nit 4): identical studies give one point, so the slope is undefined (NaN), not
// "outside (-1, 1)". The reason given must say so.
test('hsroc() with identical studies: no area, and the reason says the slope is undefined', () => {
  for (const k of [2, 3]) {
    const r = new F.DTAMetaAnalysis().hsroc(rows(Array.from({ length: k }, () => [80, 40, 20, 160])));
    assert.ok(Number.isNaN(r.parameters.Theta) && Number.isNaN(r.srocCurve.auc));
    assert.match(String(r.srocCurve.aucNote), /^No AUC: .*undefined/);
    assert.doesNotMatch(String(r.srocCurve.aucNote), /outside/);
  }
});

test('bivariate() with fewer than 4 studies: AUC should be an area or absent (decision needed)', { todo: 'decision needed: which curve the moment fallback stands for' }, () => {
  const data = rows([[89.5, 49.5, 9.5, 49.5], [74.5, 24.5, 24.5, 74.5], [49.5, 9.5, 49.5, 89.5]]);
  const r = new F.DTAMetaAnalysis().bivariate(data);
  // mean logit Se + mean logit Sp = ln 9; the only curve the fallback can stand for is the constant-odds-ratio one
  assert.ok(Number.isNaN(r.sroc.auc) || Math.abs(r.sroc.auc - walter(9)) < 1e-6, `AUC ${r.sroc.auc}; constant-odds-ratio area ${walter(9)}`);
});
