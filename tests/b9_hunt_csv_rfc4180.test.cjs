// citation-dedup bug hunt: the CSV reader split the text into lines BEFORE handling quotes, and toggled the quote
// state on every '"', so
//   * a quoted field holding a line break (an abstract/title exported from Zotero, EndNote, Rayyan, Covidence,
//     Excel "Alt+Enter") was cut into two bogus records -- inflating "Input records" and leaving one half of the
//     record with no title (so a real duplicate was missed);
//   * an escaped quote ("" inside a quoted field, RFC 4180 sec. 2.7) was silently deleted, altering the title;
//   * a stray inch/second mark inside an unquoted field (e.g.  3" stent ) opened a quote that swallowed the commas
//     of the rest of the line.
// R comparator: synthesisr::read_refs / revtools::read_bibliography / ASySD::load_search read CSV with
// readr/utils::read.csv, which follow RFC 4180 (quoted line breaks and "" escapes are part of one field). The page
// must read the same file into the same records.
//   node --test tests/b9_hunt_csv_rfc4180.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

test("a quoted field spanning lines stays one record (CRLF file)", () => {
  const p = loadPage();
  const parse = p.get("parseInput");
  const text = 'id,title,authors,year,journal,doi\r\n' +
    'R1,"Empagliflozin in heart failure:\r\na randomised trial",Packer M,2020,NEJM,10.1056/x1\r\n' +
    'R2,"Dapagliflozin, a ""first-in-class"" SGLT2 inhibitor",McMurray JJV,2019,NEJM,10.1056/x2\r\n';
  const recs = parse(text, "csv");
  assert.strictEqual(recs.length, 2, "two records, got " + JSON.stringify(recs));
  assert.strictEqual(recs[0].title, "Empagliflozin in heart failure:\r\na randomised trial");
  assert.strictEqual(recs[0].authors, "Packer M");
  assert.strictEqual(recs[0].doi, "10.1056/x1");
  assert.strictEqual(recs[1].title, 'Dapagliflozin, a "first-in-class" SGLT2 inhibitor', "escaped quotes are kept");
  assert.strictEqual(recs[1].year, "2019");
});

test("a duplicate whose title has a line break in one export is still found; counts are right", () => {
  const p = loadPage();
  const st = p.run('R1,"Empagliflozin in heart failure with\na reduced ejection fraction",Packer M,2020,NEJM,\n' +
    'R2,Empagliflozin in heart failure with a reduced ejection fraction,Packer M,2020,Lancet,\n');
  assert.strictEqual(st.records.length, 2, "input records");
  assert.strictEqual(st.groups.length, 1, "the two records are duplicates");
});

test("a bare quote inside an unquoted field is a literal character (RFC 4180: quotes only open at field start)", () => {
  const p = loadPage();
  const recs = p.get("parseInput")('R1,Outcomes of 3" stents in coronary disease,Lee K,2018,Circ,10.1/s', "csv");
  assert.strictEqual(recs.length, 1);
  assert.strictEqual(recs[0].title, 'Outcomes of 3" stents in coronary disease');
  assert.strictEqual(recs[0].authors, "Lee K");
  assert.strictEqual(recs[0].doi, "10.1/s");
});

test("the cleaned-CSV export reads back into the identical records (round trip)", () => {
  const p = loadPage();
  const input = [
    'id,title,authors,year,journal,doi',
    'R1,"A ""landmark"" trial, part 1",Smith J; Doe A,2020,"Lancet, The",10.1/a',
    'R2,"Line one\nline two",Lee K,2021,BMJ,10.1/b',
    'R3,Plain title here,Ng A,2019,JAMA,',
  ].join("\n");
  const st = p.run(input, { threshold: "0.99" });
  assert.strictEqual(st.groups.length, 3);
  const csv = p.exportClean();
  const back = p.get("parseInput")(csv, "csv");
  const strip = r => ({ id: r.id, title: r.title, authors: r.authors, year: r.year, journal: r.journal, doi: r.doi });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(back.map(strip))), JSON.parse(JSON.stringify(st.records.map(strip))));
});

test("controls: simple unquoted rows, blank lines and a header still parse as before", () => {
  const p = loadPage();
  const recs = p.get("parseInput")("id,title,authors,year,journal,doi\n\nR1,T one,A B,2020,J,d1\n  \nR2,T two,C D,2021,K,\n", "csv");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(recs.map(r => [r.id, r.title, r.authors, r.year, r.journal, r.doi]))),
    [["R1", "T one", "A B", "2020", "J", "d1"], ["R2", "T two", "C D", "2021", "K", ""]]);
});
