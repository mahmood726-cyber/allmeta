/* effect-size-converter/dominance.js: effect sizes from the raw values of two groups, as the R package effsize 0.8.1
 *   cliffDelta(x, y)  Cliff's delta = P(X > Y) - P(X < Y), its variance (unbiased or consistent estimate) and the
 *                     asymmetric confidence interval of Cliff (1996)                      cliff.delta()
 *   vdA(x, y)         Vargha and Delaney's A = P(X > Y) + P(X = Y) / 2                    VD.A()
 *   cohenD(x, y)      Cohen's d, Hedges' g or Glass's Delta with the interval effsize gives   cohen.d()
 * The dominance matrix is evaluated directly (every pair), which is the definition; effsize's default uses a
 * partitioning shortcut and its return.dm = TRUE path uses the matrix. Magnitude labels are effsize's
 * (delta and A: 0.147, 0.33, 0.474 after Hess and Kromrey 2004; d: 0.2, 0.5, 0.8).
 * Self-mounting panel in #alm-dominance. Exports AlmDominance (browser) and module.exports (node). */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, finite = Number.isFinite;
  function fail(msg) { var e = new Error(msg); e.refusal = true; throw e; }

  // ---- Student t and normal quantiles ----
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    var a = c[0], t = x + 7.5; for (var i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    var tiny = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < tiny) d = tiny; d = 1 / d; var h = d;
    for (var m = 1; m < 10000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function ptUpper(t, df) { var p = 0.5 * ibeta(df / (df + t * t), df / 2, 0.5); return t >= 0 ? p : 1 - p; }
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x < 1) { var term = x, sum = x, n = 0; while (Math.abs(term) > 1e-17 * sum && n < 500) { n++; term *= 2 * x * x / (2 * n + 1); sum += term; } return 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-x * x) * sum; }
    var tiny = 1e-300, f = x, C = x, D = 0;
    for (var i = 1; i < 5000; i++) { var a = i / 2; D = x + a * D; if (Math.abs(D) < tiny) D = tiny; D = 1 / D; C = x + a / C; if (Math.abs(C) < tiny) C = tiny; var d = C * D; f *= d; if (Math.abs(d - 1) < 1e-16) break; }
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
  }
  function qnormUpper(p) {
    if (p > 0.5) return -qnormUpper(1 - p);
    var t = Math.sqrt(-2 * Math.log(p)), z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
    for (var i = 0; i < 50; i++) { var q = 0.5 * erfc(z / Math.SQRT2), dens = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI), step = (q - p) / dens; z += step; if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(z))) break; }
    return z;
  }
  function qtUpper(p, df) {                      // t with P(T > t) = p, 0 < p < 0.5
    var lo = 0, hi = 1; while (ptUpper(hi, df) > p) { hi *= 2; if (hi > 1e300) return Infinity; }
    var x = Math.min(hi, Math.max(lo, qnormUpper(p)));
    for (var i = 0; i < 200; i++) {
      var f = ptUpper(x, df) - p; if (f > 0) lo = x; else hi = x;
      var dens = Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log(1 + x * x / df)), nx = x + f / dens;
      if (!(nx > lo && nx < hi)) nx = 0.5 * (lo + hi);
      if (Math.abs(nx - x) <= 1e-15 * Math.max(1, Math.abs(x))) { x = nx; break; }
      x = nx;
    }
    return x;
  }

  // ---- data ----
  function check(x, y, minEach) {
    [x, y].forEach(function (v, i) {
      if (!Array.isArray(v) || !v.every(finite)) fail('Group ' + (i + 1) + ' must be a list of numbers.');
      if (v.length < minEach) fail('Group ' + (i + 1) + ' needs at least ' + minEach + ' values (it has ' + v.length + ').');
    });
  }
  function level(c) { if (!(typeof c === 'number' && c >= 0.5 && c <= 0.9999)) fail('The confidence level must be between 0.5 and 0.9999 (effsize’s range).'); return c; }
  var MAG = ['negligible', 'small', 'medium', 'large'];
  function magnitude(v, cuts) { var a = Math.abs(v), i = 0; while (i < cuts.length && a >= cuts[i]) i++; return MAG[i]; }   // findInterval: left-closed
  var DOM_CUTS = [0.147, 0.33, 0.474], D_CUTS = [0.2, 0.5, 0.8];

  function cliffDelta(x, y, o) {
    o = Object.assign({ confLevel: 0.95, unbiased: true, normal: false }, o || {});
    check(x, y, 2); var cl = level(o.confLevel), n1 = x.length, n2 = y.length, i, j;
    var gt = 0, lt = 0, row = new Float64Array(n1), col = new Float64Array(n2);
    for (i = 0; i < n1; i++) for (j = 0; j < n2; j++) { var s = x[i] > y[j] ? 1 : x[i] < y[j] ? -1 : 0; if (s > 0) gt++; else if (s < 0) lt++; row[i] += s; col[j] += s; }
    var N = n1 * n2, d = (gt - lt) / N, dd = Math.abs(d) === 1 ? d * (N - 1) / N : d;
    var ssr = gt * (1 - dd) * (1 - dd) + (N - gt - lt) * dd * dd + lt * (1 + dd) * (1 + dd), si = 0, sj = 0;
    for (i = 0; i < n1; i++) { var a = row[i] / n2 - dd; si += a * a; }
    for (j = 0; j < n2; j++) { var b = col[j] / n1 - dd; sj += b * b; }
    var v = o.unbiased ? (n2 * n2 * si + n1 * n1 * sj - ssr) / (N * (n1 - 1) * (n2 - 1))
      : ((n2 - 1) * (si / (n1 - 1)) + (n1 - 1) * (sj / (n2 - 1)) + ssr / ((n1 - 1) * (n2 - 1))) / N;
    var z = o.normal ? qnormUpper((1 - cl) / 2) : qtUpper((1 - cl) / 2, n1 + n2 - 2);
    var root2 = z * Math.sqrt(v) * Math.sqrt((1 - dd * dd) * (1 - dd * dd) + z * z * v), den = 1 - dd * dd + z * z * v;
    var lower = (dd - dd * dd * dd - root2) / den, upper = (dd - dd * dd * dd + root2) / den, notes = [];
    if (d === 1) upper = 1; if (d === -1) lower = -1;
    if (Math.abs(d) === 1) notes.push('The two groups do not overlap at all. effsize then shrinks delta by 1/(n1 n2) inside the variance and interval formulas and sets the outer limit to ' + d + '; the interval is approximate.');
    if (v < 0) notes.push('The unbiased variance estimate is negative (' + v.toPrecision(4) + '), which can happen with few values or many ties, so no interval can be formed (R returns NaN). The consistent estimate cannot be negative.');
    if (v === 0 && Math.abs(d) !== 1) notes.push('The variance estimate is 0, so the interval has no width.');
    return { estimate: d, lower: lower, upper: upper, variance: v, confLevel: cl, critical: z, n1: n1, n2: n2, greater: gt, less: lt, ties: N - gt - lt, magnitude: magnitude(d, DOM_CUTS),
      varianceEstimation: o.unbiased ? 'Unbiased' : 'Consistent', distribution: o.normal ? 'Normal' : 'Student-t', notes: notes };
  }
  /* What effsize 0.8.1 prints by default (algorithm "Row partitioning"), reproduced step by step, including the
   * line that makes its variance differ from the definition: `partitions[partitions[,1]>n1,2] = n1` changes column 2
   * where column 1 is meant (the line for the other group has `,1] = n2`). With that one index corrected the default
   * equals the dominance matrix in all 664 reference calls; as shipped it differs in 128. cliff.delta(..., return.dm = TRUE) uses the dominance matrix and agrees with cliffDelta() above. */
  function bsearchPartition(x, a) {
    var n = x.length, e = a.length, L = new Int32Array(n).fill(1), H = new Int32Array(n).fill(e), i, any, guard = 0;
    for (;;) {
      var M = new Int32Array(n);
      for (i = 0; i < n; i++) M[i] = Math.trunc((L[i] + H[i]) / 2);
      for (i = 0; i < n; i++) { if (x[i] <= a[M[i] - 1]) H[i] = M[i]; else L[i] = M[i] + 1; }
      var done = true; for (i = 0; i < n; i++) if (H[i] > L[i]) { done = false; break; }
      if (done || ++guard > 200) break;
    }
    for (i = 0; i < n; i++) H[i] = L[i];
    do { any = false; for (i = 0; i < n; i++) if (H[i] >= 1 && H[i] <= e && a[H[i] - 1] === x[i]) { H[i]++; any = true; } } while (any);
    do { any = false; for (i = 0; i < n; i++) if (L[i] >= 1 && L[i] <= e && a[L[i] - 1] >= x[i]) { L[i]--; any = true; } } while (any);
    for (i = 0; i < n; i++) { if (L[i] === H[i]) H[i] = L[i] + 1; if (H[i] > e + 1) H[i] = e + 1; }
    return { below: L, above: H };
  }
  function cliffDeltaRDefault(x, y, o) {
    o = Object.assign({ confLevel: 0.95, unbiased: true, normal: false }, o || {});
    check(x, y, 2); var cl = level(o.confLevel), n1 = x.length, n2 = y.length, i, N = n1 * n2;
    var t = Array.prototype.slice.call(x).sort(function (p, q) { return p - q; }), c = Array.prototype.slice.call(y).sort(function (p, q) { return p - q; });
    var P = bsearchPartition(t, c), di = new Float64Array(n1), dj = new Float64Array(n2), pb = 0, pa = 0, sum = 0;
    for (i = 0; i < n1; i++) { var p1 = P.below[i], p2 = n2 - P.above[i] + 1; if (p1 > n2) p1 = n2; di[i] = (p1 - p2) / n2; sum += di[i]; pb += p1; pa += p2; }
    var d = sum / n1; var c2 = 0; for (i = 0; i < n1; i++) c2 += di[i] - d; d += c2 / n1;       // R's mean(): second pass
    var dd = Math.abs(d) === 1 ? d * (N - 1) / N : d;
    var Q = bsearchPartition(c, t);
    for (i = 0; i < n2; i++) { var q1 = Q.below[i], q2 = n1 - Q.above[i] + 1; if (q1 > n1) q2 = n1; dj[i] = (-q1 + q2) / n1; }
    var ssr = pb * (1 - dd) * (1 - dd) + (N - pa - pb) * dd * dd + pa * (1 + dd) * (1 + dd), si = 0, sj = 0;
    for (i = 0; i < n1; i++) si += (di[i] - dd) * (di[i] - dd);
    for (i = 0; i < n2; i++) sj += (dj[i] - dd) * (dj[i] - dd);
    var v = o.unbiased ? (n2 * n2 * si + n1 * n1 * sj - ssr) / (N * (n1 - 1) * (n2 - 1))
      : ((n2 - 1) * (si / (n1 - 1)) + (n1 - 1) * (sj / (n2 - 1)) + ssr / ((n1 - 1) * (n2 - 1))) / N;
    var z = o.normal ? qnormUpper((1 - cl) / 2) : qtUpper((1 - cl) / 2, n1 + n2 - 2);
    var root2 = z * Math.sqrt(v) * Math.sqrt((1 - dd * dd) * (1 - dd * dd) + z * z * v), den = 1 - dd * dd + z * z * v;
    var lower = (dd - dd * dd * dd - root2) / den, upper = (dd - dd * dd * dd + root2) / den;
    if (d === 1) upper = 1; if (d === -1) lower = -1;
    return { estimate: d, lower: lower, upper: upper, variance: v };
  }
  function vdA(x, y) {
    check(x, y, 1); var n1 = x.length, n2 = y.length, gt = 0, eq = 0;
    for (var i = 0; i < n1; i++) for (var j = 0; j < n2; j++) { if (x[i] > y[j]) gt++; else if (x[i] === y[j]) eq++; }
    var A = (gt + 0.5 * eq) / (n1 * n2);
    return { estimate: A, magnitude: magnitude((A - 0.5) * 2, DOM_CUTS), n1: n1, n2: n2 };
  }
  function meanSd(v) { var n = v.length, m = 0, i; for (i = 0; i < n; i++) m += v[i] / n; var c = 0; for (i = 0; i < n; i++) c += (v[i] - m); m += c / n; var s = 0; for (i = 0; i < n; i++) s += (v[i] - m) * (v[i] - m); return { mean: m, sd: Math.sqrt(s / (n - 1)) }; }
  function cohenD(x, y, o) {
    o = Object.assign({ confLevel: 0.95, pooled: true, hedges: false }, o || {});
    check(x, y, 2); var cl = level(o.confLevel), n1 = x.length, n2 = y.length, a = meanSd(x), b = meanSd(y);
    var sd = o.pooled ? Math.sqrt(((n1 - 1) * a.sd * a.sd + (n2 - 1) * b.sd * b.sd) / (n1 + n2 - 2)) : b.sd;
    if (!(sd > 0)) fail(o.pooled ? 'Both groups have no spread, so a standardised difference cannot be formed.' : 'The second group has no spread, so Glass’s Delta cannot be formed.');
    var d = (a.mean - b.mean) / sd, J = 1 - 3 / (4 * (n1 + n2) - 9), name = o.hedges ? 'g' : o.pooled ? 'd' : 'Delta';
    if (o.hedges) d *= J;
    var se = Math.sqrt((n1 + n2) / (n1 * n2) + 0.5 * d * d / (n1 + n2)); if (o.hedges) se *= J;
    var t = qtUpper((1 - cl) / 2, n1 + n2 - 2);
    return { estimate: d, lower: d - t * se, upper: d + t * se, variance: se * se, sd: sd, J: o.hedges ? J : null, name: name, method: o.hedges ? 'Hedges’ g' : o.pooled ? 'Cohen’s d' : 'Glass’s Delta',
      confLevel: cl, n1: n1, n2: n2, mean1: a.mean, mean2: b.mean, sd1: a.sd, sd2: b.sd, magnitude: magnitude(d, D_CUTS) };
  }
  /* Values separated by spaces, new lines or semicolons; "1, 2, 3" (comma then space) is also read. A comma inside a
   * token ("1,5") is refused: it may be a decimal comma or two values, and guessing would give wrong numbers silently. */
  function parseValues(text, label) {
    var toks = String(text).split(/[\s;]+/).map(function (t) { return t.replace(/,$/, ''); }).filter(function (t) { return t !== ''; });
    if (!toks.length) fail(label + ' is empty.');
    return toks.map(function (t, i) {
      if (t.indexOf(',') >= 0) fail(label + ', value ' + (i + 1) + ' ("' + t + '"): separate values with spaces and write decimals with a point.');
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) fail(label + ', value ' + (i + 1) + ' ("' + t + '") is not a number.');
      return Number(t);
    });
  }
  function rCode(x, y, o) {
    var c = function (v) { return 'c(' + v.join(', ') + ')'; };
    return ['library(effsize)', 'x <- ' + c(x), 'y <- ' + c(y),
      '# return.dm = TRUE makes effsize use the dominance matrix; its default algorithm can print another variance and interval',
      'cliff.delta(x, y' + (o.confLevel !== 0.95 ? ', conf.level = ' + o.confLevel : '') + (o.unbiased ? '' : ', use.unbiased = FALSE') + (o.normal ? ', use.normal = TRUE' : '') + ', return.dm = TRUE)',
      'VD.A(x, y)',
      'cohen.d(x, y' + (o.pooled ? '' : ', pooled = FALSE') + (o.hedges ? ', hedges.correction = TRUE' : '') + (o.confLevel !== 0.95 ? ', conf.level = ' + o.confLevel : '') + ')'].join('\n');
  }
  var api = { cliffDelta: cliffDelta, cliffDeltaRDefault: cliffDeltaRDefault, vdA: vdA, cohenD: cohenD, parseValues: parseValues, rCode: rCode, _qtUpper: qtUpper, _qnormUpper: qnormUpper };
  root.AlmDominance = api;

  // ---- panel ----
  function mount() {
    var host = document.getElementById('alm-dominance'); if (!host || host.dataset.mounted) return; host.dataset.mounted = '1';
    function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
    function show(v) { return !finite(v) ? (Number.isNaN(v) ? 'NaN' : String(v)) : v === 0 ? '0' : Math.abs(v) >= 1e-4 ? Number(v.toPrecision(6)).toString() : v.toExponential(3); }
    host.append(el('h2', { id: 'dom-title' }, 'Effect sizes from raw values: Cliff’s delta, Vargha–Delaney A, Cohen’s d'));
    host.append(el('p', { id: 'dom-note' }, 'For two groups of raw values (for example ordinal scores, or data that are far from normal). Cliff’s delta is the chance that a value of group 1 is larger than one of group 2, minus the chance that it is smaller; A is the chance that it is larger, counting ties as half. Same definitions, intervals and labels as the R package effsize.'));
    var grid = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:.6rem' });
    function area(id, label, v) { var w = el('div'), l = el('label', { for: id }, label), t = el('textarea', { id: id, rows: '4', spellcheck: 'false', 'aria-describedby': 'dom-note' }); l.style.display = 'block'; t.style.width = '100%'; t.value = v; w.append(l, t); grid.append(w); return t; }
    var gx = area('dom-x', 'Group 1 values (separated by spaces)', '5 6 7 7 8 9 9 10 12 13');
    var gy = area('dom-y', 'Group 2 values (separated by spaces)', '3 4 5 6 6 7 7 8 9 10');
    host.append(grid);
    var controls = el('div', { role: 'group', 'aria-label': 'Raw-value effect size options', style: 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-top:.5rem' });
    function sel(id, label, opts) { var s = el('select', { id: id }); opts.forEach(function (o) { s.append(el('option', { value: o[0] }, o[1])); }); controls.append(el('label', { for: id }, label), s); return s; }
    var cl = sel('dom-level', 'Confidence level', [['0.95', '95%'], ['0.9', '90%'], ['0.99', '99%']]);
    var vr = sel('dom-var', 'Variance of delta', [['unbiased', 'Unbiased (effsize default)'], ['consistent', 'Consistent (Cliff 1996)']]);
    var ds = sel('dom-dist', 'Interval of delta uses', [['t', 'Student t (effsize default)'], ['normal', 'Normal']]);
    var dk = sel('dom-d', 'Standardised difference', [['d', 'Cohen’s d (pooled SD)'], ['g', 'Hedges’ g'], ['glass', 'Glass’s Delta (SD of group 2)']]);
    var run = el('button', { type: 'button', id: 'dom-run' }, 'Calculate raw-value effect sizes'), dl = el('button', { type: 'button', id: 'dom-csv', disabled: '' }, 'Download raw-value effect sizes CSV');
    controls.append(run, dl); host.append(controls);
    var status = el('p', { id: 'dom-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.'), warn = el('p', { id: 'dom-warn', hidden: '' }), rnote = el('p', { id: 'dom-rdefault', hidden: '' });
    host.append(status, warn, rnote);
    var wrap = el('div', { style: 'overflow-x:auto' }), table = el('table', { 'aria-label': 'Effect sizes from raw values' }), hr = el('tr'), thead = el('thead'), body = el('tbody', { id: 'dom-body' });
    ['Effect size', 'Estimate', 'CI lower', 'CI upper', 'Variance', 'Size label'].forEach(function (h) { hr.append(el('th', { scope: 'col' }, h)); });
    thead.append(hr); table.append(thead, body); wrap.append(table); host.append(wrap);
    var details = el('details', { id: 'dom-r' }); details.append(el('summary', {}, 'Equivalent R code (effsize)')); var pre = el('pre', { id: 'dom-rcode', style: 'white-space:pre-wrap;font-size:.8rem' }); details.append(pre); host.append(details);
    var inputs = [gx, gy, cl, vr, ds, dk], last = null, key = null;
    var currentKey = function () { return inputs.map(function (i) { return i.value; }).join('\u0000'); };
    function clear(msg) { last = null; key = null; body.replaceChildren(); pre.textContent = ''; dl.disabled = true; warn.hidden = true; warn.textContent = ''; rnote.hidden = true; rnote.textContent = ''; status.textContent = msg; }
    function calculate() {
      key = currentKey(); var x, y, o, c, a, rd, d = null, notes = [];
      try {
        x = parseValues(gx.value, 'Group 1'); y = parseValues(gy.value, 'Group 2');
        o = { confLevel: Number(cl.value), unbiased: vr.value === 'unbiased', normal: ds.value === 'normal', pooled: dk.value !== 'glass', hedges: dk.value === 'g' };
        c = cliffDelta(x, y, o); a = vdA(x, y); rd = cliffDeltaRDefault(x, y, o);
        try { d = cohenD(x, y, o); } catch (e2) { if (!e2.refusal) throw e2; notes.push('Standardised difference not given: ' + e2.message); }
      } catch (e) { clear(e.refusal ? 'Not calculated: ' + e.message : 'Not calculated: unexpected error (' + e.message + ').'); return null; }
      body.replaceChildren();
      var same = function (p, q) { return p === q || (Number.isNaN(p) && Number.isNaN(q)) || Math.abs(p - q) <= 1e-9 * Math.max(1, Math.abs(q)); };
      var differs = !(same(rd.variance, c.variance) && same(rd.lower, c.lower) && same(rd.upper, c.upper));
      last = { cliff: c, A: a, d: d, rDefault: rd, rDefaultDiffers: differs };
      var rows = [['Cliff’s delta', 'delta', c.estimate, c.lower, c.upper, c.variance, c.magnitude], ['Vargha–Delaney A', 'A', a.estimate, null, null, null, a.magnitude]];
      if (d) rows.push([d.method, 'd', d.estimate, d.lower, d.upper, d.variance, d.magnitude]);
      rows.forEach(function (r) { var tr = el('tr', { 'data-row': r[1] }); tr.append(el('th', { scope: 'row' }, r[0]));
        ['estimate', 'lower', 'upper', 'variance'].forEach(function (k2, i) { var v = r[2 + i], td = el('td', { 'data-key': r[1] + '.' + k2 }, v === null ? '' : show(v)); if (v !== null && finite(v)) td.setAttribute('data-value', String(v)); tr.append(td); });
        tr.append(el('td', { 'data-key': r[1] + '.magnitude' }, r[6])); body.append(tr); });
      notes = c.notes.concat(notes);
      rnote.hidden = !differs; rnote.textContent = '';
      if (differs) {
        rnote.setAttribute('data-r-variance', String(rd.variance)); rnote.setAttribute('data-r-lower', String(rd.lower)); rnote.setAttribute('data-r-upper', String(rd.upper));
        rnote.textContent = 'For these data, effsize’s default call cliff.delta(x, y) prints variance ' + show(rd.variance) + ' and interval ' + show(rd.lower) + ' to ' + show(rd.upper) + '. Those are not the values of the formula it uses: one line of its fast default algorithm goes wrong for values of group 2 that lie above every value of group 1. The table shows the values of the formula, which effsize itself gives with return.dm = TRUE (as in the R code below).';
      }
      notes.push('Of the ' + (c.n1 * c.n2) + ' pairs, group 1 is larger in ' + c.greater + ', smaller in ' + c.less + ' and equal in ' + c.ties + '.');
      notes.push('effsize gives no interval for A; A equals (delta + 1) / 2, so the interval of delta carries over as ' + show((c.lower + 1) / 2) + ' to ' + show((c.upper + 1) / 2) + '.');
      warn.textContent = notes.join(' '); warn.hidden = false;
      pre.textContent = rCode(x, y, o); dl.disabled = false;
      status.textContent = 'Calculated: ' + c.n1 + ' and ' + c.n2 + ' values, ' + Math.round(100 * c.confLevel) + '% intervals.';
      return last;
    }
    run.addEventListener('click', calculate);
    dl.addEventListener('click', function () {
      if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return; }
      var n = function (v) { return v === null || !finite(v) ? '' : String(v); }, L = ['effect_size,estimate,ci_lower,ci_upper,variance,size_label'];
      L.push(['cliff_delta', n(last.cliff.estimate), n(last.cliff.lower), n(last.cliff.upper), n(last.cliff.variance), last.cliff.magnitude].join(','));
      L.push(['vargha_delaney_A', n(last.A.estimate), '', '', '', last.A.magnitude].join(','));
      if (last.rDefaultDiffers) L.push(['cliff_delta_as_printed_by_effsize_default', n(last.rDefault.estimate), n(last.rDefault.lower), n(last.rDefault.upper), n(last.rDefault.variance), last.cliff.magnitude].join(','));
      if (last.d) L.push([last.d.name === 'Delta' ? 'glass_delta' : last.d.name === 'g' ? 'hedges_g' : 'cohen_d', n(last.d.estimate), n(last.d.lower), n(last.d.upper), n(last.d.variance), last.d.magnitude].join(','));
      var url = URL.createObjectURL(new Blob([L.join('\r\n') + '\r\n'], { type: 'text/csv' })), a2 = el('a', { href: url, download: 'raw-value-effect-sizes.csv' });
      document.body.append(a2); a2.click(); a2.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    });
    var stale = function () { if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
    inputs.forEach(function (i) { i.addEventListener('input', stale); i.addEventListener('change', stale); });
    api.panel = { calculate: calculate, last: function () { return last; } };
  }
  if (node) module.exports = api;
  else if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount(); }
})(typeof window !== 'undefined' ? window : globalThis);
