/* p-uniform, all six estimators (van Assen, van Aert and Wicherts 2015; van Aert, Wicherts and van Assen 2016).
 *
 * The page's version of puniform::puniform(yi =, vi =, side =, method =) of the R package puniform 0.2.8 for the
 * methods "P", "LNP", "LN1MINP", "KS", "AD" and "ML".
 *
 * A study is used when it is statistically significant in the stated direction (one-sided p below alpha / 2).
 * For such a study and an effect d the conditional p-value is
 *     q_i(d) = P(Z > (y_i - d) / s_i) / P(Z > zcv - d / s_i),        zcv = qnorm(1 - alpha / 2),
 * uniform on (0, 1) when d is the true effect. The methods differ in how they make the q_i look uniform:
 *     P        sum q_i = k / 2                      (Irwin-Hall)
 *     LNP      sum -log q_i = k                     (gamma, Fisher)
 *     LN1MINP  sum -log(1 - q_i) = k                (gamma)
 *     KS       smallest Kolmogorov-Smirnov distance from the uniform distribution
 *     AD       smallest Anderson-Darling statistic
 *     ML       maximum of the truncated-normal likelihood, likelihood-ratio interval and tests
 *
 * Differences from the R code, on purpose (validate/README-puniform-est.md):
 *   - every equation is solved to full double precision (R: bisection stopped at 1e-4 in d or in the statistic);
 *   - the normal tail is computed in logs with a continued fraction, so no approximation formula is needed and
 *     the root searches use wide bracketing ranges instead of R's fixed limits: an estimate or limit that exists
 *     inside those ranges is returned (R: NA beyond its limits); beyond them the entry stays empty;
 *   - KS: sup(F_n - q) falls and sup(q - F_n) rises with d, so the smallest distance is where they cross;
 *   - AD: the whole range is scanned for the smallest value before the local search (R: one search from d = 0);
 *   - ML: the log-likelihood is concave, the score equation is solved (R: grid from -15 to 3, product of densities);
 *   - method P: exact Irwin-Hall critical value and p-values for up to 300 studies (R: table to 7 digits up to
 *     100 studies, normal approximation for the p-values).
 *
 * Loaded by <script> (window.AlmPuniformEst) and under Node (module.exports). Needs ../shared/upper-tail.js.
 */
(function (root) {
  "use strict";
  var T = (typeof module !== "undefined" && module.exports) ? require("../shared/upper-tail.js") : root.AlmTail;
  var LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
  var METHODS = ["P", "LNP", "LN1MINP", "KS", "AD", "ML"];
  var IH_EXACT_MAX = 300;
  function finite(x) { return typeof x === "number" && isFinite(x); }

  /* ---------- normal tail in logs ---------- */
  // e(x) = phi(x) / Q(x) - x for x > 0 by the continued fraction 1 / (x + 2 / (x + 3 / (x + ...)))
  function excessCF(x) {
    var n = x > 30 ? 24 : x > 12 ? 60 : 320, f = 0;
    for (var j = n; j >= 2; j--) f = j / (x + f);
    return 1 / (x + f);
  }
  var CF_FROM = 30, EX_FROM = 12;          // direct tail up to 30 (relative accuracy holds); excess by the fraction from 12
  function logQ(x) {                       // log P(Z > x)
    if (x > CF_FROM) return -0.5 * x * x - LOG_SQRT_2PI - Math.log(x + excessCF(x));
    if (x >= -1) return Math.log(T.pnormUpper(x));
    return Math.log1p(-T.pnormUpper(-x));
  }
  function hazard(x) {                     // phi(x) / Q(x)
    if (x > EX_FROM) return x + excessCF(x);
    return Math.exp(-0.5 * x * x - LOG_SQRT_2PI - logQ(x));
  }
  function excess(x) { return x > EX_FROM ? excessCF(x) : hazard(x) - x; }
  // log Q(a) - log Q(b) for a = b + c, c > 0 (minus the integral of the hazard from b to a)
  function dLogQ(a, b, c) {
    if (c < 1e-3) return -c / 6 * (hazard(b) + 4 * hazard(b + c / 2) + hazard(a));
    if (b > EX_FROM) return -0.5 * c * (a + b) - Math.log((a + excessCF(a)) / (b + excessCF(b)));
    return logQ(a) - logQ(b);
  }
  function logq(a, b, c) { return dLogQ(a, b, c); }            // log q
  function log1mexp(x) { return x < -0.6931471805599453 ? Math.log1p(-Math.exp(x)) : Math.log(-Math.expm1(x)); }   // log(1 - e^x), x < 0
  function log1mq(a, b, c) {                                     // log(1 - q) = log P(b < Z < a) - log Q(b)
    if (b >= 0) return log1mexp(dLogQ(a, b, c));
    if (a <= 0) return logQ(-a) + log1mexp(dLogQ(-b, -a, c)) - logQ(b);
    return Math.log(1 - T.pnormUpper(a) - T.pnormUpper(-b)) - logQ(b);
  }
  // upper quantile of the standard normal: Q(x) = p
  function qnormUpper(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? Infinity : p === 1 ? -Infinity : NaN;
    if (p > 0.5) return -qnormUpper(1 - p);
    var lp = Math.log(p), lo = 0, hi = 40;
    while (logQ(hi) > lp) hi *= 2;
    for (var i = 0; i < 200; i++) { var m = 0.5 * (lo + hi); if (m === lo || m === hi) break; if (logQ(m) > lp) lo = m; else hi = m; }
    var x = 0.5 * (lo + hi);
    for (var j = 0; j < 3; j++) { var nx = x + (logQ(x) - lp) / hazard(x); if (!(nx >= lo && nx <= hi)) break; x = nx; }
    return x;
  }

  /* ---------- gamma with whole-number shape ---------- */
  function pgammaLower(x, k) { return x <= 0 ? 0 : T._gammaPQ(k, x)[0]; }
  function pgammaUpper(x, k) { return x <= 0 ? 1 : T._gammaPQ(k, x)[1]; }
  function qgamma(p, k) {                                       // lower quantile
    var lo = 0, hi = Math.max(1, 2 * k);
    while (pgammaLower(hi, k) < p) hi *= 2;
    var upper = p > 0.5;
    for (var i = 0; i < 300; i++) {
      var m = 0.5 * (lo + hi); if (m === lo || m === hi) break;
      var below = upper ? pgammaUpper(m, k) > 1 - p : pgammaLower(m, k) < p;
      if (below) lo = m; else hi = m;
    }
    return 0.5 * (lo + hi);
  }

  /* ---------- Irwin-Hall (sum of k uniforms), exact ---------- */
  var F64 = new Float64Array(1), U64 = new BigUint64Array(F64.buffer);
  function dblToFrac(x) {                                       // x >= 0 as m / 2^e, exactly
    F64[0] = x; var bits = U64[0], ex = Number((bits >> 52n) & 0x7ffn), man = bits & 0xfffffffffffffn;
    if (ex === 0) return { m: man, e: 1074 };
    man |= 0x10000000000000n; var e = 1075 - ex;
    if (e < 0) return { m: man << BigInt(-e), e: 0 };
    while (e > 0 && (man & 1n) === 0n) { man >>= 1n; e--; }
    return { m: man, e: e };
  }
  function bitLen(n) { return n === 0n ? 0 : n.toString(2).length; }
  function ratio(num, den) {                                    // num / den as a double (both positive)
    if (num === 0n) return 0;
    var s = 64 - (bitLen(num) - bitLen(den));
    var q = s >= 0 ? (num << BigInt(s)) / den : num / (den << BigInt(-s));
    return Number(q) * Math.pow(2, -s);
  }
  var FACT = [1n];
  function fact(k) { for (var i = FACT.length; i <= k; i++) FACT.push(FACT[i - 1] * BigInt(i)); return FACT[k]; }
  // P(S_k <= x), exact rational arithmetic on the double x
  function irwinHallCdf(x, k) {
    if (!(x > 0)) return 0; if (x >= k) return 1;
    if (x > k / 2) return 1 - irwinHallCdf(k - x, k);          // k - x is exact here or rounds to the nearest double
    var fr = dblToFrac(x), K = BigInt(k), sum = 0n, binom = 1n, unit = 1n << BigInt(fr.e);
    for (var j = 0; j <= Math.floor(x); j++) {
      var t = fr.m - BigInt(j) * unit; if (t <= 0n) break;
      var term = binom * (t ** K);
      sum += (j % 2 === 0) ? term : -term;
      binom = binom * BigInt(k - j) / BigInt(j + 1);
    }
    return ratio(sum, fact(k) << BigInt(fr.e * k));
  }
  function irwinHallNormalQuantile(p, k) { return k / 2 - qnormUpper(p) * Math.sqrt(k / 12); }
  var IH_CACHE = {};
  // lower quantile: P(S_k <= x) = p. Exact up to IH_EXACT_MAX studies, normal approximation beyond.
  function irwinHallQuantile(p, k) {
    if (k > IH_EXACT_MAX) return { value: irwinHallNormalQuantile(p, k), exact: false };
    var key = k + "|" + p; if (IH_CACHE[key]) return IH_CACHE[key];
    var c = irwinHallNormalQuantile(p, k), w = Math.max(0.05, 0.02 * Math.sqrt(k)), lo = Math.max(0, c - w), hi = Math.min(k, c + w);
    while (lo > 0 && irwinHallCdf(lo, k) > p) lo = Math.max(0, lo - w);
    while (hi < k && irwinHallCdf(hi, k) < p) hi = Math.min(k, hi + w);
    var flo = irwinHallCdf(lo, k) - p, fhi = irwinHallCdf(hi, k) - p;
    for (var i = 0; i < 200 && hi - lo > 4e-16 * Math.max(1, hi); i++) {
      // regula falsi with a bisection guard
      var m = lo - flo * (hi - lo) / (fhi - flo);
      if (!(m > lo && m < hi) || i % 3 === 2) m = 0.5 * (lo + hi);
      if (m === lo || m === hi) break;
      var fm = irwinHallCdf(m, k) - p;
      if (fm === 0) { lo = hi = m; break; }
      if (fm < 0) { lo = m; flo = fm; } else { hi = m; fhi = fm; }
    }
    return (IH_CACHE[key] = { value: 0.5 * (lo + hi), exact: true });
  }

  /* ---------- the statistics as functions of d ---------- */
  function makeStats(y, s, zcv) {
    var k = y.length, z = y.map(function (v, i) { return v / s[i]; }), c = z.map(function (v) { return v - zcv; });
    function ab(i, d) { var b = zcv - d / s[i]; return [b + c[i], b]; }
    function logqs(d) { var o = new Array(k); for (var i = 0; i < k; i++) { var t = ab(i, d); o[i] = logq(t[0], t[1], c[i]); } return o; }
    function log1mqs(d) { var o = new Array(k); for (var i = 0; i < k; i++) { var t = ab(i, d); o[i] = log1mq(t[0], t[1], c[i]); } return o; }
    function sumQ(d) { var L = logqs(d), t = 0; for (var i = 0; i < k; i++) t += Math.exp(L[i]); return t; }
    function sumNegLogQ(d) { var L = logqs(d), t = 0; for (var i = 0; i < k; i++) t -= L[i]; return t; }
    function sumNegLog1mQ(d) { var L = log1mqs(d), t = 0; for (var i = 0; i < k; i++) t -= L[i]; return t; }
    function ks(d) {
      var q = logqs(d).map(Math.exp).sort(function (a, b2) { return a - b2; }), dp = -Infinity, dm = -Infinity;
      for (var i = 0; i < k; i++) { dp = Math.max(dp, (i + 1) / k - q[i]); dm = Math.max(dm, q[i] - i / k); }
      return { plus: dp, minus: dm, stat: Math.max(dp, dm) };
    }
    function ad(d) {
      // A2 = -k - mean((2i - 1) (log q_(i) + log(1 - q_(k+1-i)))); the order of q and of 1 - q is the order of y - d
      var L = logqs(d), M = log1mqs(d), idx = [];
      for (var i = 0; i < k; i++) idx.push(i);
      idx.sort(function (i1, i2) { return L[i1] - L[i2]; });
      var t = 0;
      for (var r = 0; r < k; r++) t += (2 * r + 1) * (L[idx[r]] + M[idx[k - 1 - r]]);
      return -k - t / k;
    }
    // log-likelihood without the constant sum(-log s_i) - k log sqrt(2 pi):  sum -(a^2)/2 - log Q(b)
    function loglik(d) {
      var t = 0;
      for (var i = 0; i < k; i++) {
        var u = ab(i, d), a = u[0], b = u[1];
        if (b > EX_FROM) t += -0.5 * c[i] * (a + b) + LOG_SQRT_2PI + Math.log(b + excessCF(b));
        else t += -0.5 * a * a - logQ(b);
      }
      return t;
    }
    function score(d) { var t = 0; for (var i = 0; i < k; i++) { var b = zcv - d / s[i]; t += (c[i] - excess(b)) / s[i]; } return t; }
    return { k: k, z: z, c: c, logqs: logqs, sumQ: sumQ, sumNegLogQ: sumNegLogQ, sumNegLog1mQ: sumNegLog1mQ, ks: ks, ad: ad, loglik: loglik, score: score };
  }

  /* ---------- root of a monotone function ---------- */
  // g rises with d when rising = true. Returns { root } or { none: "below" | "above" } when no sign change is found.
  function solve(g, rising, start, step, limit, lo0, hi0) {
    var sgn = rising ? 1 : -1, f = function (d) { return sgn * g(d); };
    var lo = lo0, hi = hi0, w;
    var b0 = hi0 !== undefined ? hi0 : start, b1 = lo0 !== undefined ? lo0 : start;
    if (lo === undefined) { lo = b0; w = step; while (!(f(lo) < 0)) { lo -= w; w *= 2; if (!(Math.abs(lo - b0) <= limit)) return { none: "below" }; } }
    if (hi === undefined) { hi = b1; w = step; while (!(f(hi) > 0)) { hi += w; w *= 2; if (!(Math.abs(hi - b1) <= limit)) return { none: "above" }; } }
    if (!(f(lo) < 0)) return { none: "below" }; if (!(f(hi) > 0)) return { none: "above" };
    for (var i = 0; i < 2200; i++) { var m = 0.5 * (lo + hi); if (m === lo || m === hi) break; if (f(m) < 0) lo = m; else hi = m; }
    return { root: 0.5 * (lo + hi), lo: lo, hi: hi };
  }
  // minimum of f on [a, b] by golden section, to the resolution of f
  function golden(f, a, b) {
    var G = (Math.sqrt(5) - 1) / 2, x1 = b - G * (b - a), x2 = a + G * (b - a), f1 = f(x1), f2 = f(x2);
    for (var i = 0; i < 200 && b - a > 1e-13 * (1 + Math.abs(a) + Math.abs(b)); i++) {
      if (f1 <= f2) { b = x2; x2 = x1; f2 = f1; x1 = b - G * (b - a); f1 = f(x1); }
      else { a = x1; x1 = x2; f1 = f2; x2 = a + G * (b - a); f2 = f(x2); }
    }
    var x = f1 <= f2 ? x1 : x2; return { x: x, f: Math.min(f1, f2) };
  }

  function refuse(reason) { return { refused: true, reason: reason }; }

  /* ---------- the analysis ---------- */
  // studies: [{ label, yi, vi }]; opts: { side: "right" | "left", alpha (two-sided, default 0.05), cvP (override, for checks) }
  function analyse(studies, opts) {
    opts = opts || {};
    var side = opts.side === "left" ? "left" : opts.side === "right" || opts.side === undefined ? "right" : null;
    if (!side) return refuse("The direction must be \"right\" (positive effects) or \"left\" (negative effects).");
    var alpha = opts.alpha === undefined ? 0.05 : Number(opts.alpha);
    if (!(alpha > 0 && alpha < 1)) return refuse("The significance level must be between 0 and 1.");
    if (!studies || !studies.length) return refuse("No studies.");
    for (var i = 0; i < studies.length; i++) {
      if (!finite(studies[i].yi)) return refuse("Study " + (i + 1) + ": the effect is not a number.");
      if (!(studies[i].vi > 0) || !finite(studies[i].vi)) return refuse("Study " + (i + 1) + ": the variance must be above 0.");
    }
    var sg = side === "left" ? -1 : 1, kAll = studies.length;
    var yAll = studies.map(function (r) { return sg * r.yi; }), sAll = studies.map(function (r) { return Math.sqrt(r.vi); });
    var zcv = qnormUpper(alpha / 2);

    // fixed-effect meta-analysis of all studies (as fe_ma), on the scale of the input
    var sw = 0, swy = 0; for (i = 0; i < kAll; i++) { var wi = 1 / studies[i].vi; sw += wi; swy += wi * yAll[i]; }
    var feM = swy / sw, seFe = Math.sqrt(1 / sw), Q = 0; for (i = 0; i < kAll; i++) Q += (yAll[i] - feM) * (yAll[i] - feM) / studies[i].vi;
    var z975 = qnormUpper(0.025);
    var fe = { est: sg * feM, se: seFe, zval: sg * feM / seFe, pval_one: T.pnormUpper(feM / seFe),
      ci_lb: sg === 1 ? feM - z975 * seFe : -(feM + z975 * seFe), ci_ub: sg === 1 ? feM + z975 * seFe : -(feM - z975 * seFe),
      Q: Q, Q_df: kAll - 1, Q_p: kAll > 1 ? T.pchisqUpper(Q, kAll - 1) : NaN };

    // significant in the stated direction: one-sided p < alpha / 2, that is z > zcv
    var used = [], y = [], s = [];
    for (i = 0; i < kAll; i++) if (T.pnormUpper(yAll[i] / sAll[i]) < alpha / 2) { used.push(i); y.push(yAll[i]); s.push(sAll[i]); }
    var k = y.length;
    if (!k) return refuse("No study is statistically significant in the stated direction (one-sided p below " + (alpha / 2) + "), so p-uniform has nothing to work with.");
    var S = makeStats(y, s, zcv);
    var sMax = Math.max.apply(null, s), yMax = Math.max.apply(null, y), start = yMax, limit = 1e14 * sMax;
    var back = function (d) { return d === null || d === undefined ? null : sg * d; };
    var out = { refused: false, side: side, alpha: alpha, k: kAll, ksig: k, zcv: zcv, used: used, fe: fe, methods: {}, notes: [] };
    function root(g, rising, lo, hi) { var r = solve(g, rising, start, sMax, limit, lo, hi); return r.none ? null : r.root; }
    function interval(lb, ub) { return sg === 1 ? [lb, ub] : [ub === null ? null : -ub, lb === null ? null : -lb]; }

    // --- P
    var cvInfo = finite(opts.cvP) ? { value: opts.cvP, exact: false } : irwinHallQuantile(0.025, k);
    var estP = root(function (d) { return S.sumQ(d) - k / 2; }, true);
    var lbP = root(function (d) { return S.sumQ(d) - cvInfo.value; }, true), ubP = root(function (d) { return S.sumQ(d) - (k - cvInfo.value); }, true);
    var s0 = S.sumQ(0), sFe = S.sumQ(feM), ihExact = k <= IH_EXACT_MAX;
    var ciP = interval(lbP, ubP);
    out.methods.P = { est: back(estP), ci_lb: ciP[0], ci_ub: ciP[1], cv: cvInfo.value, cv_exact: cvInfo.exact && !finite(opts.cvP),
      L0: (s0 - k / 2) / Math.sqrt(k / 12), pval0: T.pnormUpper(-(s0 - k / 2) / Math.sqrt(k / 12)), pval0_exact: ihExact ? irwinHallCdf(s0, k) : null,
      Lpb: (sFe - k / 2) / Math.sqrt(k / 12), pvalpb: T.pnormUpper((sFe - k / 2) / Math.sqrt(k / 12)), pvalpb_exact: ihExact ? irwinHallCdf(k - sFe, k) : null,
      stat0: s0, statpb: sFe };

    // --- LNP: sum -log q falls with d
    var gLo = qgamma(0.025, k), gHi = qgamma(0.975, k);
    var estL = root(function (d) { return S.sumNegLogQ(d) - k; }, false);
    var lbL = root(function (d) { return S.sumNegLogQ(d) - gHi; }, false), ubL = root(function (d) { return S.sumNegLogQ(d) - gLo; }, false);
    var l0 = S.sumNegLogQ(0), lFe = S.sumNegLogQ(feM), ciL = interval(lbL, ubL);
    out.methods.LNP = { est: back(estL), ci_lb: ciL[0], ci_ub: ciL[1], L0: l0, pval0: pgammaUpper(l0, k), Lpb: lFe, pvalpb: pgammaLower(lFe, k) };

    // --- LN1MINP: sum -log(1 - q) rises with d
    var estM = root(function (d) { return S.sumNegLog1mQ(d) - k; }, true);
    var lbM = root(function (d) { return S.sumNegLog1mQ(d) - gLo; }, true), ubM = root(function (d) { return S.sumNegLog1mQ(d) - gHi; }, true);
    var m0 = S.sumNegLog1mQ(0), mFe = S.sumNegLog1mQ(feM), ciM = interval(lbM, ubM);
    out.methods.LN1MINP = { est: back(estM), ci_lb: ciM[0], ci_ub: ciM[1], L0: m0, pval0: pgammaLower(m0, k), Lpb: mFe, pvalpb: pgammaUpper(mFe, k) };

    // --- KS: D+ falls, D- rises; the smallest distance is where they cross
    var estK = root(function (d) { var v = S.ks(d); return v.minus - v.plus; }, true);
    out.methods.KS = { est: back(estK), stat: estK === null ? null : S.ks(estK).stat };

    // --- AD: the statistic can have several local minima (a precise study's q runs from 0 to 1 over a short stretch
    // of d). Scan between the points where sum q = 0.001 k and 0.999 k on an even grid plus, for every study, the
    // points where its own q passes a set of levels; then refine every local minimum and take the smallest.
    var a0 = root(function (d) { return S.sumQ(d) - 0.001 * k; }, true), a1 = root(function (d) { return S.sumQ(d) - 0.999 * k; }, true);
    if (a0 !== null && a1 !== null) {
      // budget: about 600,000 study terms, so that large sets stay fast (their curve is smooth anyway)
      var budget = Math.max(300, Math.min(4000, Math.floor(6e5 / k))), N = Math.min(400, budget), xs = [];
      for (i = 0; i <= N; i++) xs.push(a0 + (a1 - a0) * i / N);
      var rest = budget - N, nLev = Math.min(41, Math.floor(rest / k)), which = [];
      for (i = 0; i < k; i++) which.push(i);
      if (nLev < 1) { which.sort(function (i1, i2) { return s[i1] - s[i2]; }); which = which.slice(0, rest); nLev = 1; }   // the most precise studies only
      which.forEach(function (ix) {
        var ci = S.c[ix], si = s[ix], lq = function (d) { var b = zcv - d / si; return logq(b + ci, b, ci); };
        for (var lv = 1; lv <= nLev; lv++) {
          var lt = Math.log(lv / (nLev + 1)), lo = a0, hi = a1;
          if (!(lq(lo) < lt && lq(hi) > lt)) continue;
          for (var it = 0; it < 40; it++) { var md = 0.5 * (lo + hi); if (lq(md) < lt) lo = md; else hi = md; }
          xs.push(0.5 * (lo + hi));
        }
      });
      xs.sort(function (p1, p2) { return p1 - p2; });
      var tolX = 1e-9 * (a1 - a0); xs = xs.filter(function (v, j) { return j === 0 || v - xs[j - 1] > 0; });
      var keep = [xs[0]]; for (i = 1; i < xs.length; i++) if (xs[i] - keep[keep.length - 1] > tolX) keep.push(xs[i]); xs = keep;
      var fs = xs.map(S.ad), minima = [], M = xs.length - 1;
      for (i = 0; i <= M; i++) {
        var left = i === 0 ? Infinity : fs[i - 1], right = i === M ? Infinity : fs[i + 1];
        if (fs[i] <= left && fs[i] <= right && !(i > 0 && fs[i] === left)) minima.push(golden(S.ad, xs[Math.max(0, i - 1)], xs[Math.min(M, i + 1)]));
      }
      minima.sort(function (p1, p2) { return p1.f - p2.f; });
      var distinct = []; minima.forEach(function (mn) { if (!distinct.some(function (o) { return Math.abs(o.x - mn.x) < 1e-6 * (a1 - a0); })) distinct.push(mn); });
      out.methods.AD = { est: back(minima[0].x), stat: minima[0].f, local_minima: distinct.length };
    } else out.methods.AD = { est: null, stat: null, local_minima: 0 };

    // --- ML: the score falls with d
    var estML = root(S.score, false);
    if (estML !== null) {
      var lmax = S.loglik(estML), crit = z975 * z975;
      var dev = function (d) { return 2 * (lmax - S.loglik(d)) - crit; };
      var lbML = root(function (d) { return -dev(d); }, true, undefined, estML), ubML = root(dev, true, estML, undefined);
      var L0 = Math.max(0, 2 * (lmax - S.loglik(0))), Lpb = Math.max(0, 2 * (lmax - S.loglik(feM))), ciML = interval(lbML, ubML);
      out.methods.ML = { est: back(estML), ci_lb: ciML[0], ci_ub: ciML[1], L0: L0, pval0: T.pchisqUpper(L0, 1), Lpb: Lpb, pvalpb: T.pchisqUpper(Lpb, 1), loglik: lmax };
    } else out.methods.ML = { est: null, ci_lb: null, ci_ub: null, L0: null, pval0: null, Lpb: null, pvalpb: null, loglik: null };

    // conditional p-values of the studies at each estimate
    out.studies = used.map(function (ix, j) { return { index: ix, label: studies[ix].label || ("Study " + (ix + 1)), yi: studies[ix].yi, vi: studies[ix].vi, z: sg * S.z[j] }; });
    out.q = {};
    METHODS.forEach(function (m) { var e = out.methods[m].est; out.q[m] = e === null ? null : S.logqs(sg * e).map(Math.exp); });

    if (k < kAll) out.notes.push((kAll - k) + " of " + kAll + " studies " + (kAll - k === 1 ? "is" : "are") + " not statistically significant in the stated direction and " + (kAll - k === 1 ? "is" : "are") + " not used by p-uniform (the fixed-effect line uses all studies).");
    if (k === 1) out.notes.push("With one significant study the estimate rests on that study alone and the intervals are very wide.");
    if (!cvInfo.exact && !finite(opts.cvP)) out.notes.push("More than " + IH_EXACT_MAX + " significant studies: the critical value and p-values of method P use the normal approximation.");
    var far = METHODS.filter(function (m) { var e = out.methods[m].est; return e !== null && Math.abs(e) > 20 * Math.max(Math.abs(fe.est), sMax); });
    if (far.length) out.notes.push("The estimate of " + far.join(", ") + " is far from the observed effects. That happens when the significant studies are only just significant: their p-values carry almost no information about the size of the effect.");
    var none = METHODS.filter(function (m) { return out.methods[m].est === null; });
    if (none.length) out.notes.push("No estimate for " + none.join(", ") + ": the significant studies sit on the cut-off (z = " + zcv.toPrecision(6) + ") or so close to it that the equation has no solution, so the estimate would be minus infinity (in the stated direction). A study with z a little above the cut-off does get a (very low) estimate.");
    if (out.methods.AD.local_minima > 1) out.notes.push("The Anderson-Darling statistic has " + out.methods.AD.local_minima + " local minima here; the smallest is reported.");
    return out;
  }

  /* ---------- data box ---------- */
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function num(v) { v = (v == null ? "" : String(v)).trim(); return NUM.test(v) ? Number(v) : NaN; }
  var ALIASES = { label: "label", study: "label", slab: "label", author: "label", name: "label", trial: "label",
    yi: "yi", effect: "yi", es: "yi", estimate: "yi", te: "yi", sei: "sei", se: "sei", sete: "sei", vi: "vi", variance: "vi", "var": "vi" };
  function split(line) { if (line.indexOf("\t") >= 0) return line.split("\t"); if (line.indexOf(";") >= 0) return line.split(";"); return line.split(","); }
  // Lines "label, effect, variance" (or a heading line naming label, yi, and vi or sei). Separators: tab, ; or ,
  function parse(text) {
    var lines = String(text == null ? "" : text).split(/\r?\n/), cols = null, rows = [], rejected = [], sawHeader = false;
    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li], t = raw.trim();
      if (!t || t.charAt(0) === "#") continue;
      var f = split(t).map(function (x) { return x.trim(); });
      if (!cols) {
        var names = f.map(function (x) { return ALIASES[x.toLowerCase().replace(/[^a-z]/g, "")]; }), known = names.filter(Boolean).length;
        if (known === f.length && known >= 2 && f.every(function (x) { return isNaN(num(x)); })) {
          var seen = {};
          for (var c = 0; c < names.length; c++) { if (seen[names[c]]) return { rows: [], rejected: [], error: "The heading line names the column '" + names[c] + "' twice." }; seen[names[c]] = 1; }
          if (!seen.yi || !(seen.sei || seen.vi)) return { rows: [], rejected: [], error: "The heading line needs yi and one of vi or sei." };
          if (seen.sei && seen.vi) return { rows: [], rejected: [], error: "The heading line names both vi and sei; give one of them." };
          cols = names; sawHeader = true; continue;
        }
        cols = f.length === 2 ? ["yi", "vi"] : ["label", "yi", "vi"];
      }
      var commaLine = t.indexOf(";") < 0 && t.indexOf("\t") < 0;
      if (commaLine && /,\s/.test(t) && /\d,\d/.test(t)) { rejected.push({ line: li + 1, text: raw, reason: "looks like decimal commas (use a decimal point, or ; between values)" }); continue; }
      if (f.length !== cols.length) {
        rejected.push({ line: li + 1, text: raw, reason: f.length > cols.length ? "more values than columns (decimal commas? use a decimal point, or ; between values)" : "fewer values than columns" }); continue;
      }
      var r = { label: "", yi: NaN, vi: NaN, sei: NaN }, bad = null;
      for (var j = 0; j < cols.length; j++) {
        if (cols[j] === "label") { r.label = f[j]; continue; }
        var x = num(f[j]);
        if (isNaN(x)) { bad = f[j] === "" ? "missing " + (cols[j] === "yi" ? "effect" : cols[j] === "vi" ? "variance" : "standard error") : "'" + f[j] + "' is not a number"; break; }
        r[cols[j]] = x;
      }
      if (!bad) {
        if (!isNaN(r.sei) && !(r.sei > 0)) bad = "the standard error must be above 0";
        else if (isNaN(r.sei) && !(r.vi > 0)) bad = "the variance must be above 0";
      }
      if (bad) { rejected.push({ line: li + 1, text: raw, reason: bad }); continue; }
      if (isNaN(r.vi)) r.vi = r.sei * r.sei;
      if (!r.label) r.label = "Study " + (rows.length + 1);
      rows.push({ label: r.label, yi: r.yi, vi: r.vi });
    }
    return { rows: rows, rejected: rejected, error: null, header: sawHeader };
  }

  /* ---------- R code and CSV ---------- */
  function rCode(studies, opts) {
    opts = opts || {};
    var side = opts.side === "left" ? "left" : "right", alpha = opts.alpha === undefined ? 0.05 : opts.alpha;
    var L = ["library(puniform)   # 0.2.8",
      "yi <- c(" + studies.map(function (r) { return String(r.yi); }).join(", ") + ")",
      "vi <- c(" + studies.map(function (r) { return String(r.vi); }).join(", ") + ")",
      "for (m in c(\"P\", \"LNP\", \"LN1MINP\", \"KS\", \"AD\", \"ML\"))",
      "  print(puniform(yi = yi, vi = vi, side = \"" + side + "\", method = m" + (alpha === 0.05 ? "" : ", alpha = " + alpha) + "))",
      "# puniform() stops its searches at a tolerance of 1e-4, so its estimates agree with the page to about",
      "# three decimals on a standardised scale; see the validation notes of the page for where it gives NA."];
    return L.join("\n");
  }
  function csvCell(v) { if (v === null || v === undefined || (typeof v === "number" && isNaN(v))) return ""; var t = String(v); return /[",\n]/.test(t) ? "\"" + t.replace(/"/g, "\"\"") + "\"" : t; }
  function csv(res) {
    if (!res || res.refused) return "";
    var L = [["method", "estimate", "ci_lb", "ci_ub", "test_of_no_effect", "p_no_effect", "p_no_effect_exact", "publication_bias_test", "p_publication_bias", "p_publication_bias_exact", "statistic_at_estimate"].join(",")];
    METHODS.forEach(function (m) {
      var r = res.methods[m];
      L.push([m, r.est, r.ci_lb, r.ci_ub, r.L0, r.pval0, r.pval0_exact, r.Lpb, r.pvalpb, r.pvalpb_exact, r.stat].map(csvCell).join(","));
    });
    L.push(["fixed effect (all studies)", res.fe.est, res.fe.ci_lb, res.fe.ci_ub, res.fe.zval, res.fe.pval_one, "", "", "", "", ""].map(csvCell).join(","));
    L.push("");
    L.push(["side", res.side].join(",")); L.push(["alpha", res.alpha].join(",")); L.push(["studies", res.k].join(",")); L.push(["significant_studies", res.ksig].join(","));
    L.push("");
    L.push(["study", "yi", "vi", "z"].concat(METHODS.map(function (m) { return "q_" + m; })).join(","));
    res.studies.forEach(function (st, j) { L.push([st.label, st.yi, st.vi, st.z].concat(METHODS.map(function (m) { return res.q[m] ? res.q[m][j] : null; })).map(csvCell).join(",")); });
    return L.join("\n") + "\n";
  }

  /*EXAMPLES*/
  // written by validate/puniform-est-reference-build.mjs from the data sets of the R reference
  var EXAMPLES = {"mccall93":{"title":"McCall and Carriger 1993 (Fisher z)","side":"right","yi":[0.7089213594274082,0.4598966812126785,0.2985662636601784,0.6183813135744636,0.6931471805599453,0.6041556029622671,0.2985662636601784,0.49731128757203097,0.5763397549691928,0.42364893019360184,0.4118000344786903,0.4118000344786903],"vi":[0.125,0.05555555555555555,0.011363636363636364,0.06666666666666667,0.04,0.09090909090909091,0.010752688172043012,0.058823529411764705,0.05263157894736842,0.018518518518518517,0.038461538461538464,0.02702702702702703]},"lehmann2018":{"title":"Lehmann et al. 2018, red and attractiveness (SMD)","side":"right","yi":[0.333777317264367,0.401409888437507,0.203611613194989,1.9163675469246,0.188432533668833,0.185212959082523,-0.0752147839759867,-0.0454100937955686,0.137564190623973,0.100387540028362,0.173908512267354,0.0994818394521424,0.554119155377787,0.221307565727859,0.678552706558135,0.196565831898276,0.160974223012991,0.390944055711834,-0.124713272101283,0.447779107518007,0.0754771595469356,1.5346724436118,-0.318438178736903,0.196523397581383,-0.353673739511261,0.314679799615141,0.457105187146594,0.972438777304118,-0.113551226990538,0.630940886089439,0.738515655348159,0.468077285677595,-0.200857425455687,0.0792169975572382,0.242027150953396,0.817996240317769,0.0973664424562643,-0.335221330490664,-0.0807119902604848,0.320148258863176,0.614729049605834,0.424245726827439,-0.234276210939241,0.0629583956913574,0.0576045093705424,0.619110194560593,0.902605083174318,0.665212764229521,0.252398497776883,0.0571672746138631,0.0900953200260757,-0.0133241266759535,0.842729036299807,-0.470265124631243,0.75415458724431,0.823421496285299,0.190940458843096,0.579705252536863,1.05059905199334,0.0171341480800325,-0.116767125744696,0.302148216568767,1.08120843530042,-0.732594622111975,0.0111132333378949,-0.351343778513966,0.616586469904927,0.09812923612469,-0.427301365703149,-0.104692665185198,-0.151203888932169,-0.269817450444916,0.320063487041112,0.0279871755668918,0,-0.130131259009937,-0.121546275729183,-0.136505172237631,0.643667067281279,0.158825308181616,-0.0757365423853466],"vi":[0.0490469099173399,0.0160376632845137,0.00791612421830597,0.0379672645824613,0.0232584469957476,0.00590506400353507,0.00651314527457108,0.0296100451438809,0.00418220806689549,0.00119649628470593,0.00291410508973498,0.00174977332539645,0.0603057938660008,0.051064683261991,0.086706143995511,0.15550494565171,0.0822042146420694,0.071537722007751,0.0310698998816627,0.136466241600984,0.0220819906675557,0.129440243864768,0.143905188153327,0.0463513366693879,0.0548992237433776,0.295203215819732,0.128264768001818,0.0978977125712729,0.0345793865977365,0.0865536886317797,0.0467169668327541,0.0660245741695818,0.0897339776786108,0.0269260780261958,0.039563230645562,0.131461678641674,0.0580518905535181,0.064217236821613,0.0164775867491884,0.0173933181395395,0.076186702791589,0.044023213817552,0.0398653190910041,0.0214064792945335,0.0556214992060932,0.1353488833281,0.210306613198903,0.114803367542763,0.0280472848790218,0.102673477630532,0.0601834693109109,0.0548884340201243,0.189681385734224,0.0256093996485256,0.133886705335338,0.162555980750828,0.0669704854901934,0.134586959889551,0.150579557834104,0.119051813033768,0.0308289557732639,0.155601798937994,0.171648364454903,0.533543430021712,0.153848528922216,0.0847641197310285,0.123646421362465,0.0190722738961604,0.0601660768906748,0.0581602323861963,0.0668571884669018,0.0593588342394455,0.0388650055335843,0.0714355650178233,0.138528138528139,0.0770859052362645,0.0378593476263544,0.0334945157806704,0.100170324922649,0.0683729202918105,0.0680681824833001]},"bangertdrowns2004":{"title":"Bangert-Drowns et al. 2004 (SMD)","side":"right","yi":[0.65,-0.75,-0.21,-0.04,0.23,0.03,0.26,0.06,0.06,0.12,0.77,0,0.52,0.54,0.2,0.2,-0.16,0.42,0.6,0.51,0.58,0.54,0.09,0.37,-0.01,-0.13,0.18,0.27,-0.02,0.33,0.59,0.84,-0.32,0.12,1.12,-0.12,-0.44,-0.07,0.7,0.49,0.2,0.58,0.15,0.63,0.04,1.46,0.04,0.25],"vi":[0.07,0.126,0.042,0.019,0.022,0.009,0.106,0.007,0.04,0.052,0.107,0.021,0.037,0.083,0.086,0.091,0.167,0.052,0.091,0.065,0.073,0.061,0.1,0.06,0.083,0.037,0.069,0.018,0.009,0.053,0.017,0.112,0.06,0.044,0.129,0.023,0.205,0.033,0.265,0.039,0.021,0.067,0.014,0.168,0.016,0.099,0.087,0.072]},"bcg":{"title":"BCG vaccine trials (log risk ratio)","side":"left","yi":[-0.8893113339202054,-1.5853886572014306,-1.3480731482996933,-1.4415511900213054,-0.21754732221129558,-0.786115585818864,-1.6208982235983918,0.011952333523840508,-0.4694176487381494,-1.3713448034727844,-0.3393588283383906,0.44591340057137874,-0.017313948216879815],"vi":[0.32558476500396133,0.19458112139814385,0.4153679653679654,0.020010031902247573,0.05121017216963086,0.0069056184559087574,0.22301724757231517,0.0039615792978177295,0.056434210463248966,0.07302479361302891,0.01241221397155972,0.5325058452001528,0.0714046596839863]},"hackshaw1998":{"title":"Hackshaw et al. 1998 (log odds ratio)","side":"right","yi":[0.16551443847757333,0.371563556432483,0.7030975114131134,0.1823215567939546,-0.2876820724517809,0.7275486072772777,0.7561219797213337,-0.2231435513142097,-0.23572233352106983,0.6981347220709843,0.20701416938432612,0.1823215567939546,0.41871033485818504,0.02955880224154443,0.4382549309311553,0.02955880224154443,0.85015092936961,0.5007752879124892,0.17395330712343798,0.41871033485818504,0.7701082216960737,0.0769610411361284,0.9360933591703348,0.4824261492442928,0.058268908123975824,-0.23572233352106983,-0.3011050927839216,0.8197798314933114,-0.030459207484708574,0.47000362924573563,0.17395330712343798,0.5068176023684519,0.23111172096338664,0.09531017980432493,0.5068176023684519,0.14842000511827322,0.10436001532424286],"vi":[0.01877688548506811,0.03304403890578804,0.5401958653424493,0.03126761448866626,0.07965565410201106,0.22732059167048174,0.08892156270698032,0.19267960311708135,0.33901634753858917,0.09806620243876361,0.04555554857753469,0.231749969641464,0.07964292201924533,0.21739502467256727,0.07695797403868815,0.07150176352577314,0.29256577206568934,0.032437507429871205,0.03627334664185362,0.4838512418224671,0.12381620192184237,0.07108519172211895,0.39819543335418506,0.08962312406894403,0.03371988833255057,0.01612949091739016,0.18023347343561197,0.317147722864399,0.012546845149027305,0.11369629235096744,0.08933678041656667,0.1759855947918323,0.010029047431528208,0.08621435588658631,0.039874967543697924,0.03639975556962952,0.06641950662197772]}};
  /*/EXAMPLES*/

  var api = { METHODS: METHODS, IH_EXACT_MAX: IH_EXACT_MAX, analyse: analyse, parse: parse, rCode: rCode, csv: csv, EXAMPLES: EXAMPLES,
    irwinHallCdf: irwinHallCdf, irwinHallQuantile: irwinHallQuantile, qgamma: qgamma, qnormUpper: qnormUpper,
    _logQ: logQ, _hazard: hazard, _excess: excess, _logq: logq, _log1mq: log1mq, _makeStats: makeStats, _solve: solve };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AlmPuniformEst = api;
})(typeof window !== "undefined" ? window : globalThis);
