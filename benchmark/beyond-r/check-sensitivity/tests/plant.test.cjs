// Pure parts of the sensitivity test: planting an error, choosing mutation sites, judging an outcome.
const test = require("node:test"), assert = require("node:assert");
const { sites, apply, plantInScript, toleranceOf, judge, compareDisplay, wilson } = require("../plant.cjs");

test("mutation sites are never inside strings, comments, templates or regular expressions", () => {
  const src = "const a = 'x * 2'; // y / 3\n/* 1.5 * 2 */ const r = /a*b/g, t = `p - ${q * 1.96} - z`; const v = s * 0.5;";
  const s = sites(src);
  assert.ok(s.length >= 2);
  for (const m of s) { const at = src.slice(m.pos); assert.ok(/^(\* 0\.5|0\.5)/.test(at), "bad site at: " + at.slice(0, 12)); }
});
test("a mutation changes exactly the chosen token", () => {
  const src = "const v = s * 0.5;", m = sites(src).find(x => x.from === "*");
  assert.equal(apply(src, m), "const v = s / 0.5;");
});
test("only executed code is mutated", () => {
  const src = "a = b * 2.5; c = d * 3.5;";
  assert.ok(sites(src, [[0, 12]]).every(m => m.pos < 12));
});
test("a plant replaces one page value in the script and refuses an ambiguous one", () => {
  const p = plantInScript('chk("mu", 0.1234567, f$b, 1e-6)', 0.1234567, 0.2);
  assert.equal(p, 'chk("mu", 0.2, f$b, 1e-6)');
  assert.equal(plantInScript("x <- c(0.5, 0.5)", 0.5, 0.6), null);
  assert.equal(plantInScript("x <- 1", 0.5, 0.6), null);
});
test("tolerance is read from the row, then the call, then the script's stated default; otherwise unknown", () => {
  assert.equal(toleranceOf({ label: "mu", tol: 1e-5 }, ""), 1e-5);
  assert.equal(toleranceOf({ label: "mu", tol: null }, 'chk("mu", 1.5, f$b, 1e-7)'), 1e-7);
  assert.equal(toleranceOf({ label: "mu", tol: null }, "TOL <- 1e-9  # tight"), 1e-9);
  assert.equal(toleranceOf({ label: "mu", tol: null }, "x <- 1"), null);
});
test("a green or amber verdict on a wrong number is a miss; a check that did not run is neither", () => {
  assert.equal(judge("agree"), "missed"); assert.equal(judge("amber"), "missed");
  assert.equal(judge("disagree"), "caught"); assert.equal(judge("not-run"), "blocked"); assert.equal(judge("timeout"), "blocked");
});
test("a changed display counts as a silent wrong number only when nothing looks broken", () => {
  assert.equal(compareDisplay("Effect 0.50 (0.10 to 0.90)", "Effect 0.51 (0.10 to 0.90)", new Set()).kind, "silent-wrong");
  assert.equal(compareDisplay("Effect 0.50", "Effect NaN", new Set()).kind, "visibly-broken");
  assert.equal(compareDisplay("Effect 0.50", "Effect 0.50", new Set()).kind, "unchanged");
  assert.equal(compareDisplay("t 12 Effect 0.50", "t 13 Effect 0.50", new Set([0])).kind, "unchanged");
});
test("Wilson interval", () => {
  const [lo, hi] = wilson(8, 10); assert.ok(Math.abs(lo - 0.4902) < 1e-3 && Math.abs(hi - 0.9433) < 1e-3);
  assert.deepEqual(wilson(0, 0), [null, null]);
});
