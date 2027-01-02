// Experimental ranking engine used ONLY for tuning (tuning-half datasets). The shipped code lives in screen/index.html
// and is what page_sim.mjs measures. Pure JS, no dependencies, no downloaded model.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { serialize, deserialize } from "v8";

export const DEFAULTS = {
  // features
  ngram: 2, minDf: 1, maxDf: 0.95, sublinear: true, titleWeight: 1, stop: false, stem: false,
  // linear SVM (L2 regularised, squared hinge, regularised bias = liblinear L2R_L2LOSS_SVC)
  C: 0.11, ratio: 9.8, tol: 1e-3, maxEpoch: 200,
  // blend weights over z-scored pool scores
  svm: 1, nb: 0, lsa: 0,
  nbAlpha: 1, nbRatio: 1.2, lsaDim: 128, lsaC: 0.11, lsaRatio: 9.8,
  // pseudo-negatives: `pseudo` random pool records as weak negatives, total weight pseudoW x (sum of negative weight),
  // faded out as real negatives accumulate
  pseudo: 0, pseudoW: 1, pseudoFade: 50,
};

const STOP = new Set(("a about above after again against all am an and any are as at be because been before being below between both but by can did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not of off on once only or other our out over own same she so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with you your").split(" "));

function stem(w) { // plural stripping only (Harman's S-stemmer)
  if (w.length > 4 && w.endsWith("ies") && !/[ae]ies$/.test(w)) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("es") && !/[aeo]es$/.test(w)) return w.slice(0, -1);
  if (w.length > 3 && w.endsWith("s") && !/[us]s$/.test(w)) return w.slice(0, -1);
  return w;
}
function tokens(s, cfg) { // sklearn's (?u)\b\w\w+\b on lower-cased text
  let t = String(s || "").toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || [];
  if (cfg.stop) t = t.filter((w) => !STOP.has(w));
  if (cfg.stem) t = t.map(stem);
  return t;
}

export function buildFeatures(titles, abstracts, cfg) {
  const N = titles.length, vocab = new Map(), df = [], docs = new Array(N);
  for (let i = 0; i < N; i++) {
    const tf = new Map();
    const add = (toks, w) => {
      for (let k = 0; k < toks.length; k++) {
        for (let g = 1; g <= cfg.ngram && k + g <= toks.length; g++) {
          const key = g === 1 ? toks[k] : toks.slice(k, k + g).join(" ");
          let id = vocab.get(key);
          if (id === undefined) { id = vocab.size; vocab.set(key, id); df.push(0); }
          tf.set(id, (tf.get(id) || 0) + w);
        }
      }
    };
    // title and abstract joined, as ASReview does; extra title weight adds title n-grams again
    add(tokens(titles[i] + " " + abstracts[i], cfg), 1);
    if (cfg.titleWeight > 1) add(tokens(titles[i], cfg), cfg.titleWeight - 1);
    for (const id of tf.keys()) df[id]++;
    docs[i] = tf;
  }
  // Terms found in one record only cannot affect another record's score. They are kept exactly as a per-record scalar
  // (`self` = their squared weight after normalisation) instead of as columns. Columns are sorted by frequency for cache locality.
  const keep = []; for (let t = 0; t < df.length; t++) if (df[t] >= Math.max(2, cfg.minDf) && df[t] <= cfg.maxDf * N) keep.push(t);
  keep.sort((a, b) => df[b] - df[a] || a - b);
  const M = keep.length, remap = new Int32Array(vocab.size).fill(-1), idf = new Float64Array(M);
  keep.forEach((t, m) => { remap[t] = m; idf[m] = Math.log((1 + N) / (1 + df[t])) + 1; });
  const single = cfg.minDf <= 1 && cfg.maxDf * N >= 1, idf1 = Math.log((1 + N) / 2) + 1, self = new Float64Array(N);
  let nnz = 0; for (const d of docs) for (const id of d.keys()) if (remap[id] >= 0) nnz++;
  const ptr = new Int32Array(N + 1), ind = new Int32Array(nnz), val = new Float64Array(nnz);
  let p = 0;
  for (let i = 0; i < N; i++) {
    const s = p; let nn = 0, own = 0;
    for (const [id, c] of docs[i]) {
      const m = remap[id];
      if (m < 0) { if (single && df[id] === 1) { const v = (cfg.sublinear ? 1 + Math.log(c) : c) * idf1; own += v * v; } continue; }
      const v = (cfg.sublinear ? 1 + Math.log(c) : c) * idf[m]; ind[p] = m; val[p++] = v; nn += v * v;
    }
    nn += own; self[i] = nn ? own / nn : 0; nn = Math.sqrt(nn) || 1; for (let k = s; k < p; k++) val[k] /= nn;
    ptr[i + 1] = p; docs[i] = null;
  }
  return { N, M, ptr, ind, val, self };
}

// Truncated SVD of the TF-IDF matrix (randomised range finder, 2 power iterations), rows L2-normalised.
export function buildLsa(F, dim, seed = 1) {
  const { N, M, ptr, ind, val } = F, k = Math.min(dim + 8, N, M);
  let s = seed; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const mulX = (B) => { const Y = new Float64Array(N * k); for (let i = 0; i < N; i++) for (let p = ptr[i]; p < ptr[i + 1]; p++) { const v = val[p], o = ind[p] * k, y = i * k; for (let c = 0; c < k; c++) Y[y + c] += v * B[o + c]; } return Y; };
  const mulXt = (Y) => { const B = new Float64Array(M * k); for (let i = 0; i < N; i++) for (let p = ptr[i]; p < ptr[i + 1]; p++) { const v = val[p], o = ind[p] * k, y = i * k; for (let c = 0; c < k; c++) B[o + c] += v * Y[y + c]; } return B; };
  const orth = (A, n) => { // modified Gram-Schmidt, updating all later columns in one row-wise pass (memory order)
    const r = new Float64Array(k);
    for (let c = 0; c < k; c++) {
      let d = 0; for (let i = 0; i < n; i++) d += A[i * k + c] ** 2; d = Math.sqrt(d) || 1; for (let i = 0; i < n; i++) A[i * k + c] /= d;
      r.fill(0);
      for (let i = 0; i < n; i++) { const o = i * k, u = A[o + c]; if (u) for (let q = c + 1; q < k; q++) r[q] += u * A[o + q]; }
      for (let i = 0; i < n; i++) { const o = i * k, u = A[o + c]; if (u) for (let q = c + 1; q < k; q++) A[o + q] -= r[q] * u; }
    }
  };
  let B = new Float64Array(M * k); for (let i = 0; i < B.length; i++) B[i] = gauss();
  let Y = mulX(B);
  for (let it = 0; it < 2; it++) { orth(Y, N); Y = mulX(mulXt(Y)); }
  orth(Y, N); B = mulXt(Y); orth(B, M);      // B spans the top right-singular subspace
  const Z = mulX(B);                          // document coordinates (rotation-invariant for a linear SVM)
  for (let i = 0; i < N; i++) { let nn = 0; for (let c = 0; c < k; c++) nn += Z[i * k + c] ** 2; nn = Math.sqrt(nn) || 1; for (let c = 0; c < k; c++) Z[i * k + c] /= nn; }
  const p2 = new Int32Array(N + 1), i2 = new Int32Array(N * k);
  for (let i = 0; i < N; i++) { p2[i + 1] = (i + 1) * k; for (let c = 0; c < k; c++) i2[i * k + c] = c; }
  return { N, M: k, ptr: p2, ind: i2, val: Z };
}

// Warm-started dual coordinate descent (Hsieh et al. 2008) for the L2-loss linear SVM with a regularised bias.
export class WarmSvm {
  constructor(F, tol, maxEpoch) {
    this.F = F; this.w = new Float64Array(F.M); this.b = 0; this.alpha = new Float64Array(F.N); this.tol = tol; this.maxEpoch = maxEpoch;
    this.q = new Float64Array(F.N);
    for (let i = 0; i < F.N; i++) { let s = 1 + (F.self ? F.self[i] : 0); for (let p = F.ptr[i]; p < F.ptr[i + 1]; p++) s += F.val[p] * F.val[p]; this.q[i] = s; }
  }
  fit(idx, ys, cs) { // ys in {+1,-1}, cs = per-record C
    const { ptr, ind, val, self } = this.F, { w, alpha, q } = this, n = idx.length;
    const perm = new Int32Array(n); for (let t = 0; t < n; t++) perm[t] = n - 1 - t;
    for (let e = 0; e < this.maxEpoch; e++) {
      this.epochs = (this.epochs || 0) + 1;
      let mx = -Infinity, mn = Infinity;
      if (e) for (let t = n - 1; t > 0; t--) { // random order each pass: much faster than cyclic when records share the bias
        this.r = (Math.imul(this.r || 1, 1103515245) + 12345) & 0x7fffffff;
        const j = this.r % (t + 1), h = perm[t]; perm[t] = perm[j]; perm[j] = h;
      }
      for (let u = 0; u < n; u++) {
        const t = perm[u], i = idx[t], y = ys[t], D = 0.5 / cs[t];
        let f = this.b + (self ? y * alpha[i] * self[i] : 0); for (let p = ptr[i]; p < ptr[i + 1]; p++) f += w[ind[p]] * val[p];
        const G = y * f - 1 + D * alpha[i], PG = alpha[i] === 0 ? Math.min(G, 0) : G;
        if (PG > mx) mx = PG; if (PG < mn) mn = PG;
        if (PG > 1e-12 || PG < -1e-12) {
          const a0 = alpha[i], a1 = Math.max(a0 - G / (q[i] + D), 0), d = (a1 - a0) * y;
          if (d !== 0) { alpha[i] = a1; this.b += d; for (let p = ptr[i]; p < ptr[i + 1]; p++) w[ind[p]] += d * val[p]; }
        }
      }
      if (mx - mn <= this.tol) break;
    }
  }
  drop(i, y) { // remove a (pseudo) record's contribution
    const a = this.alpha[i]; if (!a) return; const { ptr, ind, val } = this.F; this.alpha[i] = 0; this.b -= a * y;
    for (let p = ptr[i]; p < ptr[i + 1]; p++) this.w[ind[p]] -= a * y * val[p];
  }
  score(rows, out) {
    const { ptr, ind, val } = this.F, w = this.w;
    for (let t = 0; t < rows.length; t++) { const i = rows[t]; let f = this.b; for (let p = ptr[i]; p < ptr[i + 1]; p++) f += w[ind[p]] * val[p]; out[t] = f; }
  }
}

function zAdd(sum, s, wt) {
  let m = 0, v = 0; const n = s.length; for (let i = 0; i < n; i++) m += s[i]; m /= n;
  for (let i = 0; i < n; i++) v += (s[i] - m) ** 2; const sd = Math.sqrt(v / n) || 1;
  for (let i = 0; i < n; i++) sum[i] += wt * (s[i] - m) / sd;
}

// Feature matrices are cached under $SCREEN_CACHE (if set), keyed by dataset and feature settings.
export function prepare(data, cfg, key) {
  const dir = process.env.SCREEN_CACHE, tag = [cfg.ngram, cfg.minDf, cfg.maxDf, cfg.sublinear, cfg.titleWeight, cfg.stop, cfg.stem].join("_");
  const cached = (name, make) => {
    if (!dir || !key) return make();
    const f = join(dir, key + "__" + name + ".bin");
    if (existsSync(f)) return deserialize(readFileSync(f));
    const F = make(); mkdirSync(dir, { recursive: true }); writeFileSync(f, serialize(F)); return F;
  };
  const F = cached(tag, () => buildFeatures(data.title, data.abstract, cfg));
  return { F, L: cfg.lsa ? cached(tag + "_lsa" + cfg.lsaDim, () => buildLsa(F, cfg.lsaDim)) : null };
}

export function simulate(P, y, prior, cfg, seed = 1) {
  const { F, L } = P, N = F.N, order = prior.slice(), lab = new Uint8Array(N); for (const i of order) lab[i] = 1;
  let left = 0; for (let i = 0; i < N; i++) if (y[i] && !lab[i]) left++;
  const svm = cfg.svm ? new WarmSvm(F, cfg.tol, cfg.maxEpoch) : null, lsa = L ? new WarmSvm(L, cfg.tol, cfg.maxEpoch) : null;
  const fc1 = cfg.nb ? new Float64Array(F.M) : null, fc0 = cfg.nb ? new Float64Array(F.M) : null;
  let t1 = 0, t0 = 0, nPos = 0, nNeg = 0;
  const seen = (i) => { // incremental NB counts
    if (y[i]) nPos++; else nNeg++;
    if (!cfg.nb) return; const fc = y[i] ? fc1 : fc0; let s = 0;
    for (let p = F.ptr[i]; p < F.ptr[i + 1]; p++) { fc[F.ind[p]] += F.val[p]; s += F.val[p]; } if (y[i]) t1 += s; else t0 += s;
  };
  order.forEach(seen);
  let pseudo = [];
  if (cfg.pseudo) { let s = seed * 7919 + 17; const r = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }; const S = new Set(); while (S.size < Math.min(cfg.pseudo, N >> 2)) { const i = Math.floor(r() * N); if (!lab[i]) S.add(i); } pseudo = [...S]; }
  const pool = []; for (let i = 0; i < N; i++) if (!lab[i]) pool.push(i);
  const dlp = cfg.nb ? new Float64Array(F.M) : null;
  while (left) {
    const n = order.length, fade = cfg.pseudo ? Math.max(0, 1 - nNeg / cfg.pseudoFade) : 0;
    if (!fade && pseudo.length) { for (const i of pseudo) { svm && svm.drop(i, -1); lsa && lsa.drop(i, -1); } pseudo = []; }
    const idx = order.concat(pseudo), ys = new Int8Array(idx.length), cs = new Float64Array(idx.length);
    const fitSvm = (S, C, ratio) => {
      const wn = nPos / (ratio * nNeg), sc = n / (nPos + nNeg * wn);
      for (let t = 0; t < n; t++) { const pos = y[order[t]]; ys[t] = pos ? 1 : -1; cs[t] = C * sc * (pos ? 1 : wn); }
      for (let t = n; t < idx.length; t++) { ys[t] = -1; cs[t] = Math.max(1e-9, C * sc * wn * nNeg * cfg.pseudoW * fade / pseudo.length); }
      S.fit(idx, ys, cs);
    };
    const tot = new Float64Array(pool.length), s = new Float64Array(pool.length);
    if (svm) { fitSvm(svm, cfg.C, cfg.ratio); svm.score(pool, s); zAdd(tot, s, cfg.svm); }
    if (lsa) { fitSvm(lsa, cfg.lsaC, cfg.lsaRatio); lsa.score(pool, s); zAdd(tot, s, cfg.lsa); }
    if (cfg.nb) {
      const wn = nPos / (cfg.nbRatio * nNeg), sc = n / (nPos + nNeg * wn), a = cfg.nbAlpha, M = F.M;
      const d1 = Math.log(t1 * sc + a * M), d0 = Math.log(t0 * sc * wn + a * M);
      for (let j = 0; j < M; j++) dlp[j] = Math.log(fc1[j] * sc + a) - d1 - Math.log(fc0[j] * sc * wn + a) + d0;
      for (let t = 0; t < pool.length; t++) { const i = pool[t]; let f = 0; for (let p = F.ptr[i]; p < F.ptr[i + 1]; p++) f += dlp[F.ind[p]] * F.val[p]; s[t] = f; }
      zAdd(tot, s, cfg.nb);
    }
    // cfg.refit = 0 -> one record per query (protocol). Tuning uses 0.005: refit every max(1, 0.5% of labelled) records.
    const take = Math.min(pool.length, Math.max(1, Math.floor(n * (cfg.refit || 0))));
    const top = Array.from(pool.keys()); if (take > 1) top.sort((a, b) => tot[b] - tot[a] || a - b); else { let best = 0; for (let t = 1; t < pool.length; t++) if (tot[t] > tot[best]) best = t; top[0] = best; }
    const picks = top.slice(0, take).map((t) => pool[t]), gone = new Set(picks);
    for (const pick of picks) {
      if (!left) break;
      order.push(pick); lab[pick] = 1; if (y[pick]) left--; seen(pick);
      if (pseudo.length) { const k = pseudo.indexOf(pick); if (k >= 0) { svm && svm.drop(pick, -1); lsa && lsa.drop(pick, -1); pseudo.splice(k, 1); } }
    }
    let m = 0; for (let t = 0; t < pool.length; t++) if (!gone.has(pool[t])) pool[m++] = pool[t]; pool.length = m;
  }
  return order;
}

export function metrics(order, y, nPrior = 2) {
  const N = y.length - nPrior; let P = 0; for (const v of y) P += v; for (let k = 0; k < nPrior; k++) P -= y[order[k]];
  let found = 0, sumRank = 0, s95 = N; const need = Math.ceil(0.95 * P - 1e-9);
  for (let k = nPrior; k < order.length; k++) if (y[order[k]]) { found++; sumRank += k - nPrior + 1; if (found === need) s95 = k - nPrior + 1; }
  // cumulative-recall loss of asreview.metrics.loss, written with rank sums
  return { wss95: 0.95 - s95 / N, atd: sumRank / P / N, loss: (sumRank - P * (P + 1) / 2) / (P * (N - P)) };
}
