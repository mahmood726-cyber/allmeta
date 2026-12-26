// citation-dedup review (Codex, #850): the kept-record completeness score counted any non-empty DOI cell, so a copy
// whose DOI cell held a placeholder ("NA") tied with the copy carrying the real DOI and, by the content tie-break,
// was KEPT: the cleaned CSV lost the DOI. Only a real DOI (normDOIs) counts as a filled DOI.
//   node --test tests/b9_hunt_kept_doi_na.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const T = "Empagliflozin, cardiovascular outcomes, and mortality in type 2 diabetes";
const rec = (id, doi) => ({ id, title: T, authors: "Zinman B", year: "2015", journal: "N Engl J Med", doi });

for (const ph of ["NA", "-", "none", "PMID:26378978"]) test(`the copy with the real DOI is kept over one with "${ph}", in either order`, () => {
  const dedup = loadPage().get("dedup");
  for (const rs of [[rec("a", "10.1000/example"), rec("b", ph)], [rec("b", ph), rec("a", "10.1000/example")]]) {
    const g = dedup(rs, 0.85, 0, "yes");
    assert.strictEqual(g.length, 1);
    assert.strictEqual(rs[g[0][0]].doi, "10.1000/example");
  }
});
