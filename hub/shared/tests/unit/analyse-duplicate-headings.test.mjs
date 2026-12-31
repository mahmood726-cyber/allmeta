// Moe's evaluation (30 Dec 2026): three columns headed "Std err". The page paired Hedges' g with the first one (the uncorrected SMD's).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const A = createRequire(import.meta.url)("../../../../shared/analyse-my-data.js");
const tab = (h, rows) => A.parseTable([h.join("\t")].concat(rows.map((r) => r.join("\t"))).join("\n"));
const R = [["a", "-0.50", "0.20", "-0.48", "0.19", "-3", "1.1"], ["b", "-0.70", "0.25", "-0.66", "0.24", "-5", "2.0"], ["c", "-0.60", "0.15", "-0.58", "0.14", "-4", "1.5"]];

test("repeated 'Std err' headings: the column beside Hedges' g is taken, with a visible note and medium confidence", () => {
  const t = tab(["Study", "SMD", "Std err", "Hedges g", "Std err", "MD", "Std err"], R), d = A.detect(t);
  assert.equal(d.type, "effect-se"); assert.equal(t.headers[d.mapping.est], "Hedges g"); assert.equal(d.mapping.se, 4); assert.equal(d.confidence, "medium");
  assert.match(d.reasons.join(" "), /same heading as the standard error: column C .*column E .*column G/); assert.match(d.reasons.join(" "), /column E\./);
  const e = A.toEffects(t, d, {}); assert.ok(Math.abs(e.studies[0].vi - 0.19 ** 2) < 1e-12, "the SE of Hedges' g, not of the SMD");
});
test("repeated headings with no single neighbour: nothing is pooled, the page says why", () => {
  const t = tab(["Study", "SMD", "Hedges g", "Std err", "Std err", "Std err"], [["a", "-0.5", "-0.48", "0.20", "0.19", "1.1"], ["b", "-0.7", "-0.66", "0.25", "0.24", "2"], ["c", "-0.6", "-0.58", "0.15", "0.14", "1.5"]]), d = A.detect(t);
  assert.equal(d.type, null); assert.match(d.reasons.join(" "), /does not guess which one belongs/);
});
test("a unique heading is unaffected", () => {
  const d = A.detect(tab(["Study", "yi", "sei"], [["a", "0.1", "0.2"], ["b", "0.2", "0.3"], ["c", "0.3", "0.1"]])); assert.equal(d.type, "effect-se"); assert.equal(d.confidence, "high");
});
