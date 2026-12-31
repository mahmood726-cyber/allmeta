/* Bias-aware meta-analysis (BAMA): sensitivity of a fixed-effect result to bounded study-specific bias, for pairwise
 * meta-analysis and for network meta-analysis of independent two-arm comparisons.
 * Follows: "Bias-aware meta-analysis: beyond fixed-effect and random-effects meta-analyses", arXiv:2610.32183
 * (Oct 2026): Assumption 3 and Theorems 1 and 2 (pairwise), Assumption 6 and Theorems 4, 5 and 6 (network).
 * Independent implementation from the paper's formulas. The authors' R package is BAmeta (github.com/mingxuanzou/BAmeta,
 * not on CRAN; named under "Data availability"); the two agree on independent comparisons (validation/bias-aware-ma/README.md). The other checks are the paper's printed example numbers, closed-form identities, brute-force enumeration and base-R
 * qnorm/pnorm/pchisq (validation/bias-aware-ma/).
 *
 * Model: study j estimates its own effect tau_j = tau + Delta_j with |Delta_j| <= b * sqrt(J) * sigma_FE.
 *   b = 0 is the fixed-effect model. Reported: the confidence interval at a bias level b (folded-normal critical value),
 *   the maximum bias for significance (smallest b whose interval contains zero), the Q-test p-value at each b
 *   (noncentral chi-square), and the minimum bias for compatibility (smallest b the Q-test does not reject).
 *
 *   foldedQuantile(x, zeta)            (1 - zeta) quantile of |N(x, 1)|
 *   bamaPairwise(y, se, opts)          treatment-control / single-contrast meta-analysis
 *   bamaNetwork(rows, K, opts)         rows: {t1, t2, y, se}: y estimates mu[t2] - mu[t1]; treatments 0..K-1
 * opts: zeta (0.05), d (target contrast vector, network only), maxEnum (largest J with exact sign enumeration, 40 pairwise / 22 network)
 * Limits: every row must be an independent two-arm comparison. A multi-arm trial is refused when its rows carry the same
 * `study`; without study names it cannot be recognised. The paper's Appendix A extends the method to multi-arm trials (not done here);
 * above maxEnum the exact noncentrality is replaced by the paper's conservative upper bound.
 */
(function (global) {
  'use strict';

  // ---- special functions ---------------------------------------------------------------------------------------
  function erf(x) {
    const ax = Math.abs(x);
    let r;
    if (ax < 3) { // Maclaurin series, converges fast enough for |x| < 3
      let term = ax, sum = ax; const x2 = ax * ax;
      for (let n = 1; n < 200; n++) { term *= -x2 / n; const t = term / (2 * n + 1); sum += t; if (Math.abs(t) < 1e-17 * Math.abs(sum)) break; }
      r = 2 / Math.sqrt(Math.PI) * sum;
    } else r = 1 - erfcCF(ax);
    return x < 0 ? -r : r;
  }
  function erfcCF(x) { // continued fraction, x >= 2 or so
    let f = 0; for (let k = 60; k >= 1; k--) f = k / 2 / (x + f);
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
  }
  function pnorm(x) { // lower tail, accurate in both tails
    if (x < -3) return 0.5 * erfcCF(-x / Math.SQRT2);
    if (x > 3) return 1 - 0.5 * erfcCF(x / Math.SQRT2);
    return 0.5 * (1 + erf(x / Math.SQRT2));
  }
  function pnormUpper(x) { return pnorm(-x); }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) throw new RangeError('qnorm: p must be in (0,1)');
    let lo = -40, hi = 40;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (pnorm(m) < p) lo = m; else hi = m; if (hi - lo < 1e-15) break; }
    return (lo + hi) / 2;
  }
  function lgamma(z) {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
    z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
    const t = z + g + 0.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }
  function pgammaUpper(a, x) { // regularised upper incomplete gamma Q(a, x), tail digits kept
    if (x <= 0) return 1;
    if (x < a + 1) return 1 - pgammaLower(a, x);
    let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (let i = 1; i < 5000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  function pgammaLower(a, x) { // regularised lower incomplete gamma P(a, x)
    if (x <= 0) return 0;
    if (x < a + 1) { let ap = a, del = 1 / a, sum = del; for (let n = 0; n < 5000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; } return sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
    let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (let i = 1; i < 5000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  function pchisq(q, df, ncp) { // lower tail; ncp > 0 by Poisson mixture around its mode
    if (q <= 0) return 0;
    if (!isFinite(ncp) || !isFinite(q)) throw new RangeError('pchisq: non-finite argument');
    if (!ncp) return pgammaLower(df / 2, q / 2);
    const lam = ncp / 2, j0 = Math.floor(lam); let total = 0;
    const logw = (j) => -lam + j * Math.log(lam) - lgamma(j + 1);
    for (let j = j0; j < j0 + 100000; j++) { const w = Math.exp(logw(j)); total += w * pgammaLower(df / 2 + j, q / 2); if (j > lam && w < 1e-17) break; }
    for (let j = j0 - 1; j >= 0; j--) { const w = Math.exp(logw(j)); total += w * pgammaLower(df / 2 + j, q / 2); if (w < 1e-17) break; }
    return Math.min(1, total);
  }

  function pchisqUpper(q, df, ncp) { // upper tail summed directly so very small p-values keep their digits
    if (q <= 0) return 1;
    if (!isFinite(ncp) || !isFinite(q)) throw new RangeError('pchisq: non-finite argument');
    if (!ncp) return pgammaUpper(df / 2, q / 2);
    const lam = ncp / 2, j0 = Math.floor(lam); let total = 0;
    const logw = (j) => -lam + j * Math.log(lam) - lgamma(j + 1);
    for (let j = j0; j < j0 + 100000; j++) { const w = Math.exp(logw(j)); total += w * pgammaUpper(df / 2 + j, q / 2); if (j > lam && w < 1e-17 * total) break; }   // stop on size relative to the total: in a far tail the terms that matter have tiny weights
    for (let j = j0 - 1; j >= 0; j--) { const w = Math.exp(logw(j)); total += w * pgammaUpper(df / 2 + j, q / 2); if (w < 1e-17 * total) break; }
    return Math.min(1, total);
  }

  // ---- folded normal -------------------------------------------------------------------------------------------
  function foldedCdf(L, x) { return pnorm(L - x) - pnorm(-L - x); } // P(|N(x,1)| <= L)
  function foldedQuantile(x, zeta) {
    if (!(zeta > 0 && zeta < 1)) throw new RangeError('zeta must be in (0,1)');
    x = Math.abs(x); const target = 1 - zeta;
    let lo = 0, hi = x + 10; while (foldedCdf(hi, x) < target) hi *= 2;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (foldedCdf(m, x) < target) lo = m; else hi = m; if (hi - lo < 1e-14 * Math.max(1, hi)) break; }
    return (lo + hi) / 2;
  }
  // bias-aware p-value for H0: target = 0 at bias level b, scale = sqrt(J) * kappa
  function pAtBias(t, scale, b) { const x = scale * b; return pnormUpper(Math.abs(t) - x) + pnorm(-Math.abs(t) - x); }
  // smallest b with pAtBias >= zeta (Theorem 1(b) / 4(b))
  function maxBiasForSignificance(t, scale, zeta) {
    const z = qnorm(1 - zeta / 2);
    if (Math.abs(t) <= z) return 0;
    let lo = 0, hi = Math.abs(t) / scale + 5 / scale; while (pAtBias(t, scale, hi) < zeta) hi *= 2;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (pAtBias(t, scale, m) < zeta) lo = m; else hi = m; if (hi - lo < 1e-14 * Math.max(1, hi)) break; }
    return (lo + hi) / 2;
  }

  // ---- linear algebra for the network case ---------------------------------------------------------------------
  function matMul(A, B) { const n = A.length, m = B[0].length, p = B.length, R = []; for (let i = 0; i < n; i++) { R.push(new Array(m).fill(0)); for (let k = 0; k < p; k++) { const a = A[i][k]; if (a !== 0) for (let j = 0; j < m; j++) R[i][j] += a * B[k][j]; } } return R; }
  function transpose(A) { return A[0].map((_, j) => A.map((r) => r[j])); }
  function jacobiEig(S) { // symmetric eigen-decomposition
    let sc = 0; for (const r of S) for (const x of r) sc = Math.max(sc, Math.abs(x)); if (!(sc > 0)) sc = 1;
    const n = S.length, A = S.map((r) => r.map((x) => x / sc)), V = []; for (let i = 0; i < n; i++) { V.push(new Array(n).fill(0)); V[i][i] = 1; }
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] * A[i][j];
      if (off < 1e-30) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const kp = A[k][p], kq = A[k][q]; A[k][p] = c * kp - s * kq; A[k][q] = s * kp + c * kq; }
        for (let k = 0; k < n; k++) { const pk = A[p][k], qk = A[q][k]; A[p][k] = c * pk - s * qk; A[q][k] = s * pk + c * qk; }
        for (let k = 0; k < n; k++) { const kp = V[k][p], kq = V[k][q]; V[k][p] = c * kp - s * kq; V[k][q] = s * kp + c * kq; }
      }
    }
    return { values: A.map((r, i) => r[i] * sc), vectors: V };
  }
  function pinvSym(S, rank) { // Moore-Penrose inverse of a symmetric PSD matrix of known rank
    const { values, vectors } = jacobiEig(S), n = S.length, idx = values.map((v, i) => i).sort((a, b) => values[b] - values[a]).slice(0, rank);
    const R = []; for (let i = 0; i < n; i++) R.push(new Array(n).fill(0));
    for (const k of idx) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) R[i][j] += vectors[i][k] * vectors[j][k] / values[k];
    return R;
  }
  function lambdaMax(S) { return Math.max.apply(null, jacobiEig(S).values); }

  // ---- sign enumeration ----------------------------------------------------------------------------------------
  // min over s in {-1,1}^J of |sum a_j s_j|, by meet in the middle (a_j >= 0)
  function minAbsSignedSum(a) {
    const J = a.length, h = J >> 1, left = a.slice(0, h), right = a.slice(h);
    const sums = (arr) => { let s = [0]; for (const x of arr) { const n = new Array(s.length * 2); for (let i = 0; i < s.length; i++) { n[2 * i] = s[i] + x; n[2 * i + 1] = s[i] - x; } s = n; } return Float64Array.from(s); };
    const A = sums(left).sort(), B = sums(right).sort(); // want min |A_i + B_k|; B negated is ascending reversed
    let best = Infinity, i = 0, k = B.length - 1;
    while (i < A.length && k >= 0) { const v = A[i] + B[k]; if (Math.abs(v) < best) best = Math.abs(v); if (v > 0) k--; else i++; }
    return best;
  }
  // max over s in {-1,1}^J of s' M s for symmetric M, Gray-code enumeration with incremental update (fix s_0 = 1)
  function maxQuadSign(M) {
    const J = M.length; const s = new Array(J).fill(1);
    let g = new Array(J).fill(0); // g = M s
    for (let i = 0; i < J; i++) { let t = 0; for (let j = 0; j < J; j++) t += M[i][j] * s[j]; g[i] = t; }
    let cur = 0; for (let i = 0; i < J; i++) cur += s[i] * g[i];
    let best = cur; const total = Math.pow(2, J - 1);
    for (let n = 1; n < total; n++) {
      const bit = 1 + ctz(n); // flip s_bit (bit 1..J-1), s_0 fixed
      const sb = s[bit], mbb = M[bit][bit];
      // new value = cur - 4 s_b g_b + 4 M_bb   (flipping s_b changes s'Ms by -4 s_b (g_b - M_bb s_b))
      cur = cur - 4 * sb * (g[bit] - mbb * sb);
      s[bit] = -sb;
      for (let i = 0; i < J; i++) g[i] += -2 * sb * M[i][bit];
      if (cur > best) best = cur;
    }
    return best;
  }
  function ctz(n) { let c = 0; while ((n & 1) === 0) { n >>= 1; c++; } return c; }

  // ---- shared pieces -------------------------------------------------------------------------------------------
  function validate(y, se) {
    if (!Array.isArray(y) || !Array.isArray(se) || y.length !== se.length) throw new RangeError('y and se must be arrays of equal length');
    for (let i = 0; i < y.length; i++) if (!isFinite(y[i]) || !isFinite(se[i]) || !(se[i] > 0)) throw new RangeError('effects must be finite and standard errors positive (study ' + (i + 1) + ')');
  }
  function bisectIncreasing(f, zeta, hi0) { // smallest b >= 0 with f(b) >= zeta, f nondecreasing; 0 if f(0) >= zeta
    if (f(0) >= zeta) return 0;
    let lo = 0, hi = hi0 > 0 ? hi0 : 1; let guard = 0; while (f(hi) < zeta && guard++ < 200) hi *= 2;
    if (f(hi) < zeta) return Infinity;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) < zeta) lo = m; else hi = m; if (hi - lo < 1e-14 * Math.max(1, hi)) break; }
    return (lo + hi) / 2;
  }

  // ---- pairwise (Theorems 1 and 2) -----------------------------------------------------------------------------
  function bamaPairwise(y, se, opts) {
    opts = opts || {}; validate(y, se);
    const zeta = opts.zeta == null ? 0.05 : opts.zeta, J = y.length;
    if (J < 2) throw new RangeError('need at least two studies');
    const maxEnum = opts.maxEnum == null ? 40 : opts.maxEnum;
    const w = se.map((s) => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0), lam = w.map((x) => x / sw);
    const est = y.reduce((a, v, i) => a + lam[i] * v, 0), seFE = Math.sqrt(1 / sw), t = est / seFE;
    const Q = y.reduce((a, v, i) => a + w[i] * (v - est) * (v - est), 0), df = J - 1;
    const tau2 = Math.max(0, (Q - df) / (sw - w.reduce((a, x) => a + x * x, 0) / sw));
    if (!isFinite(Q) || !isFinite(tau2) || !isFinite(t)) throw new RangeError('the effects and standard errors are on scales that overflow the calculation; rescale the inputs');
    const root = Math.sqrt(J);
    // noncentrality at bias b: J b^2 (1 - min_s (sum lam_j s_j)^2)
    let minSq, exactEnum = J <= maxEnum;
    if (exactEnum) { const m = minAbsSignedSum(lam); minSq = m * m; } else minSq = 0; // conservative: Lambda_b = J b^2
    const ncpPerB2 = J * (1 - minSq);
    const pQ = (b) => pchisqUpper(Q, df, ncpPerB2 * b * b);
    const ciAt = (b) => { const L = foldedQuantile(root * b, zeta); return { b, lo: est - seFE * L, hi: est + seFE * L, radius: L, p: pAtBias(t, root, b) }; };
    const zc = qnorm(1 - zeta / 2);
    const bMax = maxBiasForSignificance(t, root, zeta);
    const bMin = bisectIncreasing(pQ, zeta, Math.sqrt(tau2) / (root * seFE) + 1);
    const opt = ciAt(bMin);
    return {
      J, zeta, estimate: est, se: seFE, t, ciFE: { lo: est - zc * seFE, hi: est + zc * seFE }, Q, df, pQ0: pQ(0), tau2,
      maxBiasForSignificance: { exact: bMax, approx: Math.abs(t) / root },
      minBiasForCompatibility: { exact: bMin, approx: Math.sqrt(tau2) / (root * seFE) },
      optimistic: { b: bMin, lo: opt.lo, hi: opt.hi, p: opt.p },
      nullResult: bMin >= bMax, // Proposition 2: interval [b_min, b_max) empty
      exactEnumeration: exactEnum, conservativeBound: !exactEnum, minSignedSumSq: minSq,
      ciAt, pQ,
    };
  }

  // ---- network (Theorems 4 to 6), independent two-arm comparisons -----------------------------------------------
  function bamaNetwork(rows, K, opts) {
    opts = opts || {};
    const J = rows.length; if (!Array.isArray(rows) || J < 2) throw new RangeError('need at least two comparisons');
    validate(rows.map((r) => r.y), rows.map((r) => r.se));
    for (const r of rows) { if (!Number.isInteger(r.t1) || !Number.isInteger(r.t2) || r.t1 === r.t2 || r.t1 < 0 || r.t2 < 0 || r.t1 >= K || r.t2 >= K) throw new RangeError('t1 and t2 must be different treatment indices in 0..K-1'); }
    const seen = {}; for (const r of rows) if (r.study != null) { if (seen[r.study]) throw new RangeError('a study contributes two comparisons: multi-arm trials are not handled (enter independent comparisons only)'); seen[r.study] = 1; }
    const zeta = opts.zeta == null ? 0.05 : opts.zeta, root = Math.sqrt(J), maxEnum = opts.maxEnum == null ? 22 : opts.maxEnum;
    const C = rows.map((r) => { const c = new Array(K).fill(0); c[r.t2] = 1; c[r.t1] = -1; return c; });
    const w = rows.map((r) => 1 / (r.se * r.se));
    const WC = C.map((c, j) => c.map((x) => w[j] * x)), CtWC = matMul(transpose(C), WC);
    const Sig = pinvSym(CtWC, K - 1); // (C'WC)^+
    // connectedness: rank of C'WC must be K-1
    const par = Array.from({ length: K }, (_, i) => i), find = (x) => (par[x] === x ? x : (par[x] = find(par[x])));
    for (const r of rows) par[find(r.t1)] = find(r.t2);
    if (new Set(par.map((_, i) => find(i))).size !== 1) throw new RangeError('the network is not connected: the contrasts do not span K-1 dimensions');
    // With standard errors more than about 300,000-fold apart the smallest eigenvalue drowns in rounding and the estimates go wrong
    // without a sign of it (0.2% off at 10^7, 8% at 10^8), so such a network is refused.
    const ev = jacobiEig(CtWC).values.slice().sort((a, b) => b - a);
    if (K > 2 && !(ev[K - 2] > 1e-11 * ev[0])) throw new RangeError('the standard errors of the comparisons are too far apart for a reliable calculation; check them for typing slips');
    const mu = matMul(Sig, matMul(transpose(WC), rows.map((r) => [r.y]))).map((r) => r[0]);
    const resid = rows.map((r, j) => r.y - (C[j][0] * 0 + C[j].reduce((a, x, k) => a + x * mu[k], 0)));
    const Q = resid.reduce((a, e, j) => a + w[j] * e * e, 0), dfQ = J - K + 1;
    // W - W C Sigma C' W
    const WCS = matMul(WC, Sig), H = matMul(WCS, transpose(WC)); // W C Sig C' W  (J x J)
    const Wm = []; for (let i = 0; i < J; i++) { Wm.push(new Array(J).fill(0)); Wm[i][i] = w[i]; }
    const R = Wm.map((r, i) => r.map((x, j) => x - H[i][j]));
    const trR = R.reduce((a, r, i) => a + r[i], 0);
    const tau2 = dfQ > 0 ? Math.max(0, (Q - dfQ) / trR) : null;
    if (!isFinite(Q) || (tau2 !== null && !isFinite(tau2))) throw new RangeError('the effects and standard errors are on scales that overflow the calculation; rescale the inputs');
    const cSc = C.map((c) => Math.sqrt(c.reduce((a, ci, i) => a + ci * c.reduce((b, cj, j) => b + Sig[i][j] * cj, 0), 0))); // sqrt(c_j' Sig c_j)
    const Dm = cSc, Ms = []; // D (W - W C Sig C' W) D
    for (let i = 0; i < J; i++) { Ms.push(new Array(J)); for (let j = 0; j < J; j++) Ms[i][j] = Dm[i] * R[i][j] * Dm[j]; }
    const exactEnum = J <= maxEnum;
    const maxS = exactEnum ? maxQuadSign(Ms) : J * lambdaMax(Ms); // conservative bound above maxEnum
    const ncpPerB2 = J / (K - 1) * maxS;
    const pQ = dfQ > 0 ? (b) => pchisqUpper(Q, dfQ, ncpPerB2 * b * b) : null;
    const bMin = pQ ? bisectIncreasing(pQ, zeta, tau2 === null ? 1 : Math.sqrt(tau2 * trR / J) + 1) : null;
    // global Wald test
    const T = (() => { let s = 0; for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) s += mu[i] * (CtWC[i][j]) * mu[j]; return s; })(); // mu' Sigma^+ mu, Sigma^+ = C'WC
    const Mg = []; // D W C Sig C' W D
    for (let i = 0; i < J; i++) { Mg.push(new Array(J)); for (let j = 0; j < J; j++) Mg[i][j] = Dm[i] * H[i][j] * Dm[j]; }
    const supKappa2 = (exactEnum ? maxQuadSign(Mg) : J * lambdaMax(Mg)) / (K - 1);
    const pG = (b) => pchisqUpper(T, K - 1, J * b * b * supKappa2);
    const bGlobal = bisectIncreasing((b) => pG(b), zeta, Math.sqrt(T / (J * supKappa2)) + 1);
    // contrasts: all pairs or the requested vector
    const contrast = (d) => {
      const dSd = d.reduce((a, di, i) => a + di * d.reduce((b, dj, j) => b + Sig[i][j] * dj, 0), 0), sed = Math.sqrt(dSd);
      const est = d.reduce((a, di, i) => a + di * mu[i], 0), t = est / sed;
      const a = WCS.map((r) => r.reduce((s, x, k) => s + x * d[k], 0)); // a_d = W C Sigma d
      const kappa = a.reduce((s, aj, j) => s + Math.abs(aj) * cSc[j], 0) / (Math.sqrt(K - 1) * sed);
      const scale = root * kappa, zc = qnorm(1 - zeta / 2);
      const ciAt = (b) => { const L = foldedQuantile(scale * b, zeta); return { b, lo: est - sed * L, hi: est + sed * L, radius: L, p: pAtBias(t, scale, b) }; };
      const bMax = maxBiasForSignificance(t, scale, zeta);
      return { estimate: est, se: sed, t, kappa, ciFE: { lo: est - zc * sed, hi: est + zc * sed }, maxBiasForSignificance: { exact: bMax, approx: Math.abs(t) / scale }, optimistic: bMin == null ? null : (() => { const o = ciAt(bMin); return { b: bMin, lo: o.lo, hi: o.hi, p: o.p }; })(), nullResult: bMin == null ? null : bMin >= bMax, ciAt };
    };
    const contrasts = [];
    if (opts.d) { if (opts.d.length !== K || opts.d.some((x) => !isFinite(x)) || Math.abs(opts.d.reduce((a, b) => a + b, 0)) > 1e-12 || opts.d.every((x) => x === 0)) throw new RangeError('d must be a nonzero finite vector of length K that sums to zero'); contrasts.push({ d: opts.d, ...contrast(opts.d) }); }
    else for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) { const d = new Array(K).fill(0); d[j] = 1; d[i] = -1; contrasts.push({ i, j, d, ...contrast(d) }); }
    return {
      J, K, zeta, mu, Q, df: dfQ, pQ0: pQ ? pQ(0) : null, tau2,
      minBiasForCompatibility: { exact: bMin, approx: tau2 == null ? null : Math.sqrt(tau2) / Math.sqrt(J / w.reduce((a, b) => a + b, 0)) },
      global: { T, pG0: pG(0), supKappa2, maxBiasForSignificance: { exact: bGlobal, approx: Math.sqrt(T) / (root * Math.sqrt(supKappa2)) }, pG },
      contrasts, exactEnumeration: exactEnum, conservativeBound: !exactEnum, pQ,
    };
  }

  const api = { foldedQuantile, bamaPairwise, bamaNetwork, pAtBias, maxBiasForSignificance, _pnorm: pnorm, _qnorm: qnorm, _pchisq: pchisq, _pchisqUpper: pchisqUpper, _minAbsSignedSum: minAbsSignedSum, _maxQuadSign: maxQuadSign, _pinvSym: pinvSym };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmBiasAwareMA = api;
})(typeof window !== 'undefined' ? window : globalThis);
