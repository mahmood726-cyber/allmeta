// node summarise.cjs <r1.csv> ...   Tables and the rule of PROTOCOL.md, from the output of metautility.R. Prints JSON last.
"use strict";
const fs = require("fs");
const rows = process.argv.slice(2).flatMap(f => fs.readFileSync(f, "utf8").trim().split(/\r?\n/).map(l => { const p = l.split(","); return [p[0], ...p.slice(1).map(x => (x === "NA" ? NaN : +x))]; }));
const M = { page: [5, 1e-9], flat: [7, 1e-9], metautility: [9, 0.005 + 1e-9], parametric: [11, 1e-9] };
const G = {}; rows.forEach(r => (G[r.slice(0, 4).join(" ")] ||= []).push(r));
const has = (r, i) => r[i] === r[i] && r[i + 1] === r[i + 1], mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const out = [];
for (const key in G) {
  const g = G[key], o = { cell: key, n: g.length, share: +g[0][4].toFixed(4) };
  for (const m in M) {
    const [i, tol] = M[m], ok = g.filter(r => has(r, i)), cov = ok.length ? mean(ok.map(r => +(r[i] - tol <= r[4] && r[4] <= r[i + 1] + tol))) : NaN;
    o[m] = { cov: +(100 * cov).toFixed(1), none: +(100 * (1 - ok.length / g.length)).toFixed(1), width: +mean(ok.map(r => r[i + 1] - r[i])).toFixed(3), n: ok.length, c: cov };
  }
  const both = g.filter(r => has(r, 9)); o.pair = { n: both.length, page: mean(both.map(r => r[6] - r[5])), metautility: mean(both.map(r => r[10] - r[9])) };
  out.push(o);
}
const line = o => "| " + o.cell.replace(/ /g, " | ") + " | " + (100 * o.share).toFixed(1) + " | " + ["page", "metautility", "parametric", "flat"].map(m => (o[m].n ? o[m].cov.toFixed(1) + " (" + o[m].width.toFixed(2) + ")" : "-") + (m === "metautility" || m === "parametric" ? " | " + o[m].none.toFixed(0) : "")).join(" | ") + " |";
console.log("| θ | k | τ² | c | true share % | page: coverage (width) | MetaUtility: coverage (width) | none % | parametric: coverage (width) | none % | flat prior: coverage (width) |\n|---|---|---|---|---|---|---|---|---|---|---|");
out.forEach(o => console.log(line(o)));
const prim = out.filter(o => /^normal (10|20|40) /.test(o.cell) && !/^normal \d+ 0 /.test(o.cell));
if (prim.length) {
  const short = m => { let s = 0, v = 0; prim.forEach(o => { const c = o[m].c; if (c < 0.95) { s += 0.95 - c; v += c * (1 - c) / o[m].n; } }); return [100 * s / prim.length, 100 * Math.sqrt(v) / prim.length]; };
  const [a, sa] = short("page"), [b, sb] = short("metautility"), pw = mean(prim.map(o => o.pair.page)), mw = mean(prim.map(o => o.pair.metautility)), low = m => Math.min(...prim.map(o => o[m].cov));
  const rule = { cells: prim.length, lowest: { page: low("page"), metautility: low("metautility"), parametric: low("parametric"), flat: low("flat") }, shortfall: { page: [a, sa], metautility: [b, sb], parametric: short("parametric"), flat: short("flat") }, widthBoth: [pw, mw], noInterval: mean(prim.map(o => o.metautility.none)), noIntervalParametric: mean(prim.map(o => o.parametric.none)) };
  rule.met = [rule.lowest.page >= 93, b - a > 3 * Math.hypot(sa, sb), pw < mw];
  console.log(JSON.stringify(rule));
}
