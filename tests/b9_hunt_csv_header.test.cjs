// citation-dedup bug hunt: the CSV header was only ever SKIPPED, never read. Columns were taken by position
// (id,title,authors,year,journal,doi), so a CSV exported from a screening/reference tool with its own column order
// (Rayyan: key,title,authors,journal,...,year,...,doi; Zotero: Key,Item Type,Publication Year,Author,Title,...;
// Covidence: Title,Authors,Abstract,Published Year,...,DOI) put the author list in "title", the year in "authors",
// etc. -- dedup then compared the wrong fields and silently produced wrong clusters. Conversely a header-less file
// whose first id merely STARTED with "id"/"title" (e.g. "ID-001") lost its first record as a "header".
// R comparator: synthesisr::read_refs / revtools::read_bibliography / ASySD::load_search all read a CSV by its
// header names (case-insensitive, with tool-specific synonyms such as "Author", "Publication Year", "Source"),
// never by column position. The page now does the same; a file with no recognisable header keeps the positional
// layout documented in the Format menu.
//   node --test tests/b9_hunt_csv_header.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
const pick = r => [r.id, r.title, r.authors, r.year, r.journal, r.doi];

test("Rayyan-style header (key,title,authors,journal,...,year,...,doi) is read by name", () => {
  const p = loadPage();
  const recs = p.get("parseInput")(
    "key,title,authors,journal,issn,volume,issue,pages,year,publisher,url,abstract,notes,doi,keywords\n" +
    "rayyan-1,Empagliflozin in heart failure,Packer M,NEJM,0028-4793,383,15,1413-24,2020,MMS,,Abstract text,,10.1056/NEJMoa2022190,SGLT2\n",
    "csv");
  assert.deepStrictEqual(plain(recs.map(pick)),
    [["rayyan-1", "Empagliflozin in heart failure", "Packer M", "2020", "NEJM", "10.1056/NEJMoa2022190"]]);
});

test("Zotero-style header (quoted, Publication Year/Author/Title/Publication Title/DOI) is read by name", () => {
  const p = loadPage();
  const recs = p.get("parseInput")(
    '"Key","Item Type","Publication Year","Author","Title","Publication Title","ISBN","ISSN","DOI","Url","Date"\n' +
    '"ABCD1234","journalArticle","2019","McMurray, John J. V.; Solomon, Scott D.","Dapagliflozin in patients with heart failure","New England Journal of Medicine","","0028-4793","10.1056/NEJMoa1911303","","2019-11-21"\n',
    "csv");
  assert.deepStrictEqual(plain(recs.map(pick)),
    [["ABCD1234", "Dapagliflozin in patients with heart failure", "McMurray, John J. V.; Solomon, Scott D.", "2019",
      "New England Journal of Medicine", "10.1056/NEJMoa1911303"]]);
});

test("Covidence-style header without an id column: ids are numbered, fields read by name", () => {
  const p = loadPage();
  const recs = p.get("parseInput")(
    "Title,Authors,Abstract,Published Year,Published Month,Journal,Volume,Issue,Pages,Accession Number,DOI,Ref,Covidence #\n" +
    "Trial A,Smith J,abc,2021,May,BMJ,1,2,3,PMID123,10.1/a,,#12\n" +
    "Trial B,Lee K,def,2022,,JAMA,1,2,3,,10.1/b,,#13\n",
    "csv");
  assert.deepStrictEqual(plain(recs.map(r => [r.title, r.authors, r.year, r.journal, r.doi])),
    [["Trial A", "Smith J", "2021", "BMJ", "10.1/a"], ["Trial B", "Lee K", "2022", "JAMA", "10.1/b"]]);
  assert.strictEqual(new Set(recs.map(r => r.id)).size, 2, "each record has its own id");
});

test("reordered header changes the dedup result back to the right one", () => {
  // same paper twice, exported with title in column 1 -- positional reading compared author strings as 'titles'
  const p = loadPage();
  const st = p.run("title,authors,year,doi\n" +
    "Cardiovascular outcomes with empagliflozin in type 2 diabetes,Zannad F,2015,\n" +
    "Cardiovascular outcomes with empagliflozin in type 2 diabetes.,Zinman B,2015,\n", { "req-author": "yes" });
  // surnames differ (Zannad vs Zinman) -> with the author rule on they must stay apart; read positionally the
  // 'title' column held the surnames and the 'authors' column the years, so the verdict came from the wrong data
  assert.strictEqual(st.records[0].title, "Cardiovascular outcomes with empagliflozin in type 2 diabetes");
  assert.strictEqual(st.groups.length, 2);
  const st2 = p.run("title,authors,year,doi\n" +
    "Cardiovascular outcomes with empagliflozin in type 2 diabetes,Zinman B,2015,\n" +
    "Cardiovascular outcomes with empagliflozin in type 2 diabetes.,Zinman B,2015,\n", { "req-author": "yes" });
  assert.strictEqual(st2.groups.length, 1);
});

test("a header-less file whose first id starts with 'ID-' keeps its first record", () => {
  const p = loadPage();
  const recs = p.get("parseInput")("ID-001,Some title,Smith J,2020,J,10.1/x\nID-002,Other title,Doe A,2020,J,", "csv");
  assert.deepStrictEqual(plain(recs.map(r => r.id)), ["ID-001", "ID-002"]);
});

test("controls: the documented header and a header-less positional file still work", () => {
  const p = loadPage();
  const parse = p.get("parseInput");
  assert.deepStrictEqual(plain(parse("id,title,authors,year,journal,doi\nR1,T,A B,2020,J,d", "csv").map(pick)),
    [["R1", "T", "A B", "2020", "J", "d"]]);
  assert.deepStrictEqual(plain(parse("Record_ID,Title,Authors,Year,Journal,DOI\nR1,T,A B,2020,J,d", "csv").map(pick)),
    [["R1", "T", "A B", "2020", "J", "d"]]);
  assert.deepStrictEqual(plain(parse("R1,T,A B,2020,J,d", "csv").map(pick)), [["R1", "T", "A B", "2020", "J", "d"]]);
});
