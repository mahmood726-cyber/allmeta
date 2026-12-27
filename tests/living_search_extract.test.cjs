// living-meta search and extraction routes: pure logic, offline fixtures.
//   node --test tests/living_search_extract.test.cjs
// Fixtures: tests/fixtures/living-search/. ctgov_* and openalex_* are trimmed real API responses
// (fetched 24 Dec 2026); pubmed_* follow the documented E-utilities JSON shape (not fetched live).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const LS = require("../shared/living-search-v1.js");
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "living-search", n), "utf8"));
const close = (a, b, t = 1e-5) => assert.ok(Math.abs(a - b) < t, `${a} vs ${b}`);

test("CT.gov url: v2 params, encoded, paging token", () => {
  const u = LS.buildCtgovUrl({ condition: "heart failure", intervention: "empagliflozin", status: ["COMPLETED", "TERMINATED"], pageSize: 2, pageToken: "abc" });
  assert.ok(u.startsWith("https://clinicaltrials.gov/api/v2/studies?"));
  assert.ok(u.includes("query.cond=heart%20failure") && u.includes("query.intr=empagliflozin"));
  assert.ok(u.includes("filter.overallStatus=COMPLETED%2CTERMINATED") || u.includes("filter.overallStatus=COMPLETED,TERMINATED"));
  assert.ok(u.includes("pageSize=2") && u.includes("pageToken=abc") && u.includes("countTotal=true"));
});

test("CT.gov parse: identity fields only, no outcome numbers", () => {
  const r = LS.parseCtgovStudy(fx("ctgov_page1.json").studies[0]);
  assert.strictEqual(r.source, "ctgov");
  assert.match(r.id, /^NCT\d{8}$/);
  assert.ok(r.title && r.status);
  assert.ok(Array.isArray(r.conditions) && Array.isArray(r.interventions));
  assert.strictEqual(typeof r.hasResults, "boolean");
  assert.ok(!("yi" in r) && !("vi" in r));
});

test("CT.gov fetch follows pages until the token ends and reports total", async () => {
  const p1 = fx("ctgov_page1.json"), p2 = fx("ctgov_page2.json"); const calls = [];
  const fetchFn = async (url) => { calls.push(url); return { ok: true, status: 200, json: async () => (url.includes("pageToken=") ? p2 : p1) }; };
  const out = await LS.fetchCtgov({ condition: "heart failure", pageSize: 2 }, fetchFn);
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(out.records.length, p1.studies.length + p2.studies.length);
  assert.strictEqual(out.totalCount, p1.totalCount);
  assert.strictEqual(out.truncated, false);
});

test("fetch: maxPages stops early and says truncated", async () => {
  const p1 = fx("ctgov_page1.json");
  const out = await LS.fetchCtgov({ condition: "x" }, async () => ({ ok: true, status: 200, json: async () => p1 }), { maxPages: 1 });
  assert.strictEqual(out.truncated, true);
});

test("fetch: HTTP error and network failure are reported, never an empty success", async () => {
  await assert.rejects(LS.fetchCtgov({ condition: "x" }, async () => ({ ok: false, status: 503, json: async () => ({}) })), /503/);
  await assert.rejects(LS.fetchOpenAlex("x", async () => { throw new TypeError("Failed to fetch"); }), /Failed to fetch/);
});

test("OpenAlex parse: DOI normalised, PMID, year, abstract rebuilt in word order", () => {
  const w = fx("openalex_page1.json").results[0];
  const r = LS.parseOpenAlexWork(w);
  assert.strictEqual(r.source, "openalex");
  assert.strictEqual(r.doi, "10.1001/jama.2022.3970");
  assert.strictEqual(r.pmid, "35380600");
  assert.strictEqual(r.year, 2022);
  assert.ok(r.abstract.startsWith("Empagliflozin now has FDA"));
  assert.ok(LS.buildOpenAlexUrl("empagliflozin heart failure", { perPage: 25 }).includes("search=empagliflozin%20heart%20failure"));
});

test("PubMed: esearch ids then esummary records; missing DOI stays null", async () => {
  const calls = [];
  const fetchFn = async (url) => { calls.push(url); return { ok: true, status: 200, json: async () => (url.includes("esearch") ? fx("pubmed_esearch.json") : fx("pubmed_esummary.json")) }; };
  const out = await LS.fetchPubmed("empagliflozin AND heart failure", fetchFn);
  assert.ok(calls[0].includes("esearch.fcgi") && calls[1].includes("esummary.fcgi") && calls[1].includes("id=35380600,12345678"));
  assert.strictEqual(out.totalCount, 2);
  assert.strictEqual(out.records[0].doi, "10.1001/jama.2022.3970");
  assert.strictEqual(out.records[1].doi, null);
  assert.strictEqual(out.records[1].year, 2019);
});

test("dedupe merges the same paper across sources by DOI or PMID, keeps both sources", () => {
  const oa = fx("openalex_page1.json").results.map(LS.parseOpenAlexWork);
  const pm = LS.parsePubmedSummary(fx("pubmed_esummary.json"));
  const merged = LS.dedupe([...oa, ...pm]);
  const jama = merged.filter((r) => r.doi === "10.1001/jama.2022.3970");
  assert.strictEqual(jama.length, 1);
  assert.deepStrictEqual([...jama[0].sources].sort(), ["openalex", "pubmed"]);
  assert.strictEqual(merged.length, oa.length + pm.length - 1);
});

test("dedupe does not merge different DOIs with the same title", () => {
  const a = { source: "openalex", doi: "10.1/a", title: "Same title" }, b = { source: "pubmed", doi: "10.1/b", title: "Same title" };
  assert.strictEqual(LS.dedupe([a, b]).length, 2);
});

test("new-record check against a previous id set", () => {
  const cur = fx("ctgov_page1.json").studies.concat(fx("ctgov_page2.json").studies).map(LS.parseCtgovStudy);
  const d = LS.diffAgainst([cur[0].id, "NCT00000000"], cur);
  assert.deepStrictEqual(d.newIds, cur.slice(1).map((r) => r.id));
  assert.deepStrictEqual(d.removedIds, ["NCT00000000"]);
});

// ---- extraction: entered numbers only, hand-computed expectations ----
test("effect from estimate + SE", () => {
  const e = LS.computeEffect({ type: "yi_se", yi: -0.25, se: 0.1 });
  assert.ok(e.ok); close(e.yi, -0.25); close(e.vi, 0.01);
});
test("effect from ratio + 95% CI is on the log scale", () => {
  const e = LS.computeEffect({ type: "ratio_ci", est: 0.8, lo: 0.64, hi: 1.0 });
  assert.ok(e.ok); close(e.yi, Math.log(0.8)); close(Math.sqrt(e.vi), 0.113853, 1e-5);
});
test("ratio CI that does not bracket the estimate is refused", () => {
  const e = LS.computeEffect({ type: "ratio_ci", est: 0.8, lo: 0.9, hi: 1.2 });
  assert.strictEqual(e.ok, false); assert.ok(e.errors.length);
});
test("2x2 counts: log OR and log RR", () => {
  const o = LS.computeEffect({ type: "counts", measure: "OR", a: 10, n1: 100, c: 20, n2: 100 });
  close(o.yi, Math.log(800 / 1800)); close(o.vi, 0.1736111, 1e-6); assert.deepStrictEqual(o.warnings, []);
  const r = LS.computeEffect({ type: "counts", measure: "RR", a: 10, n1: 100, c: 20, n2: 100 });
  close(r.yi, Math.log(0.5)); close(r.vi, 0.13, 1e-9);
});
test("2x2 with a zero cell: 0.5 correction applied and said", () => {
  const e = LS.computeEffect({ type: "counts", measure: "OR", a: 0, n1: 50, c: 5, n2: 50 });
  assert.ok(e.ok); assert.ok(e.warnings.some((w) => /0\.5/.test(w)));
  close(e.yi, Math.log((0.5 * 45.5) / (50.5 * 5.5)));
});
test("mean difference from means, SDs, n", () => {
  const e = LS.computeEffect({ type: "md", m1: 5, sd1: 2, n1: 50, m2: 4, sd2: 3, n2: 60 });
  close(e.yi, 1); close(e.vi, 0.23);
});
test("missing, negative or impossible inputs are refused, never filled", () => {
  for (const bad of [
    { type: "yi_se", yi: -0.2 }, { type: "yi_se", yi: -0.2, se: 0 }, { type: "yi_se", yi: "x", se: 0.1 },
    { type: "counts", measure: "OR", a: 120, n1: 100, c: 2, n2: 50 }, { type: "counts", measure: "OR", a: 10, n1: 100, c: 20 },
    { type: "ratio_ci", est: -1, lo: 0.5, hi: 2 }, { type: "md", m1: 1, sd1: -1, n1: 5, m2: 1, sd2: 1, n2: 5 }, { type: "nope" }, null,
  ]) { const e = LS.computeEffect(bad); assert.strictEqual(e.ok, false, JSON.stringify(bad)); assert.ok(!("yi" in e) || e.yi === undefined); }
});
test("mixed effect scales across rows are refused for pooling", () => {
  const rows = [{ scale: "logOR", yi: -0.2, vi: 0.04 }, { scale: "MD", yi: 1, vi: 0.2 }];
  const p = LS.poolableRows(rows); assert.strictEqual(p.ok, false); assert.match(p.error, /scale/i);
  const q = LS.poolableRows([rows[0], { scale: "logOR", yi: -0.1, vi: 0.05 }]);
  assert.ok(q.ok); assert.deepStrictEqual(q.yi, [-0.2, -0.1]); assert.deepStrictEqual(q.vi, [0.04, 0.05]);
});
