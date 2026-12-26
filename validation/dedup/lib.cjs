"use strict";
// Shared code for the citation-dedup validation: CSV reading, candidate pairs, features, models, clustering, metrics.
const fs = require("fs"), path = require("path"), vm = require("vm");
const SETS = ["Diabetes", "NeuroImaging", "Cardiac", "SRSR", "Depression"];
const SEED = 20261223;

// RFC 4180 rows, one at a time. Fields are cut out with slice(), not built character by character: the character-by-character
// reader ran out of memory (3 GB heap) on the 114 MB Depression file.
function* csvRows(t) {
  const n = t.length; let i = 0, row = [];
  while (i < n) {
    let v = "";
    for (;;) {   // a field: any mix of quoted and unquoted runs, as in the benchmark reader
      if (t[i] === '"') {
        let from = i + 1, e = t.indexOf('"', from);
        while (e >= 0 && t[e + 1] === '"') { v += t.slice(from, e + 1); from = e + 2; e = t.indexOf('"', from); }
        if (e < 0) e = n;
        v += t.slice(from, e); i = e + 1;
      } else { let e = i; while (e < n && t[e] !== "," && t[e] !== "\n" && t[e] !== '"') e++; v += t.slice(i, e).replace(/\r/g, ""); i = e; }
      if (i >= n || t[i] === "," || t[i] === "\n") break;
    }
    row.push(v);
    if (i >= n || t[i] === "\n") { yield row; row = []; } else if (i === n - 1) { row.push(""); yield row; row = []; }
    i++;
  }
}
const parseCSV = t => [...csvRows(t)];
const own = s => Buffer.from(s, "utf8").toString("utf8");   // a copy, so that a field does not keep the whole file text alive
function readRecords(dir, set) {
  const buf = fs.readFileSync(path.join(dir, set + "_duplicates_labelled.csv"));
  let text; try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder("windows-1252").decode(buf); }
  const recs = []; let h = null;
  for (const r of csvRows(text)) {
    if (!h) { h = r.map(x => x.trim()); continue; }
    if (r.length <= 5) continue;
    const f = k => own(r[h.indexOf(k)] || ""), i = recs.length;
    recs.push({ id: String(i), rid: f("record_id"), g: f("duplicateid"), title: f("title"), authors: f("author"), year: f("year"), journal: f("journal"),
      doi: f("doi"), pages: f("pages"), volume: f("volume"), number: f("number"), abstract: f("abstract"), isbn: f("isbn") });
  }
  return recs;
}

// ---- normalisation (the first block mirrors learnedEdges() in citation-dedup/index.html)
const fold = s => String(s == null ? "" : s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const normT = s => fold(s).replace(/<[^>]*>/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(a|an|the|of|in|on|for|and|or|to|with|at|by)\b/g, " ").replace(/\s+/g, " ").trim();
// Trigram sets as sorted integer codes. Normalised text uses only space, 0-9 and a-z, so the code is exact (no collisions) and
// sorts like the string; memory is a small fraction of a Set of strings and the Jaccard values are the same.
const chr = c => (c === 32 ? 0 : c < 58 ? c - 47 : c - 86);   // space 0, digits 1-10, letters 11-36
const tri = s => { const t = "  " + s + "  ", a = new Uint16Array(t.length - 2); for (let i = 0; i + 3 <= t.length; i++) a[i] = (chr(t.charCodeAt(i)) * 37 + chr(t.charCodeAt(i + 1))) * 37 + chr(t.charCodeAt(i + 2)); a.sort(); let n = 0; for (let i = 0; i < a.length; i++) if (!i || a[i] !== a[i - 1]) a[n++] = a[i]; return a.slice(0, n); };
const common = (a, b) => { let i = 0, j = 0, n = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { n++; i++; j++; } else if (a[i] < b[j]) i++; else j++; } return n; };
const jac = (a, b) => { if (!a.length || !b.length) return 0; const i = common(a, b); return i / (a.length + b.length - i); };
const contain = (a, b) => (a.length && b.length ? common(a, b) / Math.min(a.length, b.length) : 0);
function lDOI(s) {
  s = fold(s).trim(); try { s = decodeURIComponent(s); } catch (e) { /* keep */ }
  s = s.replace(/^(https?:\/\/)?(dx\.)?(www\.)?doi\.org\//, "").replace(/^doi:?\s*/, "").replace(/%2f/g, "/").replace(/\s*\[.*$/, "").replace(/[.,;]+$/, "");
  const m = s.match(/10\.\d{4,9}\/\S+/); return m ? m[0] : "";
}
const NOTICE = /\b(erratum|errata|corrigendum|correction|retraction|retracted|comment|commentary|reply|response to|letter|editorial)\b/;
function prep(records) {
  return records.map((r, i) => {
    const title = normT(r.title), ab = normT(r.abstract), sn = fold(r.authors).replace(/[^a-z .\-']/g, " ").split(/\s+/).filter(x => x.replace(/[.\-']/g, "").length >= 3);
    const pg = String(r.pages || "").trim(), p0 = (pg.match(/[a-z]?\d+/i) || [""])[0].toLowerCase(), p1 = (pg.match(/\d+\s*[-\u2013]\s*(\d+)/) || [])[1] || "";
    const d0 = p0.replace(/\D/g, ""), pEndFull = p1 ? (p1.length < d0.length ? d0.slice(0, d0.length - p1.length) + p1 : p1) : "";   // 221-8 -> 228
    const jn = fold(r.journal).replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim(), jw = jn.split(" ").filter(w => w && !/^(of|the|and|in|for|on|de|la|der|und)$/.test(w));
    return { i, title, tri: tri(title), nums: (title.match(/\d+/g) || []).join(" "), notice: NOTICE.test(fold(r.title)) ? 1 : 0, ab: ab.slice(0, 400), abLen: ab.length,   // abstract trigrams are built per candidate pair, not held for every record
     
      doi: lDOI(r.doi), snSet: new Set(sn), s1: sn[0] || "", s1s: (sn[0] || "").replace(/[^a-z]/g, "").slice(0, 6), year: parseInt(r.year, 10) || NaN,
      jn, jT: tri(jn), jw, p0, p1, pEndFull, vol: String(r.volume || "").trim().toLowerCase(), num: String(r.number || "").trim().toLowerCase(),
      isbn: (String(r.isbn || "").toLowerCase().match(/[\dx]{4}-?[\dx]{4}/g) || []).map(x => x.replace("-", "")) };
  });
}
function candidates(R) {
  const n = R.length, seen = new Set(), pairs = [];
  const add = (i, j) => { if (i === j) return; if (i > j) { const t = i; i = j; j = t; } const k = i * n + j; if (!seen.has(k)) { seen.add(k); pairs.push([i, j]); } };
  const block = (keyf, cap) => { const m = new Map(); R.forEach(r => { const k = keyf(r); if (k) { let l = m.get(k); if (!l) m.set(k, l = []); l.push(r.i); } }); for (const l of m.values()) if (l.length > 1 && l.length <= cap) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) add(l[x], l[y]); };
  block(r => r.doi, 1000);
  block(r => r.p0 && r.vol && !isNaN(r.year) ? [r.year, r.p0, r.vol].join("|") : "", 40);
  block(r => r.p0 && r.s1 && !isNaN(r.year) ? [r.year, r.p0, r.s1].join("|") : "", 40);
  block(r => r.abLen > 60 ? r.ab.slice(0, 80) : "", 40);
  block(r => r.title.length > 30 ? r.title : "", 60);
  // Title trigram prefix filter: Jaccard >= 0.6, rarest trigrams first, lists longer than 150 not extended or read.
  const T = 0.6, DFCAP = 150, tf = new Int32Array(37 ** 3); R.forEach(r => { if (r.title) for (const g of r.tri) tf[g]++; });
  const inv = new Map();
  R.forEach(r => { if (!r.title) return; const gs = Array.from(r.tri).sort((a, b) => tf[a] - tf[b] || a - b), p = Math.min(gs.length, gs.length - Math.ceil(T * gs.length - 1e-9) + 1), s = new Set();
    for (let k = 0; k < p; k++) { let l = inv.get(gs[k]); if (!l) inv.set(gs[k], l = []); if (l.length > DFCAP) continue; for (const j of l) if (!s.has(j)) { s.add(j); if (jac(R[j].tri, r.tri) >= T) add(j, r.i); } l.push(r.i); } });
  return pairs;
}
const acronym = (a, b) => { const s = a.length < b.length ? a : b, l = a.length < b.length ? b : a; return s.length === 1 && l.length > 1 && s[0] === l.map(w => w[0]).join("") ? 1 : 0; };
function feats(a, b) {   // 27 page features, then 14 extra
  const bothT = a.title && b.title, tj = bothT ? jac(a.tri, b.tri) : 0, tm = bothT ? 0 : 1;
  const doiBoth = a.doi && b.doi, doiEq = doiBoth && a.doi === b.doi ? 1 : 0, doiConf = doiBoth && a.doi !== b.doi ? 1 : 0;
  const yb = !isNaN(a.year) && !isNaN(b.year), yd = yb ? Math.abs(a.year - b.year) : 0;
  const sb = a.s1 && b.s1, sEq = sb && a.s1 === b.s1 ? 1 : 0;
  let inter = 0; for (const x of a.snSet) if (b.snSet.has(x)) inter++;
  const aj = a.snSet.size && b.snSet.size ? inter / (a.snSet.size + b.snSet.size - inter) : 0;
  const jb = a.jn && b.jn; let jj = 0;
  if (jb) { jj = jac(a.jT, b.jT); const x = a.jn.length < b.jn.length ? a.jn : b.jn, y = a.jn.length < b.jn.length ? b.jn : a.jn; if (y.startsWith(x.slice(0, 5))) jj = Math.max(jj, 0.7); }
  const pb = a.p0 && b.p0, pEq = pb && a.p0 === b.p0 ? 1 : 0, pEnd = a.p1 && b.p1 ? (a.p1 === b.p1 ? 1 : 0) : 0;
  const vb = a.vol && b.vol, vEq = vb && a.vol === b.vol ? 1 : 0, nb = a.num && b.num, nEq = nb && a.num === b.num ? 1 : 0;
  const ab = a.ab && b.ab, aab = ab ? jac(tri(a.ab), tri(b.ab)) : 0;
  const peB = a.pEndFull && b.pEndFull, peEq = peB && a.pEndFull === b.pEndFull ? 1 : 0;
  const ib = a.isbn.length && b.isbn.length, iEq = ib && a.isbn.some(x => b.isbn.includes(x)) ? 1 : 0;
  const nSmall = Math.min(a.snSet.size, b.snSet.size), nBig = Math.max(a.snSet.size, b.snSet.size);
  const agree = doiEq + (yb && yd === 0 ? 1 : 0) + pEq + vEq + nEq + iEq + sEq;
  const conf = doiConf + (yd > 0 ? 1 : 0) + (pb && !pEq ? 1 : 0) + (vb && !vEq ? 1 : 0) + (nb && !nEq ? 1 : 0) + (sb && !sEq ? 1 : 0);
  return [tj, tm, doiEq, doiConf, doiBoth ? 0 : 1, Math.min(yd, 5), yb ? 0 : 1, yd === 0 && yb ? 1 : 0, sEq, sb ? 0 : 1, aj, jj, jb ? 0 : 1, pEq, pEnd, pb ? 0 : 1, vEq, vb && !vEq ? 1 : 0, nEq, nb && !nEq ? 1 : 0, aab, ab ? 0 : 1,
    tj * (1 - tm) * sEq, tj * pEq, pEq * vEq, pEq * sEq * (yd === 0 ? 1 : 0), aab * tj,
    bothT ? contain(a.tri, b.tri) : 0, bothT && a.nums !== b.nums ? 1 : 0, a.notice !== b.notice ? 1 : 0, peEq, peB && !peEq ? 1 : 0, pb && !pEq ? 1 : 0, iEq, ib && !iEq ? 1 : 0,
    a.s1s && a.s1s === b.s1s ? 1 : 0, nBig ? nSmall / nBig : 0, jb ? acronym(a.jw, b.jw) : 0, ab && aab < 0.3 ? 1 : 0, agree, conf];
}

// Per-set cache of everything the models need, so that no process holds more than one set's records.
function buildSet(dir, set, work) {
  const recs = readRecords(dir, set), R = prep(recs), C = candidates(R), t = recs.map(r => r.g);
  const o = { dois: R.map(r => r.doi), truth: t, C, X: C.map(([i, j]) => feats(R[i], R[j])), y: C.map(([i, j]) => (t[i] === t[j] ? 1 : 0)) };
  fs.writeFileSync(path.join(work, "set_" + set + ".json"), JSON.stringify(o));
  return { set, n: recs.length, candidates: C.length, truePairsCovered: o.y.reduce((a, b) => a + b, 0) };
}
const loadSet = (work, set) => { const o = JSON.parse(fs.readFileSync(path.join(work, "set_" + set + ".json"), "utf8")); o.R = o.dois.map(doi => ({ doi })); return o; };

// ---- models (deterministic). X: array of feature arrays; nf: how many leading features to use
const sig = z => 1 / (1 + Math.exp(-z));
function trainLR(X, y, nf, steps = 300) {
  const n = X.length, mu = new Array(nf).fill(0), sd = new Array(nf).fill(0);
  for (const x of X) for (let k = 0; k < nf; k++) mu[k] += x[k] / n;
  for (const x of X) for (let k = 0; k < nf; k++) sd[k] += (x[k] - mu[k]) ** 2 / n;
  for (let k = 0; k < nf; k++) sd[k] = Math.sqrt(sd[k]) || 1;
  const Z = new Float64Array(n * nf); for (let i = 0; i < n; i++) for (let k = 0; k < nf; k++) Z[i * nf + k] = (X[i][k] - mu[k]) / sd[k];
  const w = new Array(nf + 1).fill(0), m = new Array(nf + 1).fill(0), v = new Array(nf + 1).fill(0);
  for (let e = 1; e <= steps; e++) {
    const g = new Float64Array(nf + 1);
    for (let i = 0; i < n; i++) { let z = w[nf]; const o = i * nf; for (let k = 0; k < nf; k++) z += w[k] * Z[o + k]; const d = sig(z) - y[i]; for (let k = 0; k < nf; k++) g[k] += d * Z[o + k]; g[nf] += d; }
    for (let k = 0; k <= nf; k++) { const gk = g[k] / n + (k < nf ? 1e-4 * w[k] : 0); m[k] = 0.9 * m[k] + 0.1 * gk; v[k] = 0.999 * v[k] + 0.001 * gk * gk; w[k] -= 0.05 * (m[k] / (1 - 0.9 ** e)) / (Math.sqrt(v[k] / (1 - 0.999 ** e)) + 1e-8); }
  }
  return { type: "lr", nf, mu, sd, w: w.slice(0, nf), b: w[nf] };
}
function trainGBT(X, y, nf, trees = 150, depth = 4, lr = 0.1, bins = 32) {
  const n = X.length, cuts = [], B = [];
  for (let k = 0; k < nf; k++) {
    const vals = Float64Array.from(X, x => x[k]).sort(), u = []; for (const x of vals) if (!u.length || x !== u[u.length - 1]) u.push(x);
    const c = u.length <= bins ? u.slice(1) : [...new Set(Array.from({ length: bins - 1 }, (_, q) => vals[Math.floor((q + 1) * n / bins)]))].filter(x => x > u[0]);
    cuts.push(c); B.push(Uint8Array.from(X, x => { let q = 0; while (q < c.length && x[k] >= c[q]) q++; return q; }));
  }
  let pos = 0; for (const t of y) pos += t;
  const f0 = Math.log((pos + 1) / (n - pos + 1)), F = new Float64Array(n).fill(f0), g = new Float64Array(n), h = new Float64Array(n), T = [];
  const build = (idx, d) => {
    let G = 0, H = 0; for (const i of idx) { G += g[i]; H += h[i]; }
    const leaf = () => { const v = -lr * G / (H + 1); for (const i of idx) F[i] += v; return +v.toPrecision(6); };
    if (d === 0 || idx.length < 20) return leaf();
    let gain = 1e-6, bk = -1, bq = 0;
    for (let k = 0; k < nf; k++) { const nb = cuts[k].length + 1; if (nb < 2) continue; const hg = new Float64Array(nb), hh = new Float64Array(nb), bk_ = B[k]; for (const i of idx) { hg[bk_[i]] += g[i]; hh[bk_[i]] += h[i]; }
      let GL = 0, HL = 0; for (let q = 0; q < nb - 1; q++) { GL += hg[q]; HL += hh[q]; const HR = H - HL, GR = G - GL; if (HL < 1 || HR < 1) continue; const s = GL * GL / (HL + 1) + GR * GR / (HR + 1) - G * G / (H + 1); if (s > gain) { gain = s; bk = k; bq = q; } } }
    if (bk < 0) return leaf();
    const L = [], Rr = []; for (const i of idx) (B[bk][i] <= bq ? L : Rr).push(i);
    return [bk, cuts[bk][bq], build(L, d - 1), build(Rr, d - 1)];
  };
  const all = Array.from({ length: n }, (_, i) => i);
  for (let t = 0; t < trees; t++) { for (let i = 0; i < n; i++) { const p = sig(F[i]); g[i] = p - y[i]; h[i] = p * (1 - p); } T.push(build(all, depth)); }
  return { type: "gbt", nf, f0, T };
}
function predict(M, x) {
  if (M.type === "lr") { let z = M.b; for (let k = 0; k < M.nf; k++) z += M.w[k] * (x[k] - M.mu[k]) / M.sd[k]; return sig(z); }
  let z = M.f0; for (let t of M.T) { while (typeof t !== "number") t = x[t[0]] < t[1] ? t[2] : t[3]; z += t; } return sig(z);
}

// ---- clustering: links with p >= tau, strongest first. veto: "strict" | "soft" (conflict allowed at p >= 0.9) | "none"
function cluster(R, pairs, ps, tau, veto) {
  const par = Int32Array.from({ length: R.length }, (_, i) => i), find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const cd = R.map(r => r.doi), idx = []; for (let k = 0; k < pairs.length; k++) if (ps[k] >= tau) idx.push(k);
  idx.sort((a, b) => ps[b] - ps[a] || a - b);
  for (const k of idx) { const a = find(pairs[k][0]), b = find(pairs[k][1]); if (a === b) continue;
    if (cd[a] && cd[b] && cd[a] !== cd[b] && (veto === "strict" || (veto === "soft" && ps[k] < 0.9))) continue;
    par[b] = a; cd[a] = cd[a] || cd[b]; }
  return R.map((_, i) => find(i));
}

// ---- metrics on partitions given as label arrays
const C2 = v => v * (v - 1) / 2;
function counts(pred, truth) {
  const cp = new Map(), ct = new Map(), cj = new Map(), inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (let i = 0; i < pred.length; i++) { inc(cp, pred[i]); inc(ct, truth[i]); inc(cj, pred[i] + "|" + truth[i]); }
  const s = m => { let x = 0; for (const v of m.values()) x += C2(v); return x; };
  const n = pred.length, tp = s(cj), pp = s(cp), tt = s(ct);
  return { tp, fp: pp - tp, fn: tt - tp, rtp: n - cj.size, rrem: n - cp.size, rdup: n - ct.size };
}
const f1 = (tp, fp, fn) => (2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : 1);
function score(pred, truth) {
  const c = counts(pred, truth);
  return { ...c, P: c.tp / (c.tp + c.fp), R: c.tp / (c.tp + c.fn), F1: f1(c.tp, c.fp, c.fn), recP: c.rtp / c.rrem, recR: c.rtp / c.rdup, recF1: 2 * c.rtp / (c.rrem + c.rdup) };
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function pairedBootstrap(a, b, truth, B = 2000, seed = SEED) {   // F1(a) - F1(b), pair and record level
  const n = truth.length, par = Int32Array.from({ length: n }, (_, i) => i), find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (const lab of [a, b, truth]) { const first = new Map(); lab.forEach((l, i) => { if (first.has(l)) par[find(i)] = find(first.get(l)); else first.set(l, i); }); }
  const comp = new Map(); for (let i = 0; i < n; i++) { const r = find(i); let l = comp.get(r); if (!l) comp.set(r, l = []); l.push(i); }
  const S = []; let singles = 0;
  for (const m of comp.values()) { if (m.length < 2) { singles++; continue; } const t = m.map(i => truth[i]), x = counts(m.map(i => a[i]), t), y = counts(m.map(i => b[i]), t); S.push([x.tp, x.fp, x.fn, y.tp, y.fp, y.fn, x.rtp, x.rrem, x.rdup, y.rtp, y.rrem]); }
  const rnd = rng(seed), K = S.length, dP = [], dR = [], fa = [], fb = [];
  // Components of one record contribute zero to every count, so only the multi-record components are resampled.
  for (let r = 0; r < B; r++) { const s = new Float64Array(11); for (let k = 0; k < K; k++) { const c = S[Math.floor(rnd() * K)]; for (let q = 0; q < 11; q++) s[q] += c[q]; }
    const x = f1(s[0], s[1], s[2]), y = f1(s[3], s[4], s[5]); fa.push(x); fb.push(y); dP.push(x - y); dR.push(2 * s[6] / (s[7] + s[8]) - 2 * s[9] / (s[10] + s[8])); }
  const ci = v => { v.sort((p, q) => p - q); return [v[Math.floor(0.025 * B)], v[Math.ceil(0.975 * B) - 1]]; };
  return { components: K, singletons: singles, pairDiff: ci(dP), recDiff: ci(dR), ciA: ci(fa), ciB: ci(fb) };
}

// ---- the page itself, run headless. model: optional replacement for LEARNED_W (used for held-out runs of the page code)
function loadPage(html, model) {
  let script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  if (model) { const re = /const LEARNED_W = \{.*\};/; if (!re.test(script)) throw new Error("LEARNED_W not found in the page"); script = script.replace(re, () => "const LEARNED_W = " + JSON.stringify(model) + ";"); }
  const el = id => ({ id, value: "", textContent: "", innerHTML: "", style: {}, children: [], addEventListener() {}, click() {}, appendChild(c) { return c; }, setAttribute() {}, remove() {}, querySelector() { return el(); }, querySelectorAll() { return []; }, classList: { add() {}, remove() {}, toggle() {} } });
  const els = new Map(), document = { getElementById(i) { if (!els.has(i)) els.set(i, el(i)); return els.get(i); }, createElement() { return el(); }, body: el("body"), addEventListener() {} }, window = {};
  vm.runInContext(script, vm.createContext({ document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} }, Blob: function () {} }));
  return window;
}
function runPage(window, records, engine, yearTol = 0) {   // the page form defaults to yearTol 1; earlier benchmarks used 0
  const clean = records.map(({ g, rid, ...r }) => r), out = window.__almDedup(clean, { threshold: 0.85, yearTol, requireAuthor: "no", engine });
  const lab = new Array(records.length); out.clusters.forEach((c, k) => c.forEach(id => { lab[+id] = k; })); return lab;
}
function readGroups(file, records) {   // ASySD groups (record_id, cluster); records not listed are singletons
  const m = new Map(); fs.readFileSync(file, "utf8").split(/\r?\n/).slice(1).filter(Boolean).forEach(l => { const [r, c] = l.split("\t"); m.set(r, "c" + c); });
  const seen = new Set(records.map(r => r.rid)); for (const r of m.keys()) if (!seen.has(r)) throw new Error("ASySD record_id " + r + " is not in the data");
  return records.map(r => m.get(r.rid) || "s" + r.id);
}
module.exports = { SETS, SEED, parseCSV, readRecords, prep, candidates, feats, buildSet, loadSet, trainLR, trainGBT, predict, cluster, score, pairedBootstrap, loadPage, runPage, readGroups };
