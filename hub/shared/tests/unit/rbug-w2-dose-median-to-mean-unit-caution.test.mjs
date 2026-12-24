// median-to-mean, "More methods" panel: QE and MLN follow R estmeansd, whose numerical fits depend on the size of the
// numbers, so the mean and SD do not scale exactly with the measurement unit (rbug-w2-dose-median-to-mean-unit.test.mjs).
// Decision of 24 Dec 2026: keep the estmeansd numbers and add a visible unit caution on the rows where it matters.
// For each QE / MLN row the panel also fits the same summaries in units of their median (a unit-free input) and
// scales the result back; when mean or SD differs from the shown value by more than 1e-3 of that SD, the row gets a
// note with both numbers (and r.unitCheck), and the panel's status line counts such rows. No note otherwise.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
globalThis.window = globalThis;
const FN = require(path.join(root, "median-to-mean/fivenum-engine.js"));
const B = require(path.join(root, "median-to-mean/fivenum-batch.js"));
const base = [
  { study: "A", min: 2, q1: 5, median: 8, q3: 12, max: 30, n: 40 },
  { study: "B", q1: 5, median: 8, q3: 12, n: 60 },
  { study: "C", min: 2, median: 8, max: 30, n: 25 },
  { study: "D", min: 1, q1: 4, median: 6, q3: 9, max: 14, n: 200 },
];
const KEYS = ["min", "q1", "median", "q3", "max"];
const studies = (c) => base.map((s, i) => { const o = { study: s.study, n: s.n, line: i + 2, warnings: [] }; KEYS.forEach((k) => { o[k] = k in s ? s[k] * c : NaN; }); return o; });
const run = (method, c) => B.analyse(studies(c), { meanMethod: method, sdMethod: method, test: false, transf: false });
const engine = (method, c) => FN.fivenumRows(studies(c).map((s) => ({ min: s.min, q1: s.q1, median: s.median, q3: s.q3, max: s.max, n: s.n, dist: "norm" })), { method: [method, method], test: false, transf: false }).rows;
const NOTE = /depends on the unit of measurement/;

for (const method of ["qe", "mln"]) for (const c of [1, 1e-4, 100]) {
  test(`${method}, unit x${c}: shown mean and SD stay the estmeansd values`, () => {
    const res = run(method, c), e = engine(method, c);
    res.rows.forEach((r, i) => { assert.equal(r.mean, e[i].mean); assert.equal(r.sd, e[i].sd); });
  });
  test(`${method}, unit x${c}: a row has the caution exactly when the unit-free fit differs by more than 1e-3 of its SD`, () => {
    const res = run(method, c);
    res.rows.forEach((r) => {
      assert.ok(r.unitCheck, `${r.study}: no unit check`);
      const u = r.unitCheck, gap = Math.max(Math.abs(r.mean - u.mean), Math.abs(r.sd - u.sd)) / u.sd;
      assert.ok(Math.abs(gap - u.gap) <= 1e-12 * Math.max(1, gap));
      assert.equal(u.differs, gap > 1e-3);
      assert.equal(r.notes.some((t) => NOTE.test(t)), u.differs, `${r.study}: gap ${gap}`);
    });
    assert.equal(res.unitDependent, res.rows.filter((r) => r.unitCheck.differs).length);
  });
}
test("the unit-free comparison value itself scales with the unit (x1e-4, x100) to 1e-9", () => {
  for (const method of ["qe", "mln"]) {
    const a = run(method, 1).rows;
    for (const c of [1e-4, 100]) run(method, c).rows.forEach((r, i) => {
      assert.ok(Math.abs(r.unitCheck.mean / c - a[i].unitCheck.mean) <= 1e-9 * Math.abs(a[i].unitCheck.mean) && Math.abs(r.unitCheck.sd / c - a[i].unitCheck.sd) <= 1e-9 * a[i].unitCheck.sd,
        `${method} x${c} ${r.study}: ${r.unitCheck.mean / c} / ${r.unitCheck.sd / c} against ${a[i].unitCheck.mean} / ${a[i].unitCheck.sd}`);
    });
  }
});
test("qe: at least one row is cautioned in units 10,000 times smaller, where the shown mean moves (9.83 becomes 9.27)", () => {
  const r = run("qe", 1e-4);
  assert.ok(r.unitDependent >= 1);
  assert.ok(r.rows[0].unitCheck.differs);
  assert.ok(Math.abs(r.rows[0].unitCheck.mean / 1e-4 - 9.8316) < 1e-3);
  assert.match(r.rows[0].notes.join("; "), /in units of the median/);
});
test("qe, entered unit, five-number row A: shown and unit-free values agree, so no caution", () => {
  const r = run("qe", 1).rows[0];
  assert.equal(r.unitCheck.differs, false);
  assert.ok(!r.notes.some((t) => NOTE.test(t)));
});
test("closed-form methods and Box-Cox scale exactly: no unit check, no caution", () => {
  for (const method of ["default", "wan2014", "bc"]) {
    const res = run(method, 1e-4);
    res.rows.forEach((r) => { assert.equal(r.unitCheck, null); assert.ok(!r.notes.some((t) => NOTE.test(t))); });
    assert.equal(res.unitDependent, 0);
  }
});
test("the caution is carried into the CSV export", () => {
  assert.match(B.toCSV(run("qe", 1e-4)), /depends on the unit of measurement/);
});
