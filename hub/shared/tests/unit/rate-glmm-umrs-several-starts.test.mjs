// rate-glmm UM.RS (random study effects, Laplace) ran Newton from one start only, unlike UM.FS and CM.EL. On some data it
// stopped at the tau = 0 stationary point although a higher maximum with tau2 > 0 exists, or at an interior maximum below
// the tau = 0 value. The highest log-likelihood must be reported. Reference: metafor 4.8-0
// rma.glmm(measure = "IRR", model = "UM.RS") (lme4 2.0-1, run in webR, 1 Jan 2027), which finds the higher one on these sets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/rate-glmm.js"));

const CASES = [
  { name: "ten studies, was tau2 = 0 with logLik -70.0437", x1: [12, 5, 1, 23, 27, 3, 23, 5, 28, 14], t1: [61.9, 88.8, 88.5, 133.4, 55.7, 33.4, 116.3, 57.6, 189.3, 86.9],
    x2: [22, 5, 0, 8, 9, 22, 15, 16, 17, 4], t2: [196.9, 143.1, 68.7, 66.7, 144.9, 160.7, 198.8, 167.2, 161.4, 59.2], r: { est: 0.60273, se: 0.22415, tau2: 0.28803, logLik: -66.17728 } },
  { name: "four studies with all events in one group, was tau2 = 0 with logLik -29.5277", x1: [7, 2, 4, 12, 5, 3], t1: [528.2, 298, 536.5, 356.5, 288.1, 155.7],
    x2: [0, 0, 0, 0, 6, 4], t2: [510.3, 475.5, 294.5, 384.6, 371, 238.9], r: { est: 1.55015, se: 0.67338, tau2: 1.18388, logLik: -27.90160 } },
  { name: "one very large study, was tau2 = 0.440 with logLik -45.2742", x1: [2900, 3, 9, 1, 7, 2, 4], t1: [200000, 300.8, 511.8, 186.7, 94.2, 596.2, 520.2],
    x2: [4000, 6, 3, 2, 3, 13, 2], t2: [200000, 506.2, 148.5, 252.7, 174.6, 405.8, 130], r: { est: -0.32281, se: 0.02429, tau2: 0, logLik: -44.14403 } }
];
for (const c of CASES) test("UM.RS reports the higher likelihood maximum: " + c.name, () => {
  const f = G.ratio(c.x1, c.t1, c.x2, c.t2, { model: "UM.RS", quadratureCheck: false });
  assert.ok(f.logLik > c.r.logLik - 1e-4, "logLik " + f.logLik + " is below R's " + c.r.logLik);
  assert.ok(Math.abs(f.estimate - c.r.est) < 5e-4, "estimate " + f.estimate);
  assert.ok(Math.abs(f.se / c.r.se - 1) < 0.012, "se " + f.se);          // lme4's default inner tolerance moves its SE by up to 1%
  assert.ok(Math.abs(f.tau2 - c.r.tau2) < 5e-4, "tau2 " + f.tau2);
});
