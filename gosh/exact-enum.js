/* GOSH exact streaming all-subsets engine (FE and DerSimonian-Laird).
 *
 * Enumerates every non-empty subset of k studies (2^k - 1 subsets, singletons included, as metafor::gosh does
 * when it enumerates) WITHOUT storing them, and streams each subset fit into fixed-size accumulators:
 *   - exact count, sum (mean), min and max of the pooled estimate, I2, Q and (DL) tau2;
 *   - a fixed-grid 2-D density (estimate x I2) with counts per cell;
 *   - exact per-study with/without counts and means of the estimate and I2;
 *   - optional exact Type-7 quartiles (q25, median, q75) of the estimate and I2 by a second pass.
 *
 * Enumeration order. Studies 0..m-1 form the LOW block (m = min(k, 12)) and m..k-1 the HIGH block. The
 * sufficient sums (sum w, sum w*y, sum w*y^2, sum w^2, count) of every low subset and every high subset are tabulated
 * once (2^m + 2^(k-m) entries), each entry built from a smaller entry plus one study. A subset (H, L) then costs ONE
 * addition per sum. Unlike a Gray-code walk, no running sum is carried across subsets, so there is no rounding drift
 * after millions of add/remove steps, and the result for a subset does not depend on enumeration order.
 * FE is O(1) per well-conditioned subset (O(|subset|) for the numerical fallback below). DL is not: the DL estimate needs sum 1/(v_i + tau2) and sum y_i/(v_i + tau2) with a
 * subset-specific tau2, so each DL subset with tau2 > 0 costs O(|subset|) (a loop over its members); subsets with
 * tau2 = 0 reuse the FE estimate (identical weights).
 *
 * Numerics. y is centred at the plain mean of the inputs before tabulating, so Q = sum w*yc^2 - (sum w*yc)^2/sum w
 * usually suffers less cancellation. When a guard says the fast sums may have lost digits (moment or mean
 * cancellation, Q - df near the rounding error of Q, subnormal weights, non-finite sums), the subset is fitted
 * EXACTLY in BigInt rationals on the original doubles and each output is rounded once (exactFit below).
 * Singletons use their original effect and Q = 0. I2 = 100*(Q-df)/Q when Q > df,
 * else 0 (for DL this equals metafor's I2). DL tau2 = max(0, (Q - df)/(sum w - sum w^2/sum w)).
 *
 * Grid. Every subset estimate is a convex combination of the inputs, so it lies in [min y, max y]: the x range is
 * known before enumeration (no extra pass). Cell ix = floor((est - x0) * (GX / (x1 - x0))), iy = floor(I2 * (GY / 100)),
 * both clamped to the grid. The R reference uses the identical expression; see gosh/validate/exact/README.md for ties.
 *
 * Usable as a browser global (window.AlmGoshExactEngine), as a Web Worker script (postMessage protocol below)
 * and as a CommonJS module (node tests).
 */
(function (root) {
  'use strict';
  var BIGV = Math.pow(2, 900), TINYV = Math.pow(2, -100), UNTINYV = Math.pow(2, 100);
  // mean of (lo + hi * 2^100) over N, without forming the possibly overflowing total
  function splitMean(lo, hi, N) { return hi === 0 ? lo / N : lo / N + (hi / N) * UNTINYV; }

  var LOW_MAX = 12;
  var QBINS = 65536;
  var COLLECT_CAP = 4000000;
  var MAX_K = 30;
  var EPS = Math.pow(2, -53);

  function validateInput(te, se, model) {
    if (!Array.isArray(te) && !(te && typeof te.length === 'number')) throw new Error('te must be an array');
    var k = te.length;
    if (!Number.isInteger(k) || k < 1 || k > MAX_K) throw new Error('exact enumeration supports 1..' + MAX_K + ' studies');
    if (!se || se.length !== k) throw new Error('se must have the same length as te');
    for (var i = 0; i < k; i++) {
      if (typeof te[i] !== 'number' || !Number.isFinite(te[i])) throw new Error('non-finite effect at row ' + (i + 1));
      if (typeof se[i] !== 'number' || !Number.isFinite(se[i]) || !(se[i] > 0)) throw new Error('invalid SE at row ' + (i + 1));
    }
    if (model !== 'FE' && model !== 'DL') throw new Error('model must be FE or DL');
  }

  function table(values) {
    // values: array of {w, wy, wy2, w2}; returns tables over all 2^n masks.
    var n = values.length, size = 1 << n;
    var sw = new Float64Array(size), swy = new Float64Array(size), swy2 = new Float64Array(size), sw2 = new Float64Array(size);
    var swya = new Float64Array(size); // sum |w*yc|: shows cancellation inside swy
    var cnt = new Uint8Array(size);
    for (var mask = 1; mask < size; mask++) {
      var low = mask & -mask, i = 31 - Math.clz32(low), rest = mask ^ low, e = values[i];
      sw[mask] = sw[rest] + e.w; swy[mask] = swy[rest] + e.wy; swy2[mask] = swy2[rest] + e.wy2; sw2[mask] = sw2[rest] + e.w2; swya[mask] = swya[rest] + Math.abs(e.wy);
      cnt[mask] = cnt[rest] + 1;
    }
    return { sw: sw, swy: swy, swy2: swy2, sw2: sw2, swya: swya, cnt: cnt, size: size };
  }

  function createEngine(te, se, model, options) {
    validateInput(te, se, model);
    options = options || {};
    var k = te.length;
    var GX = options.gridX || 100, GY = options.gridY || 100;
    if (!Number.isInteger(GX) || !Number.isInteger(GY) || GX < 1 || GY < 1 || GX * GY > 1000000) throw new Error('invalid grid dimensions');
    var m = Math.min(k, LOW_MAX), h = k - m;
    var c = 0;
    for (var i = 0; i < k; i++) c += te[i];
    c /= k;
    var v = new Float64Array(k), y = new Float64Array(te), yc = new Float64Array(k), elems = [];
    for (i = 0; i < k; i++) {
      v[i] = se[i] * se[i]; yc[i] = te[i] - c;
      var w = 1 / v[i];
      if (!(v[i] > 0) || !(w > 0) || ![c, v[i], yc[i], w, w * yc[i], w * yc[i] * yc[i], w * w].every(Number.isFinite)) throw new Error('inputs exceed the representable numeric range');
      elems.push({ w: w, wy: w * yc[i], wy2: w * yc[i] * yc[i], w2: w * w });
    }
    var vMaxAll = 0;
    for (i = 0; i < k; i++) if (v[i] > vMaxAll) vMaxAll = v[i];
    var LT = table(elems.slice(0, m)), HT = table(elems.slice(m));
    // Studies whose table terms are subnormal (below 2^-1022) carry fewer than 53 bits: 1/v for SE
    // 7*2^509 keeps ~50, and less as v grows (round 10). Subsets holding one go to the exact fit.
    var lossyL = 0, lossyH = 0, MIN_NORMAL = Math.pow(2, -1022);
    elems.forEach(function (e, i) {
      var tiny = function (x) { return x !== 0 && Math.abs(x) < MIN_NORMAL; };
      if (tiny(e.w) || tiny(e.wy) || tiny(e.wy2) || (yc[i] !== 0 && e.wy2 === 0) || (model === 'DL' && tiny(e.w2))) {
        if (i < m) lossyL |= 1 << i; else lossyH |= 1 << (i - m);
      }
    });
    if (![LT, HT].every(function (t) { return ['sw','swy','swy2','sw2'].every(function (q) { return Number.isFinite(t[q][t.size - 1]); }); })) throw new Error('subset sums exceed the representable numeric range');
    var x0 = Infinity, x1 = -Infinity;
    for (i = 0; i < k; i++) { if (te[i] < x0) x0 = te[i]; if (te[i] > x1) x1 = te[i]; }
    if (!(x1 > x0)) { x0 = x0 - 0.5; x1 = x1 + 0.5; }
    if (!(x1 > x0) || !Number.isFinite(x1 - x0) || !Number.isFinite(QBINS / (x1 - x0))) throw new Error('plot range is not representable');
    var gxScale = GX / (x1 - x0), gyScale = GY / 100;
    var qxScale = QBINS / (x1 - x0), qyScale = QBINS / 100;
    var isDL = model === 'DL';
    var total = Math.pow(2, k) - 1;

    var st = {
      k: k, model: model, m: m, h: h, centre: c, x0: x0, x1: x1, GX: GX, GY: GY, total: total,
      n: 0,
      // est, Q and tau2 sums are split: values above 2^900 go, scaled by 2^-100, into the *H sums, so the sum of up to
      // 2^30 finite subset values never overflows before the division by N (Codex: E.run([0, 2e154, 0], [1e154 x 3],
      // 'DL') gave mean tau2 Infinity; the mean is 3.33e307).
      sum: { est: 0, estC: 0, I2: 0, Q: 0, tau2: 0, estH: 0, QH: 0, tau2H: 0 },
      min: { est: Infinity, I2: Infinity, Q: Infinity, tau2: Infinity },
      max: { est: -Infinity, I2: -Infinity, Q: -Infinity, tau2: -Infinity },
      grid: new Uint32Array(GX * GY),
      // estH holds estimates above BIGV scaled by TINYV, so per-study sums neither drop nor overflow them.
      accL: { est: new Float64Array(LT.size), estC: new Float64Array(LT.size), estH: new Float64Array(LT.size), I2: new Float64Array(LT.size) },
      accH: { est: new Float64Array(HT.size), estC: new Float64Array(HT.size), estH: new Float64Array(HT.size), I2: new Float64Array(HT.size) },
      qEst: new Uint32Array(QBINS), qI2: new Uint32Array(QBINS), zeroI2: 0,
      tau2Positive: 0,
      hNext: 0
    };

    var Lsw = LT.sw, Lswy = LT.swy, Lswy2 = LT.swy2, Lsw2 = LT.sw2, Lswya = LT.swya, Lcnt = LT.cnt, Lsize = LT.size;
    var Hsw = HT.sw, Hswy = HT.swy, Hswy2 = HT.swy2, Hsw2 = HT.sw2, Hswya = HT.swya, Hcnt = HT.cnt;
    var out = new Float64Array(6);   // est, I2, Q, tau2, and Q and tau2 scaled by 2^-100 for values past the double range
    var slotE = null, slotI = null, bufE = null, bufI = null, fillE = null, fillI = null;
    // ---- Exact-subset fallback (round 10 of #751) ----
    // Used only when a guard in fitOne says the fast double sums may have lost digits (or are not
    // finite). Every double is a dyadic rational M * 2^e, so the subset is fitted EXACTLY in BigInt
    // integers and each output is rounded once, correctly, at the end. With every v_j = V_j * 2^F and
    // y_j = Y_j * 2^G on one common exponent each (V_j, Y_j integers), and over the subset
    // P = prod V_j, P_j = P / V_j, A = sum P_j, B = sum Y_j P_j, S = sum Y_j^2 P_j, E = sum P_j^2:
    //   FE estimate  = 2^G B / A
    //   Q            = 2^(2G-F) (S A - B^2) / (A P)          (sum (y - est)^2 / v, >= 0 exactly)
    //   I2           = 100 (Q - df) / Q when Q > df, else 0
    //   C            = sum w - sum w^2 / sum w = 2^-F (A^2 - E) / (A P)
    //   DL tau2      = (Q - df) / C = (2^(2G) (S A - B^2) - df A P 2^F) / (A^2 - E)  when Q > df
    //   RE estimate  = sum y_j / (v_j + tau2) / sum 1 / (v_j + tau2), with U (v_j + tau2) an integer N_j
    // (A^2 > E for two or more studies). Nothing is lost to cancellation, underflow or overflow; an
    // output past the double range is +-Infinity, and I2 is still computed exactly.
    var exF = 0, exG = 0, exV = null, exY = null;
    function dyad(x) {
      // x = M * 2^e exactly (x finite).
      if (x === 0) return [0n, 0];
      var dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, x);
      var hi = dv.getUint32(0), lo = dv.getUint32(4), ex = (hi >>> 20) & 0x7ff;
      var man = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
      if (ex) { man |= 1n << 52n; ex -= 1075; } else ex = -1074;
      while (!(man & 0xffffn)) { man >>= 16n; ex += 16; }     // odd-ish mantissa: smaller products below
      while (!(man & 1n)) { man >>= 1n; ex += 1; }
      return [x < 0 ? -man : man, ex];
    }
    function exactInit() {
      var dvs = [], dys = [], j;
      exF = Infinity; exG = Infinity;
      for (j = 0; j < k; j++) {
        dvs.push(dyad(v[j])); dys.push(dyad(y[j]));
        if (dvs[j][1] < exF) exF = dvs[j][1];
        if (dys[j][0] !== 0n && dys[j][1] < exG) exG = dys[j][1];
      }
      if (exG === Infinity) exG = 0;
      exV = []; exY = [];
      for (j = 0; j < k; j++) { exV.push(dvs[j][0] << BigInt(dvs[j][1] - exF)); exY.push(dys[j][0] === 0n ? 0n : dys[j][0] << BigInt(dys[j][1] - exG)); }
    }
    function bitLen(a) {   // a >= 0
      if (a === 0n) return 0;
      var h = a.toString(16);
      return (h.length - 1) * 4 + 32 - Math.clz32(parseInt(h[0], 16));
    }
    function scale2(x, e) {
      while (e > 1000) { x *= 1.0715086071862673e301; e -= 1000; }      // 2^1000
      while (e < -1000) { x *= 9.332636185032189e-302; e += 1000; }     // 2^-1000
      return x * Math.pow(2, e);
    }
    // num / den * 2^e (den > 0), rounded once to the nearest double (ties to even).
    function toDouble(num, den, e) {
      if (num === 0n) return 0;
      var neg = num < 0n, a = neg ? -num : num, d = den;
      var s = 56 - (bitLen(a) - bitLen(d));          // quotient gets 56 or 57 bits
      var aa = s >= 0 ? a << BigInt(s) : a, dd = s >= 0 ? d : d << BigInt(-s);
      var q = aa / dd, r = aa - q * dd, top = bitLen(q) - 1 + e - s, res;
      if (top >= -1022) {
        if (r !== 0n) q |= 1n;                        // sticky bit, 3+ places below the last kept bit
        res = scale2(Number(q), e - s);               // Number() rounds to nearest even; the scaling is exact or overflows
      } else {
        // Subnormal result: round straight to a multiple of 2^-1074.
        var sh = e + 1074;
        aa = sh >= 0 ? a << BigInt(sh) : a; dd = sh >= 0 ? d : d << BigInt(-sh);
        q = aa / dd; r = aa - q * dd;
        var twice = 2n * r;
        if (twice > dd || (twice === dd && (q & 1n))) q += 1n;
        res = Number(q) * 5e-324;
      }
      return neg ? -res : res;
    }
    var exIdx = new Int32Array(MAX_K);
    // prod D_j and every prod_{j != i} D_j, from prefix and suffix products (no division).
    function leaveOneOut(D, n) {
      var pre = new Array(n + 1), suf = new Array(n + 1), i;
      pre[0] = 1n; for (i = 0; i < n; i++) pre[i + 1] = pre[i] * D[i];
      suf[n] = 1n; for (i = n - 1; i >= 0; i--) suf[i] = suf[i + 1] * D[i];
      var loo = new Array(n);
      for (i = 0; i < n; i++) loo[i] = pre[i] * suf[i + 1];
      return { P: pre[n], loo: loo };
    }
    function exactFit(H, L) {
      if (exV === null) exactInit();
      var n = 0, bits, t, i;
      bits = L; while (bits) { t = bits & -bits; exIdx[n++] = 31 - Math.clz32(t); bits ^= t; }
      bits = H; while (bits) { t = bits & -bits; exIdx[n++] = m + 31 - Math.clz32(t); bits ^= t; }
      var V = new Array(n), Y = new Array(n);
      for (i = 0; i < n; i++) { V[i] = exV[exIdx[i]]; Y[i] = exY[exIdx[i]]; }
      var lo = leaveOneOut(V, n), P = lo.P, Pj = lo.loo;
      var A = 0n, B = 0n, S = 0n, E = 0n;
      for (i = 0; i < n; i++) { var py = Y[i] * Pj[i]; A += Pj[i]; B += py; S += Y[i] * py; E += Pj[i] * Pj[i]; }
      var est = toDouble(B, A, exG);
      var Qn = S * A - B * B, Qd = A * P, qx = 2 * exG - exF, df = BigInt(n - 1);
      var Q = toDouble(Qn, Qd, qx);
      // (Q - df) / Q = (Qn 2^qx - df Qd) / (Qn 2^qx), on integers.
      var rn, rd;
      if (qx >= 0) { rd = Qn << BigInt(qx); rn = rd - df * Qd; } else { rd = Qn; rn = Qn - ((df * Qd) << BigInt(-qx)); }
      var I2 = rn > 0n ? toDouble(100n * rn, rd, 0) : 0;
      var tau2 = 0;
      if (isDL && rn > 0n) {
        // tau2 = Tn 2^z / U.
        var U = A * A - E, z = Math.min(2 * exG, exF);
        var Tn = (Qn << BigInt(2 * exG - z)) - ((df * A * P) << BigInt(exF - z));
        tau2 = toDouble(Tn, U, z);
        // U (v_j + tau2) = V_j U 2^F + Tn 2^z = N_j 2^zz.
        var zz = Math.min(exF, z), N = new Array(n);
        for (i = 0; i < n; i++) N[i] = ((V[i] * U) << BigInt(exF - zz)) + (Tn << BigInt(z - zz));
        var lr = leaveOneOut(N, n), Nj = lr.loo, num = 0n, den = 0n;
        for (i = 0; i < n; i++) { num += Y[i] * Nj[i]; den += Nj[i]; }
        est = toDouble(num, den, exG);
      }
      out[0] = est; out[1] = I2; out[2] = Q; out[3] = tau2;
      if (Q === Infinity) out[4] = toDouble(Qn, Qd, qx - 100);
      if (tau2 === Infinity) out[5] = toDouble(Tn, U, z - 100);
    }

    // Per-subset fit, written out once and used by every pass so all passes do identical arithmetic.
    function fitOne(H, L) {
      var sw = Hsw[H] + Lsw[L], swy = Hswy[H] + Lswy[L], swy2 = Hswy2[H] + Lswy2[L];
      var n = Hcnt[H] + Lcnt[L];
      if (n === 1) {
        out[0] = y[L ? 31 - Math.clz32(L) : m + 31 - Math.clz32(H)];
        out[1] = out[2] = out[3] = 0;
        return;
      }
      var muc = swy / sw;
      var Q = swy2 - swy * muc;
      var est = c + muc, bits, t, j, u;
      // The fast path loses digits when Q cancels in swy2 - swy*muc, when the estimate
      // cancels against c, or when the effects cancel inside swy itself (1e17, 2, -1e17
      // about c = 0). Any of these, or a nonfinite sum, sends the subset to exactFit.
      var swya = Hswya[H] + Lswya[L];
      if ((L & lossyL) || (H & lossyH) || !(Number.isFinite(Q) && Number.isFinite(est)) || (swy2 > 0 && Q <= 1e-4 * swy2) ||
          Math.abs(est) < 1e-4 * (Math.abs(c) + Math.abs(muc)) || Math.abs(swy) < 1e-4 * swya) {
        exactFit(H, L);
        return;
      }
      if (Q < 0) Q = 0;
      var df = n - 1;
      // I2 and tau2 use Q - df, which cancels when Q is just above df: a rounding error of Q is then
      // amplified by Q/(Q - df) in I2 and by 1/C in tau2 (6.3e7, 61585779.366576 with SE 1e6 gave tau2
      // 10000002.48 for the exact 10000001.09; round 10). A bound on the error of Q from the table
      // sums sends any subset whose Q - df is not good to 1e-10 to the exact fit.
      // Q just below df counts too: the exact Q may be above it, with I2 and tau2 > 0.
      if (8 * n * EPS * (swy2 + Math.abs(swy * muc)) > 1e-10 * Math.abs(Q - df)) { exactFit(H, L); return; }
      var I2 = (df > 0 && Q > df) ? 100 * ((Q - df) / Q) : 0;   // (Q-df)/Q first: 100*(Q-df) can overflow
      var tau2 = 0;
      if (isDL && df > 0) {
        var sw2 = Hsw2[H] + Lsw2[L], mom = sw - sw2 / sw;
        // The weight moment cancels when one weight dominates (1.5 and 1e-18): it can round to
        // zero or below, which would make tau2 0 or negative. Refit exactly.
        // Squared weights underflow when the weights are tiny: below about 1e-154 each w*w is subnormal
        // or 0, so sw2/sw is wrong and so is mom. By Cauchy-Schwarz sw2 >= sw^2/k, so any sum of weights
        // under 1e-150 goes to the exact fit (a guard on 1e-280*sw*sw underflowed itself; round 6).
        if (Q > df && (!(mom > 1e-4 * sw) || sw < 1e-150 || !(sw2 > 1e-280 * sw * sw) ||
            8 * n * EPS * (sw + sw2 / sw) > 1e-10 * mom)) { exactFit(H, L); return; }
        tau2 = (Q - df) / mom;
        // 1/(v + tau2) without scaling: v + tau2 can overflow (1e308 + 1.1e308), making a weight 0 and
        // dropping that study (round 7). The exact fit scales those weights.
        if (tau2 > 0 && !Number.isFinite(tau2 + vMaxAll)) { exactFit(H, L); return; }
        if (tau2 > 0) {
          var a = 0, b = 0, aa = 0;
          bits = L;
          while (bits) { t = bits & -bits; j = 31 - Math.clz32(t); u = 1 / (v[j] + tau2); a += u * yc[j]; aa += u * Math.abs(yc[j]); b += u; bits ^= t; }
          bits = H;
          while (bits) { t = bits & -bits; j = m + 31 - Math.clz32(t); u = 1 / (v[j] + tau2); a += u * yc[j]; aa += u * Math.abs(yc[j]); b += u; bits ^= t; }
          est = c + a / b;
          // The random-effects weights can cancel too (7e14, -7e14), and a weight
          // moment sw - sw2/sw that cancels makes tau2 unreliable: refit exactly.
          if (!Number.isFinite(est) || Math.abs(est) < 1e-4 * (Math.abs(c) + Math.abs(a / b)) || Math.abs(a) < 1e-4 * aa ||
              mom <= 1e-4 * sw) { exactFit(H, L); return; }
        } else tau2 = 0;
      }
      out[0] = est; out[1] = I2; out[2] = Q; out[3] = tau2;
    }

    function sweep(from, to, mode) {
      var grid = st.grid, accLe = st.accL.est, accLi = st.accL.I2, accHe = st.accH.est, accHi = st.accH.I2, accLc = st.accL.estC, accHc = st.accH.estC, accLeH = st.accL.estH, accHeH = st.accH.estH;
      var qE = st.qEst, qI = st.qI2;
      var mnE = st.min.est, mxE = st.max.est, mnI = st.min.I2, mxI = st.max.I2, mnQ = st.min.Q, mxQ = st.max.Q, mnT = st.min.tau2, mxT = st.max.tau2;
      var zero = st.zeroI2, tpos = st.tau2Positive, count = st.n;
      var totE = st.sum.est, totI = st.sum.I2, totQ = st.sum.Q, totT = st.sum.tau2, totEH = st.sum.estH, totQH = st.sum.QH, totTH = st.sum.tau2H, totC = st.sum.estC, s0, s1, bb;
      for (var H = from; H < to; H++) {
        var sE = 0, sI = 0, sQ = 0, sT = 0, sEH = 0, sQH = 0, sTH = 0, cE = 0;
        for (var L = H === 0 ? 1 : 0; L < Lsize; L++) {
          fitOne(H, L);
          var est = out[0], I2 = out[1];
          var be = Math.floor((est - x0) * qxScale); if (be < 0) be = 0; else if (be >= QBINS) be = QBINS - 1;
          var bi = -1;
          if (I2 !== 0) { bi = Math.floor(I2 * qyScale); if (bi < 0) bi = 0; else if (bi >= QBINS) bi = QBINS - 1; }
          if (mode === 1) {
            var se_ = slotE[be]; if (se_ >= 0) bufE[se_][fillE[se_]++] = est;
            if (bi >= 0) { var si_ = slotI[bi]; if (si_ >= 0) bufI[si_][fillI[si_]++] = I2; }
            continue;
          }
          var Q = out[2], tau2 = out[3];
          sI += I2;
          if (Math.abs(est) > BIGV) { sEH += est * TINYV; accLeH[L] += est * TINYV; } else {
            // TwoSum: estC, cE and totC carry what each addition rounds off, so estimates of both signs cancel exactly.
            s0 = sE; sE = s0 + est; bb = sE - s0; cE += (s0 - (sE - bb)) + (est - bb);
            s0 = accLe[L]; s1 = s0 + est; bb = s1 - s0; accLc[L] += (s0 - (s1 - bb)) + (est - bb); accLe[L] = s1;
          }
          if (Math.abs(Q) > BIGV) sQH += Q === Infinity ? out[4] : Q * TINYV; else sQ += Q;
          if (Math.abs(tau2) > BIGV) sTH += tau2 === Infinity ? out[5] : tau2 * TINYV; else sT += tau2;
          accLi[L] += I2;
          if (est < mnE) mnE = est; if (est > mxE) mxE = est;
          if (I2 < mnI) mnI = I2; if (I2 > mxI) mxI = I2;
          if (Q < mnQ) mnQ = Q; if (Q > mxQ) mxQ = Q;
          if (tau2 < mnT) mnT = tau2; if (tau2 > mxT) mxT = tau2;
          if (tau2 > 0) tpos++;
          var ix = Math.floor((est - x0) * gxScale); if (ix < 0) ix = 0; else if (ix >= GX) ix = GX - 1;
          var iy = Math.floor(I2 * gyScale); if (iy < 0) iy = 0; else if (iy >= GY) iy = GY - 1;
          grid[iy * GX + ix]++;
          qE[be]++;
          if (bi < 0) zero++; else qI[bi]++;
          count++;
        }
        if (mode === 1) continue;
        accHe[H] = sE; accHc[H] = cE; accHeH[H] = sEH; accHi[H] = sI;
        s0 = totE; totE = s0 + sE; bb = totE - s0; totC += (s0 - (totE - bb)) + (sE - bb) + cE;
        totI += sI; totQ += sQ; totT += sT; totEH += sEH; totQH += sQH; totTH += sTH;
      }
      if (mode === 1) return;
      st.sum.est = totE; st.sum.estC = totC; st.sum.I2 = totI; st.sum.Q = totQ; st.sum.tau2 = totT; st.sum.estH = totEH; st.sum.QH = totQH; st.sum.tau2H = totTH;
      st.min.est = mnE; st.max.est = mxE; st.min.I2 = mnI; st.max.I2 = mxI; st.min.Q = mnQ; st.max.Q = mxQ; st.min.tau2 = mnT; st.max.tau2 = mxT;
      st.zeroI2 = zero; st.tau2Positive = tpos; st.n = count;
    }
    function mainPass(from, to) { sweep(from, to, 0); }

    // ---- exact quantiles (Type 7) by histogram + collection pass ----
    var quantilePlan = null;
    function orderStats(N) {
      var ranks = [];
      [0.25, 0.5, 0.75].forEach(function (p) {
        var hh = (N - 1) * p, lo = Math.floor(hh);
        ranks.push(lo); if (lo + 1 < N) ranks.push(lo + 1);
      });
      return ranks.filter(function (r, i, a) { return a.indexOf(r) === i; });
    }
    function locate(hist, below, ranks) {
      // rank -> {bin, offset}: offset is the 0-based rank within the bin; bin -1 means the rank falls in the
      // separately counted exact zeros (I2) below the histogram.
      var res = {}, cum = below, b = 0;
      var sorted = ranks.slice().sort(function (a, z) { return a - z; });
      for (var r = 0; r < sorted.length; r++) {
        var rank = sorted[r];
        if (rank < below) { res[rank] = { bin: -1, offset: rank }; continue; }
        while (b < hist.length && cum + hist[b] <= rank) { cum += hist[b]; b++; }
        res[rank] = { bin: b, offset: rank - cum };
      }
      return res;
    }
    function planQuantiles() {
      var N = st.n, ranks = orderStats(N);
      var locE = locate(st.qEst, 0, ranks), locI = locate(st.qI2, st.zeroI2, ranks);
      slotE = new Int32Array(QBINS).fill(-1); slotI = new Int32Array(QBINS).fill(-1);
      bufE = []; bufI = []; var binsE = [], binsI = [], cnt = 0;
      ranks.forEach(function (r) {
        var b = locE[r].bin;
        if (b >= 0 && slotE[b] < 0) { slotE[b] = binsE.length; binsE.push(b); cnt += st.qEst[b]; }
        b = locI[r].bin;
        if (b >= 0 && slotI[b] < 0) { slotI[b] = binsI.length; binsI.push(b); cnt += st.qI2[b]; }
      });
      if (cnt > COLLECT_CAP) throw new Error('quantile collection would exceed ' + COLLECT_CAP + ' values');
      bufE = binsE.map(function (b) { return new Float64Array(st.qEst[b]); });
      bufI = binsI.map(function (b) { return new Float64Array(st.qI2[b]); });
      fillE = new Int32Array(bufE.length); fillI = new Int32Array(bufI.length);
      quantilePlan = { ranks: ranks, locE: locE, locI: locI, binsE: binsE, binsI: binsI };
      return quantilePlan;
    }
    function collectPass(from, to) { sweep(from, to, 1); }
    function finishQuantiles() {
      var P = quantilePlan, N = st.n;
      bufE.forEach(function (a, i) { if (fillE[i] !== a.length) throw new Error('quantile bin count mismatch'); a.sort(); });
      bufI.forEach(function (a, i) { if (fillI[i] !== a.length) throw new Error('quantile bin count mismatch'); a.sort(); });
      function stat(loc, slot, buf, r) {
        var l = loc[r];
        if (l.bin < 0) return 0; // exact-zero I2 block
        return buf[slot[l.bin]][l.offset];
      }
      function q7(loc, slot, buf, p) {
        if (N === 1) return stat(loc, slot, buf, 0);
        var hh = (N - 1) * p, lo = Math.floor(hh), frac = hh - lo;
        var a = stat(loc, slot, buf, lo);
        if (lo + 1 >= N) return a;
        var b = stat(loc, slot, buf, lo + 1);
        return a + frac * (b - a);
      }
      return {
        q25_est: q7(P.locE, slotE, bufE, 0.25), median_est: q7(P.locE, slotE, bufE, 0.5), q75_est: q7(P.locE, slotE, bufE, 0.75),
        q25_i2: q7(P.locI, slotI, bufI, 0.25), median_i2: q7(P.locI, slotI, bufI, 0.5), q75_i2: q7(P.locI, slotI, bufI, 0.75)
      };
    }

    // a + x, with the rounding error of the addition and x's own carry c added to carry[0]
    function plus(a, x, c, carry) { var s = a + x, b = s - a; carry[0] += (a - (s - b)) + (x - b) + c; return s; }
    function perStudy() {
      var rows = [], half = Math.pow(2, k - 1);
      for (var s = 0; s < k; s++) {
        var acc = s < m ? st.accL : st.accH, bit = s < m ? (1 << s) : (1 << (s - m)), size = s < m ? LT.size : HT.size;
        var wC = [0], oC = [0], wE = 0, wEH = 0, wI = 0, oE = 0, oEH = 0, oI = 0;
        for (var x = 0; x < size; x++) {
          if (x & bit) { wE = plus(wE, acc.est[x], acc.estC[x], wC); wEH += acc.estH[x]; wI += acc.I2[x]; }
          else { oE = plus(oE, acc.est[x], acc.estC[x], oC); oEH += acc.estH[x]; oI += acc.I2[x]; }
        }
        var withN = half, withoutN = half - 1;
        var row = { study: s + 1, with_n: withN, without_n: withoutN,
          with_mean: splitMean(wE + wC[0], wEH, withN), with_i2: wI / withN,
          without_mean: withoutN ? splitMean(oE + oC[0], oEH, withoutN) : NaN, without_i2: withoutN ? oI / withoutN : NaN };
        row.diff_mean = row.with_mean - row.without_mean; row.diff_i2 = row.with_i2 - row.without_i2;
        rows.push(row);
      }
      return rows;
    }

    function summary(quant) {
      var N = st.n, gridCounts = Array.prototype.slice.call(st.grid);
      var res = {
        _schema: 'gosh-exact-v1', k: k, model: model, exact: true, n_subsets: N, expected_subsets: total,
        mean_est: splitMean(st.sum.est + st.sum.estC, st.sum.estH, N), min_est: st.min.est, max_est: st.max.est,
        mean_i2: st.sum.I2 / N, min_i2: st.min.I2, max_i2: st.max.I2,
        mean_q: splitMean(st.sum.Q, st.sum.QH, N), min_q: st.min.Q, max_q: st.max.Q,
        zero_i2: st.zeroI2,
        grid: { nx: GX, ny: GY, x0: x0, x1: x1, y0: 0, y1: 100, counts: gridCounts },
        per_study: perStudy()
      };
      if (isDL) { res.mean_tau2 = splitMean(st.sum.tau2, st.sum.tau2H, N); res.min_tau2 = st.min.tau2; res.max_tau2 = st.max.tau2; res.tau2_positive = st.tau2Positive; }
      if (quant) Object.keys(quant).forEach(function (q) { res[q] = quant[q]; });
      return res;
    }

    return {
      k: k, model: model, highCount: HT.size, lowCount: LT.size, state: st,
      mainPass: mainPass, planQuantiles: planQuantiles, collectPass: collectPass, finishQuantiles: finishQuantiles,
      summary: summary, fit: function (mask) { var L = mask & (LT.size - 1), H = Math.floor(mask / LT.size); fitOne(H, L); return Array.prototype.slice.call(out, 0, 4); }
    };
  }

  // Synchronous full run (node tests, worker). onProgress(fraction) is called between high-mask chunks; shouldCancel()
  // returning true aborts with an Error('cancelled').
  function run(te, se, model, options) {
    options = options || {};
    var e = createEngine(te, se, model, options), Hn = e.highCount;
    var passes = options.quantiles === false ? 1 : 2;
    var chunk = Math.max(1, Math.floor(Hn / 200));
    function loop(fn, passIndex) {
      for (var H = 0; H < Hn; H += chunk) {
        if (options.shouldCancel && options.shouldCancel()) throw new Error('cancelled');
        fn(H, Math.min(Hn, H + chunk));
        if (options.onProgress) options.onProgress((passIndex + Math.min(Hn, H + chunk) / Hn) / passes);
      }
    }
    var t0 = Date.now();
    loop(e.mainPass, 0);
    var t1 = Date.now();
    if (e.state.n !== e.state.total) throw new Error('enumerated ' + e.state.n + ' of ' + e.state.total + ' subsets');
    var quant = null;
    if (passes === 2) { e.planQuantiles(); loop(e.collectPass, 1); quant = e.finishQuantiles(); }
    var res = e.summary(quant);
    res.timing = { main_ms: t1 - t0, quantile_ms: Date.now() - t1 };
    return res;
  }

  var api = { createEngine: createEngine, run: run, LOW_MAX: LOW_MAX, QBINS: QBINS, MAX_K: MAX_K, version: 1 };

  // Worker protocol: {cmd:'run', id, te, se, model, quantiles} -> {type:'progress', id, fraction} ... {type:'done', id, result}
  // or {type:'error', id, message}. Cancellation is Worker.terminate() from the page.
  var isWorker = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
  if (isWorker) {
    self.onmessage = function (ev) {
      var d = ev.data || {};
      if (d.cmd !== 'run') return;
      var last = 0;
      try {
        var result = run(d.te, d.se, d.model, {
          quantiles: d.quantiles !== false, gridX: d.gridX, gridY: d.gridY,
          onProgress: function (f) { var now = Date.now(); if (now - last > 100 || f === 1) { last = now; self.postMessage({ type: 'progress', id: d.id, fraction: f }); } }
        });
        self.postMessage({ type: 'done', id: d.id, result: result });
      } catch (err) {
        self.postMessage({ type: 'error', id: d.id, message: String(err && err.message || err) });
      }
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!isWorker && root) root.AlmGoshExactEngine = api;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this));
