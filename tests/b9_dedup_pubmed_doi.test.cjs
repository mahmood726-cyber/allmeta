// citation-dedup: PubMed/MEDLINE exports tag article identifiers ("10.1002/syn.20895 [doi]", "S0016508594002283 [pii]").
// The tag is not part of the DOI. Read as part of it, the same DOI from two databases looked like two different DOIs, and the
// one-DOI-per-cluster rule then refused to merge the copies.
//   node --test tests/b9_dedup_pubmed_doi.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const path = require("node:path"), fs = require("node:fs");
const { loadPage } = require("../validation/dedup/lib.cjs");
const page = loadPage(fs.readFileSync(path.resolve(__dirname, "..", "citation-dedup", "index.html"), "utf8"));
const { normDOI } = page.__almDedupUtil;
const T = "Chronic fluoxetine treatment and hippocampal neurogenesis in the adult rat";
const rec = (id, doi, o = {}) => ({ id, title: T, authors: "Smith J", year: "2010", journal: "Synapse", doi, pages: "10-20", volume: "64", number: "1", abstract: "", ...o });
const n = (recs, engine) => page.__almDedup(recs, { engine }).nClusters;

test("a PubMed identifier tag is not part of the DOI", () => {
  assert.strictEqual(normDOI("10.1002/syn.20895 [doi]"), "10.1002/syn.20895");
  assert.strictEqual(normDOI("10.1371/journal.pone.0075721 [doi];PONE-D-13-25215 [pii]"), "10.1371/journal.pone.0075721");
  assert.strictEqual(normDOI("S0016508594002283 [pii]"), "");
});
test("brackets that belong to a DOI are kept", () => {
  assert.strictEqual(normDOI("10.1890/0012-9658(2006)87[1:AB]2.0.CO;2"), "10.1890/0012-9658(2006)87[1:ab]2.0.co;2");
});
for (const engine of ["rules", "learned"]) {
  test(engine + ": tagged and untagged copies of one DOI merge, whichever identifier comes first", () => {
    assert.strictEqual(n([rec("a", "10.1002/syn.20895 [doi]"), rec("b", "https://doi.org/10.1002/syn.20895")], engine), 1);
    assert.strictEqual(n([rec("a", "S1234-5678(10)00001-2 [pii];10.1002/syn.20895 [doi]"), rec("b", "10.1002/syn.20895")], engine), 1);
  });
  test(engine + ": two different tagged DOIs still stay apart", () => {
    assert.strictEqual(n([rec("a", "10.1002/syn.20895 [doi]"), rec("b", "10.1002/syn.99999 [doi]")], engine), 2);
  });
}
