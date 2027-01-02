// Moe M3-M6: a clinical-importance line, a caution for Egger with standardised effects, notes for subgroups of one or two studies,
// and questions (never assumptions) about a shared control group.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const R = createRequire(import.meta.url), A = R("../../../../shared/analyse-my-data.js"), M = R("../../../../shared/analyse-moderators.js");
const run = (txt, measure) => { const t = A.parseTable(txt), d = A.detect(t), fx = A.toEffects(t, d, { measure }), an = A.analyse(fx, {}); return { t, d, fx, an }; };
const codes = (txt) => { const t = A.parseTable(txt), d = A.detect(t); return A.validate(t, d).map((f) => f.code); };
const H = "Study\tIntervention events\tIntervention total\tControl events\tControl total\n";
test("M3: the interpretation carries a clinical-importance caution", () => {
  const x = run(H + "A\t10\t100\t20\t100\nB\t8\t90\t15\t95\nC\t5\t60\t9\t58\nD\t12\t120\t22\t118"), t = A.interpret(x.fx, x.an).join(" ");
  assert.match(t, /Statistical significance is not clinical importance/);
});
test("M4: shared control values, bracket-only name differences and fractional group sizes are raised as questions, and nothing is dropped", () => {
  const txt = H + "Smith (low)\t5\t50\t20\t100\nSmith (high)\t8\t50\t20\t100\nJones\t7\t60\t12\t80\nLee\t4\t40\t9\t45";
  const c = codes(txt); assert.ok(c.includes("SHARED_CONTROL_VALUES") && c.includes("NAMES_DIFFER_IN_BRACKETS"), c.join());
  const t = A.parseTable(txt), d = A.detect(t), f = A.validate(t, d).find((q) => q.code === "SHARED_CONTROL_VALUES");
  assert.match(f.msg, /Is one control group shared/); assert.match(f.msg, /Nothing has been changed/); assert.equal(A.toEffects(t, d, {}).studies.length, 4);
  const cont = "Study\tm1\tsd1\tn1\tm0\tsd0\tn0\nA\t10\t2\t30\t12\t2.1\t11.5\nB\t9\t2\t40\t11\t2.2\t41\nC\t8\t3\t20\t11\t2.5\t22";
  assert.ok(codes(cont).includes("FRACTIONAL_N"));
  assert.deepEqual(codes(H + "A\t10\t100\t20\t100\nB\t8\t90\t15\t95\nC\t5\t60\t9\t58").filter((x) => /SHARED|BRACKETS|FRACTIONAL/.test(x)), []);
});
test("M5: an asymmetry-test caution for standardised effects with 10 or more studies", () => {
  const rows = Array.from({ length: 12 }, (_, i) => `S${i}\t${(0.3 + 0.02 * i).toFixed(2)}\t${(0.1 + 0.01 * i).toFixed(2)}`).join("\n");
  const a = A.parseTable("Study\tSMD\tSE\n" + rows), d = A.detect(a), fx = A.toEffects(a, d, { measure: "SMD" }), an = A.analyse(fx, {});
  assert.match(JSON.stringify(A.recommend(d, fx, an, [])), /Egger's test can raise false alarms/);
});
test("M6: subgroups of one or two studies are named", () => {
  const n = M.smallGroupNote([{ name: "A", k: 1 }, { name: "B", k: 5 }, { name: "C", k: 2 }]);
  assert.match(n, /'A' \(1 study\), 'C' \(2 studies\)/); assert.equal(M.smallGroupNote([{ name: "B", k: 5 }]), "");
});
