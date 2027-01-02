// Pins: faults found in the R packages surrosurv 1.1.27 and jarbes 2.5.0, checked on the allmeta engines that do
// the same calculation. Expected numbers are from R (mvmeta, metafor 4.8-0, lm, in webR), not from the pages.
// The pages do not show these specific faults on the tested inputs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
globalThis.AlmMaCore = globalThis.AlmMaCore || require(path.join(root, "shared/ma-core.js"));
const B = require(path.join(root, "shared/surrogate-bivariate.js"));
const S = require(path.join(root, "shared/surrogate-v1.js"));
const T = require(path.join(root, "shared/transportability-v1.js"));
const C = require(path.join(root, "shared/crossed-ma.js"));
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: page ${a}, R ${b}`);

// 15 large trials: within-trial variance 0.003 for both effects, within-trial correlation 0.7.
const s = [-0.250757, -0.233593, -0.329042, -0.061513, -0.285884, -0.371186, -0.213105, -0.16465, -0.120655, -0.244846, -0.077598, -0.217096, -0.286375, -0.485274, -0.152733];
const f = [-0.232054, -0.175642, -0.144384, -0.002077, -0.139758, -0.190505, -0.131086, -0.120522, -0.324116, -0.087222, -0.006665, -0.204682, -0.392343, -0.383383, -0.101379];
const pairs = s.map((v, i) => ({ label: "t" + (i + 1), s: v, f: f[i], seS: Math.sqrt(0.003), seF: Math.sqrt(0.003), rho: 0.7 }));

test("surrosurv V1: small within-trial variances are used as given, not raised to 0.01 (R2 0.32, not 1)", () => {
  const r = B.fit({ pairs, method: "reml" });
  assert.equal(r.ok, true);
  near(r.r2, 0.319941178, 1e-6, "trial-level R2 (mvmeta, true variances)");   // surrosurv's floored version gives 1
  near(r.psi.ss, 0.00957181466, 1e-7, "between-trial variance, surrogate");
  near(r.psi.sf, 0.00579847105, 1e-7, "between-trial covariance");
  near(r.psi.ff, 0.01097899446, 1e-7, "between-trial variance, final");
});

test("surrosurv V1: the answer does not depend on the unit of the effects", () => {
  const u = 0.05, r = B.fit({ pairs: pairs.map((p) => ({ ...p, s: p.s * u, f: p.f * u, seS: p.seS * u, seF: p.seF * u })), method: "reml" });
  near(r.r2, 0.319941178, 1e-6, "R2 with effects and standard errors times 0.05");
});

test("surrosurv L1: each leave-one-out R2 stands beside the trial that was left out", () => {
  const loo = [0.3549610023, 0.3549880263, 0.4005483413, 0.2621769138, 0.3772620753, 0.386425509, 0.3536141049, 0.3449097027, 0.5898059663, 0.3788189262, 0.2741843399, 0.3603568737, 0.383246442, 0.183898917, 0.3382295554];
  const r = S.analyze({ pairs });
  r.loo.forEach((l, i) => { assert.equal(l.left_out, "t" + (i + 1)); near(l.r2, loo[i], 1e-9, l.left_out); });
  const rev = S.analyze({ pairs: pairs.slice().reverse() });
  rev.loo.forEach((l) => near(l.r2, loo[+l.left_out.slice(1) - 1], 1e-9, "reversed rows, " + l.left_out));
});

test("jarbes M1/H1: the effect at the trial mean is not the effect at a modifier value of 0, and the target uses the centred line", () => {
  const x = [-3.1, -2.7, -2.4, -2.2, -1.9, -1.6, -1.3, -0.8], y = [-0.05, -0.42, -0.31, -0.72, -0.66, -1.05, -0.98, -1.41], se = [0.21, 0.18, 0.25, 0.16, 0.2, 0.17, 0.22, 0.19];
  const run = (target) => T.transport({ studies: x.map((v, i) => ({ x: v, est: y[i], se: se[i] })), target });
  const at0 = run(0), at1 = run(-1);
  assert.equal(at0.ok, true);
  near(at0.trialMean, -1.9848365805, 1e-9, "weighted mean of the modifier");
  near(at0.atTrialMean.est, -0.735663347527, 1e-9, "effect at the trial mean");
  near(at0.atTrialMean.ciLo, -0.901936712828, 1e-7, "its lower limit"); near(at0.atTrialMean.ciHi, -0.569389982227, 1e-7, "its upper limit");
  near(at0.transported.est, -1.83782264898, 1e-9, "effect at 0"); near(at1.transported.est, -1.28253295295, 1e-9, "effect at -1");
  near(at1.transported.ciLo, -1.57294490153, 1e-7, "lower limit at -1"); near(at1.transported.ciHi, -0.992121004379, 1e-7, "upper limit at -1");
});

test("jarbes B1: a new study adds one variance per level, whatever the number of designs", () => {
  const yi = [-0.972261163144497, -1.9406630884818, -1.51780758958818, 0.1502, 0.6148, 0.2324, -0.2271, 0.6892, -0.5882, 0.0537, -0.485];   // ppvipd, designs moved apart
  const sei = [0.836722930555044, 1.5124362181365, 1.09654671582899, 0.8998, 0.2615, 0.7584, 0.3342, 0.5161, 0.2687, 0.1712, 0.3416];
  const design = ["RCT", "RCT", "RCT", "cohort", "cohort", "cohort", "cohort", "cohort", "case-control", "case-control", "case-control"];
  const r = C.fit({ yi, vi: sei.map((v) => v * v), columns: { design, study: yi.map((_, i) => "s" + i) }, terms: ["design/study"], method: "REML" });
  near(r.terms[0].sigma2, 0.330427749472, 1e-5, "between designs"); near(r.terms[1].sigma2, 0.0816254812602, 1e-5, "within designs");
  near(r.prediction.lower, -1.73351790229, 1e-5, "prediction, lower"); near(r.prediction.upper, 1.21053218661, 1e-5, "prediction, upper");
});
