// crossed-ma/struct.js profile intervals must not stop early when the fitted variances are not a valid start at
// another correlation (the fit then failed and the failure was read as the interval edge, so the limit was too narrow).
// Reference: metafor 4.8 confint(rma.mv(..., struct = "HCS"), rho = 1 / tau2 = k); crossed-ma/validate/profile-limits-reference.*
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "crossed-ma/struct.js"));
const ref = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/profile-limits-reference.json"), "utf8"));

for (const c of ref.cases) {
  test(`${c.set} HCS/REML ${c.kind}${c.kind === "tau2" ? c.k : ""}: profile limits agree with metafor confint()`, () => {
    const d = ref.sets[c.set];
    const f = G.fit({ yi: d.yi, vi: d.vi, inner: d.inner, outer: d.outer, struct: "HCS", method: "REML" });
    const idx = c.kind === "rho" ? f.params.findIndex((p) => p.kind === "rho") : c.k - 1;
    const r = f.profileInterval(idx);
    const scale = c.kind === "rho" ? 1 : Math.max(f.params[idx].estimate, 1e-3);
    assert.ok(Math.abs(r.lower - c.lower) / scale < 2e-3, `lower: page ${r.lower}, metafor ${c.lower}`);
    assert.ok(Math.abs(r.upper - c.upper) / Math.max(scale, Math.abs(c.upper)) < 2e-3, `upper: page ${r.upper}, metafor ${c.upper}`);
    // g11 agrees with the printed limits, but recovery finds a likelihood above
    // the unrestricted fit: those limits do not have a valid reference maximum.
    assert.equal(r.unreliable, c.set === "g11");
  });
}
