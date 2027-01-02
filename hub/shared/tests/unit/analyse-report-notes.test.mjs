// Moe M2: the exported methods and R script left out the direction of the comparison and the data warnings.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const A = createRequire(import.meta.url)("../../../../shared/analyse-my-data.js");
const run = (txt) => { const t = A.parseTable(txt), d = A.detect(t), fx = A.toEffects(t, d, {}), an = A.analyse(fx, {}); return { t, d, fx, an }; };
const arms = "Study\tIntervention events\tIntervention total\tControl events\tControl total\nA\t10\t100\t20\t100\nB\t8\t90\t15\t95\nB\t7\t85\t14\t90\nC\t5\t60\t9\t58";
test("methods text and R script say which group is first, that benefit direction is not decided, and list the data warnings", () => {
  const { t, d, fx, an } = run(arms), n = A.reportNotes(t, d);
  assert.match(n.direction, /column 'Intervention events' \(first\) with the group in column 'Control events' \(second\)/);
  assert.match(n.direction, /state the direction of benefit yourself/);
  assert.ok(n.warnings.some((w) => /Study label used more than once/.test(w)), JSON.stringify(n.warnings));
  const m = A.methodsText(fx, an, { notes: n });
  assert.match(m, /Data warnings shown by the page when this was analysed/); assert.match(m, /state the direction of benefit yourself/);
  assert.match(A.rScript(t, d, fx, an), /# Each effect compares the group in column 'Intervention events'/);
});
test("a clean table says so instead of staying silent", () => {
  const clean = "Study\tIntervention events\tIntervention total\tControl events\tControl total\nA\t10\t100\t20\t100\nB\t8\t90\t15\t95\nC\t5\t60\t9\t58";
  const { t, d } = run(clean); assert.match(A.reportNotes(t, d).text, /The page showed no data warnings/);
});
