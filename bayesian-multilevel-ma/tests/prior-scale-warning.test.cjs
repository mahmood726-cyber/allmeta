// The default priors suit log-ratio / SMD scales. On other scales they override the data; the page must say so.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const B = require("../../shared/bayesian-multilevel-ma.js");
const base = [["a", 0.1], ["a", 0.3], ["b", 0.6], ["b", 0.5], ["c", -0.2], ["c", 0.1], ["d", 0.4], ["d", 0.2], ["e", 0.9], ["e", 0.7], ["f", -0.4], ["f", -0.1]];
const at = (scale, shift) => base.map(([cluster, y]) => ({ cluster, y: scale * y + (shift || 0), v: 0.02 * scale * scale }));
const has = (r, rx) => r.ok && r.warnings.some((w) => rx.test(w));

test("SD prior far below the data's spread is named (mean differences with the log-ratio default)", () => {
  const r = B.fit(at(50));
  assert.ok(r.reml.sigma2Between > 100 && r.sigmaBetween.median < 4, "prior really does dominate");
  assert.ok(has(r, /prior on the between-cluster SD/i), r.warnings.join(" | "));
  assert.ok(!has(B.fit(at(50), { sbPrior: { type: "halfnormal", scale: 25 }, swPrior: { type: "halfnormal", scale: 25 }, muPrior: { type: "normal", mean: 0, sd: 500 } }), /prior on/i));
});
test("mu prior far from the data is named", () => {
  assert.ok(has(B.fit(at(1, 120)), /prior on mu/i));
});
test("no warning on the scale the defaults are meant for", () => {
  assert.ok(!has(B.fit(at(1)), /prior on (mu|the)/i));
});
