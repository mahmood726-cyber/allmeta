/* forest-plot/drapery.js: the drapery plot of the studies above (p-value functions; Ruecker and Schwarzer, Res Synth
 * Methods 2021), as meta 8.3 drapery(metagen(...)).
 *
 * For every study, the common effect estimate and the random effects estimate the plot draws the two-sided p-value
 * of the test of "true effect = x" over a range of x:
 *     p(x) = 2 * pnorm(|estimate - x| / se, lower.tail = FALSE)                       (drapery's pvf)
 * as the p-value itself (type "pvalue"), as the test statistic qnorm(p / 2) = -|estimate - x| / se ("zvalue",
 * drapery's default) or as the binary surprisal -log2(p) ("surprisal"). A horizontal line at p = alpha cuts each
 * curve at the limits of its (1 - alpha) confidence interval, so the plot shows every confidence level at once.
 * The "range of prediction" is the same curve about the random effects estimate with
 *     se = t.quantile / qnorm(0.975) * seTE.predict,   t.quantile = (upper.predict - lower.predict) / seTE.predict / 2,
 * so that it meets p = 0.05 at the limits of the 95% prediction interval.
 *
 * meta draws every curve from the normal distribution. With Hartung-Knapp the reported random effects interval uses
 * t(k - 1), so drapery's red curve does not pass through the interval that print(metagen) reports, and its
 * prediction curve agrees with the prediction interval at 95% only. Option dist = "reported" draws
 *     p(x) = 2 * pt(|estimate - x| / se, df, lower.tail = FALSE)
 * for the curves whose interval is a t interval (random effects under Hartung-Knapp; the prediction interval with its
 * own df and seTE.predict). HK-ci uses the wider of the normal and HK intervals at each level. IQWiG6 intervals
 * need not be nested, so reported mode shows their endpoints at the tabulated levels, not a p-value curve.
 * dist = "normal" (default) uses drapery()'s curves.
 *
 * Pooled values come from pooling-options.js (AlmForestPooling.analyze, checked against meta 8.3 metagen).
 * Browser: window.AlmDrapery. Node: module.exports (needs globalThis.AlmMaCore, AlmHetCI, AlmForestPooling).
 */
(function (global) {
  "use strict";
  var TYPES = ["pvalue", "zvalue", "surprisal"];
  var YLAB = { pvalue: "P-value", zvalue: "Test statistic", surprisal: "Binary S-value / surprisal" };
  var Z975 = 1.959963984540054; // qnorm(0.975)
  var finite = function (x) { return typeof x === "number" && isFinite(x); };
  function pool() {
    var P = global.AlmForestPooling;
    if (!P) throw new Error("forest-plot/pooling-options.js (AlmForestPooling) is not loaded.");
    return P;
  }
  function core() {
    var C = global.AlmMaCore;
    if (!C) throw new Error("shared/ma-core.js (AlmMaCore) is not loaded.");
    return C;
  }
  // Normal quantile to full precision: the shared approximation (relative error about 1e-9) polished by one Halley
  // step on the exact tail probability.
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    if (p > 0.5) return -qnorm(1 - p);
    var x = core()._qnorm(p);
    for (var i = 0; i < 2; i++) {
      var e = pool()._pNorm2(Math.abs(x)) / 2 - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
      x -= u / (1 + x * u / 2);
    }
    return x;
  }
  var alphasOf = function (type) { return type === "zvalue" ? [0.001, 0.01, 0.05, 0.1] : [0.01, 0.05, 0.1]; };
  // drapery's ylim: p-value 0..1; z from qnorm(5e-04) to 0; surprisal 0..12 bits.
  function ylimOf(type) {
    if (type === "pvalue") return [0, 1];
    if (type === "zvalue") return [qnorm(5e-4), 0];
    return [0, 12];
  }

  // Two-sided p-value of "true effect = x" for one curve; df null = normal.
  function pval(curve, x) {
    if (curve.adhoc === "HK-IQWiG6") return null; // Non-nested intervals have no single p-value function.
    // With a zero HK scale, the wider HK-ci interval is always the classic interval.
    if (curve.adhoc === "HK-ci" && curve.seHK === 0) return pval({ est: curve.est, se: curve.seClassic, df: null }, x);
    if (curve.adhoc === "HK-ci") return Math.max(
      pval({ est: curve.est, se: curve.seHK, df: curve.hkDF }, x),
      pval({ est: curve.est, se: curve.seClassic, df: null }, x));
    // A zero-width prediction is a point range; a zero-SE test at its estimate is undefined (0/0).
    if (curve.se === 0) return x === curve.est ? (curve.key === "predict" ? 1 : NaN) : 0;
    var z = Math.abs(curve.est - x) / curve.se;
    return curve.df === null ? pool()._pNorm2(z) : pool()._pT2(z, curve.df);
  }
  // The plotted value. For the normal curves the z-value is -|est - x| / se itself (drapery reaches the same number
  // through qnorm(p / 2), which loses digits far in the tail); for a t curve it is the normal score of the t p-value.
  function value(curve, x, type) {
    if (curve.adhoc === "HK-IQWiG6") return null;
    if (type === "zvalue" && curve.df === null && !curve.adhoc && curve.se > 0) return -Math.abs(curve.est - x) / curve.se;
    var p = pval(curve, x);
    if (type === "pvalue") return p;
    if (type === "zvalue") return qnorm(p / 2);
    return -Math.log(p) / Math.LN2;
  }
  // The (1 - alpha) interval a curve gives: where it meets p = alpha.
  function crit(curve, alpha) { return curve.df === null ? -qnorm(alpha / 2) : core()._qt(1 - alpha / 2, curve.df); }
  function interval(curve, alpha) {
    var width = crit(curve, alpha) * curve.se;
    if (curve.adhoc) {
      var t = core()._qt(1 - alpha / 2, curve.hkDF), z = -qnorm(alpha / 2), hk = t * curve.seHK;
      width = curve.adhoc === "HK-ci" ? Math.max(hk, z * curve.seClassic)
        : hk < z * curve.seDL ? t * curve.seClassic : hk;
    }
    return { level: 1 - alpha, lo: curve.est - width, hi: curve.est + width };
  }

  /* The curves of one pooled analysis.
   *   studies: [{label, est, se}]   opts: { method, ci, pi (as pooling-options), dist: "normal" | "reported" }
   * Returns { result (the pooled analysis), curves: { studies: [...], common, random, predict | null } } where every
   * curve is { key, label, est, se, df } with se the scale of its p-value function. */
  function build(studies, opts) {
    opts = opts || {};
    var dist = opts.dist || "normal";
    if (dist !== "normal" && dist !== "reported") throw new RangeError("Unknown curve distribution " + dist + ".");
    var r = pool().analyze(studies, { method: opts.method || "REML", ci: opts.ci || "classic", pi: opts.pi || "V" });
    var st = r.weights.map(function (w, i) {
      return { key: "study", id: i + 1, label: w.label, est: w.est, se: w.se, df: null, w_common: w.w_common, w_random: w.w_random };
    });
    var common = { key: "common", label: "Common effect model", est: r.common.est, se: r.common.se, df: null };
    var tRandom = dist === "reported" && r.random.dist === "t";
    var random = { key: "random", label: "Random effects model", est: r.random.est, se: r.random.se, df: tRandom ? r.random.df : null };
    if (dist === "reported" && (r.ci === "HK-ci" || r.ci === "HK-IQWiG6")) {
      // Keep the unmodified HK and classic scales: the ad hoc choice is level-dependent.
      var sw = st.reduce(function (sum, s) { return sum + 1 / (s.se * s.se + r.het.tau2); }, 0);
      random.adhoc = r.ci;
      random.hkDF = r.k - 1;
      random.seClassic = Math.sqrt(1 / sw);
      random.seHK = Math.sqrt(r.het.q / sw);
      if (r.ci === "HK-IQWiG6") random.seDL = pool().analyze(studies, { method: "DL", ci: "classic", pi: "none" }).random.se;
      random.label += r.ci === "HK-ci" ? " (HK-ci, level-specific)" : " (IQWiG6, interval endpoints)";
    }
    var predict = null;
    if (r.predict && r.predict.lo !== null) {
      // Algebraically equivalent to meta's t.quantile conversion, without 0/0 at zero width.
      var normalSE = (r.predict.hi - r.predict.lo) / (2 * Z975);
      predict = dist === "reported"
        ? { key: "predict", label: "Range of prediction", est: r.random.est, se: r.predict.se, df: r.predict.df }
        : { key: "predict", label: "Range of prediction", est: r.random.est, se: normalSE, df: null };
    }
    return { dist: dist, result: r, curves: { studies: st, common: common, random: random, predict: predict } };
  }

  /* Numbers for the plot and the table.
   *   d: build(...)   opts: { type, studies (draw the study curves; default true), nullValue, n (grid points) }
   * xlim as drapery: the range of the studies' 95% intervals; without study curves the range over which the pooled
   * curves are inside ylim. */
  function layout(d, opts) {
    opts = opts || {};
    var type = opts.type || "zvalue";
    if (TYPES.indexOf(type) < 0) throw new RangeError("Unknown drapery type " + type + ".");
    var showStudies = opts.studies !== false, C = d.curves, ylim = ylimOf(type), alphas = alphasOf(type);
    // xlim as drapery: the studies' 95% intervals. Without study curves and for the z-value plot only, the range over
    // which the pooled curves are inside the plot (|z| <= -qnorm(5e-04), i.e. p >= 0.001); the p-value and surprisal
    // plots keep the studies' range, as drapery does.
    var reach = function (c) {
      var iv = interval(c, 1e-3), lo = iv.lo, hi = iv.hi;
      // IQWiG6 can be wider at a lower confidence level; include every displayed endpoint.
      if (c.adhoc === "HK-IQWiG6") alphas.forEach(function (a) { var v = interval(c, a); lo = Math.min(lo, v.lo); hi = Math.max(hi, v.hi); });
      return [lo, hi];
    };
    var mn = Infinity, mx = -Infinity;
    if (showStudies || type !== "zvalue") {
      C.studies.forEach(function (s) { mn = Math.min(mn, s.est - Z975 * s.se); mx = Math.max(mx, s.est + Z975 * s.se); });
    } else {
      [C.common, C.random].concat(C.predict ? [C.predict] : []).forEach(function (c) { var e = reach(c); mn = Math.min(mn, e[0]); mx = Math.max(mx, e[1]); });
    }
    if (!(mx > mn)) throw new RangeError("The plotting range is empty.");
    var n = opts.n || 400, grid = [], i;
    for (i = 0; i < n; i++) grid.push(mn + (mx - mn) * i / (n - 1));
    var pooled = [C.common, C.random].concat(C.predict ? [C.predict] : []);
    var nul = finite(opts.nullValue) ? opts.nullValue : 0;
    var table = pooled.map(function (c) {
      return { key: c.key, label: c.label, est: c.est, se: c.adhoc ? null : c.se, df: c.adhoc ? null : c.df, p_null: pval(c, nul),
        intervals: alphas.map(function (a) { return interval(c, a); }) };
    });
    return { type: type, ylab: YLAB[type], ylim: ylim, xlim: [mn, mx], alphas: alphas, grid: grid, showStudies: showStudies,
      nullValue: nul, table: table };
  }

  // ---- drawing ----
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function ticks(lo, hi, want) {
    var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / want))), err = span / want / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var out = [], t = Math.ceil(lo / step - 1e-9) * step;
    for (; t <= hi + step * 1e-9; t += step) out.push(Math.abs(t) < step * 1e-9 ? 0 : t);
    return out;
  }
  var num = function (x) { var a = Math.abs(x); return a !== 0 && (a < 1e-3 || a >= 1e5) ? x.toExponential(1) : String(Number(x.toPrecision(3))); };

  /* SVG of the drapery plot. opts: { exp (label the x axis with exp(x)), xlab, title }. */
  function svg(d, L, opts) {
    opts = opts || {};
    var W = 760, H = 468, m = { l: 62, r: 70, t: 34, b: 78 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var type = L.type, y0 = L.ylim[0], y1 = L.ylim[1], x0 = L.xlim[0], x1 = L.xlim[1];
    var X = function (x) { return m.l + (x - x0) / (x1 - x0) * pw; };
    var Y = function (y) { return m.t + (y1 - y) / (y1 - y0) * ph; };
    var f = function (v) { return v.toFixed(1); };
    // Path of one curve inside the plot: the grid plus its own peak and the points where it leaves the plot.
    function points(c) {
      var xs = L.grid.slice();
      if (c.est > x0 && c.est < x1) xs.push(c.est);
      var edge = type === "pvalue" ? null : interval(c, type === "zvalue" ? 1e-3 : Math.pow(2, -12));
      if (edge !== null) [edge.lo, edge.hi].forEach(function (x) { if (x > x0 && x < x1) xs.push(x); });
      xs.sort(function (a, b) { return a - b; });
      var out = [];
      xs.forEach(function (x) {
        var y = value(c, x, type);
        if (type === "surprisal") { if (y <= y1 * (1 + 1e-9)) out.push([x, Math.min(y, y1)]); }
        else if (y >= y0 * (1 + 1e-9) - 1e-12) out.push([x, Math.max(y, y0)]);
      });
      return out;
    }
    var path = function (pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + f(X(p[0])) + " " + f(Y(p[1])); }).join(""); };
    var C = d.curves, o = [];
    o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="fdrTitle fdrDesc" font-family="system-ui, sans-serif" font-size="12">');
    o.push('<title id="fdrTitle">' + esc(opts.title || "Drapery plot") + "</title>");
    o.push('<desc id="fdrDesc">' + esc(L.ylab + " of the test that the true effect equals each value on the horizontal axis, for " +
      (L.showStudies ? C.studies.length + " studies, " : "") + "the common effect model and the random effects model" +
      (C.predict ? ", with the range of prediction shaded" : "") + ". The table below the plot gives the intervals it shows." +
      (C.random.adhoc === "HK-IQWiG6" ? " IQWiG6 random-effects intervals are shown as endpoints at the tabulated levels, not a p-value curve." : "")) + "</desc>");
    o.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#ffffff"/>');
    if (C.predict) {
      var pp = points(C.predict);
      if (pp.length > 1) {
        var base = type === "surprisal" ? y1 : y0;
        o.push('<path class="fdr-predict" d="' + path(pp) + "L" + f(X(pp[pp.length - 1][0])) + " " + f(Y(base)) + "L" + f(X(pp[0][0])) + " " + f(Y(base)) + 'Z" fill="#b9d9ee" stroke="none"/>');
      }
    }
    // Reference levels.
    if (type !== "surprisal") L.alphas.forEach(function (a) {
      var y = Y(type === "pvalue" ? a : qnorm(a / 2));
      o.push('<line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + f(y) + '" y2="' + f(y) + '" stroke="#333" stroke-dasharray="4 3" stroke-width="0.8"/>');
      o.push('<text x="' + (m.l + 4) + '" y="' + f(y - 3) + '" font-size="10" fill="#222">p = ' + a + "</text>");
      o.push('<text x="' + (m.l + pw - 4) + '" y="' + f(y - 3) + '" font-size="10" fill="#222" text-anchor="end">' + Number((100 * (1 - a)).toPrecision(4)) + "%-CI</text>");
    });
    if (L.showStudies) {
      // Largest standard error first, as drapery (so the most precise study is drawn last), gray by precision.
      var order = C.studies.slice().sort(function (a, b) { return b.se - a.se; }), k = order.length;
      order.forEach(function (s, i) {
        var g = Math.round(205 - 125 * (k > 1 ? i / (k - 1) : 1));
        o.push('<path class="fdr-study" data-id="' + s.id + '" d="' + path(points(s)) + '" fill="none" stroke="rgb(' + g + "," + g + "," + g + ')" stroke-width="1"/>');
      });
      C.studies.forEach(function (s) {
        if (s.est > x0 && s.est < x1) o.push('<text x="' + f(X(s.est)) + '" y="' + (m.t - 4) + '" font-size="9" fill="#333" text-anchor="middle">' + s.id + "</text>");
      });
    }
    // Random effects first, the dashed common effect line over it: with tau^2 = 0 the two coincide and both still show.
    if (C.random.adhoc === "HK-IQWiG6") {
      L.alphas.forEach(function (a) {
        var iv = interval(C.random, a), y = type === "pvalue" ? a : type === "zvalue" ? qnorm(a / 2) : -Math.log(a) / Math.LN2;
        [iv.lo, iv.hi].forEach(function (x) {
          if (x >= x0 && x <= x1 && y >= y0 && y <= y1) o.push('<circle class="fdr-interval-endpoint" cx="' + f(X(x)) + '" cy="' + f(Y(y)) + '" r="3" fill="#c62828"/>');
        });
      });
    } else o.push('<path class="fdr-random" d="' + path(points(C.random)) + '" fill="none" stroke="#c62828" stroke-width="2.6"/>');
    o.push('<path class="fdr-common" d="' + path(points(C.common)) + '" fill="none" stroke="#1f4fbf" stroke-width="2.6" stroke-dasharray="9 5"/>');
    if (L.nullValue > x0 && L.nullValue < x1) o.push('<line class="fdr-null" x1="' + f(X(L.nullValue)) + '" x2="' + f(X(L.nullValue)) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '" stroke="#000" stroke-width="1"/>');
    // Frame and axes.
    o.push('<rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#000" stroke-width="1"/>');
    ticks(x0, x1, 7).forEach(function (t) {
      o.push('<line x1="' + f(X(t)) + '" x2="' + f(X(t)) + '" y1="' + (m.t + ph) + '" y2="' + (m.t + ph + 5) + '" stroke="#000"/>');
      o.push('<text x="' + f(X(t)) + '" y="' + (m.t + ph + 18) + '" text-anchor="middle" fill="#000">' + num(opts.exp ? Math.exp(t) : t) + "</text>");
    });
    ticks(y0, y1, 6).forEach(function (t) {
      o.push('<line x1="' + (m.l - 5) + '" x2="' + m.l + '" y1="' + f(Y(t)) + '" y2="' + f(Y(t)) + '" stroke="#000"/>');
      o.push('<text x="' + (m.l - 8) + '" y="' + f(Y(t) + 4) + '" text-anchor="end" fill="#000">' + num(t) + "</text>");
    });
    if (type !== "surprisal") {
      var right = type === "pvalue" ? [0, 0.2, 0.4, 0.6, 0.8, 1].map(function (c) { return [1 - c, c]; })
        : [0.999, 0.99, 0.95, 0.8, 0.6, 0.4, 0.2, 0].map(function (c) { return [qnorm((1 - c) / 2), c]; });
      right.forEach(function (t) {
        if (!finite(t[0])) t[0] = 0;
        o.push('<line x1="' + (m.l + pw) + '" x2="' + (m.l + pw + 5) + '" y1="' + f(Y(t[0])) + '" y2="' + f(Y(t[0])) + '" stroke="#000"/>');
        o.push('<text x="' + (m.l + pw + 8) + '" y="' + f(Y(t[0]) + 4) + '" fill="#000">' + t[1] + "</text>");
      });
      o.push('<text transform="translate(' + (W - 12) + "," + (m.t + ph / 2) + ') rotate(90)" text-anchor="middle" fill="#000">Confidence level</text>');
    }
    o.push('<text transform="translate(16,' + (m.t + ph / 2) + ') rotate(-90)" text-anchor="middle" fill="#000">' + esc(L.ylab) + "</text>");
    o.push('<text x="' + (m.l + pw / 2) + '" y="' + (m.t + ph + 38) + '" text-anchor="middle" fill="#000">' + esc(opts.xlab || (opts.exp ? "Effect (axis labels exponentiated)" : "Effect")) + "</text>");
    // Legend, under the plot.
    var ly = H - 14, lx = m.l;
    o.push('<line x1="' + lx + '" x2="' + (lx + 30) + '" y1="' + ly + '" y2="' + ly + '" stroke="#1f4fbf" stroke-width="2.6" stroke-dasharray="9 5"/><text x="' + (lx + 36) + '" y="' + (ly + 4) + '" fill="#000">Common effect model</text>');
    o.push((C.random.adhoc === "HK-IQWiG6"
      ? '<circle cx="' + (lx + 205) + '" cy="' + ly + '" r="3" fill="#c62828"/>'
      : '<line x1="' + (lx + 190) + '" x2="' + (lx + 220) + '" y1="' + ly + '" y2="' + ly + '" stroke="#c62828" stroke-width="2.6"/>') +
      '<text x="' + (lx + 226) + '" y="' + (ly + 4) + '" fill="#000">Random effects model</text>');
    if (C.predict) o.push('<rect x="' + (lx + 382) + '" y="' + (ly - 5) + '" width="30" height="10" fill="#b9d9ee"/><text x="' + (lx + 418) + '" y="' + (ly + 4) + '" fill="#000">Range of prediction</text>');
    if (L.showStudies) o.push('<line x1="' + (lx + 556) + '" x2="' + (lx + 586) + '" y1="' + ly + '" y2="' + ly + '" stroke="#777" stroke-width="1"/><text x="' + (lx + 592) + '" y="' + (ly + 4) + '" fill="#000">Studies</text>');
    o.push("</svg>");
    return o.join("");
  }

  // ---- exports ----
  function rCode(studies, opts) {
    opts = opts || {};
    var type = opts.type || "zvalue";
    var base = pool().rCode(studies, opts).split("\n").filter(function (l) { return l && !/^(print|forest)\(m\)/.test(l); });
    var args = ['type = "' + type + '"'];
    if (opts.studies === false) args.push("study.results = FALSE");
    var result = pool().analyze(studies, opts), prediction = result.predict;
    if (!prediction || !finite(prediction.lo) || !finite(prediction.hi) || prediction.hi === prediction.lo) args.push("prediction = FALSE");
    if (prediction && prediction.lo !== null && prediction.hi === prediction.lo) base.push("# The page shows a zero-width prediction interval; R drapery cannot plot that degenerate range.");
    if (result.random.se === 0) {
      args.push("random = FALSE");
      base.push("# The random-effects standard error is zero; omit its undefined curve from R drapery. The fitted result in m is unchanged.");
    }
    if (finite(opts.nullValue) && opts.nullValue !== 0) base.splice(base.length, 0, "m$null.effect <- " + String(opts.nullValue) + "   # the vertical line");
    base.push("drapery(m, " + args.join(", ") + ', labels = "id")');
    if (opts.dist === "reported") base.push("# drapery() draws every curve from the normal distribution. The page was set to draw the curves of t intervals",
      "# (Hartung-Knapp, prediction) from the t distribution, so those two curves differ from this plot; the table's",
      "# intervals are recomputed at each confidence level (including the ad hoc HK choice).",
      "# IQWiG6 intervals need not be nested: the page shows endpoints at the tabulated levels, with no p-value curve.");
    return base.join("\n") + "\n";
  }
  function csv(d, L) {
    var cell = function (x) { var t = x == null ? "" : String(x); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === "-" && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var H = ["section", "curve", "id", "x", "p_value", "z_value", "surprisal_bits", "estimate", "scale_se", "df", "level", "lower", "upper", "p_at_null"];
    var rows = [H], row = function (o) { rows.push(H.map(function (c) { return o[c]; })); };
    var r = d.result;
    [["method.tau", r.method], ["interval", r.ci], ["prediction", r.pi], ["curves", d.dist === "reported" ? "reported intervals; level-specific ad hoc HK; IQWiG6 endpoints only" : "normal (as meta drapery)"],
      ["type", L.type], ["null value", L.nullValue]].forEach(function (s) { row({ section: "settings", curve: s[0], x: s[1] }); });
    L.table.forEach(function (t) {
      row({ section: "curve", curve: t.label, estimate: t.est, scale_se: t.se, df: t.df, p_at_null: t.p_null });
      t.intervals.forEach(function (iv) { row({ section: "interval", curve: t.label, level: iv.level, lower: iv.lo, upper: iv.hi }); });
    });
    var all = (L.showStudies ? d.curves.studies : []).concat([d.curves.common, d.curves.random], d.curves.predict ? [d.curves.predict] : []);
    all.forEach(function (c) {
      if (c.key === "study") row({ section: "curve", curve: c.label, id: c.id, estimate: c.est, scale_se: c.se, df: c.df, p_at_null: pval(c, L.nullValue) });
    });
    var step = Math.max(1, Math.floor(L.grid.length / 100));
    all.forEach(function (c) {
      if (c.adhoc === "HK-IQWiG6") return; // Its endpoints are in the interval rows, not p-value points.
      for (var i = 0; i < L.grid.length; i += step) {
        var x = L.grid[i], p = pval(c, x);
        row({ section: "points", curve: c.label, id: c.id, x: x, p_value: p, z_value: value(c, x, "zvalue"), surprisal_bits: -Math.log(p) / Math.LN2 });
      }
    });
    return rows.map(function (rw) { return rw.map(cell).join(","); }).join("\r\n") + "\r\n";
  }

  var api = { TYPES: TYPES, build: build, layout: layout, pval: pval, value: value, interval: interval, crit: crit, svg: svg, rCode: rCode, csv: csv, qnorm: qnorm };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmDrapery = api;

  // ---- panel ----
  if (typeof document === "undefined") return;
  function mount() {
    var el = function (id) { return document.getElementById(id); };
    var panel = el("fdr-panel");
    if (!panel) return;
    panel.addEventListener("toggle", function () {
      if (!panel.open || panel.dataset.ready) return;
      panel.dataset.ready = "1";
      var template = el("fdr-controls");
      panel.appendChild(template.content.cloneNode(true));
      template.remove();
      var message = el("fdr-message"), plot = el("fdr-plot"), table = el("fdr-table"), key = el("fdr-key"), rPre = el("fdr-r");
      var state = null, usedSig = null;
      var sig = function () { return JSON.stringify(["f-data", "f-scale", "f-null"].map(function (id) { return el(id) ? el(id).value : null; })); };
      function invalidate(why) {
        state = null; usedSig = null;
        ["fdr-csv", "fdr-svg"].forEach(function (id) { el(id).disabled = true; });
        plot.replaceChildren(); plot.hidden = true;
        table.tBodies[0].replaceChildren(); table.tHead.replaceChildren(); table.hidden = true;
        key.textContent = ""; key.hidden = true; rPre.textContent = ""; rPre.hidden = el("fdr-r-label").hidden = true;
        message.textContent = why;
      }
      var changed = "Inputs changed. Draw again to update the plot.";
      ["fdr-method", "fdr-ci", "fdr-pi", "fdr-type", "fdr-dist", "fdr-studies"].forEach(function (id) { el(id).addEventListener("change", function () { invalidate(changed); }); });
      new MutationObserver(function () { if (usedSig !== null && sig() !== usedSig) invalidate(changed); })
        .observe(el("svg-host"), { childList: true, subtree: true });
      var f4 = function (x) { return finite(x) ? x.toFixed(4) : "n/a"; };
      var fp = function (p) { return !finite(p) ? "n/a" : p < 1e-4 ? "< 0.0001" : p.toFixed(4); };
      el("fdr-run").addEventListener("click", function () {
        invalidate("Running.");
        var s = sig();
        try {
          var studies = (window._almLastStudies ? window._almLastStudies() : []).map(function (x) { return { label: x.label, est: x.est, se: x.se, v: x.v }; });
          if (studies.length < 2) throw new RangeError("a drapery plot needs at least 2 valid study rows above.");
          var nul = el("f-null") ? Number(el("f-null").value) : 0;
          var opts = { method: el("fdr-method").value, ci: el("fdr-ci").value, pi: el("fdr-pi").value, dist: el("fdr-dist").value,
            type: el("fdr-type").value, studies: el("fdr-studies").checked, nullValue: finite(nul) ? nul : 0 };
          var d = build(studies, opts), L = layout(d, opts);
          var ex = el("f-scale") && el("f-scale").value === "exp";
          var text = svg(d, L, { exp: ex });
          plot.innerHTML = text; // labels are escaped in svg(); numbers only otherwise
          plot.hidden = false;
          var hr = document.createElement("tr");
          ["Curve", "Estimate", "p at the null value"].concat(L.alphas.slice().reverse().map(function (a) { return Number((100 * (1 - a)).toPrecision(4)) + "% interval"; }))
            .forEach(function (h, i) { var th = document.createElement("th"); th.scope = "col"; th.textContent = h; hr.appendChild(th); });
          table.tHead.appendChild(hr);
          L.table.forEach(function (t) {
            var tr = document.createElement("tr"), th = document.createElement("th");
            th.scope = "row"; th.textContent = t.label + (t.df === null ? "" : " (t, df = " + t.df + ")"); tr.appendChild(th);
            [t.key === "predict" ? "" : f4(t.est), t.key === "predict" ? "" : fp(t.p_null)].concat(t.intervals.slice().reverse().map(function (iv) { return "[" + f4(iv.lo) + "; " + f4(iv.hi) + "]"; }))
              .forEach(function (c) { var td = document.createElement("td"); td.textContent = c; tr.appendChild(td); });
            table.tBodies[0].appendChild(tr);
          });
          table.hidden = false;
          if (opts.studies) {
            key.textContent = "Study numbers above the plot: " + d.curves.studies.map(function (c) { return c.id + " = " + c.label; }).join("; ") + ".";
            key.hidden = false;
          }
          rPre.textContent = rCode(studies, opts); rPre.hidden = el("fdr-r-label").hidden = false;
          state = { d: d, L: L, svg: text }; usedSig = s;
          el("fdr-csv").disabled = el("fdr-svg").disabled = false;
          var iv = L.table[1].intervals[L.alphas.indexOf(0.05)];
          message.textContent = "Drawn for " + d.result.k + " studies. Random effects model " + f4(d.curves.random.est) + ", 95% interval [" + f4(iv.lo) + "; " + f4(iv.hi) + "]" +
            (d.curves.predict ? "" : "; no prediction range") + "." +
            (d.curves.random.adhoc === "HK-IQWiG6" ? " IQWiG6 intervals need not be nested: red points show endpoints at the tabulated levels; no single p-value is defined." : "");
        } catch (error) {
          invalidate("Drapery plot refused: " + error.message);
        }
      });
      function download(text, type, name) {
        var url = URL.createObjectURL(new Blob([text], { type: type })), link = document.createElement("a");
        link.href = url; link.download = name;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }
      el("fdr-csv").addEventListener("click", function () { if (state) download(csv(state.d, state.L), "text/csv;charset=utf-8", "forest-drapery.csv"); });
      el("fdr-svg").addEventListener("click", function () { if (state) download(state.svg, "image/svg+xml", "forest-drapery.svg"); });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
