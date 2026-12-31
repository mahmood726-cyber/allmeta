// Moe U4: a prediction interval shown as "-1.22 to 0.00" hid that it crosses zero.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const A = createRequire(import.meta.url)("../../../../shared/analyse-my-data.js");
test("a limit just above zero is not shown as 0.00, and an interval that spans no effect says so", () => {
  const t = A.piText({ lo: -1.2234, hi: 0.00043 }, 0);
  assert.doesNotMatch(t, /\b0\.00\b/);
  assert.match(t, /to 0\.00043/);
  assert.match(t, /includes 0, no effect/);
});
test("an interval that stays on one side makes no such remark", () => {
  assert.doesNotMatch(A.piText({ lo: 0.21, hi: 0.95 }, 0), /includes/);
  assert.match(A.piText({ lo: 0.4, hi: 2.5 }, 1), /includes 1, no effect/);
});
test("the interpretation text uses digits that fit the prediction interval, not the CI's", () => {
  const t = A.parseTable("Study\tEffect\tSE\na\t-0.50\t0.02\nb\t-0.40\t0.02\nc\t-0.60\t0.02\nd\t-0.20\t0.02\ne\t-0.9\t0.02");
  const d = A.detect(t), fx = A.toEffects(t, d, {}), an = A.analyse(fx, {});
  const txt = A.interpret(fx, an).join(" "), m = /prediction interval[^.]*?is (-?[\d.e-]+) to (-?[\d.e-]+)/.exec(txt);
  assert.ok(m, txt); assert.ok(Math.abs(Number(m[1]) - an.shown.pi.lo) < 0.5 * Math.pow(10, -(m[1].split(".")[1] || "").length) + 1e-12);
});
