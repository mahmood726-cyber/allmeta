// everything-model: tau2 was searched only up to max(10 x EM tau2, 0.001). The EM starts at 0.05 and creeps when the
// sampling variances are large, so effects in metres or mmHg got a tau2 far too small and SEs far too narrow.
// Reference: R 4.6.0 / metafor 5.2.1
//   rma.mv(yi, vi, mods = ~ 0 + outcome + factor(time), random = ~ 1 | study, method = "ML")
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../../../../shared/everything-model.js");

// 6-minute walk distance (metres) at two follow-ups
const walk = `S1,2020,change6,42,144
S1,2020,change12,38,169
S2,2020,change6,15,121
S2,2020,change12,9,150
S3,2021,change6,61,196
S3,2021,change12,55,225
S4,2021,change6,20,130
S4,2021,change12,24,140
S5,2021,change6,-8,160
S5,2021,change12,-3,170
S6,2020,change6,70,180
S6,2020,change12,64,190`.split("\n").map((l) => { const p = l.split(","); return { study: p[0], time: p[1], outcome: p[2], yi: +p[3], vi: +p[4] }; });
const near = (a, b, rel) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} vs R ${b}`);

test("effects in metres: tau2, estimates, SEs, delta and log-likelihood equal rma.mv", () => {
  const r = M.fit(walk);
  near(r.tau2_delta, 497.07609, 1e-5);
  near(r.mu.change6.estimate, 40.31044481, 1e-6); near(r.mu.change6.se, 14.26522, 1e-6);
  near(r.mu.change12.estimate, 38.4601176, 1e-6); near(r.mu.change12.se, 14.39936, 1e-6);
  near(r.gamma["2021"].estimate, -15.0146244, 1e-6);
  near(r.delta.S3.estimate, 27.8940534, 1e-5);
  near(r.log_likelihood, -50.71102, 1e-6);
});

test("the fit does not depend on the units of the effects", () => {
  for (const c of [1e-3, 0.01, 0.1, 10, 1000]) {
    const r = M.fit(walk.map((x) => ({ ...x, yi: x.yi * c, vi: x.vi * c * c })));
    near(r.tau2_delta, 497.07609 * c * c, 1e-5);
    near(r.mu.change6.estimate, 40.31044481 * c, 1e-6);
    near(r.mu.change6.se, 14.26522 * c, 1e-6);
  }
});

test("an outcome reported in only one period cannot be separated from that period: refused, no estimates", () => {
  const rows = [["S1", "2020", "a", -0.3, 0.013], ["S2", "2020", "a", -0.25, 0.011], ["S3", "2021", "b", -0.4, 0.017], ["S4", "2021", "b", -0.2, 0.0123]]
    .map(([study, time, outcome, yi, vi]) => ({ study, time, outcome, yi, vi }));
  for (const c of [1, 7, 1e-3]) {
    const r = M.fit(rows.map((x) => ({ ...x, yi: x.yi * c, vi: x.vi * c * c })));
    assert.equal(r.ok, false);
    assert.match(r.error, /cannot be separated/);
  }
});

test("a refused input clears the previous result from the page", async () => {
  const { loadPage } = await import("./helpers/page-vm.mjs");
  const p = loadPage("everything-model/index.html", { shared: ["shared/everything-model.js"], pick: (s) => /AlmEverythingModel\.fit/.test(s) });
  const line = (x) => [x.study, x.time, x.outcome, x.yi, x.vi].join(",");
  p.el("f-bias-scale").value = "0";
  p.el("src").value = walk.map(line).join("\n"); p.fire("btn-run");
  assert.match(p.el("qs:#mu tbody").innerHTML, /40\.3104/);
  for (const bad of ["S1,2020,a,-0.3,0.013\nS2,2020,a,-0.2,0.01\nS3,2021,b,-0.4,0.017\nS4,2021,b,-0.1,0.02", "S1,2020,a,-0.3,0.013"]) {
    p.el("src").value = walk.map(line).join("\n"); p.fire("btn-run");
    p.el("src").value = bad; p.fire("btn-run");
    for (const t of ["mu", "gamma", "delta"]) assert.equal(p.el(`qs:#${t} tbody`).innerHTML, "");
    assert.equal(p.ctx.__almLastEverything(), null);
  }
});
