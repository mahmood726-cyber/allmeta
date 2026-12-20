/* forest-plot/rainforest.js
 * Rainforest plots and thick forest plots (Schild and Voracek 2015; Kossmeier, Tran and Voracek 2020), the page's
 * version of metaviz::viz_rainforest() and metaviz::viz_thickforest() (both are metaviz::viz_forest() with variant
 * "rain" or "thick").
 *
 *   rainforest: each study is a raindrop, the log-likelihood of the true effect inside the study's confidence
 *     interval,  height(s) = H * (1 - ((s - estimate) / (z * SE))^2),  H = 0.45 * weight / largest weight
 *     (at least 0.05), drawn above and below the study's row and shaded darker where it is higher;
 *   thick forest: each study is a bar over its confidence interval whose half-height is weight / (4 * largest weight).
 *
 * Five displays, as metaviz: "standard" (studies and summary), "study_only", "summary_only" (one row per subgroup),
 * "cumulative" (the summary after each study is added, in the order given) and "sensitivity" (the summary with each
 * study left out). Subgroups get their own summary; weights are relative to all studies shown.
 *
 * prepare() returns every number the plot shows. The rows, intervals, weights, ticks, bars, diamonds, axis limits,
 * axis breaks and the interval column are the same numbers metaviz puts in its plot. Different on purpose:
 *   - raindrop: metaviz evaluates the likelihood on a grid and keeps the grid points inside the interval, so its drop
 *     stops up to one grid step (about 1% of the half-width) short of the confidence limits and its tips are blunt;
 *     the page draws the curve itself, from limit to limit. dropR() reproduces metaviz's polygons and shading.
 *   - axis: metaviz takes the axis from the study intervals only, so the dashed no-effect line is off the plot when
 *     every interval is far from 0; the page can extend the axis to the line (opt-in, said in a note).
 *   - random-effects summaries come from shared/ma-core.js, converged; metaviz calls metafor::rma.uni() with its
 *     default stopping rule.
 *
 * Reads the studies of the page's own data box; changes nothing on the page. Works under Node for tests.
 */
(function (global) {
  "use strict";
  var api = {};
  function refuse(m) { var e = new Error(m); e.refusal = true; throw e; }
  function finite(x) { return typeof x === "number" && isFinite(x); }
  function T() { return global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null); }
  function MA() { return global.AlmMaCore || (typeof require === "function" ? require("../shared/ma-core.js") : null); }
  // upper-tail normal quantile: ma-core's approximation polished on the exact tail
  function qUpper(p) {
    if (!(p > 0 && p < 1)) return NaN;
    if (p > 0.5) return -qUpper(1 - p);
    var z = -MA()._qnorm(p), i;
    for (i = 0; i < 4; i++) { var d = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); if (!(d > 0)) break; var step = (T().pnormUpper(z) - p) / d; z += step / (1 + z * step / 2); if (Math.abs(step) < 1e-16 * Math.max(1, Math.abs(z))) break; }
    return z;
  }
  api._qUpper = qUpper;

  // RColorBrewer sequential palettes, 9 classes (printed by R; see validate/rainforest-reference.json)
  api.PALETTES = {
    Blues: ["#F7FBFF", "#DEEBF7", "#C6DBEF", "#9ECAE1", "#6BAED6", "#4292C6", "#2171B5", "#08519C", "#08306B"],
    Greys: ["#FFFFFF", "#F0F0F0", "#D9D9D9", "#BDBDBD", "#969696", "#737373", "#525252", "#252525", "#000000"],
    Oranges: ["#FFF5EB", "#FEE6CE", "#FDD0A2", "#FDAE6B", "#FD8D3C", "#F16913", "#D94801", "#A63603", "#7F2704"],
    Greens: ["#F7FCF5", "#E5F5E0", "#C7E9C0", "#A1D99B", "#74C476", "#41AB5D", "#238B45", "#006D2C", "#00441B"],
    Reds: ["#FFF5F0", "#FEE0D2", "#FCBBA1", "#FC9272", "#FB6A4A", "#EF3B2C", "#CB181D", "#A50F15", "#67000D"],
    Purples: ["#FCFBFD", "#EFEDF5", "#DADAEB", "#BCBDDC", "#9E9AC8", "#807DBA", "#6A51A3", "#54278F", "#3F007D"]
  };
  api.METHODS = ["FE", "DL", "REML", "PM", "ML", "HE", "HS", "SJ", "EB"];
  api.TYPES = ["standard", "study_only", "summary_only", "cumulative", "sensitivity"];

  // ---- colour: the gradient ggplot2 draws (scales::pal_seq_gradient, interpolation in CIE Lab as farver does it) ----
  var WHITE = [95.047, 100.0, 108.883];
  function hex2lab(hex) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16) / 255; return (v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92) * 100; });
    var X = c[0] * 0.4124564 + c[1] * 0.3575761 + c[2] * 0.1804375, Y = c[0] * 0.2126729 + c[1] * 0.7151522 + c[2] * 0.0721750, Z = c[0] * 0.0193339 + c[1] * 0.1191920 + c[2] * 0.9503041;
    var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16.0 / 116.0; }, x = f(X / WHITE[0]), y = f(Y / WHITE[1]), z = f(Z / WHITE[2]);
    return [116.0 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function roundHalfEven(v) { var r = Math.round(v); return (Math.abs(v % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r; }
  function lab2hex(lab) {
    var y = (lab[0] + 16.0) / 116.0, x = lab[1] / 500.0 + y, z = y - lab[2] / 200.0;
    var g = function (t, w) { var t3 = t * t * t; return (t3 > 0.008856 ? t3 : (t - 16.0 / 116.0) / 7.787) * w; };
    var X = g(x, WHITE[0]) / 100, Y = g(y, WHITE[1]) / 100, Z = g(z, WHITE[2]) / 100;
    var lin = [X * 3.2404542 + Y * -1.5371385 + Z * -0.4985314, X * -0.9692660 + Y * 1.8760108 + Z * 0.0415560, X * 0.0556434 + Y * -0.2040259 + Z * 1.0572252];
    return "#" + lin.map(function (v) { v = (v > 0.0031308 ? 1.055 * Math.pow(v, 1 / 2.4) - 0.055 : 12.92 * v) * 255; var n = roundHalfEven(v); n = n < 0 ? 0 : n > 255 ? 255 : n; return (n < 16 ? "0" : "") + n.toString(16).toUpperCase(); }).join("");
  }
  // colour at t in [0, 1] between two colours
  api.gradient = function (low, high, t) { var a = hex2lab(low), b = hex2lab(high); return lab2hex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); };

  // ---- R helpers that decide what is drawn ----
  // seq(from, to, length.out = n)
  function seqLen(from, to, n) { var out = new Array(n), by = n > 2 ? (to - from) / (n - 1) : 0, i; if (n > 0) out[0] = from; for (i = 1; i < n - 1; i++) out[i] = from + i * by; if (n > 1) out[n - 1] = to; return out; }
  // round(x, digits): the nearer of the two decimal neighbours, ties to even
  function rround(x, d) {
    if (!finite(x)) return x;
    var p = Math.pow(10, d), lo = Math.floor(x * p) / p, hi = Math.ceil(x * p) / p, dl = x - lo, dh = hi - x;
    if (dl < dh) return lo; if (dh < dl) return hi;
    return Math.round(lo * p) % 2 === 0 ? lo : hi;
  }
  api._rround = rround;
  // format(x, nsmall): R's common formatting of a numeric vector (7 significant digits; fixed unless scientific is narrower)
  function rFormat(x, nsmall, trim) {
    var n = x.length, i, neg = 0, mxsl = 1, rgt = 0, left = 1, sig = [], ex = [], anyFinite = false;
    for (i = 0; i < n; i++) {
      var v = x[i]; if (!finite(v)) { sig.push(0); ex.push(0); continue; }
      anyFinite = true; if (v < 0) neg = 1;
      if (v === 0) { sig.push(1); ex.push(0); continue; }
      var s = Math.abs(v).toExponential(6), mant = s.split("e")[0].replace(".", "").replace(/0+$/, ""), e = Number(s.split("e")[1]);
      sig.push(Math.max(1, mant.length)); ex.push(e);
      mxsl = Math.max(mxsl, sig[i]); rgt = Math.max(rgt, sig[i] - e - 1); left = Math.max(left, e >= 0 ? e + 1 : 1);
    }
    if (rgt < 0) rgt = 0;
    var bigExp = ex.some(function (e2) { return Math.abs(e2) >= 100; });
    var wF = neg + left + (rgt > 0 ? rgt + 1 : 0), wE = neg + (mxsl > 1 ? mxsl + 1 : 1) + (bigExp ? 5 : 4), out = [];
    var fixed = !anyFinite || wF <= wE;
    if (fixed && nsmall > rgt) rgt = nsmall;
    for (i = 0; i < n; i++) {
      if (!finite(x[i])) { out.push(String(x[i])); continue; }
      var t;
      if (fixed) { t = x[i].toFixed(rgt); if (Number(t) === 0) t = t.replace("-", ""); }
      else { var p2 = x[i].toExponential(mxsl - 1).split("e"), en = Number(p2[1]); t = p2[0] + "e" + (en < 0 ? "-" : "+") + (Math.abs(en) < 10 ? "0" : "") + Math.abs(en); }
      out.push(t);
    }
    if (!trim) { var w = out.reduce(function (m, t2) { return Math.max(m, t2.length); }, 0); out = out.map(function (t2) { return new Array(w - t2.length + 1).join(" ") + t2; }); }
    return out;
  }
  api._rFormat = rFormat;
  // labeling::extended(dmin, dmax, m): the axis breaks ggplot2 chooses
  function extended(dmin, dmax, m) {
    var Q = [1, 5, 2, 2.5, 4, 3], w = [0.25, 0.2, 0.5, 0.05], eps = 2.220446049250313e-16 * 100, nq = Q.length;
    if (dmin > dmax) { var tmp = dmin; dmin = dmax; dmax = tmp; }
    if (dmax - dmin < eps) return seqLen(dmin, dmax, m);
    var mod = function (a, b) { var r = a % b; return r < 0 ? r + b : r; };
    var best = { score: -2 }, j = 1, qi, k, z, stop = false;
    while (!stop) {
      for (qi = 0; qi < nq; qi++) {
        var q = Q[qi], sm = 1 - qi / (nq - 1) - j + 1;
        if (w[0] * sm + w[1] + w[2] + w[3] < best.score) { stop = true; break; }
        for (k = 2; ; k++) {
          var dm = k >= m ? 2 - (k - 1) / (m - 1) : 1;
          if (w[0] * sm + w[1] + w[2] * dm + w[3] < best.score) break;
          var delta = (dmax - dmin) / (k + 1) / j / q;
          for (z = Math.ceil(Math.log10(delta)); ; z++) {
            var step = j * q * Math.pow(10, z), span = step * (k - 1), range = dmax - dmin, half = (span - range) / 2;
            var cm = span > range ? 1 - 0.5 * (half * half + half * half) / ((0.1 * range) * (0.1 * range)) : 1;
            if (w[0] * sm + w[1] * cm + w[2] * dm + w[3] < best.score) break;
            var minStart = Math.floor(dmax / step) * j - (k - 1) * j, maxStart = Math.ceil(dmin / step) * j, start;
            if (minStart > maxStart) continue;
            for (start = minStart; start <= maxStart; start++) {
              var lmin = start * (step / j), lmax = lmin + step * (k - 1), lm = mod(lmin, step);
              var v = ((lm < eps || step - lm < eps) && lmin <= 0 && lmax >= 0) ? 1 : 0;
              var s = 1 - qi / (nq - 1) - j + v;
              var c = 1 - 0.5 * ((dmax - lmax) * (dmax - lmax) + (dmin - lmin) * (dmin - lmin)) / ((0.1 * range) * (0.1 * range));
              var r = (k - 1) / (lmax - lmin), rt = (m - 1) / (Math.max(lmax, dmax) - Math.min(dmin, lmin)), g = 2 - Math.max(r / rt, rt / r);
              var score = w[0] * s + w[1] * c + w[2] * g + w[3];
              if (score > best.score) best = { lmin: lmin, lmax: lmax, lstep: step, score: score };
            }
          }
        }
      }
      j++;
    }
    var out = [], nn = Math.floor((best.lmax - best.lmin) / best.lstep + 1e-10), i;
    for (i = 0; i <= nn; i++) out.push(best.lmin + i * best.lstep);
    return out;
  }
  api._extended = extended;

  // ---- the raindrop as metaviz builds it: grid, selection, 40 shading segments ----
  // Returns { support, height } (the grid points inside the interval), rows (the polygon points metaviz draws, with
  // their segment), segMin (the value each segment is shaded by) and lo / hi / h (extent and peak of the polygon).
  api.dropR = function (x, se, relw, maxw, maxRange, level, detail) {
    var z = qUpper((1 - level) / 2), f = Math.ceil(z), from = x - f * se, to = x + f * se, width = Math.abs(from - to);
    var lengthOut = Math.max(Math.floor(1000 * width / maxRange), 200), n = Math.ceil(Math.max(lengthOut * detail, 50) - 1e-7), i;
    var sup = seqLen(from, to, n), thr = z * z / 2, l = new Array(n), mx = -Infinity;
    for (i = 0; i < n; i++) { var u = (x - sup[i]) / se; l[i] = -0.5 * u * u + thr; if (l[i] > mx) mx = l[i]; }
    var mx2 = -Infinity;
    for (i = 0; i < n; i++) { l[i] = l[i] / mx * relw / maxw * 0.45; if (l[i] > mx2) mx2 = l[i]; }
    if (mx2 < 0.05) for (i = 0; i < n; i++) l[i] = l[i] / mx2 * 0.05;
    var s = [], h = [];
    for (i = 0; i < n; i++) if (l[i] >= 0) { s.push(sup[i]); h.push(l[i]); }
    var m = s.length, B = Math.max(40 * detail, Math.min(20, 2 * m / 4)), nb = Math.trunc(B + 1), dx = s[m - 1] - s[0];
    var breaks = seqLen(s[0], s[m - 1], nb); breaks[0] = s[0] - dx / 1000; breaks[nb - 1] = s[m - 1] + dx / 1000;
    var seg = new Array(m), b = 0;
    for (i = 0; i < m; i++) { while (b < nb - 2 && s[i] > breaks[b + 1]) b++; seg[i] = b; }
    // segments present, in order; each holds its grid points
    var groups = [], cur = -1;
    for (i = 0; i < m; i++) { if (seg[i] !== cur) { groups.push([]); cur = seg[i]; } groups[groups.length - 1].push(i); }
    var rows = [], segMin = [], jg;
    for (jg = 0; jg < groups.length; jg++) {
      var idx = groups[jg], pts = [], a;
      for (a = 0; a < idx.length; a++) pts.push([s[idx[a]], h[idx[a]]]);
      for (a = idx.length - 1; a >= 0; a--) pts.push([s[idx[a]], -h[idx[a]]]);
      if (jg > 0) { var prev = groups[jg - 1], last = prev[prev.length - 1]; pts[0] = [s[last], h[last]]; pts[pts.length - 1] = [s[last], -h[last]]; }
      var mn = Infinity;
      for (a = 0; a < pts.length; a++) { rows.push({ seg: jg + 1, support: pts[a][0], height: pts[a][1] }); if (Math.abs(pts[a][1]) < mn) mn = Math.abs(pts[a][1]); }
      segMin.push(mn);
    }
    // h: the peak of the selected grid points; hDrawn: the highest polygon point left after the segments were joined
    return { support: s, height: h, rows: rows, segMin: segMin, nseg: groups.length, lo: s[0], hi: s[m - 1], h: Math.max.apply(null, h), hDrawn: rows.reduce(function (mm, r2) { return Math.max(mm, r2.height); }, -Infinity), gridPoints: n };
  };

  function pooled(es, se, method) {
    var r = MA().pool(es, se.map(function (s) { return s * s; }), { method: method });
    if (!finite(r.mu) || !finite(r.se)) refuse("The summary could not be calculated for these studies.");
    return { es: r.mu, se: r.se, tau2: method === "FE" ? 0 : r.tau2 };
  }

  /* studies: [{ label, est, se }]. opts: { variant "rain" | "thick", type, method, level, group: [label per study] or
     null, detail (rain), palette, trans (exp of the axis labels and the interval column), includeNull } */
  api.prepare = function (studies, opts) {
    opts = opts || {};
    var variant = opts.variant || "rain", type = opts.type || "standard", method = opts.method || "FE", level = opts.level === undefined ? 0.95 : Number(opts.level);
    var detail = opts.detail === undefined ? 1 : Number(opts.detail), palette = opts.palette || "Blues", n = studies.length, i, g;
    if (variant !== "rain" && variant !== "thick") refuse("Unknown kind of plot.");
    if (api.TYPES.indexOf(type) < 0) refuse("Unknown display.");
    if (api.METHODS.indexOf(method) < 0) refuse("Unknown pooling method.");
    if (!api.PALETTES[palette]) refuse("Unknown colour.");
    if (!(level > 0 && level < 1)) refuse("The confidence level must be above 0 and below 1.");
    if (!(detail >= 0.1 && detail <= 10)) refuse("The level of detail must be between 0.1 and 10.");
    if (n < 1) refuse("At least one study is needed.");
    var es = [], se = [];
    for (i = 0; i < n; i++) { var st = studies[i]; if (!finite(st.est) || !(finite(st.se) && st.se > 0)) refuse("Study " + (i + 1) + " needs a finite estimate and a standard error above 0."); es.push(st.est); se.push(st.se); }
    var labels = studies.map(function (s, j) { return s.label === undefined || s.label === null || s.label === "" ? String(j + 1) : String(s.label); });
    var group = opts.group && opts.group.length ? opts.group.map(String) : null;
    if (group && group.length !== n) refuse("The number of subgroup labels (" + group.length + ") differs from the number of studies (" + n + ").");
    var levels = group ? group.filter(function (v, j) { return group.indexOf(v) === j; }).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }) : ["1"];
    var gi = group ? group.map(function (v) { return levels.indexOf(v); }) : es.map(function () { return 0; }), k = levels.length;
    var members = levels.map(function (_, j) { var m = []; for (var q = 0; q < n; q++) if (gi[q] === j) m.push(q); return m; });
    if (type === "sensitivity") { if (n <= 1) refuse("Leaving one study out needs at least two studies."); members.forEach(function (m, j) { if (m.length < 2) refuse("Leaving one study out needs at least two studies in every subgroup" + (group ? " (subgroup " + levels[j] + " has one)" : "") + "."); }); }
    var z = qUpper((1 - level) / 2);
    var pick = function (arr, idx) { return idx.map(function (q) { return arr[q]; }); };
    // summaries per subgroup
    var sums = type === "study_only" ? null : members.map(function (m) { return pooled(pick(es, m), pick(se, m), method); });
    var tau2 = (type === "standard" || type === "study_only") ? members.map(function (m) { return method === "FE" ? 0 : pooled(pick(es, m), pick(se, m), method).tau2; }) : null;
    // rows that are drawn
    var rx = es.slice(), rse = se.slice();
    if (type === "cumulative" || type === "sensitivity") members.forEach(function (m) { m.forEach(function (q, pos) {
      var idx = type === "cumulative" ? m.slice(0, pos + 1) : m.filter(function (_, p2) { return p2 !== pos; }), r = pooled(pick(es, idx), pick(se, idx), method); rx[q] = r.es; rse[q] = r.se; }); });
    // rows of the plot: studies of a subgroup, two empty rows, its summary; counted from the top
    var nId = type === "summary_only" ? k : n, start = [], acc = 1;
    var counts = type === "summary_only" ? levels.map(function () { return 1; }) : members.map(function (m) { return m.length; });
    for (g = 0; g < k; g++) { start.push(acc); acc += counts[g] + 3; }
    var top = nId + 3 * k - 2, summaryId = start.map(function (s, j) { return top - (s + counts[j] - 1 + 2); }), studyId = new Array(n);
    members.forEach(function (m, j) { m.forEach(function (q, pos) { studyId[q] = top - (start[j] + pos); }); });
    var summaryLabel = k === 1 ? ["Summary"] : levels.map(function (l) { return "Subgroup: " + l; });
    var rows = [];
    if (type === "summary_only") for (g = 0; g < k; g++) rows.push({ label: summaryLabel[g], x: sums[g].es, se: sums[g].se, id: summaryId[g], group: g });
    else for (i = 0; i < n; i++) rows.push({ label: labels[i], x: rx[i], se: rse[i], id: studyId[i], group: gi[i] });
    rows.forEach(function (r) { r.lo = r.x - z * r.se; r.hi = r.x + z * r.se; });
    var wts = rows.map(function (r) { return 1 / (r.se * r.se + (tau2 ? tau2[r.group] : 0)); }), sw = wts.reduce(function (a, b) { return a + b; }, 0);
    rows.forEach(function (r, j) { r.relWeight = wts[j] / sw; });
    var maxw = Math.max.apply(null, rows.map(function (r) { return r.relWeight; })), withSummary = type === "standard" || type === "sensitivity" || type === "cumulative";
    var ids = rows.map(function (r) { return r.id; }), minId = Math.min.apply(null, ids), maxId = Math.max.apply(null, ids);
    var out = { variant: variant, type: type, method: method, level: level, detail: detail, palette: palette, trans: !!opts.trans, z: z, k: k, n: n, levels: levels, grouped: !!group,
      rows: rows, tick: maxw / (6 * maxw), yLimit: [minId - (withSummary ? 3 : 1), maxId + 1.5], notes: [] };
    out.tick = Math.max.apply(null, rows.map(function (r) { return r.relWeight / (6 * maxw); }));
    if (withSummary) out.summaries = sums.map(function (s, j) { return { label: summaryLabel[j], es: s.es, se: s.se, lo: s.es - z * s.se, hi: s.es + z * s.se, id: summaryId[j], group: j,
      diamond: [[s.es - z * s.se, summaryId[j]], [s.es, summaryId[j] + 0.3], [s.es + z * s.se, summaryId[j]], [s.es, summaryId[j] - 0.3]] }; });
    if (tau2) out.tau2 = tau2;
    // y axis: one label per row, from the top
    var lab = rows.map(function (r) { return { y: r.id, label: r.label }; }).concat(withSummary ? out.summaries.map(function (s) { return { y: s.id, label: s.label }; }) : []);
    out.yBreaks = lab.sort(function (a, b) { return b.y - a.y; });
    // x axis
    var los = rows.map(function (r) { return r.lo; }), his = rows.map(function (r) { return r.hi; }), mn = Math.min.apply(null, los.concat(his)), mxv = Math.max.apply(null, los.concat(his)), d = mxv - mn;
    out.xLimitR = [mn - d * 0.05, mxv + d * 0.05];
    out.nullInside = out.xLimitR[0] <= 0 && 0 <= out.xLimitR[1];
    out.xLimit = out.xLimitR.slice();
    if (!out.nullInside) {
      if (opts.includeNull) { var lo2 = Math.min(mn, 0), hi2 = Math.max(mxv, 0), d2 = hi2 - lo2; out.xLimit = [lo2 - d2 * 0.05, hi2 + d2 * 0.05]; out.notes.push("The axis has been extended to the dashed no-effect line; metaviz would draw it from " + sig(out.xLimitR[0]) + " to " + sig(out.xLimitR[1]) + ", without the line."); }
      else out.notes.push("The dashed no-effect line (" + (opts.trans ? "1" : "0") + ") lies outside the axis, as in metaviz, which takes the axis from the intervals of the rows only. Tick the box to extend the axis to the line.");
    }
    var br = extended(out.xLimit[0], out.xLimit[1], 5).filter(function (b) { return b >= out.xLimit[0] && b <= out.xLimit[1]; });
    out.xBreaks = br; out.xLabels = opts.trans ? br.map(function (b) { var v = rround(Math.exp(b), 3); return v === Infinity ? "Inf" : String(v); }) : rFormat(br, 0, true);
    // the interval column (annotate_CI = TRUE)
    var all = rows.map(function (r) { return [r.x, r.lo, r.hi]; }).concat(withSummary ? out.summaries.map(function (s) { return [s.es, s.lo, s.hi]; }) : []);
    var tf = function (v) { return rround(opts.trans ? Math.exp(v) : v, 2); };
    var fx = rFormat(all.map(function (a) { return tf(a[0]); }), 2), fl = rFormat(all.map(function (a) { return tf(a[1]); }), 2), fu = rFormat(all.map(function (a) { return tf(a[2]); }), 2);
    out.ciText = all.map(function (_, j) { return fx[j] + " [" + fl[j] + ", " + fu[j] + "]"; });
    out.ciY = rows.map(function (r) { return r.id; }).concat(withSummary ? out.summaries.map(function (s) { return s.id; }) : []);
    var pal = api.PALETTES[palette];
    out.summaryFill = pal[8];
    if (variant === "thick") { rows.forEach(function (r) { r.yMin = r.id - r.relWeight / (4 * maxw); r.yMax = r.id + r.relWeight / (4 * maxw); }); out.barFill = pal[8]; out.tickColour = "firebrick"; }
    else {
      var maxRange = Math.max.apply(null, rows.map(function (r) { return Math.abs((r.x + z * r.se) - (r.x - z * r.se)); }));
      out.maxRange = maxRange; out.maxWeight = maxw;
      var strips = Math.max(2, Math.round(40 * detail)), allMin = [];
      rows.forEach(function (r) {
        var H = r.relWeight / maxw * 0.45; if (H < 0.05) H = 0.05;
        var hw = z * r.se, f = function (s) { var u = (s - r.x) / hw; return Math.max(0, H * (1 - u * u)); }, edges = seqLen(r.lo, r.hi, strips + 1), sm = [];
        for (var q = 0; q < strips; q++) { var v = Math.min(f(edges[q]), f(edges[q + 1])); if (q === 0 || q === strips - 1) v = 0; sm.push(v); allMin.push(v); }
        r.drop = { h: H, lo: r.lo, hi: r.hi, edges: edges, stripMin: sm, height: f };
      });
      var gmax = Math.max.apply(null, allMin), gmin = Math.min.apply(null, allMin);
      rows.forEach(function (r) { r.drop.fill = r.drop.stripMin.map(function (v) { return api.gradient(pal[2], pal[8], gmax > gmin ? (v - gmin) / (gmax - gmin) : 0.5); }); });
      out.tickColour = "grey"; out.lineColour = pal[0];
    }
    if (method !== "FE" && type !== "study_only") out.notes.push("Random-effects summaries are iterated to convergence; metaviz takes them from metafor at its default stopping rule, so its values can differ in the later digits.");
    if (type === "cumulative") out.notes.push("Each row is the summary of the studies up to and including that study, in the order given" + (group ? ", within its subgroup" : "") + ".");
    if (type === "sensitivity") out.notes.push("Each row is the summary of all other studies" + (group ? " of its subgroup" : "") + ", with that study left out.");
    return out;
  };

  // the polygons and shading metaviz draws for the same plot (for checks and for the CSV)
  api.dropsR = function (r) {
    if (r.variant !== "rain") return null;
    var pal = api.PALETTES[r.palette], drops = r.rows.map(function (row) { return api.dropR(row.x, row.se, row.relWeight, r.maxWeight, r.maxRange, r.level, r.detail); }), all = [];
    drops.forEach(function (d) { d.segMin.forEach(function (v) { all.push(v); }); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    drops.forEach(function (d) { d.segFill = d.segMin.map(function (v) { return api.gradient(pal[2], pal[8], hi > lo ? (v - lo) / (hi - lo) : 0.5); }); });
    return drops;
  };

  function sig(x, n) { return !finite(x) ? String(x) : String(Number(x.toPrecision(n || 4))); }
  function rNum(x) { return String(x); }
  function rStr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  api.rCode = function (studies, r, group) {
    var a = ["library(metaviz)   # version 0.4.0",
      "dat <- data.frame(es = c(" + studies.map(function (s) { return rNum(s.est); }).join(", ") + "),",
      "                  se = c(" + studies.map(function (s) { return rNum(s.se); }).join(", ") + "))",
      "labels <- c(" + studies.map(function (s, j) { return rStr(s.label || j + 1); }).join(", ") + ")"];
    if (group && group.length) a.push("subgroup <- c(" + group.map(rStr).join(", ") + ")");
    var args = ["dat", (group && group.length ? "group = subgroup" : null), 'type = "' + r.type + '"', 'method = "' + r.method + '"', "study_labels = labels", "confidence_level = " + rNum(r.level),
      r.variant === "rain" && r.detail !== 1 ? "detail_level = " + rNum(r.detail) : null, 'col = "' + r.palette + '"', r.trans ? "x_trans_function = exp" : null, "annotate_CI = TRUE"].filter(Boolean);
    a.push((r.variant === "rain" ? "viz_rainforest(" : "viz_thickforest(") + args.join(", ") + ")");
    // the same numbers without the plot, for the display chosen (subgroups, cumulative, leave-one-out)
    var lv = rNum(100 * r.level), fitArgs = "yi = es, sei = se, method = \"" + r.method + "\", level = " + lv, grouped = !!(group && group.length), t = r.type;
    a.push("# The same numbers without the plot (metafor::rma.uni; each row of the display below is one fit, on the analysis scale):");
    if (t === "study_only") a.push("# 'study_only' shows the studies alone: estimate +/- qnorm(" + rNum(1 - (1 - r.level) / 2) + ") * se, no fit.");
    else {
      var expr = function (sub) {               // sub: R expression selecting rows ("" = all)
        var fit = "rma.uni(yi = es, sei = se, method = \"" + r.method + "\", level = " + lv + ", data = " + (sub ? "dat[" + sub + ", ]" : "dat") + ")";
        return t === "cumulative" ? "cumul(" + fit + ")" : t === "sensitivity" ? "leave1out(" + fit + ")" : fit;
      };
      a.push("# " + (t === "cumulative" ? "each row: the summary of the studies up to and including that study, in the order given" : t === "sensitivity" ? "each row: the summary with that study left out" : "the summary") + (grouped ? ", within each subgroup" : ""));
      if (grouped) { a.push("for (g in unique(subgroup)) {"); a.push("  print(g)"); a.push("  print(" + expr("subgroup == g") + ")"); a.push("}"); }
      else a.push(expr(""));
    }
    return a.join("\n");
  };
  function q(s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  api.csv = function (r) {
    var L = ["row,kind,subgroup,label,estimate,standard_error,ci_low,ci_high,relative_weight,plot_row," + (r.variant === "rain" ? "drop_half_height,drop_from,drop_to" : "bar_from,bar_to")];
    r.rows.forEach(function (row, j) {
      L.push([j + 1, r.type === "summary_only" ? "summary" : r.type === "cumulative" ? "cumulative summary" : r.type === "sensitivity" ? "summary without this study" : "study", q(r.grouped ? r.levels[row.group] : ""), q(row.label), row.x, row.se, row.lo, row.hi, row.relWeight, row.id]
        .concat(r.variant === "rain" ? [row.drop.h, row.drop.lo, row.drop.hi] : [row.yMin, row.yMax]).join(","));
    });
    (r.summaries || []).forEach(function (s, j) { L.push([r.rows.length + j + 1, "summary", q(r.grouped ? r.levels[s.group] : ""), q(s.label), s.es, s.se, s.lo, s.hi, "", s.id, "", "", ""].slice(0, r.variant === "rain" ? 13 : 12).join(",")); });
    L.push("# " + (r.variant === "rain" ? "rainforest plot" : "thick forest plot") + "; display " + r.type + "; pooling " + r.method + "; confidence level " + r.level + "; estimates on the analysis scale");
    return L.join("\n") + "\n";
  };

  // subgroup box: one label per line, as many as studies; empty = no subgroups
  api.parseGroups = function (text, n) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); });
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    if (!lines.length) return null;
    if (lines.some(function (l) { return l === ""; })) refuse("the subgroup box has an empty line; give one subgroup label per study, or leave the box empty.");
    if (lines.length !== n) refuse("the subgroup box has " + lines.length + (lines.length === 1 ? " label" : " labels") + " for " + n + (n === 1 ? " study" : " studies") + "; give one per study, in the same order.");
    return lines;
  };

  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-rainforest");
    if (!host || typeof host.getAttribute !== "function" || host.getAttribute("data-mounted")) return;
    host.setAttribute("data-mounted", "1");
    host.innerHTML =
      '<h2 id="rf-title">Rainforest and thick forest plots</h2>' +
      '<p class="hint" id="rf-note" style="display:block">Two forest plots that draw attention to the precise studies instead of the wide intervals (Schild and Voracek 2015), as <code>viz_rainforest()</code> and <code>viz_thickforest()</code> of the R package metaviz. A raindrop is the likelihood of the true effect within the study&rsquo;s confidence interval: higher and darker where the effect is more plausible, and larger for studies with more weight. A thick forest plot draws each interval as a bar whose height is the study&rsquo;s weight. Opt-in display of the studies in the box at the top of the page, as the page reads them; nothing above changes.</p>' +
      '<div class="row-2">' +
      '<label><span class="lbl">Plot</span><select id="rf-variant"><option value="rain">Rainforest plot (raindrops)</option><option value="thick">Thick forest plot (bars)</option></select></label>' +
      '<label><span class="lbl">Rows (type)</span><select id="rf-type"><option value="standard">Studies and summary: "standard"</option><option value="study_only">Studies only: "study_only"</option><option value="summary_only">Summaries only: "summary_only"</option><option value="cumulative">Cumulative summary, in the order given: "cumulative"</option><option value="sensitivity">Summary with each study left out: "sensitivity"</option></select></label></div>' +
      '<div class="row-2">' +
      '<label><span class="lbl">Summary and weights (method)</span><select id="rf-method"><option value="FE">Common effect: "FE" (metaviz default)</option><option value="DL">Random effects, DerSimonian-Laird: "DL"</option><option value="REML">Random effects, restricted maximum likelihood: "REML"</option><option value="PM">Random effects, Paule-Mandel: "PM"</option><option value="ML">Random effects, maximum likelihood: "ML"</option><option value="HE">Random effects, Hedges: "HE"</option><option value="HS">Random effects, Hunter-Schmidt: "HS"</option><option value="SJ">Random effects, Sidik-Jonkman: "SJ"</option><option value="EB">Random effects, empirical Bayes: "EB"</option></select></label>' +
      '<label><span class="lbl">Confidence level</span><input type="text" id="rf-level" value="0.95" inputmode="decimal" autocomplete="off" style="max-width:8rem"></label></div>' +
      '<label for="rf-groups"><span class="lbl">Subgroups (optional): one label per study, in the order of the studies</span></label>' +
      '<textarea id="rf-groups" rows="3" spellcheck="false" aria-describedby="rf-groups-hint" style="width:100%;max-width:100%;box-sizing:border-box;font-family:monospace"></textarea>' +
      '<span class="hint" id="rf-groups-hint" style="display:block">Leave empty for one summary. With labels, every subgroup gets its own summary (and its own heterogeneity variance); subgroups are drawn in alphabetical order.</span>' +
      '<div class="row-2">' +
      '<label><span class="lbl">Colour (col)</span><select id="rf-col"><option>Blues</option><option>Greys</option><option>Oranges</option><option>Greens</option><option>Reds</option><option>Purples</option></select></label>' +
      '<label><span class="lbl">Shading steps of a raindrop (detail_level)</span><input type="text" id="rf-detail" value="1" inputmode="decimal" autocomplete="off" style="max-width:8rem"></label></div>' +
      '<label style="display:block"><input type="checkbox" id="rf-exp"> Estimates are logarithms of ratios: show ratios on the axis and in the interval column (x_trans_function = exp)</label>' +
      '<label style="display:block"><input type="checkbox" id="rf-ci" checked> Interval column beside the plot (annotate_CI)</label>' +
      '<label style="display:block"><input type="checkbox" id="rf-null"> Extend the axis to the no-effect line when the intervals are far from it</label>' +
      '<div class="actions"><button type="button" id="rf-run" class="primary">Draw plot</button><button type="button" id="rf-csv" disabled>Download rows (CSV)</button><button type="button" id="rf-svgdl" disabled>Download plot (SVG)</button></div>' +
      '<p id="rf-status" role="status" aria-live="polite" class="hint" style="display:block">Not drawn.</p>' +
      '<div id="rf-out" hidden>' +
      '<figure style="margin:0.6rem 0;overflow-x:auto"><svg id="rf-svg" role="img" aria-labelledby="rf-cap" style="width:100%;height:auto;max-width:900px;min-width:340px"></svg><figcaption id="rf-cap" class="hint" style="display:block"></figcaption></figure>' +
      '<p class="hint" id="rf-notes" style="display:block" hidden></p>' +
      '<div style="overflow-x:auto"><table id="rf-table"><caption style="text-align:left">Rows of the plot</caption><thead><tr><th scope="col">Row</th><th scope="col">Estimate</th><th scope="col">Interval</th><th scope="col">Relative weight</th></tr></thead><tbody id="rf-body"></tbody></table></div>' +
      '<details><summary>Equivalent R code (metaviz)</summary><pre id="rf-rcode" style="white-space:pre-wrap;overflow-x:auto;font-size:.8rem"></pre></details>' +
      '</div>';
    var $ = function (id) { return doc.getElementById(id); }, src = doc.getElementById("f-data"), status = $("rf-status"), out = $("rf-out"), csvB = $("rf-csv"), svgB = $("rf-svgdl");
    var inputs = ["rf-variant", "rf-type", "rf-method", "rf-level", "rf-groups", "rf-col", "rf-detail", "rf-exp", "rf-ci", "rf-null"].map($);
    var NS = "http://www.w3.org/2000/svg", last = null, key = null;
    var scale = doc.getElementById("f-scale"); if (scale && scale.value === "exp") $("rf-exp").checked = true;
    function sv(tag, attrs, text) { var e = doc.createElementNS(NS, tag); for (var k2 in attrs) e.setAttribute(k2, attrs[k2]); if (text !== undefined) e.textContent = text; return e; }
    function currentKey() { return [src ? src.value : ""].concat(inputs.map(function (e) { return e.type === "checkbox" ? String(e.checked) : e.value; })).join("\u0001"); }
    function clear(msg) { last = null; key = null; out.hidden = true; csvB.disabled = true; svgB.disabled = true; status.textContent = msg; }
    function shown(v, r) { return r.trans ? Math.exp(v) : v; }

    function draw(r, showCi) {
      var svg = $("rf-svg"), rowH = 26, nrow = r.yLimit[1] - r.yLimit[0], longest = r.yBreaks.reduce(function (m, b) { return Math.max(m, b.label.length); }, 0);
      var ML = Math.min(230, Math.max(60, 12 + longest * 6.2)), ciW = showCi ? 18 + Math.max((r.ciText[0] || "").length, 16) * 6.8 : 14, PW = 430, MT = 22, MB = 44, W = ML + PW + ciW, H = MT + nrow * rowH + MB, xl = r.xLimit, yl = r.yLimit, i;
      var sx = function (x) { return ML + (x - xl[0]) / (xl[1] - xl[0]) * PW; }, sy = function (y) { return MT + (yl[1] - y) / (yl[1] - yl[0]) * (H - MT - MB); }, f2 = function (v) { return v.toFixed(2); };
      svg.setAttribute("viewBox", "0 0 " + f2(W) + " " + f2(H)); svg.setAttribute("font-family", "system-ui, sans-serif");
      svg.replaceChildren(sv("title", {}, r.variant === "rain" ? "Rainforest plot" : "Thick forest plot"));
      svg.append(sv("rect", { x: 0, y: 0, width: f2(W), height: f2(H), fill: "#fff" }));
      var defs = sv("defs"), cp = sv("clipPath", { id: "rf-clip" }); cp.append(sv("rect", { x: ML, y: MT, width: PW, height: H - MT - MB })); defs.append(cp); svg.append(defs);
      r.xBreaks.forEach(function (b, j) {
        svg.append(sv("line", { x1: f2(sx(b)), x2: f2(sx(b)), y1: MT, y2: H - MB, stroke: "#bdbdbd", "stroke-width": "0.6" }));
        svg.append(sv("line", { x1: f2(sx(b)), x2: f2(sx(b)), y1: H - MB, y2: H - MB + 4, stroke: "#333" }));
        svg.append(sv("text", { x: f2(sx(b)), y: H - MB + 16, "text-anchor": "middle", "font-size": "11", fill: "#222", "data-xbreak": String(b) }, r.xLabels[j]));
      });
      if (xl[0] <= 0 && 0 <= xl[1]) svg.append(sv("line", { x1: f2(sx(0)), x2: f2(sx(0)), y1: MT, y2: H - MB, stroke: "#000", "stroke-dasharray": "5 4", "data-line": "null" }));
      var gp = sv("g", { "clip-path": "url(#rf-clip)" }); svg.append(gp);
      r.rows.forEach(function (row, j) {
        var title = row.label + ": " + sig(shown(row.x, r)) + " [" + sig(shown(row.lo, r)) + ", " + sig(shown(row.hi, r)) + "], relative weight " + (row.relWeight * 100).toFixed(1) + "%";
        if (r.variant === "rain") {
          gp.append(sv("line", { x1: f2(sx(row.lo)), x2: f2(sx(row.hi)), y1: f2(sy(row.id)), y2: f2(sy(row.id)), stroke: r.lineColour }));
          var d = row.drop, gdrop = sv("g", { "data-drop": String(j + 1), "data-lo": String(d.lo), "data-hi": String(d.hi), "data-h": String(d.h), "data-row": String(row.id) }), sub = 4;
          for (var s = 0; s < d.fill.length; s++) {
            var a = d.edges[s], b = d.edges[s + 1], up = [], dn = [];
            for (var t = 0; t <= sub; t++) { var xs = a + (b - a) * t / sub, hh = d.height(xs); up.push(f2(sx(xs)) + "," + f2(sy(row.id + hh))); dn.unshift(f2(sx(xs)) + "," + f2(sy(row.id - hh))); }
            gdrop.append(sv("polygon", { points: up.concat(dn).join(" "), fill: d.fill[s], stroke: d.fill[s], "stroke-width": "0.3" }));
          }
          gdrop.append(sv("title", {}, title)); gp.append(gdrop);
        } else {
          gp.append(sv("line", { x1: f2(sx(row.lo)), x2: f2(sx(row.hi)), y1: f2(sy(row.id)), y2: f2(sy(row.id)), stroke: r.barFill }));
          var bar = sv("rect", { x: f2(sx(row.lo)), y: f2(sy(row.yMax)), width: f2(Math.max(0.5, sx(row.hi) - sx(row.lo))), height: f2(Math.max(0.5, sy(row.yMin) - sy(row.yMax))), fill: r.barFill, "data-bar": String(j + 1), "data-lo": String(row.lo), "data-hi": String(row.hi), "data-ymin": String(row.yMin), "data-ymax": String(row.yMax) });
          bar.append(sv("title", {}, title)); gp.append(bar);
        }
        gp.append(sv("line", { x1: f2(sx(row.x)), x2: f2(sx(row.x)), y1: f2(sy(row.id + r.tick)), y2: f2(sy(row.id - r.tick)), stroke: r.tickColour, "stroke-width": r.variant === "rain" ? "1.6" : "2.2", "data-tick": String(j + 1), "data-x": String(row.x) }));
      });
      (r.summaries || []).forEach(function (s, j) { gp.append(sv("polygon", { points: s.diamond.map(function (p) { return f2(sx(p[0])) + "," + f2(sy(p[1])); }).join(" "), fill: r.summaryFill, stroke: "#000", "stroke-width": "0.5", "data-diamond": String(j + 1), "data-lo": String(s.lo), "data-hi": String(s.hi), "data-es": String(s.es) })); });
      svg.append(sv("rect", { x: ML, y: MT, width: PW, height: H - MT - MB, fill: "none", stroke: "#333" }));
      r.yBreaks.forEach(function (b) { var txt = b.label.length > 36 ? b.label.slice(0, 35) + "…" : b.label; svg.append(sv("text", { x: ML - 6, y: f2(sy(b.y) + 4), "text-anchor": "end", "font-size": "11", fill: "#222", "data-ylabel": String(b.y) }, txt)); });
      if (showCi) {
        svg.append(sv("text", { x: ML + PW + 8, y: f2(sy(yl[1] - 0.5) + 4), "font-size": "11", "font-weight": "600", fill: "#222" }, (r.trans ? "Ratio" : "Effect") + " [" + r.level * 100 + "% CI]"));
        r.ciText.forEach(function (t, j) { svg.append(sv("text", { x: ML + PW + 8, y: f2(sy(r.ciY[j]) + 4), "font-size": "11", fill: "#222", "font-family": "ui-monospace, monospace", "xml:space": "preserve", "data-ci": String(j + 1) }, t)); });
      }
      svg.append(sv("text", { x: f2(ML + PW / 2), y: H - 8, "text-anchor": "middle", "font-size": "12", fill: "#222" }, r.trans ? "Effect (ratio, logarithmic axis)" : "Effect"));
      $("rf-cap").textContent = (r.variant === "rain" ? "Rainforest plot" : "Thick forest plot") + " of " + r.rows.length + (r.rows.length === 1 ? " row" : " rows") + (r.summaries ? " and " + r.summaries.length + (r.summaries.length === 1 ? " summary" : " summaries") : "") + ". " +
        (r.variant === "rain" ? "Each raindrop spans the " + r.level * 100 + "% confidence interval; its height at a value shows how well that value is supported by the study, and its size the study's weight. " : "Each bar spans the " + r.level * 100 + "% confidence interval; its height is the study's weight relative to the largest. ") +
        "The short vertical line is the estimate" + (r.summaries ? ", the diamond the summary with its interval" : "") + ".";
    }
    function calculate() {
      var r, parsed, lt = $("rf-level").value.trim(), dt = $("rf-detail").value.trim(), groups;
      key = currentKey();
      try {
        if (!global.__almForestParse || !src) refuse("the studies of the page could not be read.");
        parsed = global.__almForestParse(src.value);
        if (parsed.warnings && parsed.warnings.length) refuse("correct the studies at the top of the page first (" + parsed.warnings[parsed.warnings.length - 1] + ").");
        if (!parsed.studies.length) refuse("enter studies in the box at the top of the page first.");
        if (/^\d+,\d+$/.test(lt)) refuse("write the confidence level with a decimal point, not a comma.");
        if (!NUM.test(lt)) refuse("the confidence level must be a number above 0 and below 1, such as 0.95.");
        if (/^\d+,\d+$/.test(dt)) refuse("write the shading steps with a decimal point, not a comma.");
        if (!NUM.test(dt)) refuse("the shading steps must be a number between 0.1 and 10.");
        groups = api.parseGroups($("rf-groups").value, parsed.studies.length);
        r = api.prepare(parsed.studies, { variant: $("rf-variant").value, type: $("rf-type").value, method: $("rf-method").value, level: Number(lt), detail: Number(dt), group: groups, palette: $("rf-col").value, trans: $("rf-exp").checked, includeNull: $("rf-null").checked });
      } catch (e) { clear("Not drawn: " + (e.refusal ? e.message.replace(/^[A-Z]/, function (ch) { return ch.toLowerCase(); }) : "unexpected error (" + e.message + ").")); return null; }
      last = { r: r, studies: parsed.studies, groups: groups };
      draw(r, $("rf-ci").checked);
      var body = $("rf-body"); body.replaceChildren();
      var add = function (kind, idx, label, x, lo, hi, w) {
        var tr = doc.createElement("tr"), th = doc.createElement("th"), c = function (k2, v, text) { var td = doc.createElement("td"); td.setAttribute("data-key", k2); if (finite(v)) td.setAttribute("data-value", String(v)); td.textContent = text; tr.append(td); };
        th.scope = "row"; th.style.textTransform = "none"; th.style.textAlign = "left"; th.textContent = label; tr.setAttribute("data-kind", kind); tr.setAttribute("data-index", String(idx)); tr.append(th);
        c("estimate", x, sig(shown(x, r))); var td = doc.createElement("td"); td.setAttribute("data-key", "interval"); td.setAttribute("data-lo", String(lo)); td.setAttribute("data-hi", String(hi)); td.textContent = sig(shown(lo, r)) + " to " + sig(shown(hi, r)); tr.append(td);
        c("weight", w, w === null ? "" : (w * 100).toFixed(1) + "%"); body.append(tr);
      };
      r.rows.forEach(function (row, j) { add("row", j + 1, row.label, row.x, row.lo, row.hi, row.relWeight); });
      (r.summaries || []).forEach(function (s, j) { add("summary", j + 1, s.label, s.es, s.lo, s.hi, null); });
      $("rf-notes").textContent = r.notes.join(" "); $("rf-notes").hidden = !r.notes.length;
      $("rf-rcode").textContent = api.rCode(parsed.studies, r, groups);
      out.hidden = false; csvB.disabled = false; svgB.disabled = false;
      status.textContent = "Drawn for " + parsed.studies.length + (parsed.studies.length === 1 ? " study" : " studies") + (groups ? " in " + r.k + (r.k === 1 ? " subgroup." : " subgroups.") : ".");
      return r;
    }
    function stale() { if (key !== null && key !== currentKey()) clear("Not drawn for the current input."); }
    $("rf-run").addEventListener("click", calculate);
    inputs.forEach(function (e) { e.addEventListener("input", stale); e.addEventListener("change", stale); });
    if (src) src.addEventListener("input", stale);
    function download(name, text, mime) { var url = global.URL.createObjectURL(new global.Blob([text], { type: mime })), a = doc.createElement("a"); a.href = url; a.download = name; doc.body.appendChild(a); a.click(); a.remove(); global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 0); }
    csvB.addEventListener("click", function () { if (!last || key !== currentKey()) { clear("Not drawn for the current input."); return; } download(last.r.variant === "rain" ? "rainforest-plot-rows.csv" : "thick-forest-plot-rows.csv", api.csv(last.r), "text/csv"); });
    svgB.addEventListener("click", function () { if (!last || key !== currentKey()) { clear("Not drawn for the current input."); return; }
      var node = $("rf-svg").cloneNode(true); node.setAttribute("xmlns", NS); node.removeAttribute("style"); download(last.r.variant === "rain" ? "rainforest-plot.svg" : "thick-forest-plot.svg", '<?xml version="1.0" encoding="UTF-8"?>\n' + new global.XMLSerializer().serializeToString(node), "image/svg+xml"); });
    api.panel = { calculate: calculate, last: function () { return last; } };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRainforest = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
