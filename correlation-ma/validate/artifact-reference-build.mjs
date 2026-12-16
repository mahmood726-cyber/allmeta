// Builds artifact-reference.json from the output of artifact-reference.R and writes the example data
// of the panel into ../artifact-core.js (between the EXAMPLES markers).
//
//   node artifact-reference-build.mjs <dir with the .out files>
//
// Files are expected as art_<part>_<set or ->_<0|1>.out (0 = package as shipped, 1 = ARTIFACT_FIX=1).
// What the builder leaves out to keep the file small: the settings list of control_psychmeta() is cut
// to the six entries that were set; results of the corrected source are stored only where they differ
// from the shipped package (field "fix"); the limits of the single-study correlations are stored for
// rxyi/rxy and rtpa/rtp only (the other six are the same transformation of the same two limits).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2];
if (!dir) { console.error("usage: node artifact-reference-build.mjs <dir>"); process.exit(1); }
const files = fs.readdirSync(dir).filter(f => /^art_[a-z]+_[A-Za-z0-9-]*_[01]\.out$/.test(f)).sort();
const CTL = ["error_type", "conf_level", "cred_level", "conf_method", "cred_method", "var_unbiased", "hs_override"];
const DEF = { error_type: "mean", conf_level: 0.95, cred_level: 0.8, conf_method: "t", cred_method: "t", var_unbiased: true, hs_override: false };
function slimOpts(o) {
  const out = {};
  for (const k of Object.keys(o)) {
    if (k !== "control") { out[k] = o[k]; continue; }
    const c = {};
    for (const key of CTL) { let v = o.control[key]; if (Array.isArray(v)) v = v[0]; if (v !== undefined && v !== DEF[key]) c[key] = v; }
    out.control = c;
  }
  return out;
}
function read(file) {
  const res = { sets: {}, labels: {}, grid: null, ma: [], cr: [], done: null };
  for (const ln of fs.readFileSync(path.join(dir, file), "utf8").split("\n")) {
    const sp = ln.indexOf(" "); if (sp < 0) continue;
    const tag = ln.slice(0, sp); if (!/^(SET|LABELS|GRID|MA|CR|DONE)$/.test(tag)) continue;
    const o = JSON.parse(ln.slice(sp + 1));
    if (tag === "SET") res.sets[o.name] = o; else if (tag === "LABELS") res.labels[o.set] = o.label; else if (tag === "GRID") res.grid = o;
    else if (tag === "MA") res.ma.push(o); else if (tag === "CR") res.cr.push(o); else res.done = o;
  }
  if (!res.done) throw new Error(file + ": no DONE line (run not finished)");
  return res;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function near(a, b) {
  if (a === b) return true; if (a == null || b == null || typeof a !== "number" || typeof b !== "number") return false;
  return Math.abs(a - b) <= 1e-13 * Math.max(Math.abs(a), Math.abs(b), 1e-8);
}
function nearDeep(a, b) {
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => nearDeep(x, b[i]));
  if (a && typeof a === "object") return b && typeof b === "object" && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => nearDeep(a[k], b[k]));
  return near(a, b);
}
const out = { meta: null, sets: null, labels: {}, grid: null, ma: [], cr: [] };
const warnTexts = [];
const widx = w => { if (!w) return -1; let i = warnTexts.indexOf(w); if (i < 0) { warnTexts.push(w); i = warnTexts.length - 1; } return i; };
let nFixMa = 0, nFixCr = 0;
const groups = {};
for (const f of files) { const m = f.match(/^art_([a-z]+)_([A-Za-z0-9-]*)_([01])\.out$/); (groups[m[1] + "_" + m[2]] ||= {})[m[3]] = f; }
for (const g of Object.keys(groups).sort()) {
  const part = g.split("_")[0];
  if (!groups[g][0] || !groups[g][1]) throw new Error("need both runs (0 and 1) of " + g);
  const a = read(groups[g][0]), b = read(groups[g][1]);
  if (a.done.fix !== false || b.done.fix !== true) throw new Error(g + ": fix flags wrong");
  if (!out.sets) { out.sets = a.sets; out.meta = { r: a.done.r, psychmeta: a.done.psychmeta }; }
  else if (!same(out.sets, a.sets)) throw new Error(g + ": data sets differ between parts");
  if (!same(a.sets, b.sets)) throw new Error(g + ": data sets differ between the two runs");
  Object.assign(out.labels, a.labels);
  if (a.grid) { if (out.grid && !same(out.grid, a.grid)) throw new Error("grid differs"); out.grid = a.grid; }
  if (a.ma.length !== b.ma.length || a.cr.length !== b.cr.length) throw new Error(g + ": case counts differ between the two runs");
  a.ma.forEach((x, i) => {
    const y = b.ma[i];
    if (x.id !== y.id || x.set !== y.set || !same(x.opts, y.opts)) throw new Error(g + ": case order differs");
    const c = { part, set: x.set, cols: x.cols, opts: slimOpts(x.opts) };
    if (x.error) { c.error = x.error; if (!y.error) throw new Error("fixed run has a value where the shipped one stops"); out.ma.push(c); return; }
    if (y.error) throw new Error("fixed run stops where the shipped one has a value: " + y.error);
    Object.assign(c, { bb: x.bb, ts: x.ts, vgx: x.vgx, vgy: x.vgy, type: x.type, ntype: x.ntype, warn: widx(x.warn), st: x.st });
    // the bare-bones table changes only through metafor weights carried to convergence
    if (!nearDeep(x.bb, y.bb) && !["ML", "REML", "EB", "PM"].includes(x.opts.wt_type)) throw new Error("bare-bones table changed by the corrections");
    const fix = {};
    for (const k of ["bb", "ts", "vgx", "vgy"]) if (!nearDeep(x[k], y[k])) fix[k] = y[k];
    const fst = {};
    for (const k of Object.keys(x.st)) if (!nearDeep(x.st[k], y.st[k])) fst[k] = y.st[k];
    if (Object.keys(fst).length) fix.st = fst;
    if (Object.keys(fix).length) { c.fix = fix; nFixMa++; }
    out.ma.push(c);
  });
  a.cr.forEach((x, i) => {
    const y = b.cr[i];
    if (x.id !== y.id || x.type !== y.type || !same(x.opts, y.opts) || !same(x.rows, y.rows)) throw new Error(g + ": single-study case order differs");
    const c = { type: x.type, opts: x.opts, with_n: x.with_n, rows: x.rows };
    if (x.error) { c.error = x.error; out.cr.push(c); return; }
    const pack = cors => {
      const o = {};
      for (const nm of Object.keys(cors)) {
        const e = cors[nm]; o[nm] = { v: e.value };
        if (e.ne) { o[nm].ne = e.ne; if (/^(rxyi|rxy|rtpa|rtp)$/.test(nm)) { o[nm].lo = e.lo; o[nm].hi = e.hi; } }
      }
      return o;
    };
    c.cors = pack(x.cors); c.art = x.art; c.warn = widx(x.warn);
    const py = pack(y.cors), fix = {};
    for (const nm of Object.keys(c.cors)) if (!nearDeep(c.cors[nm], py[nm])) fix[nm] = py[nm];
    if (!nearDeep(x.art, y.art)) throw new Error("artifacts changed by the corrections");
    if (Object.keys(fix).length) { c.fix = fix; nFixCr++; }
    out.cr.push(c);
  });
}
out.warnings = warnTexts;
out.meta.note = "Generated by artifact-reference.R (shipped package, and ARTIFACT_FIX=1) and artifact-reference-build.mjs. 'fix' holds what the corrected source gives where it differs.";
out.meta.counts = { ma: out.ma.length, ma_errors: out.ma.filter(c => c.error).length, ma_changed_by_fix: nFixMa, cr: out.cr.length, cr_errors: out.cr.filter(c => c.error).length, cr_changed_by_fix: nFixCr };
const json = JSON.stringify(out);
fs.writeFileSync(path.join(here, "artifact-reference.json"), json + "\n");
console.log(out.meta.counts, (json.length / 1e6).toFixed(2) + " MB", "parts:", Object.keys(groups).join(" "));

// example data of the panel
const S = out.sets, head = (s, n) => { const o = {}; for (const k of ["r", "n", "rxx", "ryy", "ux", "uy"]) if (s[k]) o[k] = s[k].slice(0, n); return o; };
// direct restriction in both variables is not defined for r = 0: the example takes the first 8 studies with r != 0
const nz = S.bvdrr.r.map((r, i) => i).filter(i => S.bvdrr.r[i] !== 0).slice(0, 8), pickRows = (s, rows) => { const o = {}; for (const k of ["r", "n", "rxx", "ryy", "ux", "uy"]) if (s[k]) o[k] = rows.map(i => s[k][i]); return o; };
const EX = { meas: head(S.meas, 12), uvdrr: head(S.uvdrr, 12), uvirr: head(S.uvirr, 99), bvdrr: pickRows(S.bvdrr, nz), bvirr: head(S.bvirr12, 12) };
if (out.labels.gonzalez) EX.gonzalez = Object.assign({ label: out.labels.gonzalez }, head(S.gonzalez, 99));
const corePath = path.join(here, "..", "artifact-core.js");
let core = fs.readFileSync(corePath, "utf8");
const a0 = core.indexOf("/*EXAMPLES*/"), a1 = core.indexOf("/*/EXAMPLES*/");
if (a0 < 0 || a1 < 0) throw new Error("EXAMPLES markers not found");
core = core.slice(0, a0) + "/*EXAMPLES*/\n  // written by validate/artifact-reference-build.mjs from the data sets of psychmeta 2.7.0\n  var EXAMPLES = " + JSON.stringify(EX) + ";\n  " + core.slice(a1);
fs.writeFileSync(corePath, core);
