// citation-dedup bug hunt: normDOI() only stripped a leading "http(s)://(dx.)doi.org/" or "doi:" and lowercased.
// DOI spellings that real database exports produce were left distinct, so the strongest dedup signal was lost:
//   "10.1056/NEJMoa1504720."            (trailing period copied from a reference list / PubMed citation)
//   "doi.org/10.1056/..."               (scheme-less resolver link)
//   "https://www.doi.org/10.1056/..."   (www. resolver)
//   "DOI 10.1056/..." / " doi: 10..."   (Web of Science / Embase style label, leading blank)
//   "https://doi.org/10.1056%2FNEJM..." (percent-encoded slash from a copied URL)
//   "http://dx.doi.org/10.1056/...;"    (trailing separator from a multi-DOI field)
// DOIs are case-insensitive (DOI Handbook sec. 2.4), and a DOI never ends in ".", "," or ";" from its own syntax
// in practice (CrossRef recommends stripping them when extracting DOIs from text).
// R comparator: ASySD (Hair et al. 2023) cleans DOIs before matching (lowercase, resolver-URL and "doi:" prefixes
// removed), so its exact-DOI step already treats the URL/label spellings above as one DOI. The page now does that
// and goes further (percent-decoding, www./scheme-less resolvers, trailing reference-list punctuation), so it
// equals or beats the R tool on every spelling listed. (R packages are not installable in this sandbox; the
// comparison is against ASySD's documented behaviour.)
//   node --test tests/b9_hunt_doi_norm.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const CANON = "10.1056/nejmoa1504720";
const VARIANTS = [
  "10.1056/NEJMoa1504720.",
  "doi.org/10.1056/NEJMoa1504720",
  "https://www.doi.org/10.1056/NEJMoa1504720",
  "DOI 10.1056/NEJMoa1504720",
  " doi: 10.1056/NEJMoa1504720",
  "DOI:10.1056/NEJMoa1504720",
  "https://doi.org/10.1056%2FNEJMoa1504720",
  "http://dx.doi.org/10.1056/nejmoa1504720;",
  "https://doi.org/10.1056/NEJMoa1504720 ",
  "doi: https://doi.org/10.1056/NEJMoa1504720",
];

for (const v of VARIANTS) {
  test(`normDOI(${JSON.stringify(v)}) === ${CANON}`, () => {
    assert.strictEqual(loadPage().get("normDOI")(v), CANON);
  });
}

test("a record pair whose only shared evidence is the DOI (spelled two ways) merges", () => {
  const p = loadPage();
  const dedup = p.get("dedup");
  const jac = p.get("(a, b) => jaccard(trigrams(normTitle(a)), trigrams(normTitle(b)))");
  const tA = "Empagliflozin, cardiovascular outcomes, and mortality in type 2 diabetes";
  const tB = "Empagliflozin cardiovascular outcomes and mortality in type 2 diabetes mellitus [EMPA-REG OUTCOME]";
  const sim = jac(tA, tB);
  assert.ok(sim > 0.3 && sim < 0.85, "titles alone are below the 0.85 threshold: " + sim);
  for (const v of VARIANTS) {
    const groups = dedup([
      { id: "a", doi: "10.1056/NEJMoa1504720", title: tA, authors: "Zinman B", year: "2015" },
      { id: "b", doi: v, title: tB, authors: "Zinman, Bernard", year: "2015" },
    ], 0.85, 0, "yes");
    assert.strictEqual(groups.length, 1, "DOI spelling " + JSON.stringify(v) + " not matched");
  }
});

test("controls: existing spellings unchanged; DOIs with parentheses/semicolons inside are kept intact", () => {
  const nd = loadPage().get("normDOI");
  assert.strictEqual(nd("https://doi.org/10.1/AbC"), "10.1/abc");
  assert.strictEqual(nd("doi: 10.1/AbC"), "10.1/abc");
  assert.strictEqual(nd("10.1016/S0140-6736(20)30183-5"), "10.1016/s0140-6736(20)30183-5");
  assert.strictEqual(nd("10.1002/(SICI)1097-0258(19980430)17:8<857::AID-SIM777>3.0.CO;2-E"),
    "10.1002/(sici)1097-0258(19980430)17:8<857::aid-sim777>3.0.co;2-e");
  assert.strictEqual(nd(""), "");
  assert.strictEqual(nd("https://doi.org/"), "");
  assert.notStrictEqual(nd("10.1056/NEJMoa1504720"), nd("10.1056/NEJMoa1504721"));
});
