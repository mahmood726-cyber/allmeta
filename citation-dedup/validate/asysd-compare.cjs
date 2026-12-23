// Runs the shipped citation-dedup page engine on a labelled set, reads the stored ASySD (R) groups, and writes
// page groups, truth groups and comparison.json next to them.
//   node asysd-compare.cjs <dir with Set.csv> <asysd out dir (contains <mode>/)> <mode> <Set1,Set2> [threshold yearTol requireAuthor]
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const L = require("./asysd-compare-lib.cjs");
const [dir, outDir, mode, setsArg, thr0, ytol0, req0] = process.argv.slice(2);
const wdir = process.env.COMPARE_OUT || outDir; if (!fs.existsSync(wdir)) fs.mkdirSync(wdir, { recursive: true });
const sets = setsArg.split(","), thr = thr0 == null ? 0.85 : +thr0, ytol = ytol0 == null ? 0 : +ytol0, req = req0 || "no";
const HTML = fs.readFileSync(process.env.PAGE || path.resolve(__dirname, "..", "index.html"), "utf8");
const script = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
function el(id) { const l = {}; return { id, value: "", textContent: "", innerHTML: "", style: {}, children: [], addEventListener(t, f) { (l[t] = l[t] || []).push(f); }, click() {}, appendChild(c) { return c; }, setAttribute() {}, remove() {}, querySelector() { return el(); }, querySelectorAll() { return []; }, classList: { add() {}, remove() {}, toggle() {} } }; }
const els = new Map(); const document = { getElementById(i) { if (!els.has(i)) els.set(i, el(i)); return els.get(i); }, createElement() { return el(); }, body: el("body"), addEventListener() {} };
const window = {}; const ctx = vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} });
vm.runInContext(script, ctx);
function parseCSV(t) { const rows = []; let row = [], cur = "", q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else if (c !== "\r") cur += c; } if (cur.length || row.length) { row.push(cur); rows.push(row); } return rows; }
const cmp = {};
for (const name of sets) {
  const rows = parseCSV(fs.readFileSync(path.join(dir, name + ".csv"), "utf8")); const h = rows.shift().map(x => x.trim()); const ix = k => h.indexOf(k);
  const recs = rows.filter(r => r.length > 5).map((r, i) => ({ id: String(i), rid: r[ix("record_id")], title: r[ix("title")], authors: r[ix("author")], year: r[ix("year")], journal: r[ix("journal")], doi: r[ix("doi")], _g: r[ix("duplicateid")] }));
  const t0 = Date.now(); const out = ctx.window.__almDedup(recs, { threshold: thr, yearTol: ytol, requireAuthor: req }); const sec = (Date.now() - t0) / 1000;
  const page = new Map(); out.clusters.forEach((c, k) => { if (c.length > 1) c.forEach(id => page.set(recs[+id].rid, "p" + k)); });
  const tg = new Map(); recs.forEach(r => (tg.get(r._g) || tg.set(r._g, []).get(r._g)).push(r.rid));
  const truth = new Map(); let k = 0; for (const g of tg.values()) { if (g.length > 1) { g.forEach(r => truth.set(r, "t" + k)); k++; } }
  const asysd = L.readGroupsTSV(fs.readFileSync(path.join(outDir, mode, name + ".groups.tsv"), "utf8"));
  fs.writeFileSync(path.join(wdir, "page-groups-" + name + ".tsv"), L.writeGroupsTSV(page));
  fs.writeFileSync(path.join(wdir, "truth-groups-" + name + ".tsv"), L.writeGroupsTSV(truth));
  cmp[name] = { ...L.compare(recs.length, page, asysd, truth), pageSeconds: sec };
  console.log(name, JSON.stringify(cmp[name]));
}
fs.writeFileSync(path.join(wdir, "comparison-" + mode + "-" + sets.join("+") + ".json"), JSON.stringify({ mode, pageOptions: { threshold: thr, yearTol: ytol, requireAuthor: req }, sets: cmp }, null, 1));
