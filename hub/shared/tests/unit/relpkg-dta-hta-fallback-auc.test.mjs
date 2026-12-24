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
  // a sloped line
  const d2 = rows([[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170]]), r2 = new F.DTAMetaAnalysis().hsroc(d2);
  const L = r2.parameters.Lambda, T = r2.parameters.Theta;
  if (Math.abs(T) < 1) assert.ok(Math.abs(r2.srocCurve.auc - area(L / (1 - T), (1 + T) / (1 - T))) < 1e-7, `AUC ${r2.srocCurve.auc}`);
  else assert.ok(Number.isNaN(r2.srocCurve.auc), `Theta ${T}: no rising curve, AUC must be NaN, got ${r2.srocCurve.auc}`);
});

test('hsroc() with 2 studies and a slope outside (-1, 1): no area is reported (NaN), with the reason', () => {
  const r = new F.DTAMetaAnalysis().hsroc(rows([[80, 40, 20, 160], [95, 5, 5, 95]]));
  assert.ok(Math.abs(r.parameters.Theta) >= 1, `Theta ${r.parameters.Theta}`);
  assert.ok(Number.isNaN(r.srocCurve.auc), `AUC ${r.srocCurve.auc} (was 0.504 by the old formula)`);
  assert.match(String(r.srocCurve.aucNote || ''), /not a rising curve/);
});

test('bivariate() with fewer than 4 studies: AUC should be an area or absent (decision needed)', { todo: 'decision needed: which curve the moment fallback stands for' }, () => {
  const data = rows([[89.5, 49.5, 9.5, 49.5], [74.5, 24.5, 24.5, 74.5], [49.5, 9.5, 49.5, 89.5]]);
  const r = new F.DTAMetaAnalysis().bivariate(data);
  // mean logit Se + mean logit Sp = ln 9; the only curve the fallback can stand for is the constant-odds-ratio one
  assert.ok(Number.isNaN(r.sroc.auc) || Math.abs(r.sroc.auc - walter(9)) < 1e-6, `AUC ${r.sroc.auc}; constant-odds-ratio area ${walter(9)}`);
});
