"use strict";
// Round-2 experiment: learned pairwise duplicate matcher (logistic / boosted trees) over ASySD's five labelled sets.
// node learned_dedup.cjs <dir> <trainSets,comma> <testSets,comma> [model=lr|gbt] [tau=0.5]
const fs = require("fs"), path = require("path");
const [dir, trainArg, testArg, model = "lr", tauArg = "0.5"] = process.argv.slice(2);
const TAU = +tauArg;
function parseCSV(t) { const rows = []; let row = [], cur = "", q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else if (c !== "\r") cur += c; } if (cur.length || row.length) { row.push(cur); rows.push(row); } return rows; }
const fold = s => (s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const normT = s => fold(s).replace(/<[^>]*>/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(a|an|the|of|in|on|for|and|or|to|with|at|by)\b/g, " ").replace(/\s+/g, " ").trim();
const tri = s => { const o = new Set(); const t = "  " + s + "  "; for (let i = 0; i + 3 <= t.length; i++) o.add(t.slice(i, i + 3)); return o; };
const jac = (a, b) => { if (!a.size || !b.size) return 0; let i = 0; const [s, l] = a.size < b.size ? [a, b] : [b, a]; for (const x of s) if (l.has(x)) i++; return i / (a.size + b.size - i); };
function normDOI(s) { s = fold(s || "").trim(); try { s = decodeURIComponent(s); } catch (e) {} s = s.replace(/^(https?:\/\/)?(dx\.)?(www\.)?doi\.org\//, "").replace(/^doi:?\s*/, "").replace(/%2f/g, "/").replace(/\s*\[.*$/, "").replace(/[.,;]+$/, ""); const m = s.match(/10\.\d{4,9}\/\S+/); return m ? m[0] : ""; }
function surnames(a) { // author strings are run together ("Adeli K.Lewis G. F."): take tokens of >=3 letters as surname proxies
  const toks = fold(a).replace(/[^a-z .\-']/g, " ").split(/\s+/).filter(x => x.replace(/[.\-']/g, "").length >= 3); return toks; }
function load(name) {
  const rows = parseCSV(fs.readFileSync(path.join(dir, name + ".csv"), "utf8")); const h = rows.shift().map(x => x.trim()); const ix = k => h.indexOf(k);
  return rows.filter(r => r.length > 5).map((r, i) => {
    const title = normT(r[ix("title")]), ab = normT(r[ix("abstract")] || "");
    const au = fold(r[ix("author")]); const sn = surnames(au);
    const pg = (r[ix("pages")] || "").trim(); const p0 = (pg.match(/[a-z]?\d+/i) || [""])[0].toLowerCase();
    const p1 = (pg.match(/\d+\s*[-–]\s*(\d+)/) || [])[1] || "";
    return { i, g: r[ix("duplicateid")], title, tri: tri(title), ab, abT: ab ? tri(ab.slice(0, 400)) : new Set(), doi: normDOI(r[ix("doi")]), sn, snSet: new Set(sn), s1: sn[0] || "",
      year: parseInt(r[ix("year")], 10) || NaN, jn: fold(r[ix("journal")]).replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim(), p0, p1, vol: (r[ix("volume")] || "").trim().toLowerCase(), num: (r[ix("number")] || "").trim().toLowerCase(), isbn: (r[ix("isbn")] || "").trim() };
  });
}
const miss = x => (x ? 0 : 1);
function feats(a, b) {
  const tj = a.title && b.title ? jac(a.tri, b.tri) : 0, tm = (a.title && b.title) ? 0 : 1;
  const doiBoth = a.doi && b.doi, doiEq = doiBoth && a.doi === b.doi ? 1 : 0, doiConf = doiBoth && a.doi !== b.doi ? 1 : 0;
  const yb = !isNaN(a.year) && !isNaN(b.year), yd = yb ? Math.abs(a.year - b.year) : 0;
  const sb = a.s1 && b.s1; const sEq = sb && a.s1 === b.s1 ? 1 : 0;
  let inter = 0; for (const x of a.snSet) if (b.snSet.has(x)) inter++; const aj = a.snSet.size && b.snSet.size ? inter / (a.snSet.size + b.snSet.size - inter) : 0;
  const jb = a.jn && b.jn; let jj = 0; if (jb) { jj = jac(tri(a.jn), tri(b.jn)); const [x, y] = a.jn.length < b.jn.length ? [a.jn, b.jn] : [b.jn, a.jn]; if (y.startsWith(x.slice(0, 5))) jj = Math.max(jj, 0.7); }
  const pb = a.p0 && b.p0, pEq = pb && a.p0 === b.p0 ? 1 : 0, pEnd = a.p1 && b.p1 ? (a.p1 === b.p1 ? 1 : 0) : 0;
  const vb = a.vol && b.vol, vEq = vb && a.vol === b.vol ? 1 : 0, nb = a.num && b.num, nEq = nb && a.num === b.num ? 1 : 0;
  const ab = a.abT.size && b.abT.size, aab = ab ? jac(a.abT, b.abT) : 0;
  return [tj, tm, doiEq, doiConf, doiBoth ? 0 : 1, Math.min(yd, 5), yb ? 0 : 1, yd === 0 && yb ? 1 : 0, sEq, sb ? 0 : 1, aj, jj, jb ? 0 : 1, pEq, pEnd, pb ? 0 : 1, vEq, vb && !vEq ? 1 : 0, nEq, nb && !nEq ? 1 : 0, aab, ab ? 0 : 1,
    tj * (1 - tm) * sEq, tj * pEq, pEq * vEq, pEq * sEq * (yd === 0 ? 1 : 0), aab * tj];
}
const NF = 27;
function candidates(R) {
  const n = R.length, seen = new Set(), out = []; const add = (i, j) => { if (i === j) return; if (i > j) [i, j] = [j, i]; const k = i * n + j; if (!seen.has(k)) { seen.add(k); out.push([i, j]); } };
  const block = (keyf, cap = 40) => { const m = new Map(); R.forEach(r => { const k = keyf(r); if (k) { let l = m.get(k); if (!l) m.set(k, l = []); l.push(r.i); } }); for (const l of m.values()) if (l.length > 1 && l.length <= cap) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) add(l[x], l[y]); };
  block(r => r.doi, 1000);
  block(r => r.p0 && r.vol && !isNaN(r.year) ? [r.year, r.p0, r.vol].join("|") : "");
  block(r => r.p0 && r.s1 && !isNaN(r.year) ? [r.year, r.p0, r.s1].join("|") : "");
  block(r => r.ab.length > 60 ? r.ab.slice(0, 80) : "");
  block(r => r.title.length > 30 ? r.title : "", 60);
  // title trigram prefix filter at 0.55
  const T = 0.6, DFCAP = 150, tf = new Map(); R.forEach(r => { if (r.title) for (const g of r.tri) tf.set(g, (tf.get(g) || 0) + 1); });
  const inv = new Map();
  R.forEach(r => { if (!r.title) return; const gs = [...r.tri].sort((a, b) => (tf.get(a) - tf.get(b)) || (a < b ? -1 : 1)); const p = Math.min(gs.length, gs.length - Math.ceil(T * gs.length - 1e-9) + 1); const s = new Set();
    for (let k = 0; k < p; k++) { let l = inv.get(gs[k]); if (!l) inv.set(gs[k], l = []); if (l.length > DFCAP) continue; for (const j of l) if (!s.has(j)) { s.add(j); if (jac(R[j].tri, r.tri) >= T) add(j, r.i); } l.push(r.i); } });
  return out;
}
// ---- models
function trainLR(X, y, epochs = 60) { const mu = new Array(NF).fill(0), sd = new Array(NF).fill(0); X.forEach(x => x.forEach((v, k) => mu[k] += v)); mu.forEach((v, k) => mu[k] = v / X.length); X.forEach(x => x.forEach((v, k) => sd[k] += (v - mu[k]) ** 2)); sd.forEach((v, k) => sd[k] = Math.sqrt(v / X.length) || 1);
  const w = new Array(NF).fill(0); let b = 0; const n = X.length; const Z = X.map(x => x.map((v, k) => (v - mu[k]) / sd[k]));
  // full-batch Adam
  let m = new Array(NF + 1).fill(0), v2 = new Array(NF + 1).fill(0);
  for (let e = 1; e <= epochs * 5; e++) { const g = new Array(NF + 1).fill(0); for (let i = 0; i < n; i++) { let z = b; const zi = Z[i]; for (let k = 0; k < NF; k++) z += w[k] * zi[k]; const p = 1 / (1 + Math.exp(-z)), d = p - y[i]; for (let k = 0; k < NF; k++) g[k] += d * zi[k]; g[NF] += d; }
    for (let k = 0; k <= NF; k++) { const gk = g[k] / n + (k < NF ? 1e-4 * w[k] : 0); m[k] = .9 * m[k] + .1 * gk; v2[k] = .999 * v2[k] + .001 * gk * gk; const st = .05 * (m[k] / (1 - .9 ** e)) / (Math.sqrt(v2[k] / (1 - .999 ** e)) + 1e-8); if (k < NF) w[k] -= st; else b -= st; } }
  const f = x => { let z = b; for (let k = 0; k < NF; k++) z += w[k] * (x[k] - mu[k]) / sd[k]; return 1 / (1 + Math.exp(-z)); }; f.params = { mu, sd, w, b }; return f; }
function trainGBT(X, y, trees = 150, depth = 4, lr = 0.1) { const n = X.length; let F = new Float64Array(n).fill(Math.log((y.reduce((a, b) => a + b, 0) + 1) / (n - y.reduce((a, b) => a + b, 0) + 1))); const f0 = F[0]; const T = [];
  const build = (idx, g, h, d) => { let G = 0, H = 0; for (const i of idx) { G += g[i]; H += h[i]; } const leaf = { v: -G / (H + 1) }; if (d === 0 || idx.length < 20) return leaf; let best = { gain: 1e-6 };
    for (let k = 0; k < NF; k++) { const vals = idx.map(i => X[i][k]); const u = [...new Set(vals)].sort((a, b) => a - b); if (u.length < 2) continue; const cands = u.length > 12 ? Array.from({ length: 11 }, (_, q) => u[Math.floor((q + 1) * u.length / 12)]) : u.slice(1);
      for (const c of cands) { let GL = 0, HL = 0; for (const i of idx) if (X[i][k] < c) { GL += g[i]; HL += h[i]; } const GR = G - GL, HR = H - HL; if (HL < 1 || HR < 1) continue; const gain = GL * GL / (HL + 1) + GR * GR / (HR + 1) - G * G / (H + 1); if (gain > best.gain) best = { gain, k, c }; } }
    if (best.k === undefined) return leaf; const L = [], Rr = []; for (const i of idx) (X[i][best.k] < best.c ? L : Rr).push(i); return { k: best.k, c: best.c, l: build(L, g, h, d - 1), r: build(Rr, g, h, d - 1) }; };
  const ev = (t, x) => t.k === undefined ? t.v : ev(x[t.k] < t.c ? t.l : t.r, x);
  const all = X.map((_, i) => i);
  for (let t = 0; t < trees; t++) { const g = new Float64Array(n), h = new Float64Array(n); for (let i = 0; i < n; i++) { const p = 1 / (1 + Math.exp(-F[i])); g[i] = p - y[i]; h[i] = p * (1 - p); } const tr = build(all, g, h, depth); T.push(tr); for (let i = 0; i < n; i++) F[i] += lr * ev(tr, X[i]); }
  return x => { let z = f0; for (const t of T) z += lr * ev(t, x); return 1 / (1 + Math.exp(-z)); }; }
// ---- clustering + scoring
function cluster(R, pairs, ps, tau) {
  const n = R.length, par = Int32Array.from({ length: n }, (_, i) => i); const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const cd = R.map(r => r.doi ? [r.doi] : []); const idx = pairs.map((_, k) => k).filter(k => ps[k] >= tau).sort((a, b) => ps[b] - ps[a]);
  for (const k of idx) { const [i, j] = pairs[k]; const a = find(i), b = find(j); if (a === b) continue; if (!process.env.NOVETO && cd[a].length && cd[b].length && !cd[a].some(d => cd[b].includes(d))) continue; par[b] = a; cd[a] = cd[a].length && cd[b].length ? cd[a] : cd[a].length ? cd[a] : cd[b]; }
  return R.map((_, i) => find(i)); }
function recLevel(R, pred) { const g = new Map(); R.forEach((r, i) => { const k = pred[i]; if (!g.has(k)) g.set(k, []); g.get(k).push(r); });
  let removed = 0, ok = 0; for (const m of g.values()) { m.sort((a, b) => a.i - b.i); for (let x = 1; x < m.length; x++) { removed++; if (m[x].g === m[0].g) ok++; } }
  const tg = new Map(); R.forEach(r => tg.set(r.g, (tg.get(r.g) || 0) + 1)); let td = 0; for (const c of tg.values()) td += c - 1; const sens = ok / td, prec = ok / removed; return { recSens: +sens.toFixed(4), recPrec: +prec.toFixed(4), recF1: +(2 * sens * prec / (sens + prec)).toFixed(4) }; }
function f1(R, pred) { const pairsC = a => { const m = new Map(); a.forEach(v => m.set(v, (m.get(v) || 0) + 1)); let s = 0; for (const c of m.values()) s += c * (c - 1) / 2; return s; };
  const gid = R.map(r => r.g); const joint = R.map((_, i) => pred[i] + "|" + gid[i]); const tp = pairsC(joint), pp = pairsC(pred), tt = pairsC(gid); const P = tp / pp, Rc = tp / tt; return { fj: pp - tp, ms: tt - tp, P: +P.toFixed(4), R: +Rc.toFixed(4), F1: +(2 * P * Rc / (P + Rc)).toFixed(4) }; }
// ---- main
function getSet(s) { const R = load(s); const cf = "/tmp/cache_" + s + ".json"; let C, F; if (fs.existsSync(cf)) { ({ C, F } = JSON.parse(fs.readFileSync(cf))); } else { C = candidates(R); F = C.map(([i, j]) => feats(R[i], R[j])); fs.writeFileSync(cf, JSON.stringify({ C, F })); } return { R, C, F }; }
const trainSets = trainArg.split(",").filter(Boolean), testSets = testArg.split(",").filter(Boolean);
let X = [], y = [];
const cache = {};
for (const s of trainSets) { const { R, C, F } = getSet(s); C.forEach(([i, j], k) => { X.push(F[k]); y.push(R[i].g === R[j].g ? 1 : 0); }); console.error(s, "train cand", C.length, "pos", y.reduce((a, b) => a + b, 0)); }
const t0 = Date.now(); const predict = model === "gbt" ? trainGBT(X, y) : trainLR(X, y); console.error("trained", X.length, (Date.now() - t0) / 1000, "s");
if (process.env.DUMPW) fs.writeFileSync(process.env.DUMPW, JSON.stringify(predict.params));
for (const s of testSets) { const { R, C, F } = getSet(s); const ps = F.map(predict);
  const tt = new Map(); R.forEach(r => tt.set(r.g, (tt.get(r.g) || 0) + 1)); let tot = 0; for (const c of tt.values()) tot += c * (c - 1) / 2; let cov = 0; C.forEach(([i, j]) => { if (R[i].g === R[j].g) cov++; });
  const cl = cluster(R, C, ps, TAU); console.log(JSON.stringify({ model, train: trainSets.join("+"), test: s, n: R.length, cand: C.length, candRecall: +(cov / tot).toFixed(4), tau: TAU, ...f1(R, cl), ...recLevel(R, cl) })); }
if (process.env.DIAG) { const s = testSets[0]; const R = load(s); const C = candidates(R); const ps = C.map(([i, j]) => predict(feats(R[i], R[j]))); let low = 0, conf = 0, ex = []; C.forEach(([i, j], k) => { if (R[i].g === R[j].g && ps[k] < TAU) { low++; if (R[i].doi && R[j].doi && R[i].doi !== R[j].doi) conf++; if (ex.length < 6) ex.push({ p: +ps[k].toFixed(3), a: [R[i].title.slice(0, 60), R[i].year, R[i].doi, R[i].p0, R[i].vol, R[i].s1], b: [R[j].title.slice(0, 60), R[j].year, R[j].doi, R[j].p0, R[j].vol, R[j].s1] }); } }); console.log({ low, conf }); console.log(JSON.stringify(ex, null, 1)); }
