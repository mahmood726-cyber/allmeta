// nma-dose-response-app: DanielsHughesSurrogateEvaluation (on window, no button) used standard errors in place of
// the spread of the effects, so a trial-level R2 of 0.32 came out as 1 with a slope SE of 0 (same class as
// surrosurv 1.1.27, which gives R2 = 1 here because it raises small within-trial variances to 0.01).
// Reference: mvmeta REML in R (webR), R2 = 0.319941178.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DanielsHughesSurrogateEvaluation as evaluate } from "../../../../nma-dose-response-app/src/multivariate/surrogate-evaluation.js";

const s = [-0.250757, -0.233593, -0.329042, -0.061513, -0.285884, -0.371186, -0.213105, -0.16465, -0.120655, -0.244846, -0.077598, -0.217096, -0.286375, -0.485274, -0.152733];
const f = [-0.232054, -0.175642, -0.144384, -0.002077, -0.139758, -0.190505, -0.131086, -0.120522, -0.324116, -0.087222, -0.006665, -0.204682, -0.392343, -0.383383, -0.101379];
const studies = s.map((v, i) => ({ id: "t" + i, effectSurrogate: v, varSurrogate: 0.003, effectTrue: f[i], varTrue: 0.003, cov: 0.0021 }));

for (const reducedBivariate of [false, true]) test(`no wrong trial-level R2 (reducedBivariate: ${reducedBivariate})`, () => {
  let r = null, message = "";
  try { r = evaluate(studies, { bootstrap: false, reducedBivariate }); } catch (e) { message = e.message; }
  if (r) assert.ok(Math.abs(r.validity.R2 - 0.319941178) < 1e-3, `R2 ${r.validity.R2}, slope ${r.validity.beta} (SE ${r.validity.betaSE}); R 0.319941`);
  else assert.match(message, /surrogate-validation/);
});
