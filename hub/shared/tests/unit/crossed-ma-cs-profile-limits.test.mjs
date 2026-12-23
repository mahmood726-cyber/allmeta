// CS/REML profile limits for rho and tau2 on three simulated data sets (pc2, metafor 5.2.1 confint(); files in
// crossed-ma/validate/cs-cases). Before the fix the lower limit of rho stopped early (-0.6244, -0.3166, -0.9179).
// Case 20: confint() prints -0.3457 but its own likelihood drop there is 1.7046 (target 1.921); the right limit is
// -0.3517 (drop 1.92118), so that value is the expectation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "crossed-ma/struct.js"));
const load = (n) => {
  const rows = readFileSync(path.join(root, `crossed-ma/validate/cs-cases/c${n}.csv`), "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
  return { yi: rows.map((r) => +r[0]), vi: rows.map((r) => +r[1]), inner: rows.map((r) => r[2]), outer: rows.map((r) => r[3]) };
};
const cases = [
  { n: 0, rhoLo: -0.7476767862, rhoHi: -0.2128376686, tauHi: 0.2125195439 },
  { n: 20, rhoLo: -0.3517, rhoHi: -0.03248281128, tauHi: 2.201851959 },
  { n: 42, rhoLo: -1, rhoHi: -0.02326234874, tauHi: 0.2364626384 },
];
for (const c of cases) {
  test(`case ${c.n} CS/REML: profile limits of rho and tau2`, () => {
    const f = G.fit({ ...load(c.n), struct: "CS", method: "REML" });
    const ir = f.params.findIndex((p) => p.kind === "rho");
    const r = f.profileInterval(ir);
    assert.ok(Math.abs(r.lower - c.rhoLo) < 2e-3, `rho lower: page ${r.lower}, expected ${c.rhoLo}`);
    assert.ok(Math.abs(r.upper - c.rhoHi) < 2e-3, `rho upper: page ${r.upper}, expected ${c.rhoHi}`);
    const t = f.profileInterval(0);
    assert.ok(Math.abs(t.upper - c.tauHi) / c.tauHi < 2e-3, `tau2 upper: page ${t.upper}, expected ${c.tauHi}`);
    assert.equal(r.unreliable, false);
  });
}
