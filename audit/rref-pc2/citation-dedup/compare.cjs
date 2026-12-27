// Compare ASySD's stored duplicate calls (asysd_<Set>_clusters.csv) with the citation-dedup page engine (run here, same
// harness as benchmark/dedup_asysd_eval.cjs: page script from citation-dedup/index.html, window.__almDedup, defaults
// threshold 0.85, yearTol 0, requireAuthor "no") against the same labelled truth (records sharing `duplicateid`).
//   node audit/rref-pc2/citation-dedup/compare.cjs <dir with the CSVs> [Set1,Set2]    -> writes compare_results.json
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = process.argv[2], only = (process.argv[3] || "Diabetes,NeuroImaging,Cardiac,SRSR,Depression").split(",");
const here = __dirname, root = path.resolve(here, "..", "..", "..");
const HTML = fs.readFileSync(path.join(root, "citation-dedup", "index.html"), "utf8");
const script = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
function el(id) { const l = {}; return { id, value: "", textContent: "", innerHTML: "", style: {}, children: [], addEventListener(t, f) { (l[t] = l[t] || []).push(f); }, click() {}, appendChild(c) { return c; }, setAttribute() {}, remove() {}, querySelector() { return el(); }, querySelectorAll() { return []; }, classList: { add() {}, remove() {}, toggle() {} } }; }
const els = new Map(); const document = { getElementById(i) { if (!els.has(i)) els.set(i, el(i)); return els.get(i); }, createElement() { return el(); }, body: el("body"), addEventListener() {} };
const window = {}; const ctx = vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} });
vm.runInContext(script, ctx);
function parseCSV(t) { const rows = []; let row = [], cur = "", q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else if (c !== "\r") cur += c; } if (cur.length || row.length) { row.push(cur); rows.push(row); } return rows; }
const pairs = a => { let s = 0; for (const v of a) s += v * (v - 1) / 2; return s; };
const cnt = m => { const c = new Map(); m.forEach(v => c.set(v, (c.get(v) || 0) + 1)); return [...c.values()]; };
function score(a, b) {   // pairs co-clustered in a & b, in a, in b
  const joint = new Map(); a.forEach((_, i) => { const k = a[i] + "|" + b[i]; joint.set(k, (joint.get(k) || 0) + 1); });
  return { both: pairs([...joint.values()]), inA: pairs(cnt(a)), inB: pairs(cnt(b)) };
}
const prf = (tp, called, truth) => { const P = tp / called, R = tp / truth; return { P: +P.toFixed(4), R: +R.toFixed(4), F1: +(2 * P * R / (P + R)).toFixed(4) }; };
const res = [];
for (const name of only) {
  const rows = parseCSV(fs.readFileSync(path.join(dir, name + ".csv"), "utf8")); const h = rows.shift().map(x => x.trim()); const ix = k => h.indexOf(k);
  const recs = rows.filter(r => r.length > 5).map((r, i) => ({ id: String(i), title: r[ix("title")], authors: r[ix("author")], year: r[ix("year")], journal: r[ix("journal")], doi: r[ix("doi")], _g: r[ix("duplicateid")] }));
  const out = ctx.window.__almDedup(recs, { threshold: 0.85, yearTol: 0, requireAuthor: "no" });
  const page = new Array(recs.length); out.clusters.forEach((c, k) => c.forEach(id => { page[+id] = k; }));
  const gmap = new Map(); const truth = recs.map(r => { if (!gmap.has(r._g)) gmap.set(r._g, gmap.size); return gmap.get(r._g); });
  const ac = parseCSV(fs.readFileSync(path.join(here, `asysd_${name}_clusters.csv`), "utf8")); ac.shift();
  const asysd = new Array(recs.length).fill(-1); ac.filter(r => r.length >= 2).forEach(r => { asysd[+r[0]] = +r[1]; });
  if (asysd.some(v => v < 0)) throw new Error(name + ": ASySD clusters do not cover every record");
  const tt = pairs(cnt(truth)), sp = score(page, truth), sa = score(asysd, truth), sx = score(page, asysd);
  const rec = { set: name, n: recs.length, truthPairs: tt,
    page: { calledPairs: sp.inA, tp: sp.both, falsePairs: sp.inA - sp.both, missedPairs: tt - sp.both, ...prf(sp.both, sp.inA, tt) },
    asysd: { calledPairs: sa.inA, tp: sa.both, falsePairs: sa.inA - sa.both, missedPairs: tt - sa.both, ...prf(sa.both, sa.inA, tt) },
    pageVsAsysd: { pairsBoth: sx.both, onlyPage: sx.inA - sx.both, onlyAsysd: sx.inB - sx.both, jaccard: +(sx.both / (sx.inA + sx.inB - sx.both)).toFixed(4) } };
  res.push(rec); console.log(JSON.stringify(rec));
}
fs.writeFileSync(path.join(here, "compare_results.json"), JSON.stringify({ pageThreshold: 0.85, yearTol: 0, requireAuthor: "no", results: res }, null, 1));
