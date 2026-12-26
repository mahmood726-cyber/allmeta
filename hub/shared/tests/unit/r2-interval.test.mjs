// shared/r2-interval.js against R (validation/metareg-r2-interval/reference.json) and its own invariances.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const P = require("../../../../shared/r2-interval.js");
const ref = JSON.parse(readFileSync(new URL("../../../../validation/metareg-r2-interval/reference.json", import.meta.url), "utf8"));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const run = (s, level) => P.interval(s.y, s.se.map(q => q * q), s.x, level);

test("limits equal the independent R implementation", () => {
  assert.ok(ref.sets.length >= 4);
  for (const s of ref.sets) { const r = run(s); near(r.lo, s.lo, 1e-7, s.name + " lo"); near(r.hi, s.hi, 1e-7, s.name + " hi"); }
});

test("units, shifts and the sign of the moderator do not matter", () => {
  const s = ref.sets[0], a = run(s), b = P.interval(s.y.map(q => 5 - 10 * q), s.se.map(q => 100 * q * q), s.x.map(q => 2000 - 3 * q));
  near(a.lo, b.lo, 1e-8, "lo"); near(a.hi, b.hi, 1e-8, "hi");
});

test("wider level, wider interval, always inside 0 to 1", () => {
  for (const s of ref.sets) { const n = run(s, 0.8), w = run(s, 0.99); assert.ok(0 <= w.lo && w.lo <= n.lo && n.lo <= n.hi && n.hi <= w.hi && w.hi <= 1, s.name); }
});

test("bad input is refused", () => {
  assert.throws(() => P.interval([1, 2, 3], [1, 1, 1], [1, 2, 3]), /4 studies/);
  assert.throws(() => P.interval([1, 2, 3, 4], [1, 1, 1, 1], [2, 2, 2, 2]), /does not vary/);
  assert.throws(() => P.interval([1, 2, 3, 4], [1, 1, 0, 1], [1, 2, 3, 4]), /above 0/);
});
