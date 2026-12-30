// Sweep 30 Dec 2026, test 8: the columns the page chose must be visible in what it exports, and an R check must not be described as verifying them.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const A = createRequire(import.meta.url)("../../../../shared/analyse-my-data.js");
const tab = (h, rows) => A.parseTable([h.join("\t")].concat(rows.map((r) => r.join("\t"))).join("\n"));
const R = [["a", "-0.50", "0.20", "-0.48", "0.19", "-3", "1.1"], ["b", "-0.70", "0.25", "-0.66", "0.24", "-5", "2.0"], ["c", "-0.60", "0.15", "-0.58", "0.14", "-4", "1.5"]];
const run = () => { const t = tab(["Study", "SMD", "Std err", "Hedges g", "Std err", "MD", "Std err"], R), d = A.detect(t), fx = A.toEffects(t, d, {}), an = A.analyse(fx, {}); return { t, d, fx, an }; };

test("the R script names the source columns of the pooled values", () => {
  const { t, d, fx, an } = run(), s = A.rScript(t, d, fx, an).split("# Exploratory")[0];
  assert.match(s, /Columns read from the table: .*effect: "Hedges g" \(column 4\).*standard error: "Std err" \(column 5\)/);
});
test("the methods paragraph names the columns, and an R check is not said to cover them", () => {
  const { t, d, fx, an } = run(), cols = A.columnsUsed(t, d);
  const m = A.methodsText(fx, an, { verified: true, columns: cols });
  assert.match(m, /Values were read from the columns .*"Hedges g"/);
  assert.match(m, /arithmetic only, not whether these were the right columns/);
  assert.doesNotMatch(A.methodsText(fx, an, { verified: false, columns: cols }), /checked in the browser against R/);
});
