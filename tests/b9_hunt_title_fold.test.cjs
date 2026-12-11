// citation-dedup bug hunt: title and surname normalisation did not fold the differences that database exports
// introduce between two copies of the SAME record, so real duplicates were missed at the default 0.85 threshold:
//   * diacritics: "Ménière disease ..." (Embase/Scopus) vs "Meniere disease ..." (transliterated) -> 0.68,
//     "Sjögren syndrome ..." vs "Sjogren syndrome ..." -> 0.83;
//   * markup: Scopus/Web of Science/CrossRef titles carry HTML/JATS tags and entities ("<i>Lactobacillus</i>",
//     "&amp;", "H<sub>2</sub>O") that turned into extra words ("i", "amp", "sub") -> Jaccard 0.68;
//   * hyphen vs space ("COVID-19" vs "COVID 19", "long-term" vs "long term");
//   * the first-author rule compared "müller" with "muller" literally, so with "Require surname" on (the default)
//     a German/Scandinavian/Spanish author's duplicate was never merged.
// R comparator: ASySD's formatting step and the Bramer et al. (2016) EndNote method -- standard SR dedup
// practice -- compare titles/authors after stripping punctuation and markup; accented vs transliterated spellings
// are the classic residual miss those methods document. Here markup/entities are removed and accented letters are
// folded to ASCII before trigram Jaccard and before the surname comparison, so these pairs merge; different words
// still stay different (controls below). (R packages are not installable in this sandbox.)
//   node --test tests/b9_hunt_title_fold.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const PAIRS = [
  ["Café au lait spots in neurofibromatosis", "Cafe au lait spots in neurofibromatosis"],
  ["Sjögren syndrome and pregnancy outcomes", "Sjogren syndrome and pregnancy outcomes"],
  ["Ménière disease: a cohort study", "Meniere disease: a cohort study"],
  ["Effects of <i>Lactobacillus rhamnosus</i> on gut &amp; skin barrier", "Effects of Lactobacillus rhamnosus on gut and skin barrier"],
  ["H<sub>2</sub>O<sub>2</sub> exposure and asthma in cleaners", "H2O2 exposure and asthma in cleaners"],
  ["Long-term outcomes after COVID-19 in children", "Long term outcomes after COVID 19 in children"],
  ["Søvn og angst hos eldre", "Sovn og angst hos eldre"],
  ["Effet de l&#39;exercice sur l&#x2019;insuffisance cardiaque", "Effet de l'exercice sur l'insuffisance cardiaque"],
];

for (const [a, b] of PAIRS) {
  test(`same paper merges at the default threshold: ${JSON.stringify(a)}`, () => {
    const p = loadPage();
    const groups = p.get("dedup")([
      { id: "a", title: a, authors: "Lee K", year: "2020", doi: "" },
      { id: "b", title: b, authors: "Lee K", year: "2020", doi: "" },
    ], 0.85, 0, "yes");
    assert.strictEqual(groups.length, 1, "similarity was " + p.get("(x, y) => jaccard(trigrams(normTitle(x)), trigrams(normTitle(y)))")(a, b));
  });
}

test("a surname with diacritics matches its transliteration under 'Require first-author surname'", () => {
  const p = loadPage();
  const dedup = p.get("dedup");
  for (const [x, y] of [["Müller K", "Muller, K."], ["Gómez-Pérez A; Ruiz B", "Gomez-Perez A"], ["Ødegård T", "Odegard T"], ["Łukasz, W", "Lukasz W"]]) {
    const g = dedup([
      { id: "a", title: "Statin therapy after stroke: a cohort study", authors: x, year: "2020", doi: "" },
      { id: "b", title: "Statin therapy after stroke: a cohort study", authors: y, year: "2020", doi: "" },
    ], 0.85, 0, "yes");
    assert.strictEqual(g.length, 1, x + " vs " + y);
  }
});

test("controls: different words and different surnames still stay apart; primitives unchanged", () => {
  const p = loadPage();
  const dedup = p.get("dedup");
  assert.strictEqual(dedup([
    { id: "a", title: "Statin therapy after stroke: a cohort study", authors: "Müller K", year: "2020", doi: "" },
    { id: "b", title: "Statin therapy after stroke: a cohort study", authors: "Miller K", year: "2020", doi: "" },
  ], 0.85, 0, "yes").length, 2, "Müller vs Miller");
  assert.strictEqual(dedup([
    { id: "a", title: "Anticoagulation in atrial fibrillation", authors: "", year: "", doi: "" },
    { id: "b", title: "Vaccination coverage in children", authors: "", year: "", doi: "" },
  ], 0.85, 0, "no").length, 2);
  const nt = p.get("normTitle");
  assert.strictEqual(nt("The Effects of A Drug, on Health!"), "effects drug health");
  assert.strictEqual(nt("SGLT2 Inhibitors in HF"), "sglt2 inhibitors hf");
  assert.strictEqual(nt("Is 3 < 5 & 7 > 4?"), "is 3 5 7 4", "a bare < or > is not taken for a tag");
});
