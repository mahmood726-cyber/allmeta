// citation-dedup bug hunt: two records carrying DIFFERENT DOIs were still merged whenever their titles were similar,
// so the cleaned set silently deleted distinct publications:
//   * simultaneous / co-publications: the PRISMA 2020 statement appeared under one title in BMJ (10.1136/bmj.n71),
//     PLoS Med (10.1371/journal.pmed.1003583), J Clin Epidemiol (10.1016/j.jclinepi.2021.03.001), Int J Surg
//     (10.1016/j.ijsu.2021.105906) and Syst Rev (10.1186/s13643-021-01626-4) -- all five were collapsed into one;
//   * errata/notices: "Erratum: <original title>" (own DOI) merged into the article it corrects (title Jaccard 0.86);
//   * transitively: A (DOI x) ~ B (no DOI) ~ C (DOI y) chained A and C into one cluster through B.
// A DOI identifies one registered object (DOI Handbook sec. 1), so two different (normalised) DOIs are positive
// evidence of two records; the page now never puts two different DOIs in one cluster. Candidate links are applied
// strongest first (DOI match, then title similarity, descending), so a DOI-less record joins the cluster it matches
// best and the result does not depend on input order.
// R comparator: revtools::find_duplicates() (default match_variable = "title", fuzzy title distance) has no DOI
// veto and merges all of the above. Standard SR practice (Cochrane Handbook ch. 4-5) removes duplicate RECORDS of
// one report but keeps separate reports (co-publications, errata) as records to be linked at study level, not
// deleted. (R packages are not installable in this sandbox; comparison is to documented behaviour.)
//   node --test tests/b9_hunt_doi_conflict.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
const P = "The PRISMA 2020 statement: an updated guideline for reporting systematic reviews";

test("co-publications with the same title but different DOIs stay separate records", () => {
  const p = loadPage();
  const st = p.run([
    `bmj,${P},Page MJ; McKenzie JE,2021,BMJ,10.1136/bmj.n71`,
    `plos,${P},Page MJ; McKenzie JE,2021,PLoS Med,10.1371/journal.pmed.1003583`,
    `jce,${P},Page MJ; McKenzie JE,2021,J Clin Epidemiol,10.1016/j.jclinepi.2021.03.001`,
    `ijs,${P},Page MJ; McKenzie JE,2021,Int J Surg,10.1016/j.ijsu.2021.105906`,
    `sr,${P},Page MJ; McKenzie JE,2021,Syst Rev,10.1186/s13643-021-01626-4`,
    `bmj2,${P}.,"Page, Matthew J",2021,BMJ (Clinical research ed.),https://doi.org/10.1136/BMJ.N71`,
  ].join("\n"), { "year-tol": "0" });
  assert.strictEqual(st.groups.length, 5, "5 publications; only the second BMJ copy is a duplicate");
  const ids = st.groups.map(g => g.map(i => st.records[i].id).sort().join("+")).sort();
  assert.deepStrictEqual(plain(ids), ["bmj+bmj2", "ijs", "jce", "plos", "sr"]);
});

test("an erratum with its own DOI is not merged into the article it corrects", () => {
  const p = loadPage();
  const o = "Cardiovascular outcomes with empagliflozin in type 2 diabetes";
  const st = p.run(`a,${o},Zinman B,2015,N Engl J Med,10.1056/NEJMoa1504720\n` +
                   `e,Erratum: ${o},Zinman B,2016,N Engl J Med,10.1056/NEJMx160005`);
  assert.strictEqual(st.groups.length, 2);
});

test("a DOI-less copy cannot chain two different DOIs together; it joins one cluster, regardless of order", () => {
  const p = loadPage();
  const D = p.get("(recs) => window.__almDedup(recs, { threshold: 0.85, requireAuthor: 'yes', yearTol: 1 })");
  const recs = [
    { id: "x", title: P, authors: "Page MJ", year: "2021", journal: "BMJ", doi: "10.1136/bmj.n71" },
    { id: "b", title: P + ".", authors: "Page MJ", year: "2021", journal: "BMJ", doi: "" },
    { id: "y", title: P, authors: "Page MJ", year: "2021", journal: "PLoS Med", doi: "10.1371/journal.pmed.1003583" },
  ];
  const orders = [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0], [0, 2, 1], [2, 0, 1]];
  const seen = new Set();
  for (const o of orders) {
    const res = D(o.map(i => recs[i]));
    assert.strictEqual(res.nClusters, 2, "order " + o);
    assert.ok(!res.clusters.some(c => c.includes("x") && c.includes("y")), "x and y never together, order " + o);
    seen.add(res.clusters.map(c => c.slice().sort().join("+")).sort().join(" | "));
  }
  assert.strictEqual(seen.size, 1, "same partition for every input order: " + [...seen].join(" / "));
});

test("controls: same DOI (any spelling) and DOI-vs-missing still merge; DOI-only false merges stay prevented", () => {
  const p = loadPage();
  const dedup = p.get("dedup");
  assert.strictEqual(dedup([
    { id: "a", title: P, authors: "Page MJ", year: "2021", doi: "10.1136/bmj.n71" },
    { id: "b", title: P, authors: "Page MJ", year: "2021", doi: "https://doi.org/10.1136/BMJ.N71" },
    { id: "c", title: P, authors: "Page MJ", year: "2021", doi: "" },
  ], 0.85, 0, "yes").length, 1);
  assert.strictEqual(dedup([
    { id: "e0", title: "SGLT2 inhibitors and heart failure mortality", doi: "10.1/x", authors: "A", year: "2020" },
    { id: "e1", title: "A qualitative study of nurse burnout in oncology", doi: "10.1/x", authors: "B", year: "2019" },
  ], 0.85, 0, "no").length, 2);
});

test("a multi-DOI record cannot bridge two different DOIs: a ~ 'a; b' ~ b never puts a and b together", () => {
  const p = loadPage();
  const D = p.get("(recs) => window.__almDedup(recs, { threshold: 0.85, requireAuthor: 'yes', yearTol: 1 })");
  const recs = [
    { id: "a", title: P, authors: "Page MJ", year: "2021", journal: "BMJ", doi: "10.1000/a" },
    { id: "ab", title: P, authors: "Page MJ", year: "2021", journal: "BMJ", doi: "10.1000/a; 10.1000/b" },
    { id: "b", title: P, authors: "Page MJ", year: "2021", journal: "PLoS Med", doi: "10.1000/b" },
  ];
  const orders = [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0], [0, 2, 1], [2, 0, 1]];
  const seen = new Set();
  for (const o of orders) {
    const res = D(o.map(i => recs[i]));
    assert.ok(!res.clusters.some(c => c.includes("a") && c.includes("b")), "a and b never together, order " + o);
    assert.strictEqual(res.nClusters, 2, "order " + o);
    seen.add(res.clusters.map(c => c.slice().sort().join("+")).sort().join(" | "));
  }
  assert.strictEqual(seen.size, 1, "same partition for every input order: " + [...seen].join(" / "));
});
