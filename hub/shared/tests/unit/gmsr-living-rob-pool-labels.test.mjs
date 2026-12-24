// Ratings typed the way RoB 2 and ROBINS-I print them ("Some concerns",
// "Serious", "No information") were not in the bias map and counted as no
// bias (weight 1). They are now matched whole after reading spaces as hyphens.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("../../../../shared/ma-core.js");
require("../../../../shared/living-rob-pool.js");
const L = globalThis.AlmLivingRoB;

test("printed RoB 2 and ROBINS-I labels carry the same bias as their short forms", () => {
  assert.equal(L.biasFromRob("Some concerns"), 0.25);
  assert.equal(L.biasFromRob("some-concerns"), 0.25);
  assert.equal(L.biasFromRob(" SOME_CONCERNS "), 0.25);
  assert.equal(L.biasFromRob("Moderate"), 0.25);
  assert.equal(L.biasFromRob("Serious"), 0.5);
  assert.equal(L.biasFromRob("Critical"), 0.5);
  assert.equal(L.biasFromRob("No information"), 0.25);
  assert.equal(L.biasFromRob("Very high"), 0.7);
  assert.equal(L.biasFromRob("Low"), 0);
  assert.equal(L.biasFromRob("High"), 0.5);
});

test("labels are matched whole: a rating that only starts like a known one stays unknown", () => {
  assert.equal(L.biasFromRob("Somewhat low"), 0);
  assert.equal(L.biasFromRob("Highly uncertain"), 0);
  assert.ok(!Object.prototype.hasOwnProperty.call(L.DEFAULT_BIAS_MAP, L.robKey("Somewhat low")));
});

test("a custom map keyed with the typed spelling still works", () => {
  assert.equal(L.biasFromRob("some concerns", { "some concerns": 0.4 }), 0.4);
});
