// Codex re-review of #850 @2b4bdf08 (citation-dedup):
//  1. Same title/authors/year; copy "good" has the DOI but no journal, copy "bad" has a journal but DOI "NA". Both
//     scored 4 filled fields and the content tie-break kept "bad", so the cleaned CSV lost the DOI. A real DOI is
//     what makes a kept record citable and matchable, so a copy with a valid DOI is kept first, then completeness.
//  2. An unclosed quote (`A,"First study,Lee K,2020,J,`) swallowed every following row into one field and the file
//     imported as ONE record with no error. An unclosed quote at end of input is certain evidence of a broken file
//     (RFC 4180 2.5-2.7), so the import is refused, naming the line where the quote opened.
//   node --test tests/b9_hunt_review2.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const T = "Empagliflozin, cardiovascular outcomes, and mortality in type 2 diabetes";

test("a copy with a valid DOI is kept over a more journal-complete copy whose DOI is 'NA', in either order", () => {
  const dedup = loadPage().get("dedup");
  const good = { id: "good", title: T, authors: "Zinman B", year: "2015", journal: "", doi: "10.1000/example" };
  const bad = { id: "bad", title: T, authors: "Zinman B", year: "2015", journal: "Journal", doi: "NA" };
  for (const rs of [[good, bad], [bad, good]]) {
    const g = dedup(rs, 0.85, 0, "yes");
    assert.strictEqual(g.length, 1);
    assert.strictEqual(rs[g[0][0]].id, "good");
  }
});

test("an unclosed quote is refused, naming the line, instead of importing the rest of the file as one record", () => {
  const p = loadPage();
  const csv = 'id,title,authors,year,journal,doi\nA,"First study,Lee K,2020,J,\nB,Second study,Kim J,2021,J,\nC,Third study,Ng P,2022,J,';
  assert.throws(() => p.get("parseInput")(csv, "csv"), e => /unclosed quote/i.test(e.message) && /line 2/.test(e.message));
  assert.throws(() => p.get("parseInput")(csv.replace(/\n/g, "\r\n"), "csv"), e => /line 2/.test(e.message), "CRLF file: same line");
  const st = p.run(csv);
  assert.strictEqual(st.records.length, 0, "nothing is imported from a broken file");
});

test("control: a closed quoted field with a comma and a line break still parses", () => {
  const p = loadPage();
  const recs = p.get("parseInput")('id,title,authors,year,journal,doi\nA,"First, study\nwith break",Lee K,2020,J,\nB,Second,Kim J,2021,J,', "csv");
  assert.strictEqual(recs.length, 2);
});
