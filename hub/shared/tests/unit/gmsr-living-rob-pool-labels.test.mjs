// Ratings typed the way RoB 2 and ROBINS-I print them ("Some concerns",
// "Serious", "No information"). The engine reads them (and refuses a rating it
// does not know); the page's note under the table must agree with it and not
// say "counted as no bias" about a rating that was counted with its bias.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("../../../../shared/ma-core.js");
require("../../../../shared/living-rob-pool.js");
const L = globalThis.AlmLivingRoB;

test("printed RoB 2 and ROBINS-I labels carry the same bias as their short forms", () => {
  const want = { "Some concerns": 0.25, "some-concerns": 0.25, " SOME_CONCERNS ": 0.25, Moderate: 0.25,
    Serious: 0.5, Critical: 0.5, "No information": 0.25, "Very high": 0.7, Low: 0, High: 0.5, "High risk": 0.5 };
  for (const [label, bias] of Object.entries(want)) {
    assert.equal(L.isKnownRob(label), true, label);
    assert.equal(L.biasFromRob(label), bias, label);
  }
});

test("labels are matched whole: a rating that only starts like a known one stays unknown", () => {
  for (const label of ["Somewhat low", "Highly uncertain", "constructor", "__proto__", ""]) {
    assert.equal(L.isKnownRob(label), false, label);
    assert.equal(L.biasFromRob(label), 0, label);
  }
});

test("a custom map keyed with the typed spelling still works", () => {
  assert.equal(L.biasFromRob("some concerns", { "some concerns": 0.4 }), 0.4);
});
