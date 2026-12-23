/* p-curve/p-plots.js: the numbers behind two plots of p-values, as the R package metap 1.14 draws them.
 *
 * albatross(p, n, opts): metap::albatros(). Sample size against the one-sided p-value on a logarithmic scale folded at
 *   p = 0.5 (x = log10(1/p) for p <= 0.5, -log10(1/(1-p)) above), with contours of constant effect size
 *     smd:  N = z^2 (8 + d^2) / (2 d^2)             or:  N = z^2 (8 pi^2 + 3 ln(OR)^2) / (6 ln(OR)^2)
 *     corr: N = z^2 / atanh(r)^2 + 3 (Fisher's z)    beta: N = z^2 (2 - r^2) / (2 r^2)   (Harrison et al. 2017, eq. 7; not in metap)
 *   where z = qnorm(p). Returns the axis limits, tick positions and labels, the valid points and the contours.
 *   opts.sided = "two": p is two-sided with a direction (sign) per study, as in Harrison et al.: x = sign * log10(1/p),
 *   z = qnorm(p/2), ticks labelled with two-sided p.
 * schweder(p, opts): metap::schweder(). p in decreasing order against its rank from the top, the lowest-slope line of
 *   Benjamini and Hochberg, and a least-squares line through (k + 1, 1).
 *
 * Where the page differs from metap, on purpose:
 * - albatros() removes p = 0 and p = 1, then marks sample sizes below 2 as missing with an index taken from the unfiltered
 *   data. That lengthens the sample-size vector, so the function stops ("'x' and 'y' lengths differ") whenever a p of exactly
 *   0 or 1 is present, although its help page says such values are silently removed. The page removes them and plots the rest.
 * - metap draws each contour as a spline through four to twelve exact points (p = 0.4, 0.05, 0.01, ...). The page computes
 *   the contour at every plotted position.
 * - schweder(): the least-squares line uses the values strictly above the value at position floor(frac * k), so one value
 *   fewer than the fraction says, none of a tied group at the cut, and R stops with "0 (non-NA) cases" when none is left.
 *   The page does the same sums, says how many values were used, and refuses in words when there are none.
 */
(function (root) {
  'use strict';
  var C = (typeof module !== 'undefined' && module.exports) ? require('./combine-p.js') : root.AlmCombineP;
  var finite = Number.isFinite;
  function fail(m) { throw Object.assign(new Error(m), { refusal: true }); }
  function qnorm(p) { return -C.qnormUpper(p); }
  function xtrans(p) { return p > 0.5 ? -Math.log10(1 / (1 - p)) : Math.log10(1 / p); }
  var YSCALES = { sqrt: function (n) { return Math.sqrt(n); }, classic: function (n) { var l = Math.log10(n); return l * l; }, n: function (n) { return n; } };
  var CONTOURS = {
    smd: { label: 'standardised mean difference', ok: function (v) { return finite(v) && v !== 0; }, n: function (z, d) { return z * z * (8 + d * d) / (2 * d * d); } },
    or: { label: 'odds ratio', ok: function (v) { return finite(v) && v > 0 && v !== 1; }, n: function (z, or) { var l2 = Math.log(or) * Math.log(or); return z * z * (8 * Math.PI * Math.PI + 3 * l2) / (6 * l2); } },
    corr: { label: 'correlation (Fisher z)', ok: function (v) { return finite(v) && v !== 0 && Math.abs(v) < 1; }, n: function (z, r) { var a = Math.atanh(r); return z * z / (a * a) + 3; } },
    beta: { label: 'correlation or standardised beta (Harrison et al., equation 7)', ok: function (v) { return finite(v) && v !== 0 && Math.abs(v) < 1; }, n: function (z, r) { return z * z * (2 - r * r) / (2 * r * r); } }
  };
  /* Sample size on the contour of effect size `value` at p (one-sided, or two-sided when sided = "two"). */
  function contourN(type, p, value, sided) {
    var c = CONTOURS[type]; if (!c) fail('The contour type must be smd, or, corr or beta.');
    return c.n(qnorm(sided === 'two' ? p / 2 : p), value);
  }

  function albatross(p, n, opts) {
    opts = opts || {};
    var two = opts.sided === 'two', yscale = opts.yscale || 'sqrt', ytrans = YSCALES[yscale], notes = [], i;
    if (!ytrans) fail('The scale for the sample size must be sqrt, classic or n.');
    if (!Array.isArray(p) || !Array.isArray(n) || p.length !== n.length) fail('p ' + (p ? p.length : 0) + '  and n ' + (n ? n.length : 0) + ' must be same length');
    p.forEach(function (x, j) { if (!finite(x) || x < 0 || x > 1) fail('Study ' + (j + 1) + ': the p-value must be a number from 0 to 1.'); if (!finite(n[j])) fail('Study ' + (j + 1) + ': the sample size must be a number.'); });
    var sign = null;
    if (two) { sign = opts.sign; if (!Array.isArray(sign) || sign.length !== p.length || sign.some(function (s) { return s !== 1 && s !== -1; })) fail('With two-sided p-values every study needs a direction (+ or -).'); }
    var keep = p.map(function (x) { return x < 1 && x > 0; }), idx = [], validp = [], validn = [];
    p.forEach(function (x, j) { if (keep[j]) { idx.push(j); validp.push(x); validn.push(n[j]); } });
    if (two) { keep = p.map(function (x) { return x > 0; }); idx = []; validp = []; validn = []; p.forEach(function (x, j) { if (keep[j]) { idx.push(j); validp.push(x); validn.push(n[j]); } }); }
    var removedP = p.length - validp.length, smallN = 0;
    validn = validn.map(function (x) { if (x < 2) { smallN++; return NaN; } return x; });
    if (!validp.length) fail('No p-value strictly between 0 and 1 is left to plot.');
    var okN = validn.filter(function (x) { return finite(x); });
    if (!okN.length && !opts.ylimit) fail('No study with a sample size of at least 2 is left to plot.');
    var extreme = two ? Math.min.apply(null, validp) : Math.min(Math.min.apply(null, validp), Math.min.apply(null, validp.map(function (x) { return 1 - x; })));
    var xt = two ? function (q) { return Math.log10(1 / q); } : xtrans;
    var xl = opts.xlimit !== undefined && opts.xlimit !== null ? xt(opts.xlimit) : xt(extreme);
    if (!finite(xl) || !(xl > 0)) fail(two ? 'The limit for the p-value axis must be above 0 and below 1.' : 'The limit for the p-value axis must be above 0 and below 0.5.');
    var xlims = [-xl, xl];
    var ylims = opts.ylimit ? [ytrans(opts.ylimit[0]), ytrans(opts.ylimit[1])] : [ytrans(Math.min.apply(null, okN)) * 0.9, ytrans(Math.max.apply(null, okN)) * 1.1];
    if (opts.ylimit && !(opts.ylimit[0] > 0 && opts.ylimit[1] > opts.ylimit[0])) fail('The limits for the sample size must be two positive numbers, the smaller first.');
    var sigs = [0.05, 0.01]; i = 1; while (sigs[i] > extreme && i < 400) { sigs.push(sigs[i] / 10); i++; }
    var maxn = okN.length ? Math.max.apply(null, okN) : opts.ylimit[1], ylabs;
    if (maxn <= 500) { ylabs = [1, 2, 5]; i = 2; while (ylabs[i] < maxn) { ylabs.push(ylabs[i - 2] * 10); i++; } }
    else { ylabs = [1, 5]; i = 1; while (ylabs[i] < maxn) { ylabs.push(ylabs[i - 1] * 10); i++; } }
    // as R prints them: 15 significant digits, 0.001 in fixed notation, smaller values as 1e-04
    var lab = function (v) { v = Number(v.toPrecision(15)); return v < 1e-3 && v > 0 ? v.toExponential().replace(/e-(\d)$/, 'e-0$1') : String(v); };
    var xticks = sigs.map(function (s) { return { at: -xt(s), label: lab(s) }; }).concat([{ at: 0, label: 'null' }], sigs.map(function (s) { return { at: xt(s), label: lab(s) }; }));
    var yticks = ylabs.map(function (v) { return { at: ytrans(v), label: String(v) }; });
    var points = [];
    validp.forEach(function (x, j) { if (finite(validn[j])) points.push({ study: idx[j], p: x, n: validn[j], x: two ? sign[idx[j]] * xt(x) : xtrans(x), y: ytrans(validn[j]) }); });
    var contours = [], type = opts.type || null, vals = opts.contvals || [];
    if (type && vals.length) {
      if (!CONTOURS[type]) fail('The contour type must be smd, or, corr or beta.');
      vals.forEach(function (v) { if (!CONTOURS[type].ok(v)) fail('Contour value ' + v + ' is not a possible ' + CONTOURS[type].label + ' away from no effect.'); });
      var knotsP = [0.4].concat(sigs), x0 = two ? 0 : xtrans(0.4), steps = 200;
      vals.forEach(function (v) {
        var pts = [], j;
        for (j = two ? 1 : 0; j <= steps; j++) { var x = x0 + (xl - x0) * j / steps, q = Math.pow(10, -x); if (!two && q > 0.4) q = 0.4; pts.push({ x: x, p: q, n: contourN(type, q, v, opts.sided), y: 0 }); }
        if (!two) { pts[0].p = 0.4; pts[0].x = x0; pts[0].n = contourN(type, 0.4, v, 'one'); }
        pts.forEach(function (pt) { pt.y = ytrans(pt.n); });
        contours.push({ value: v, knots: two ? null : { p: knotsP, n: knotsP.map(function (q) { return contourN(type, q, v, 'one'); }) }, points: pts });
      });
    }
    if (removedP) notes.push(removedP + (removedP === 1 ? ' study with p of exactly 0' + (two ? '' : ' or 1') + ' is' : ' studies with p of exactly 0' + (two ? '' : ' or 1') + ' are') + ' not plotted (no position on a logarithmic scale).');
    if (smallN) notes.push(smallN + (smallN === 1 ? ' study with a sample size below 2 is' : ' studies with a sample size below 2 are') + ' not plotted.');
    if (removedP && !two) notes.push('metap::albatros() stops here with "\'x\' and \'y\' lengths differ": after removing p of 0 or 1 it applies the sample-size rule by the old positions.');
    return { sided: two ? 'two' : 'one', yscale: yscale, xlims: xlims, ylims: ylims, validp: validp, validn: validn, extreme: extreme, sigs: sigs, xticks: xticks, yticks: yticks, points: points, contours: contours, type: type, notes: notes, metapStops: removedP > 0 && !two };
  }

  function schweder(p, opts) {
    opts = opts || {};
    if (!Array.isArray(p) || p.length < 2) fail('At least two p-values are needed.');
    var top = p.filter(function (x) { return !Number.isNaN(x); }).sort(function (a, b) { return b - a; }), all = top.length;
    top = top.filter(function (x) { return x >= 0 && x <= 1; });
    var k = top.length, notes = [], i;
    if (k < 1) fail('No p-value between 0 and 1 is left to plot.');
    if (k !== p.length) notes.push((p.length - k) + (p.length - k === 1 ? ' value is' : ' values are') + ' not a p-value between 0 and 1 and ' + (p.length - k === 1 ? 'is' : 'are') + ' left out (R: "Some p values omitted").');
    var x = top.map(function (_, j) { return k - j; });
    // Benjamini and Hochberg's lowest-slope line, as metap computes it
    var si = top.map(function (v, j) { return (1 - v) / (j + 1); }), di = [];
    for (i = 0; i < k - 1; i++) if (si[i + 1] - si[i] > 0) di.push(i + 1);
    var ldi = Math.max(1, di.length ? di[di.length - 1] : -Infinity), b = si[ldi - 1], bh = { a: 1 - b * (k + 1), b: b, si: si, di: di, ldi: ldi, nulls: b > 0 ? Math.min(k, 1 / b) : NaN };
    var res = { p: top, x: x, k: k, bh: bh, ls: null, notes: notes, omitted: all !== k || p.length !== k };
    if (opts.frac !== undefined && opts.frac !== null) {
      var frac = opts.frac; if (!finite(frac) || !(frac > 0 && frac <= 1)) fail('The fraction for the least-squares line must be above 0 and at most 1.');
      var pos = Math.floor(k * frac);
      if (pos < 1) fail('The fraction is too small: with ' + k + ' p-values it selects none. Use at least ' + (Math.ceil(1e4 / k) / 1e4) + '.');
      var plim = top[pos - 1] - 1, sxy = 0, sxx = 0, used = 0;
      for (i = 0; i < k; i++) { var ny = top[i] - 1, nx = x[i] - (k + 1); if (ny > plim) { sxy += nx * ny; sxx += nx * nx; used++; } }
      if (!used) fail('The least-squares line cannot be fitted: no p-value lies strictly above the one at the cut (' + top[pos - 1] + '). R stops here with "0 (non-NA) cases". Use a larger fraction.');
      var bl = sxy / sxx; res.ls = { a: 1 - bl * (k + 1), b: bl, used: used, cut: top[pos - 1], nulls: bl > 0 ? Math.min(k, 1 / bl) : NaN };
      if (used < pos) notes.push('The least-squares line uses the ' + used + ' largest p-values: those strictly above the value at position ' + pos + ' (' + top[pos - 1] + '), as metap does.');
    }
    return res;
  }

  var r17 = function (v) { return String(Number(v.toPrecision(17))); };
  function rCode(d, alb, sch, o) {
    var L = ['library(metap)', 'p <- c(' + d.p.map(r17).join(', ') + ')'];
    if (d.n) L.push('n <- c(' + d.n.map(r17).join(', ') + ')');
    var two = (alb && alb.sided === 'two') || !!(o && o.twoSided);   // the page converts two-sided p whenever the data are two-sided
    if (two) L.push('# two-sided p with a direction: albatros() and schweder() expect one-sided p', 'sign <- c(' + d.sign.join(', ') + ')', 'p1 <- ifelse(sign > 0, p / 2, 1 - p / 2)');
    if (alb) {
      var a = [alb.sided === 'two' ? 'p1' : 'p', 'n'];
      if (alb.type && alb.contours.length) a.push('contours = list(type = "' + (alb.type === 'beta' ? 'corr' : alb.type) + '", contvals = c(' + alb.contours.map(function (c) { return r17(c.value); }).join(', ') + '))');
      a.push('plotpars = list(yscale = "' + alb.yscale + '")');
      L.push('albatros(' + a.join(', ') + ')');
      if (alb.type === 'beta') L.push('# metap has no contour for equation 7 of Harrison et al.; "corr" draws the Fisher z version');
      if (alb.sided === 'two') L.push('# the axis of this R plot is labelled with one-sided p; the page labels two-sided p');
    }
    if (sch) L.push('schweder(' + (two ? 'p1' : 'p') + ', drawline = c("bh"' + (sch.ls ? ', "ls"), ls.control = list(frac = ' + r17(o.frac) + ')' : ')') + ')');
    return L.join('\n');
  }
  function csv(alb, sch) {
    var L = ['plot,item,p,n_or_rank,x,y'];
    if (alb) {
      alb.points.forEach(function (q) { L.push(['albatross', 'study ' + (q.study + 1), q.p, q.n, q.x, q.y].join(',')); });
      alb.contours.forEach(function (c) {
        c.points.forEach(function (q) { L.push(['albatross', 'contour ' + alb.type + ' = ' + c.value, q.p, q.n, q.x, q.y].join(',')); });
        // the plot draws each contour on both sides of the centre line (mirrored in x)
        c.points.forEach(function (q) { L.push(['albatross', 'contour ' + alb.type + ' = ' + c.value + ' (left)', q.p, q.n, -q.x, q.y].join(',')); });
      });
      L.push('albatross,x limits,,,' + alb.xlims[0] + ',' + alb.xlims[1], 'albatross,y limits,,,' + alb.ylims[0] + ',' + alb.ylims[1]);
    }
    if (sch) {
      sch.p.forEach(function (v, j) { L.push(['schweder', 'p-value', v, sch.x[j], sch.x[j], v].join(',')); });
      L.push('schweder,lowest-slope line intercept,,,,' + sch.bh.a, 'schweder,lowest-slope line slope,,,,' + sch.bh.b);
      if (sch.ls) L.push('schweder,least-squares line intercept,,,,' + sch.ls.a, 'schweder,least-squares line slope,,,,' + sch.ls.b, 'schweder,least-squares values used,,' + sch.ls.used + ',,');
    }
    (alb ? alb.notes : []).concat(sch ? sch.notes : []).forEach(function (t) { L.push('note,"' + t.replace(/"/g, '""') + '",,,,'); });
    return L.join('\n') + '\n';
  }

  var api = { albatross: albatross, schweder: schweder, contourN: contourN, xtrans: xtrans, YSCALES: YSCALES, CONTOURS: CONTOURS, rCode: rCode, csv: csv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmPPlots = api;
})(typeof window !== 'undefined' ? window : globalThis);
