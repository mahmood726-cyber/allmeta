// Misleading output on plausible input: a mistyped inclusion value, and the "same direction" sentence.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../../shared/vibration-of-effects.js");

const DATA = V.parseTable("study,yi,vi,size\nA,0.1,0.02,Large\nB,0.2,0.03,small\nC,0.5,0.02,small\nD,0.4,0.02,NA");

test("an inclusion value that no study has is reported, not silently run as a duplicate of 'all'", () => {
  // 'large' matches nothing (the data say 'Large'): 'exclude large' repeated the 'all' specifications without a word
  for (const f of ["size: all | exclude large", "size: all | only large", "size: all | exclude small,large", "size: exclude NA"]) {
    const r = V.run(DATA, { inclusion: V.parseFactors(f), models: ["FE"] });
    assert.ok(r.notes.some((n) => /no study has the value '(large|NA)'.*Values: Large, small/.test(n)), f + ": " + r.notes.join("; "));
  }
  const r = V.run(DATA, { inclusion: V.parseFactors("size: all | exclude Large | only small"), models: ["FE"] });
  assert.deepEqual(r.specs.map((s) => s.k), [4, 3, 2]);
  assert.ok(!r.notes.some((n) => /no study has the value/.test(n)));
});

test("the direction sentence never says all estimates agree when some point the other way", () => {
  // 20 estimates, one below 0: the interpolated 1st percentile is above 0, so there is no Janus effect,
  // but 5% of the analyses do point the other way
  const est = [-0.001].concat(Array.from({ length: 19 }, (_, i) => 0.1 + i / 100));
  const P1 = V.quantile7(est, 0.01);
  assert.ok(P1 > 0);
  const s = V.directionText({ janus: false, shareBelow: 1 / 20, shareAbove: 19 / 20, shareAt: 0 }, "1");
  assert.match(s, /5\.0%.*below 1.*95\.0%.*above/); assert.doesNotMatch(s, /same way/);
  assert.match(V.directionText({ janus: false, shareBelow: 1, shareAbove: 0, shareAt: 0 }, "1"), /All of them point below 1/);
  assert.match(V.directionText({ janus: true, shareBelow: 0.5, shareAbove: 0.5, shareAt: 0 }, "0"), /Janus effect/);
});

test("the plot limits do not overflow the call stack on a grid raised above 125,000 specifications", () => {
  const html = require("fs").readFileSync(require("path").join(__dirname, "..", "index.html"), "utf8");
  assert.doesNotMatch(html, /Math\.(min|max)\.apply\(null, [xy]s\)/);
});

test("the page does not say refused specifications are in the denominator: the percentages are of the fitted ones", () => {
  const html = require("fs").readFileSync(require("path").join(__dirname, "..", "index.html"), "utf8");
  const r = V.run(V.parseTable("study,ai,n1i,ci,n2i\nA,1,10,2,10\nB,0,12,3,11"), { cc: ["0.5", "drop"], models: ["FE"] });
  assert.equal(r.nRefused, 1); assert.equal(r.nFit, 1); assert.equal(r.summary.shareBelow, 1);   // 1 of 1 fitted, not 1 of 2
  assert.doesNotMatch(html, /kept in the denominator/);
  assert.match(html, /percentages are of the fitted specifications/);
});
