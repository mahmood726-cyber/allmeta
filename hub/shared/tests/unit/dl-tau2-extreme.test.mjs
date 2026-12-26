// DL tau2 keeps its denominator when one weight dominates or the scale is extreme (Codex #808, #852).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const MC = require("../../../../shared/ma-core.js");
globalThis.AlmMaCore = MC; globalThis.AlmEgger = require("../../../../shared/egger.js");
const load = (m) => { const r = require(m); return Object.keys(r).length ? r : null; };
const Q = load("../../../../shared/quantile-ma-v1.js") ?? globalThis.AlmQuantileMA;
const P = load("../../../../shared/registry-pubbias-v1.js") ?? globalThis.AlmRegistryPubbias;
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} vs ${b}`);

test("one precise study does not make tau2 zero", () => {
  const r = MC.pool([0, 10], [1e-20, 1], { method: "DL", pi: true });
  close(r.tau2, 49.5, 1e-9); close(r.mu, 4.95, 1e-9); close(r.piLo, -104.719711, 1e-6); close(r.piHi, 114.619711, 1e-6);
  const q = Q.analyze({ quantiles: [0.25, 0.75], studies: [{ label: "A", est: [0, 0], se: [1e-10, 1e-10] }, { label: "B", est: [10, 10], se: [1, 1] }] });
  close(q.profile[0].tau2, 49.5, 1e-9);
});
test("DL tau2 scales with the square of the units", () => {
  for (const c of [1e-70, 1e70, 1e100]) { const r = MC.pool([0, 2 * c], [c * c, c * c], { method: "DL", pi: true }); close(r.tau2, c * c, 1e-9); close(r.se, c, 1e-9); }
});
test("ordinary data: the plain formula, bit for bit", () => {
  const y = [-0.89, -1.59, -1.35, -1.44, -0.22], v = [0.33, 0.19, 0.42, 0.02, 0.05], w = v.map((x) => 1 / x), s = (a) => a.reduce((t, x) => t + x, 0);
  const sw = s(w), mu = s(w.map((x, i) => x * y[i])) / sw; let Qs = 0; w.forEach((x, i) => { Qs += x * (y[i] - mu) * (y[i] - mu); });
  assert.equal(MC.pool(y, v, { method: "DL" }).tau2, Math.max(0, (Qs - 4) / (sw - s(w.map((x) => x * x)) / sw)));
});
test("registry-pubbias: a missing effect is not a study with effect 0", () => {
  for (const est of [null, "", " ", true, undefined]) assert.equal(P.assess({ published: [{ est, se: 1 }, { est: 0, se: 1 }] }).ok, false);
  assert.equal(P.assess({ published: [{ est: 0.2, se: 1 }, { est: 0, se: 1 }] }).ok, true);
});
