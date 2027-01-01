// Moe U1: a misspelt study heading must not silently turn repeated studies into independent ones.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const A = createRequire(import.meta.url)("../../../../shared/analyse-my-data.js");
const run = (head, rows) => { const t = A.parseTable([head.join("\t")].concat(rows.map((r) => r.join("\t"))).join("\n")), d = A.detect(t); return { t, d, f: A.validate(t, d) }; };
const rows = [["Smith 2001", "0.5", "0.1"], ["Smith 2001", "0.4", "0.12"], ["Jones 2003", "0.3", "0.1"], ["Jones 2003", "0.35", "0.11"], ["Lee 2005", "0.6", "0.2"]];
test("a misspelt study heading with repeated values warns and names the column and the line to add", () => {
  const { f } = run(["Authots", "Effect", "SE"], rows);
  const w = f.find((x) => x.code === "STUDY_COLUMN_NOT_FOUND");
  assert.ok(w, "expected STUDY_COLUMN_NOT_FOUND");
  assert.match(w.msg, /'Authots' has 5 rows but only 3 different values/);
  assert.match(w.msg, /# columns: kind="effect" label="Authots"/);
});
test("the correctly spelt heading does not trigger it", () => {
  assert.equal(run(["Authors", "Effect", "SE"], rows).f.some((x) => x.code === "STUDY_COLUMN_NOT_FOUND"), false);
});
test("no text column at all (just numbers) does not trigger it", () => {
  assert.equal(run(["Effect", "SE"], rows.map((r) => r.slice(1))).f.some((x) => x.code === "STUDY_COLUMN_NOT_FOUND"), false);
});
