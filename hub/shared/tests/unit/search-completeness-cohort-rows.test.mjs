// search-completeness: how the page reads the registry cohort. AACT study_references and most spreadsheets give one row
// per trial-publication pair, often tab-separated; the page kept only the last PMID of a trial, read a tab-separated line
// as one trial with no publication, and counted a header line as a trial.
import test from "node:test";
import assert from "node:assert/strict";
import { loadPage } from "./helpers/page-vm.mjs";

function assess(cohort, hits, ghosts = "") {
  const p = loadPage("search-completeness/index.html", { shared: ["shared/search-completeness-v1.js"], pick: (s) => /AlmSearchCompleteness\.assess/.test(s) });
  p.el("f-cohort").value = cohort; p.el("f-hits").value = hits; p.el("f-ghosts").value = ghosts;
  return p.ctx.__almSearchCompleteness.run();
}
const cats = (r) => Object.fromEntries(r.perTrial.map((t) => [t.nct, t.category]));

test("one row per trial-publication pair: every PMID of a trial counts", () => {
  const r = assess("NCT00000001, 11111111\nNCT00000001, 22222222\nNCT00000002, 33333333", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1);
  assert.deepEqual(cats(r), { NCT00000001: "found", NCT00000002: "published-not-found" });
  assert.equal(r.perTrial[0].linkedPmids, 2);
});

test("tab- or space-separated lines are read like comma-separated ones", () => {
  for (const sep of ["\t", " ", "; "]) {
    const r = assess(`NCT00000001${sep}11111111\nNCT00000002${sep}33333333`, "11111111 99999999");
    assert.deepEqual(cats(r), { NCT00000001: "found", NCT00000002: "published-not-found" }, JSON.stringify(sep));
    assert.equal(r.linkageRate, 1);
  }
});

test("a header line is not a trial", () => {
  const r = assess("nct_id,pmid\nNCT00000001,11111111\nNCT00000002,", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1); assert.equal(r.sensitivity, 0.5);
});

test("a ghost NCT matches the cohort whatever its letter case", () => {
  const r = assess("NCT00000001,11111111\nnct00000002", "11111111", "NCT00000002");
  assert.deepEqual(cats(r), { NCT00000001: "found", NCT00000002: "ghost" });
});

test("a blank spreadsheet row (only commas) is skipped, as on main, not a crash", () => {
  const r = assess("NCT00000001,11111111\n,\nNCT00000002,22222222\n,,", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1); assert.equal(r.sensitivity, 0.5); assert.equal(r.linkageRate, 1);
});
