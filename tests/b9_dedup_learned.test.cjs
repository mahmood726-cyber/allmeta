// citation-dedup learned matcher (opt-in engine): uses pages/volume/journal/abstract that the rule engine ignores.
//   node --test tests/b9_dedup_learned.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const HTML = fs.readFileSync(path.resolve(__dirname, "..", "citation-dedup", "index.html"), "utf8");
const script = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
function el(id) { return { id, value: "", textContent: "", innerHTML: "", style: {}, children: [], addEventListener() {}, click() {}, appendChild(c) { return c; }, setAttribute() {}, remove() {}, querySelector() { return el(); }, querySelectorAll() { return []; }, classList: { add() {}, remove() {}, toggle() {} } }; }
const els = new Map();
const document = { getElementById(i) { if (!els.has(i)) els.set(i, el(i)); return els.get(i); }, createElement() { return el(); }, body: el("body"), addEventListener() {} };
const window = {};
vm.runInContext(script, vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} }));
const run = (recs, engine) => window.__almDedup(recs, { engine });
const n = res => res.nClusters;

// Modelled on a pair in ASySD's Cardiac set: same paper, one title is a truncated form, only one record has a DOI.
const A = { id: "a", title: "Ischaemic preconditioning skeletal muscle", authors: "Bushell A; Klenerman L", year: "2002", journal: "J Bone Joint Surg Br", doi: "", pages: "1184-1190", volume: "84", number: "8", abstract: "" };
const B = { id: "b", title: "Ischaemic preconditioning skeletal muscle 1 protection against the effects of ischaemia", authors: "Bushell A; Klenerman L", year: "2002", journal: "J Bone Joint Surg Br", doi: "10.1302/0301-620x.84b8.9361", pages: "1184-1190", volume: "84", number: "8", abstract: "" };

test("rule engine leaves a same-pages, same-volume pair with different titles apart; learned engine merges it", () => {
  assert.strictEqual(n(run([A, B], "rules")), 2);
  assert.strictEqual(n(run([A, B], "learned")), 1);
});
test("learned engine keeps similar titles in different volumes and pages apart", () => {
  const C = { ...B, id: "c", year: "2009", pages: "55-60", volume: "91", number: "1", doi: "10.1302/other" };
  assert.strictEqual(n(run([B, C], "learned")), 2);
});
test("learned engine never joins two different DOIs, even through a DOI-less copy", () => {
  const D1 = { ...B, id: "d1", doi: "10.1/aaa" }, D2 = { ...B, id: "d2", doi: "10.1/bbb" }, D3 = { ...B, id: "d3", doi: "" };
  const res = run([D1, D2, D3], "learned");
  const together = res.clusters.some(c => c.includes("d1") && c.includes("d2"));
  assert.strictEqual(together, false);
});
test("default engine is unchanged when no engine is given", () => {
  assert.strictEqual(n(window.__almDedup([A, B], {})), 2);
});
test("learned engine is order independent", () => {
  const recs = [A, B, { ...A, id: "z", title: "Unrelated paper on diabetes", pages: "9", volume: "1", year: "1999", authors: "Doe J" }];
  const canon = r => r.clusters.map(c => c.slice().sort().join(",")).sort().join("|");
  assert.strictEqual(canon(run(recs, "learned")), canon(run(recs.slice().reverse(), "learned")));
});
