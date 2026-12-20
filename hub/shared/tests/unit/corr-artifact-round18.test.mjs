// Round 18 fixes on the range-restriction / measurement-error panel (correlation-ma/artifact-*.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const A = require(path.join(root, "correlation-ma", "artifact-core.js"));
const ui = fs.readFileSync(path.join(root, "correlation-ma", "artifact-ui.js"), "utf8");

test("an item count below 2 is refused (alpha with one item)", () => {
  const p = A.parse("label,r,n,rxx,ryy,ux,uy,kx,ky\nA,0.3,100,0.8,0.8,0.7,0.7,1,10\nB,0.2,120,0.8,0.8,0.7,0.7,5,10");
  assert.equal(p.studies.length, 1);
  assert.equal(p.rejected.length, 1);
  assert.match(p.rejected[0].reason, /item count.*2 or more|2 or more.*item/i);
  const q = A.parse("label,r,n,rxx,ryy,ux,uy,kx,ky\nA,0.3,100,0.8,0.8,0.7,0.7,5,0\n");
  assert.equal(q.studies.length, 0);
});

test("CSV cells that start with = + - @ tab or CR are guarded", () => {
  const studies = [{ label: "=HYPERLINK(\"x\")", r: 0.3, n: 100, rxx: 0.8, ryy: 0.8 }, { label: "+cmd", r: 0.2, n: 120, rxx: 0.8, ryy: 0.8 },
    { label: "-1+1", r: 0.25, n: 90, rxx: 0.8, ryy: 0.8 }, { label: "@SUM", r: 0.22, n: 95, rxx: 0.8, ryy: 0.8 }];
  const res = A.ma(studies, { type: "meas" });
  const csv = A.csv(res, []);
  for (const lab of ["=HYPERLINK", "+cmd", "-1+1", "@SUM"]) {
    assert.ok(!csv.includes('"' + lab) || csv.includes('"\'' + lab), lab + " is not guarded");
    assert.ok(!new RegExp('(^|\\n)"' + lab.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(csv), lab + " starts a cell unguarded");
  }
});

test("page texts: R-code heading, exact-psychmeta option, item counts for alpha only", () => {
  assert.ok(ui.includes("R code (psychmeta); it prints the package's values, see the note above"));
  assert.ok(ui.includes("Exactly as psychmeta 2.7.0 prints them, except iterative weights (ML, REML, PM, EB)"));
  assert.match(ui, /item counts apply to alpha only/i);
});
