// shared/proportion-beyond.js against R (validation/proportion-interval/reference.json) and its own invariances.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const P = require("../../../../shared/proportion-beyond.js");
const ref = JSON.parse(readFileSync(new URL("../../../../validation/proportion-interval/reference.json", import.meta.url), "utf8"));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test("share and limits equal the independent R implementation, 2 to 20 studies", () => {
  assert.ok(ref.sets.length >= 5);
  for (const s of ref.sets) {
    const r = P.analyse(s.y, s.se, { c: s.c });
    for (const f of ["est", "lo", "hi"]) near(r[f], s[f], 1e-7, `${s.name} ${f}`);
    // 200 equal-probability points of tau^2 are enough: 4000 points change nothing visible
    ["est", "lo", "hi"].forEach((f, i) => near(r[f], s.fine[i], 0.002, `${s.name} ${f}, 4000 points`));
  }
});

test("below is the complement of above; the units and the sign of the effect do not matter", () => {
  const { y, se } = ref.sets[1], a = P.analyse(y, se, { c: 0.3 }), b = P.analyse(y, se, { c: 0.3, tail: "below" });
  near(a.est + b.est, 1, 1e-12, "est"); near(a.lo + b.hi, 1, 1e-12, "limits"); near(a.hi + b.lo, 1, 1e-12, "limits");
  const m = P.analyse(y.map(v => -1000 * v), se.map(v => 1000 * v), { c: -300, tail: "below" });
  for (const f of ["est", "lo", "hi"]) near(m[f], a[f], 1e-9, f);
});

test("wider level, wider interval; limits stay in 0 to 1; identical effects do not break it", () => {
  const { y, se } = ref.sets[1], n = P.analyse(y, se, { c: 0.3, level: 0.9 }), w = P.analyse(y, se, { c: 0.3, level: 0.99 });
  assert.ok(w.lo <= n.lo && n.hi <= w.hi && w.lo >= 0 && w.hi <= 1);
  const same = P.analyse([1, 1, 1], [0.1, 0.1, 0.1], { c: 0 });
  assert.equal(same.pTau0, 1); assert.equal(same.lo, 1); assert.equal(same.hi, 1);
});

test("bad input is refused", () => {
  assert.throws(() => P.analyse([1], [0.1], { c: 0 }), /2 studies/);
  assert.throws(() => P.analyse([1, 2], [0.1, 0], { c: 0 }), /above 0/);
  assert.throws(() => P.analyse([1, 2], [0.1, 0.1], { c: NaN }), /threshold/);
});
