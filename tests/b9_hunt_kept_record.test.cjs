// citation-dedup bug hunt: in every duplicate cluster the record KEPT (shown "[KEEP]", written to the cleaned CSV,
// listed first by window.__almDedup) was simply the one that came first in the pasted list. When that copy was the
// poorer one -- e.g. a conference/database record with no DOI, journal or authors, pasted before the full journal
// record -- the cleaned CSV silently lost the DOI and other metadata that the dropped duplicate had.
// R comparator: revtools::extract_unique_references() keeps, from each duplicate group, the entry with the most
// non-missing fields; ASySD likewise retains the most complete record (and can merge fields). The page now keeps
// the most complete record (title, authors, year, journal, DOI; ties -> earliest in the input), so the cleaned
// export never has less metadata than the best copy -- regardless of input order.
//   node --test tests/b9_hunt_kept_record.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const SPARSE = "R1,Cardiovascular outcomes with empagliflozin in type 2 diabetes,Zinman B,2015,,";
const FULL = "R2,Cardiovascular outcomes with empagliflozin in type 2 diabetes,Zinman B; Wanner C; Lachin JM,2015,N Engl J Med,10.1056/NEJMoa1504720";

test("the cleaned CSV keeps the DOI-bearing, complete record even when the sparse copy came first", () => {
  const p = loadPage();
  const st = p.run(SPARSE + "\n" + FULL);
  assert.strictEqual(st.groups.length, 1);
  const csv = p.exportClean().split("\n");
  assert.strictEqual(csv.length, 2, "header + one record");
  assert.ok(csv[1].startsWith("R2,"), "kept record is R2, got: " + csv[1]);
  assert.ok(csv[1].includes("10.1056/NEJMoa1504720"), "DOI is kept");
});

test("the kept record does not depend on input order", () => {
  const p = loadPage();
  const a = p.get("__almDedupRun = (recs) => window.__almDedup(recs, { threshold: 0.85, requireAuthor: 'yes', yearTol: 1 })");
  const parse = p.get("parseInput");
  const fwd = a(parse(SPARSE + "\n" + FULL, "csv")).clusters[0][0];
  const rev = a(parse(FULL + "\n" + SPARSE, "csv")).clusters[0][0];
  assert.strictEqual(fwd, "R2");
  assert.strictEqual(rev, "R2");
});

test("the [KEEP] marker in the results list is on the record that is exported", () => {
  const p = loadPage();
  p.run(SPARSE + "\n" + FULL);
  const groupsEl = p.el("groups");
  const recs = groupsEl.children[0].children.slice(1); // [h3, rec, rec]
  const kept = recs.filter(r => / kept$|^rec kept/.test(r.className));
  assert.strictEqual(kept.length, 1);
  assert.ok(kept[0].children[1].textContent.startsWith("[KEEP] R2"), kept[0].children[1].textContent);
});

test("controls: equally complete duplicates keep the earliest; singletons unchanged", () => {
  const p = loadPage();
  const st = p.run("A1,Statin therapy after stroke,Lee K,2020,BMJ,\nA2,Statin therapy after stroke,Lee K,2020,BMJ,\nA3,Unrelated qualitative study of nurses,Ng A,2019,JAMA,");
  assert.strictEqual(st.groups.length, 2);
  const csv = p.exportClean().split("\n");
  assert.deepStrictEqual(csv.slice(1).map(l => l.split(",")[0]).sort(), ["A1", "A3"]);
});
