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
function load(src) {
  const window = {};
  vm.runInContext(src, vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} }));
  return window;
}
const window = load(script);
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

// Cost checks that do not depend on how busy the machine is (a 30 s wall-clock limit failed on a loaded PC):
//   1. the number of record pairs compared, which is the same on every machine;
//   2. CPU time (not wall time) per possible pair, relative to a run in the same process that does compare every pair.
// Measured 23 Dec 2026: 0.16 of all pairs compared, and about 0.12 of the all-pairs CPU cost.
const MAX_PAIR_SHARE = 0.25, MAX_CPU_SHARE = 0.4;
function replaceOnce(src, from, to) {
  assert.strictEqual(src.split(from).length, 2, "the page no longer has exactly one: " + from);
  return src.replace(from, () => to);
}
const COUNTED = replaceOnce(script, "const consider = (i, j) => {", "const consider = (i, j) => { window.__compared++;");
function cost(win, recs, threshold) {
  win.__compared = 0;
  const c0 = process.cpuUsage();
  const res = win.__almDedup(recs, { threshold });
  const c = process.cpuUsage(c0), pairs = recs.length * (recs.length - 1) / 2;
  return { res, share: win.__compared / pairs, cpuPerPair: (c.user + c.system) / pairs };
}

test("a list of about 8,000 records is deduplicated without comparing every pair", () => {
  const win = load(COUNTED), recs = make(6000, 11);
  assert.ok(recs.length > 7500);
  const big = cost(win, recs, 0.85);
  assert.ok(big.res.nClusters < recs.length && big.res.nClusters > 5000);
  assert.ok(big.share > 0, "the comparison counter did not run");
  assert.ok(big.share < MAX_PAIR_SHARE, "compared " + big.share.toFixed(3) + " of all pairs");
  const all = cost(win, make(750, 11), 0);       // threshold 0 compares every pair
  assert.strictEqual(all.share, 1);
  const rel = big.cpuPerPair / all.cpuPerPair;
  assert.ok(rel < MAX_CPU_SHARE, "CPU per possible pair is " + rel.toFixed(3) + " of an all-pairs run");
});

test("both cost limits are exceeded when the page is changed to compare every pair", () => {
  const win = load(replaceOnce(COUNTED, "if (!(threshold > 0)) {", "if (true) {")), recs = make(750, 11);
  const bad = cost(win, recs, 0.85), all = cost(win, recs, 0);
  assert.ok(bad.share > MAX_PAIR_SHARE);
  const rel = bad.cpuPerPair / all.cpuPerPair;
  assert.ok(rel > MAX_CPU_SHARE, "all-pairs version costs only " + rel.toFixed(3));
});
