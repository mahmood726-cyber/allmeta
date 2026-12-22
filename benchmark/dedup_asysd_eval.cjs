// Pairwise precision/recall/F1 of the shipped citation-dedup page on ASySD's five labelled sets
// (OSF 2b8uq, duplicates_labelled/*.csv; truth = records sharing `duplicateid`).
//   node benchmark/dedup_asysd_eval.cjs <dir with the CSVs> [Set1,Set2] [threshold] [yearTol] [requireAuthor]
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = process.argv[2], only = (process.argv[3] || "Diabetes,NeuroImaging,Cardiac,SRSR,Depression").split(",");
const thr = process.argv[4] == null ? 0.85 : +process.argv[4], ytol = process.argv[5] == null ? 0 : +process.argv[5], req = process.argv[6] || "no";
const HTML = fs.readFileSync(process.env.PAGE || path.resolve(__dirname, "..", "citation-dedup", "index.html"), "utf8");
const script = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
function el(id) { const l = {}; return { id, value: "", textContent: "", innerHTML: "", style: {}, children: [], addEventListener(t, f) { (l[t] = l[t] || []).push(f); }, click() {}, appendChild(c) { return c; }, setAttribute() {}, remove() {}, querySelector() { return el(); }, querySelectorAll() { return []; }, classList: { add() {}, remove() {}, toggle() {} } }; }
const els = new Map(); const document = { getElementById(i) { if (!els.has(i)) els.set(i, el(i)); return els.get(i); }, createElement() { return el(); }, body: el("body"), addEventListener() {} };
const window = {}; const ctx = vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} });
vm.runInContext(script, ctx);
function parseCSV(t) { const rows = []; let row = [], cur = "", q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else if (c !== "\r") cur += c; } if (cur.length || row.length) { row.push(cur); rows.push(row); } return rows; }
for (const name of only) {
  const rows = parseCSV(fs.readFileSync(path.join(dir, name + ".csv"), "utf8")); const h = rows.shift().map(x => x.trim()); const ix = k => h.indexOf(k);
  const recs = rows.filter(r => r.length > 5).map((r, i) => ({ id: String(i), title: r[ix("title")], authors: r[ix("author")], year: r[ix("year")], journal: r[ix("journal")], doi: r[ix("doi")], _g: r[ix("duplicateid")] }));
  const t0 = Date.now(); const out = ctx.window.__almDedup(recs, { threshold: thr, yearTol: ytol, requireAuthor: req });
  const truth = new Map(); recs.forEach(r => { (truth.get(r._g) || truth.set(r._g, []).get(r._g)).push(+r.id); });
  const pred = new Array(recs.length); out.clusters.forEach((c, k) => c.forEach(id => { pred[+id] = k; }));
  const gid = new Array(recs.length); [...truth.values()].forEach((g, k) => g.forEach(i => { gid[i] = k; }));
  const pairs = a => { let s = 0; for (const v of a) s += v * (v - 1) / 2; return s; };
  const cnt = m => { const c = new Map(); m.forEach(v => c.set(v, (c.get(v) || 0) + 1)); return [...c.values()]; };
  const joint = new Map(); recs.forEach((_, i) => { const k = pred[i] + "|" + gid[i]; joint.set(k, (joint.get(k) || 0) + 1); });
  const tp = pairs([...joint.values()]), pp = pairs(cnt(pred)), tt = pairs(cnt(gid));
  const P = tp / pp, R = tp / tt, F = 2 * P * R / (P + R);
  if (process.env.DUMP) { const byC = new Map(); recs.forEach((r, i) => { (byC.get(pred[i]) || byC.set(pred[i], []).get(pred[i])).push(r); });
    const fj = [], ms = []; for (const g of byC.values()) if (g.length > 1) { const gs = new Set(g.map(r => gid[+r.id])); if (gs.size > 1) fj.push(g); }
    const byT = new Map(); recs.forEach((r, i) => { (byT.get(gid[i]) || byT.set(gid[i], []).get(gid[i])).push(r); });
    for (const g of byT.values()) if (g.length > 1 && new Set(g.map(r => pred[+r.id])).size > 1) ms.push(g);
    fs.writeFileSync(process.env.DUMP + "_" + name + ".json", JSON.stringify({ falseJoin: fj.map(g => g.map(({ _g, ...r }) => ({ ...r, truth: _g }))), missed: ms.map(g => g.map(({ _g, ...r }) => ({ ...r, truth: _g }))) }, null, 1)); }
  console.log(JSON.stringify({ set: name, n: recs.length, tp, falseJoin: pp - tp, missed: tt - tp, P: +P.toFixed(4), R: +R.toFixed(4), F1: +F.toFixed(4), sec: (Date.now() - t0) / 1000 }));
}
