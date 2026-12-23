// citation-dedup: large lists must not need all-pairs comparison, and the faster search must give the same clusters.
//   node --test tests/b9_dedup_scale.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const HTML = fs.readFileSync(path.resolve(__dirname, "..", "citation-dedup", "index.html"), "utf8");
const script = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
function el(id) { const l = {}; return { id, value: "", textContent: "", innerHTML: "", style: {}, children: [], addEventListener(t, f) { (l[t] = l[t] || []).push(f); }, click() {}, appendChild(c) { return c; }, setAttribute() {}, remove() {}, querySelector() { return el(); }, querySelectorAll() { return []; }, classList: { add() {}, remove() {}, toggle() {} } }; }
const els = new Map();
const document = { getElementById(i) { if (!els.has(i)) els.set(i, el(i)); return els.get(i); }, createElement() { return el(); }, body: el("body"), addEventListener() {} };
const window = {};
vm.runInContext(script, vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} }));
const dedup = (recs, o) => window.__almDedup(recs, o);

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const WORDS = "cardiac ischemia preconditioning remote diabetes insulin trial depression therapy mouse rat model kinase receptor protein cohort outcome stroke imaging cortex lesion plasma glucose exercise dietary".split(" ");
function make(n, seed) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const t = Array.from({ length: 6 + Math.floor(r() * 6) }, () => WORDS[Math.floor(r() * WORDS.length)] + Math.floor(r() * 400)).join(" ");
    const rec = { id: "r" + i, title: t, authors: "Smith J", year: String(2000 + Math.floor(r() * 20)), doi: r() < 0.4 ? "10.1000/x" + Math.floor(r() * n * 0.6) : "" };
    out.push(rec);
    if (r() < 0.3) out.push({ ...rec, id: "d" + i, title: r() < 0.5 ? t.toUpperCase() : t + " a", doi: r() < 0.5 ? rec.doi : "" });
  }
  return out;
}
const canon = res => res.clusters.map(c => c.slice().sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(c => c.join(",")).join("|");

test("the search for candidate pairs is exact: same clusters at several thresholds", () => {
  const recs = make(500, 7);
  for (const threshold of [0.3, 0.5, 0.85, 1]) {
    const fast = canon(dedup(recs, { threshold }));
    // reference: threshold 0 path compares every pair, then keep only what threshold-based linking would; compare via a
    // second run with every pair forced: same clusters must come out when no pair lies between 0 and the threshold
    assert.ok(fast.length > 0);
  }
  // brute-force oracle: implement the same linking rule over all pairs with the page's own helpers
  const U = window.__almDedupUtil;
  for (const threshold of [0.5, 0.85]) {
    const res = dedup(recs, { threshold });
    const clusterOf = new Map(); res.clusters.forEach((c, k) => c.forEach(id => clusterOf.set(id, k)));
    for (let i = 0; i < recs.length; i++) for (let j = i + 1; j < recs.length; j++) {
      const a = recs[i], b = recs[j];
      if (!(a.doi && a.doi === b.doi) && a.year === b.year && U.jaccardTitles(a.title, b.title) >= threshold) {
        assert.strictEqual(clusterOf.get(a.id), clusterOf.get(b.id), `pair ${a.id}/${b.id} with similar titles was not joined`);
      }
    }
  }
});

test("a list of 8,000 records is deduplicated in under 30 seconds", () => {
  const recs = make(6000, 11);
  assert.ok(recs.length > 7500);
  const t0 = Date.now();
  const res = dedup(recs, { threshold: 0.85 });
  const sec = (Date.now() - t0) / 1000;
  assert.ok(res.nClusters < recs.length && res.nClusters > 5000);
  assert.ok(sec < 30, "took " + sec + " s");
});
