// median-to-mean/fivenum-estmeansd.js -- the estmeansd methods that metafor::conv.fivenum calls for
// method = "qe", "bc" and "mln", for one study at a time (B8, stacked on the conv.fivenum panel).
//
//   qe  : McGrath et al. (2020) quantile estimation. For each candidate family (normal, log-normal, gamma, Weibull,
//         beta) minimise S(theta) = sum_j (F^-1(p_j; theta) - x_j)^2, p = 1/n, 0.25, 0.5, 0.75, 1 - 1/n for
//         min, q1, median, q3, max, within the qe.fit.control box constraints (sigma >= 1e-3; gamma shape/rate and
//         beta shapes in [1e-3, 40]; Weibull shape/scale in [1e-3, 50]). Normal only if any value is negative; beta
//         only if every value lies in [0, 1]. The family with the smallest S is selected.
//   bc  : McGrath et al. (2020) Box-Cox. lambda = R's optimize() of the quantile-symmetry criterion on (-2, 3) with its
//         default tolerance (Brent's fmin, ported operation for operation), floored at 0; Luo mean and Wan SD on the
//         transformed scale; mean and SD of the inverse transform of that normal truncated symmetrically
//         (estmeansd avoid.mc = TRUE, preserve.tail = FALSE), or log-normal moments when lambda < 0.01.
//   mln : Cai et al. (2021). Maximum likelihood of (mu, sigma, lambda), lambda in [0, 3], from the joint density of the
//         reported order statistics (ranks 1, floor(n/4)+1, floor(n/2)+1, floor(3n/4)+1, n) of a Box-Cox-normal sample
//         of size n; mean and SD as for bc.
//
// estmeansd itself is not reachable from the cloud, so these follow the published definitions; the fixtures come from
// an independent base-R reference (tests/fixtures/estmeansd-ref.R), and tests/estmeansd-pc2-check.R compares them
// with estmeansd and metafor on a machine that has both. Deterministic by design: estmeansd's default bc.mean.sd /
// mln.mean.sd back-transform by Monte Carlo (seeded in the pc2 script); the integral computed here is the value that
// Monte Carlo estimates. The QE and MLN optima are the best found from several starts; estmeansd starts its optimiser
// once per family, so a study whose fit has several local optima can differ (the pc2 script reports any).
(function (root) {
  "use strict";
  var DBL_EPSILON = 2.220446049250313e-16, DBL_MAX = 1.7976931348623157e308;
  var core = null;
  function C() {   // pnorm / qnorm from fivenum-engine.js (loaded on first use; avoids duplicating them)
    if (!core) core = (typeof module === "object" && module.exports) ? require("./fivenum-engine.js") : root.M2MFivenum;
    return core;
  }
  var LN_SQRT_2PI = 0.918938533204672741780329736406;

  // ---- special functions
  var LZ = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {   // Lanczos (g = 7), x > 0; reflection below 0.5
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LZ[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LZ[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function dnormLog(z) { return -LN_SQRT_2PI - z * z / 2; }

  // Regularised incomplete gamma P(a, x) and Q(a, x) (series / Lentz continued fraction).
  function gammaPQ(a, x) {
    if (x <= 0) return [0, 1];
    var lpre = a * Math.log(x) - x - lgamma(a), i;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (i = 0; i < 100000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      var P = Math.exp(lpre) * sum;
      return [P, 1 - P];
    }
    var tiny = 1e-300, b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
      c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; var dl = d * c; h *= dl;
      if (Math.abs(dl - 1) < 1e-17) break;
    }
    var Q = Math.exp(lpre) * h;
    return [1 - Q, Q];
  }
  // Regularised incomplete beta I_x(a, b) and its complement.
  function betacf(a, b, x) {
    var tiny = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, h;
    if (Math.abs(d) < tiny) d = tiny;
    d = 1 / d; h = d;
    for (m = 1; m < 100000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-17) break;
    }
    return h;
  }
  function betaPQ(a, b, x) {
    if (x <= 0) return [0, 1];
    if (x >= 1) return [1, 0];
    var lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
    if (x < (a + 1) / (a + b + 2)) { var P = Math.exp(lbt) * betacf(a, b, x) / a; return [P, 1 - P]; }
    var Q = Math.exp(lbt) * betacf(b, a, 1 - x) / b;
    return [1 - Q, Q];
  }
  // Invert a CDF on an unbounded coordinate u: cdf(u) returns [P, Q, dP/du]. Safeguarded Newton from u0 inside the
  // bracket [lo, hi]; upper quantiles are solved on Q (no cancellation).
  function invert(cdf, p, lo, hi, u0) {
    var upper = p > 0.5, target = upper ? 1 - p : p;
    var h = function (u) { var r = cdf(u); return [upper ? target - r[1] : r[0] - target, r[2]]; };   // increasing in u
    var u = Math.min(Math.max(u0, lo), hi), i;
    for (i = 0; i < 200; i++) {
      var r = h(u), f = r[0];
      if (f === 0) return u;
      if (f < 0) lo = u; else hi = u;
      var step = f / r[1], un = u - step;
      if (!(un > lo && un < hi) || !isFinite(un)) un = (lo === -Infinity || hi === Infinity) ? u + (f < 0 ? 1 : -1) * Math.max(1, Math.abs(u)) : (lo + hi) / 2;
      if (Math.abs(un - u) <= 1e-15 * Math.max(1, Math.abs(u))) return un;
      if (hi - lo <= 1e-15 * Math.max(1, Math.abs(lo) + Math.abs(hi))) return (lo + hi) / 2;
      u = un;
    }
    return u;
  }
  function qgammaStd(p, a) {   // shape a, rate 1
    if (p <= 0) return 0;
    if (p >= 1) return Infinity;
    var lga = lgamma(a);
    // Wilson-Hilferty start (or the small-x series for small shapes)
    var z = C().qnorm(p), wh = a * Math.pow(1 - 1 / (9 * a) + z / (3 * Math.sqrt(a)), 3);
    var u0 = (a < 1 || !(wh > 0)) ? (Math.log(p) + lgamma(a + 1)) / a : Math.log(wh);
    if (a < 1 && p > 0.5) u0 = Math.log(-Math.log1p(-p) + 1e-300);
    var u = invert(function (u) {
      var x = Math.exp(u), r = gammaPQ(a, x);
      return [r[0], r[1], Math.exp(a * u - x - lga)];
    }, p, -745, 710, u0);
    return Math.exp(u);
  }
  function qbeta(p, a, b) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    var lB = lgamma(a) + lgamma(b) - lgamma(a + b);
    var logit = function (u) { return u >= 0 ? 1 / (1 + Math.exp(-u)) : Math.exp(u) / (1 + Math.exp(u)); };
    var u = invert(function (u) {
      var x = logit(u), lx = -Math.log1p(Math.exp(-u)), l1x = -Math.log1p(Math.exp(u));   // log x, log(1 - x)
      var r = u > 0 ? (function () { var q = betaPQ(b, a, logit(-u)); return [q[1], q[0]]; })() : betaPQ(a, b, x);
      return [r[0], r[1], Math.exp(a * lx + b * l1x - lB)];
    }, p, -745, 745, Math.log(a / b));
    return logit(u);
  }

  // ---- optimisers
  // R's optimize(): Brent_fmin (src/library/stats/src/optimize.c), non-finite values replaced as R's fcn1 does.
  function optimize(f, ax, bx, tol) {
    if (tol === undefined) tol = Math.pow(DBL_EPSILON, 0.25);
    var g = function (x) { var s = f(x); if (!isFinite(s)) return s === -Infinity ? -DBL_MAX : DBL_MAX; return s; };
    var c = (3 - Math.sqrt(5)) * 0.5, a = ax, b = bx, v = a + c * (b - a), w = v, x = v, d = 0, e = 0;
    var fx = g(x), fv = fx, fw = fx, eps = Math.sqrt(DBL_EPSILON), tol3 = tol / 3, p, q, r, u, fu, xm, tol1, t2;
    for (;;) {
      xm = (a + b) * 0.5; tol1 = eps * Math.abs(x) + tol3; t2 = tol1 * 2;
      if (Math.abs(x - xm) <= t2 - (b - a) * 0.5) break;
      p = 0; q = 0; r = 0;
      if (Math.abs(e) > tol1) {
        r = (x - w) * (fx - fv); q = (x - v) * (fx - fw); p = (x - v) * q - (x - w) * r; q = (q - r) * 2;
        if (q > 0) p = -p; else q = -q;
        r = e; e = d;
      }
      if (Math.abs(p) >= Math.abs(q * 0.5 * r) || p <= q * (a - x) || p >= q * (b - x)) {
        e = x < xm ? b - x : a - x; d = c * e;
      } else {
        d = p / q; u = x + d;
        if (u - a < t2 || b - u < t2) { d = tol1; if (x >= xm) d = -d; }
      }
      if (Math.abs(d) >= tol1) u = x + d; else if (d > 0) u = x + tol1; else u = x - tol1;
      fu = g(u);
      if (fu <= fx) {
        if (u < x) b = x; else a = x;
        v = w; w = x; x = u; fv = fw; fw = fx; fx = fu;
      } else {
        if (u < x) a = u; else b = u;
        if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu; }
        else if (fu <= fv || v === x || v === w) { v = u; fv = fu; }
      }
    }
    return { minimum: x, objective: fx };
  }

  // Nelder-Mead on R^d, restarted from the best point until a restart no longer improves.
  function nelderMead(f, x0, step) {
    var d = x0.length;
    var F = function (x) { var v = f(x); return v === v && v < Infinity ? v : DBL_MAX; };
    function run(start, scale) {
      var S = [start.slice()], i, j;
      for (i = 0; i < d; i++) { var y = start.slice(); y[i] += scale[i]; S.push(y); }
      var fs = S.map(F);
      for (var it = 0; it < 20000; it++) {
        var ord = fs.map(function (v, k) { return k; }).sort(function (a, b) { return fs[a] - fs[b]; });
        S = ord.map(function (k) { return S[k]; }); fs = ord.map(function (k) { return fs[k]; });
        var size = 0;
        for (i = 1; i <= d; i++) for (j = 0; j < d; j++) size = Math.max(size, Math.abs(S[i][j] - S[0][j]) / Math.max(1, Math.abs(S[0][j])));
        if (Math.abs(fs[d] - fs[0]) <= 1e-16 * (Math.abs(fs[0]) + 1e-300) && size < 1e-13) break;
        if (size < 1e-15) break;
        var cen = new Array(d).fill(0);
        for (i = 0; i < d; i++) for (j = 0; j < d; j++) cen[j] += S[i][j] / d;
        var pt = function (t) { return cen.map(function (c, k) { return c + t * (S[d][k] - c); }); };
        var xr = pt(-1), fr = F(xr);
        if (fr < fs[0]) {
          var xe = pt(-2), fe = F(xe);
          if (fe < fr) { S[d] = xe; fs[d] = fe; } else { S[d] = xr; fs[d] = fr; }
        } else if (fr < fs[d - 1]) { S[d] = xr; fs[d] = fr; }
        else {
          var xc = fr < fs[d] ? pt(-0.5) : pt(0.5), fc = F(xc);
          if (fc < Math.min(fr, fs[d])) { S[d] = xc; fs[d] = fc; }
          else {
            for (i = 1; i <= d; i++) { S[i] = S[i].map(function (v, k) { return S[0][k] + 0.5 * (v - S[0][k]); }); fs[i] = F(S[i]); }
          }
        }
      }
      var b = 0; for (i = 1; i <= d; i++) if (fs[i] < fs[b]) b = i;
      return { par: S[b], value: fs[b] };
    }
    var best = run(x0, step);
    for (var k = 0; k < 30; k++) {
      var sc = best.par.map(function (v) { return 0.05 * Math.max(1e-3, Math.abs(v)); });
      var r = run(best.par, sc);
      var better = r.value < best.value - 1e-15 * Math.abs(best.value);
      if (r.value <= best.value) best = r;
      if (!better) break;
    }
    return best;
  }

  // ---- input handling (estmeansd's scenarios and checks)
  function scenarioOf(s) {
    var has = function (k) { return typeof s[k] === "number" && s[k] === s[k]; };
    if (has("min") && has("max") && has("q1") && has("q3")) return "S3";
    if (has("min") && has("max") && !has("q1") && !has("q3")) return "S1";
    if (!has("min") && !has("max") && has("q1") && has("q3")) return "S2";
    return null;
  }
  function prepare(s) {
    var sc = scenarioOf(s);
    if (!sc) throw new Error("needs min/median/max, q1/median/q3 or all five values");
    var n = s.n;
    if (!(n >= 3 && n <= 1e6)) throw new Error("n must be between 3 and 1,000,000");
    var x = sc === "S1" ? [s.min, s.median, s.max] : sc === "S2" ? [s.q1, s.median, s.q3] : [s.min, s.q1, s.median, s.q3, s.max];
    if (x.some(function (v) { return !(typeof v === "number" && isFinite(v)); })) throw new Error("the median is missing or a value is not finite");
    for (var i = 1; i < x.length; i++) if (x[i] < x[i - 1]) throw new Error("quantiles not in increasing order");
    if (x[0] === x[x.length - 1]) throw new Error("all quantiles are equal");
    return { sc: sc, n: n, x: x };
  }

  // ---- QE
  var BIG = 1e300;
  function boxed(lo, hi) {   // map an unbounded coordinate into [lo, hi] (hi may be Infinity, lo -Infinity)
    if (lo === -Infinity) return { to: function (u) { return u; }, from: function (t) { return t; } };
    if (hi === Infinity) return { to: function (u) { return lo + Math.exp(u); }, from: function (t) { return Math.log(Math.max(t - lo, 1e-300)); } };
    return { to: function (u) { return lo + (hi - lo) / (1 + Math.exp(-u)); },
      from: function (t) { var r = (Math.min(Math.max(t, lo + 1e-12 * (hi - lo)), hi - 1e-12 * (hi - lo)) - lo) / (hi - lo); return Math.log(r / (1 - r)); } };
  }
  function fitFamily(qf, x, p, bounds, starts) {
    var tr = bounds.map(function (b) { return boxed(b[0], b[1]); });
    var par = function (u) { return u.map(function (v, i) { return tr[i].to(v); }); };
    var S = function (u) {
      var t = par(u), s = 0;
      for (var j = 0; j < p.length; j++) { var d = qf(p[j], t) - x[j]; s += d * d; }
      return s === s && s < Infinity ? s : BIG;
    };
    var best = null;
    starts.forEach(function (st) {
      var u0 = st.map(function (v, i) { return tr[i].from(v); });
      var r = nelderMead(S, u0, u0.map(function (v) { return 0.3 * Math.max(1, Math.abs(v)); }));
      if (!best || r.value < best.value) best = r;
    });
    return { par: par(best.par), value: best.value };
  }
  function qe(s) {
    var P = prepare(s), x = P.x, n = P.n, sc = P.sc, md = s.median, i;
    var p = sc === "S1" ? [1 / n, 0.5, 1 - 1 / n] : sc === "S2" ? [0.25, 0.5, 0.75] : [1 / n, 0.25, 0.5, 0.75, 1 - 1 / n];
    var qn = C().qnorm, z = p.map(qn);
    var fits = {};
    // normal: least squares of x on the normal quantiles, sigma >= 1e-3
    var mz = 0, mx = 0, sxz = 0, szz = 0;
    for (i = 0; i < p.length; i++) { mz += z[i] / p.length; mx += x[i] / p.length; }
    for (i = 0; i < p.length; i++) { sxz += (z[i] - mz) * (x[i] - mx); szz += (z[i] - mz) * (z[i] - mz); }
    var sg = Math.max(1e-3, sxz / szz), mu = mx - sg * mz, sn = 0;
    for (i = 0; i < p.length; i++) sn += Math.pow(mu + sg * z[i] - x[i], 2);
    fits.normal = { par: [mu, sg], value: sn };
    if (x.every(function (v) { return v >= 0; })) {
      var md1 = Math.max(md, 1e-8), last = x.length - 1;
      var sdl = x.every(function (v) { return v > 0; }) ? Math.max(1e-3, (Math.log(x[last]) - Math.log(x[0])) / (z[last] - z[0])) : 1;
      fits["log-normal"] = fitFamily(function (q, t) { return Math.exp(t[0] + t[1] * qn(q)); }, x, p, [[-Infinity, Infinity], [1e-3, Infinity]],
        [0.25, 1, 4].map(function (f) { return [Math.log(md1), f * sdl]; }));
      fits.gamma = fitFamily(function (q, t) { return qgammaStd(q, t[0]) / t[1]; }, x, p, [[1e-3, 40], [1e-3, 40]],
        [0.05, 0.3, 1, 3, 10, 30].map(function (a) { return [a, a / md1]; }));
      fits.weibull = fitFamily(function (q, t) { return t[1] * Math.pow(-Math.log1p(-q), 1 / t[0]); }, x, p, [[1e-3, 50], [1e-3, 50]],
        [0.3, 1, 2, 4, 10, 30].map(function (k) { return [k, md1 / Math.pow(Math.LN2, 1 / k)]; }));
      if (x.every(function (v) { return v <= 1; })) {
        var m1 = Math.min(Math.max(md, 0.01), 0.99);
        fits.beta = fitFamily(function (q, t) { return qbeta(q, t[0], t[1]); }, x, p, [[1e-3, 40], [1e-3, 40]],
          [0.5, 2, 8, 30, 70].map(function (t) { return [m1 * t, (1 - m1) * t]; }));
      }
    }
    var sel = null;
    Object.keys(fits).forEach(function (k) { if (sel === null || fits[k].value < fits[sel].value) sel = k; });
    var t = fits[sel].par, mean, sd;
    if (sel === "normal") { mean = t[0]; sd = t[1]; }
    else if (sel === "log-normal") { mean = Math.exp(t[0] + t[1] * t[1] / 2); sd = mean * Math.sqrt(Math.expm1(t[1] * t[1])); }
    else if (sel === "gamma") { mean = t[0] / t[1]; sd = Math.sqrt(t[0]) / t[1]; }
    else if (sel === "weibull") {
      var g1 = Math.exp(lgamma(1 + 1 / t[0])), g2 = Math.exp(lgamma(1 + 2 / t[0]));
      mean = t[1] * g1; sd = t[1] * Math.sqrt(g2 - g1 * g1);
    } else { var ab = t[0] + t[1]; mean = t[0] / ab; sd = Math.sqrt(t[0] * t[1] / (ab * ab * (ab + 1))); }
    var S = {}; Object.keys(fits).forEach(function (k) { S[k] = fits[k].value; });
    return { mean: mean, sd: sd, dist: sel, par: t, S: S, scenario: sc };
  }

  // ---- Box-Cox helpers
  function bct(x, l) { return l === 0 ? Math.log(x) : Math.expm1(l * Math.log(x)) / l; }
  function luoWan(sc, n, y) {
    var qn = C().qnorm, xi = 2 * qn((n - 0.375) / (n + 0.25)), eta = 2 * qn((0.75 * n - 0.125) / (n + 0.25)), w;
    if (sc === "S1") { w = 4 / (4 + Math.pow(n, 0.75)); return [w * (y[0] + y[2]) / 2 + (1 - w) * y[1], (y[2] - y[0]) / xi]; }
    if (sc === "S2") { w = 0.7 + 0.39 / n; return [w * (y[0] + y[2]) / 2 + (1 - w) * y[1], (y[2] - y[0]) / eta]; }
    var w1 = 2.2 / (2.2 + Math.pow(n, 0.75)), w2 = 0.7 - 0.72 / Math.pow(n, 0.55);
    return [w1 * (y[0] + y[4]) / 2 + w2 * (y[1] + y[3]) / 2 + (1 - w1 - w2) * y[2], ((y[4] - y[0]) / xi + (y[3] - y[1]) / eta) / 2];
  }
  // Adaptive Gauss-Kronrod (7-15) on [a, b].
  var GK_X = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0];
  var GK_W = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  var G_W = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975,
    0.417959183673469387755102040816327];
  function gk(f, a, b) {
    var c = (a + b) / 2, h = (b - a) / 2, fc = f(c), rk = fc * GK_W[7], rg = fc * G_W[3];
    for (var j = 0; j < 7; j++) {
      var f1 = f(c - h * GK_X[j]), f2 = f(c + h * GK_X[j]);
      rk += GK_W[j] * (f1 + f2);
      if (j % 2 === 1) rg += G_W[(j - 1) / 2] * (f1 + f2);
    }
    return { v: rk * h, e: Math.abs((rk - rg) * h) };
  }
  function integrate(f, a, b) {
    var segs = [], k, total;
    for (k = 0; k < 16; k++) { var lo = a + (b - a) * k / 16, hi = a + (b - a) * (k + 1) / 16, r = gk(f, lo, hi); segs.push({ a: lo, b: hi, v: r.v, e: r.e }); }
    for (var it = 0; it < 4000; it++) {
      total = 0; var err = 0, worst = 0;
      for (k = 0; k < segs.length; k++) { total += segs[k].v; err += segs[k].e; if (segs[k].e > segs[worst].e) worst = k; }
      if (err <= 1e-14 * Math.abs(total) || err === 0) return total;
      var sg = segs[worst], m = (sg.a + sg.b) / 2, L = gk(f, sg.a, m), R = gk(f, m, sg.b);
      segs.splice(worst, 1, { a: sg.a, b: m, v: L.v, e: L.e }, { a: m, b: sg.b, v: R.v, e: R.e });
    }
    total = 0; for (k = 0; k < segs.length; k++) total += segs[k].v;
    return total;
  }
  // Mean and SD of the inverse Box-Cox transform of N(mu, s^2), truncated symmetrically at the support boundary.
  function bcMoments(mu, s, l) {
    if (l < 0.01) { var m0 = Math.exp(mu + s * s / 2); return [m0, m0 * Math.sqrt(Math.expm1(s * s))]; }
    var b = Math.min(Math.abs(mu + 1 / l) / s, 40), pn = C().pnorm;
    var inv = function (z) { var y = 1 + l * (mu + s * z); return y > 0 ? Math.exp(Math.log(y) / l) : 0; };
    var phi = function (z) { return Math.exp(dnormLog(z)); };
    var mass = 1 - 2 * pn(-b);
    var m = integrate(function (z) { return inv(z) * phi(z); }, -b, b) / mass;
    var v = integrate(function (z) { var d = inv(z) - m; return d * d * phi(z); }, -b, b) / mass;
    return [m, Math.sqrt(v)];
  }

  // ---- BC
  function bc(s) {
    var P = prepare(s), x = P.x, sc = P.sc;
    if (x.some(function (v) { return v < 0; })) throw new Error("Box-Cox needs non-negative values");
    var pairs = sc === "S3" ? [[0, 4], [1, 3]] : [[0, 2]], mi = sc === "S3" ? 2 : 1;
    var obj = function (l) {
      var y = x.map(function (v) { return bct(v, l); }), sum = 0;
      pairs.forEach(function (pr) { var r = (y[pr[1]] - y[mi]) / (y[mi] - y[pr[0]]) - 1; sum += r * r; });
      return sum;
    };
    var l = Math.max(0, optimize(obj, -2, 3).minimum);
    var y = x.map(function (v) { return bct(v, l); }), ls = luoWan(sc, P.n, y);
    if (!(isFinite(ls[0]) && isFinite(ls[1]) && ls[1] > 0)) throw new Error("transformed location or scale not usable");
    var mo = bcMoments(ls[0], ls[1], l);
    return { mean: mo[0], sd: mo[1], location: ls[0], scale: ls[1], shape: l, scenario: sc };
  }

  // ---- MLN
  function mlnRanks(sc, n) {
    var r = [1, Math.floor(n / 4) + 1, Math.floor(n / 2) + 1, Math.floor(3 * n / 4) + 1, n];
    return sc === "S1" ? [r[0], r[2], r[4]] : sc === "S2" ? [r[1], r[2], r[3]] : r;
  }
  function mlnNll(mu, sg, l, x, r, n) {
    var pn = C().pnorm, k = x.length, ll = lgamma(n + 1), j, z = [];
    for (j = 0; j < k; j++) {
      z[j] = (bct(x[j], l) - mu) / sg;
      ll += dnormLog(z[j]) - Math.log(sg) + (l - 1) * Math.log(x[j]);
    }
    for (j = 0; j <= k; j++) {
      var gap = (j === k ? n + 1 : r[j]) - (j === 0 ? 0 : r[j - 1]) - 1;
      if (gap <= 0) continue;
      var a = j === 0 ? -Infinity : z[j - 1], b = j === k ? Infinity : z[j];
      var dF = a > 0 ? pn(-a) - (b === Infinity ? 0 : pn(-b)) : (b === Infinity ? 1 : pn(b)) - (a === -Infinity ? 0 : pn(a));
      ll += gap * Math.log(Math.max(dF, 0)) - lgamma(gap + 1);
    }
    return ll === ll && ll > -Infinity ? -ll : BIG;
  }
  function mln(s) {
    var P = prepare(s), x = P.x, sc = P.sc, n = P.n;
    if (x.some(function (v) { return v <= 0; })) throw new Error("MLN needs positive values");
    var r = mlnRanks(sc, n);
    for (var i = 1; i < r.length; i++) if (r[i] <= r[i - 1]) throw new Error("n too small: the order-statistic ranks coincide");
    var prof = function (l) {
      var y = x.map(function (v) { return bct(v, l); }), ls = luoWan(sc, n, y);
      var o = nelderMead(function (t) { return mlnNll(t[0], Math.exp(t[1]), l, x, r, n); }, [ls[0], Math.log(ls[1])],
        [0.1 * Math.max(Math.abs(ls[1]), 1e-3), 0.1]);
      return o;
    };
    var grid = [], pv = [], k;
    for (k = 0; k <= 30; k++) { grid.push(k / 10); pv.push(prof(k / 10).value); }
    var ib = 0; for (k = 1; k < pv.length; k++) if (pv[k] < pv[ib]) ib = k;
    var o = optimize(function (l) { return prof(l).value; }, grid[Math.max(0, ib - 1)], grid[Math.min(30, ib + 1)], 1e-10);
    var l = pv[ib] < o.objective ? grid[ib] : o.minimum;
    var pp = prof(l), mu = pp.par[0], sg = Math.exp(pp.par[1]);
    var mo = bcMoments(mu, sg, l);
    return { mean: mo[0], sd: mo[1], location: mu, scale: sg, shape: l, nll: pp.value, scenario: sc };
  }

  var METHODS = { qe: qe, bc: bc, mln: mln };
  // One study as conv.fivenum passes it: returns {mean, sd, dist?, error?}; an estmeansd error becomes NA mean/SD
  // (conv.fivenum wraps the call in try()).
  function estimate(method, s) {
    try {
      var r = METHODS[method](s);
      if (!(isFinite(r.mean) && isFinite(r.sd))) throw new Error("estimate not finite");
      return r;
    } catch (e) {
      return { mean: NaN, sd: NaN, failed: e.message };
    }
  }

  var api = { qe: qe, bc: bc, mln: mln, estimate: estimate, optimize: optimize, nelderMead: nelderMead, qgammaStd: qgammaStd,
    qbeta: qbeta, lgamma: lgamma, bcMoments: bcMoments, mlnNll: mlnNll, mlnRanks: mlnRanks, METHODS: Object.keys(METHODS) };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.M2MEstmeansd = api;
})(typeof window !== "undefined" ? window : this);
