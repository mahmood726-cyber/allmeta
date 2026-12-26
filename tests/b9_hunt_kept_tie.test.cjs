// citation-dedup review finding (#850, fix 13, minor): when two copies were equally complete the kept record was
// the earliest pasted, so the cleaned set still depended on input order. Ties now go to a content key
// (DOIs, normalised title, surname, year, id), so the same record is kept for every input order.
//   node --test tests/b9_hunt_kept_tie.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const T = "Dapagliflozin in patients with heart failure and reduced ejection fraction";
const A = { id: "embase-7", title: T, authors: "McMurray JJV", year: "2019", journal: "N Engl J Med", doi: "10.1056/NEJMoa1911303" };
const B = { id: "medline-3", title: T + ".", authors: "McMurray JJ", year: "2019", journal: "The New England journal of medicine", doi: "10.1056/NEJMoa1911303" };

test("equally complete copies: the same record is kept whatever the input order", () => {
  const dedup = loadPage().get("dedup");
  const kept = [[A, B], [B, A]].map(rs => { const g = dedup(rs, 0.85, 0, "yes"); assert.strictEqual(g.length, 1); return rs[g[0][0]].id; });
  assert.strictEqual(kept[0], kept[1]);
});
