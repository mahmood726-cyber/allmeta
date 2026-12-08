// citation-dedup review finding (#850, fix 14): the "different DOIs never cluster" guard treated any non-empty DOI
// cell as a DOI. Placeholders that R and Covidence exports write into empty cells ("NA", "-", "N/A", "none") or a
// PMID typed in the DOI column then counted as a DIFFERENT DOI, so exact duplicates (same title, authors, year,
// journal) were no longer merged. A cell holding two DOIs ("10.x/a; 10.x/b") likewise blocked a copy carrying
// either one of them.
// A DOI is "10." + registrant code + "/" + suffix (DOI Handbook 2.2); anything else in the column is not a DOI and
// is ignored for matching. A multi-DOI cell matches any record sharing one of its DOIs.
//   node --test tests/b9_hunt_doi_placeholder.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const T = "Empagliflozin, cardiovascular outcomes, and mortality in type 2 diabetes";
const rec = (id, doi) => ({ id, title: T, authors: "Zinman B", year: "2015", journal: "N Engl J Med", doi });

for (const ph of ["NA", "-", "N/A", "none", "PMID:26378978", "26378978"]) {
  test(`DOI cell "${ph}" is not a DOI: exact duplicate of a DOI-carrying record still merges`, () => {
    const dedup = loadPage().get("dedup");
    assert.strictEqual(dedup([rec("a", ph), rec("b", "10.1056/NEJMoa1504720")], 0.85, 0, "yes").length, 1);
    assert.strictEqual(dedup([rec("a", ph), rec("b", ph)], 0.85, 0, "yes").length, 1);
  });
}

test("normDOI returns empty for non-DOIs and keeps real DOIs", () => {
  const normDOI = loadPage().get("normDOI");
  for (const ph of ["NA", "-", "n/a", "none", "PMID:26378978", "26378978", "doi"]) assert.strictEqual(normDOI(ph), "", ph);
  assert.strictEqual(normDOI("https://doi.org/10.1056/NEJMoa1504720"), "10.1056/nejmoa1504720");
});

test("a cell with two DOIs merges with a copy carrying either one, and still not with a third DOI", () => {
  const dedup = loadPage().get("dedup");
  assert.strictEqual(dedup([rec("a", "10.1056/NEJMoa1504720; 10.1056/NEJMoa1504720x"), rec("b", "10.1056/nejmoa1504720x")], 0.85, 0, "yes").length, 1);
  assert.strictEqual(dedup([rec("a", "10.1056/a1, 10.1056/a2"), rec("b", "10.1056/a1")], 0.85, 0, "yes").length, 1);
  assert.strictEqual(dedup([rec("a", "10.1056/a1; 10.1056/a2"), rec("b", "10.1056/a3")], 0.85, 0, "yes").length, 2);
});
