// rate-glmm keeps metafor's default of 7 quadrature points (1 for UM.RS) for every reported number.
// With very large heterogeneity that default is not converged. The fit must carry a 31-point refit
// and flag the result when the two disagree, so the page can say so (brms audit class C006: a fixed
// summation rule that is biased for some inputs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/rate-glmm.js"));
const ref = JSON.parse(readFileSync(path.join(root, "rate-glmm/validate/rate-glmm-reference.json"), "utf8"));

// 8 studies, rates from 0 to 1.75 per unit of person-time: tau2 about 16.
const X = [0, 0, 1, 3, 20, 90, 300, 700], T = [1000, 5000, 800, 600, 900, 700, 500, 400];

test("extreme heterogeneity: the 7-point numbers are kept and the fit is flagged against 31 points", () => {
  const f = G.single(X, T, {});
  assert.equal(f.nAGQ, 7);
  assert.ok(Math.abs(f.estimate - -4.8240) < 5e-4, "7-point estimate unchanged: " + f.estimate);
  assert.ok(Math.abs(f.se - 1.5034) < 5e-4, "7-point SE unchanged: " + f.se);
  const q = f.quadratureCheck;
  assert.ok(q, "the fit carries a quadrature check");
  assert.equal(q.nodes, 31);
  assert.ok(Math.abs(q.estimate - -4.8402) < 5e-4, "31-point estimate " + q.estimate);
  assert.ok(Math.abs(q.se - 1.5228) < 5e-4, "31-point SE " + q.se);
  assert.ok(Math.abs(q.tau2 - 16.307) < 5e-3, "31-point tau2 " + q.tau2);
  assert.equal(q.flagged, true);
  // the same numbers come back when the check is switched off
  const g = G.single(X, T, { quadratureCheck: false });
  assert.equal(g.estimate, f.estimate); assert.equal(g.se, f.se); assert.equal(g.logLik, f.logLik);
  assert.equal(g.quadratureCheck, undefined);
});

test("with 31 points asked for there is nothing to check against", () => {
  const f = G.single(X, T, { nAGQ: 31 });
  assert.equal(f.quadratureCheck, undefined);
});

test("none of the 66 R reference fits is flagged, and their numbers do not move", () => {
  for (const c of ref.cases) {
    const o = { nAGQ: c.nAGQ };
    const run = (extra) => c.kind === "single" ? G.single(c.x, c.t, { ...o, ...extra }) : G.ratio(c.x1, c.t1, c.x2, c.t2, { model: c.model, ...o, ...extra });
    const f = run({}), g = run({ quadratureCheck: false });
    const id = [c.set, c.kind, c.model, c.nAGQ].join("/");
    assert.equal(f.estimate, g.estimate, id); assert.equal(f.se, g.se, id); assert.equal(f.tau2, g.tau2, id); assert.equal(f.logLik, g.logLik, id);
    assert.ok(f.quadratureCheck, id + ": check present");
    assert.equal(f.quadratureCheck.flagged, false, id + ": " + JSON.stringify(f.quadratureCheck));
  }
});

test("rate ratio, CM.EL with huge heterogeneity: Laplace is flagged", () => {
  const x1 = [1, 40, 2, 300, 5, 90], t1 = [1000, 1000, 1000, 1000, 1000, 1000], x2 = [60, 1, 150, 2, 200, 1], t2 = t1;
  const f = G.ratio(x1, t1, x2, t2, { model: "CM.EL", nAGQ: 1 });
  assert.ok(f.quadratureCheck && f.quadratureCheck.nodes === 31);
  assert.equal(f.quadratureCheck.flagged, true, JSON.stringify(f.quadratureCheck));
});
