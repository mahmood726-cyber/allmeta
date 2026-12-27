/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* GOSH marginal histograms (metafor plot.gosh.rma xhist / yhist / breaks / hh), batch 2.
 * Drafted by Codex, rewritten and validated against R 4.6.0 / metafor 5.2.1 by lane p13v (see PARITY_BATCH.md).
 * Bins follow graphics::hist.default exactly: breaks sorted, right-closed, lowest included, the 1e-7 "fuzz",
 * density = counts / (n * diff(breaks)); computed breaks use base::pretty (R_pretty port) with n = nclass.Sturges
 * or a user count, min.n = 1. Values come from the page's own subset fits (as the summary panel captures them).
 */
(function () {
  'use strict';
  var EPS = 2.220446049250313e-16, DMIN = 2.2250738585072014e-308, DMAX = 1.7976931348623157e308, ROUND_EPS = 1e-10, MAX_F = 1.25;
  var MAX_BINS = 10000;
  var HH_DEFAULT = 0.3;
  // R_pretty (R 4.6 src/appl/pretty.c), bounds = TRUE, eps.correct = 0 as pretty.default.
  function prettyCore(lo, up, ndiv, minN, shrink, hu) {
    var h = hu[0], h5 = hu[1], fmin = hu[2], dx = up - lo, cell, iSmall, U, unit, ns, nu, k, t, lo0 = lo, up0 = up;
    if (dx === 0 && up === 0) { cell = 1; iSmall = true; }
    else {
      cell = Math.max(Math.abs(lo), Math.abs(up));
      U = 1 + ((h5 >= 1.5 * h + 0.5) ? 1 / (1 + h) : 1.5 / (1 + h5));
      U *= Math.max(1, ndiv) * EPS;
      iSmall = dx < cell * U * 3;
    }
    if (iSmall) { if (cell > 10) cell = 9 + cell / 10; cell *= shrink; if (minN > 1) cell /= minN; }
    else { cell = dx; if (ndiv > 1) cell /= ndiv; }
    var subsmall = fmin * DMIN; if (subsmall === 0) subsmall = DMIN;
    if (cell < subsmall) cell = subsmall; else if (cell > DMAX / MAX_F) cell = 0.1 * DMAX;
    var base = Math.pow(10, Math.floor(Math.log10(cell)));
    unit = base;
    if ((t = 2 * base) - cell < h * (cell - unit)) { unit = t;
      if ((t = 5 * base) - cell < h5 * (cell - unit)) { unit = t;
        if ((t = 10 * base) - cell < h * (cell - unit)) unit = t; } }
    ns = Math.floor(lo0 / unit + ROUND_EPS);
    nu = Math.ceil(up0 / unit - ROUND_EPS);
    while (ns * unit > lo + ROUND_EPS * unit) ns--;
    while (nu * unit < up - ROUND_EPS * unit) nu++;
    k = Math.trunc(0.5 + nu - ns);
    if (k < minN) {
      k = minN - k;
      if (ns >= 0) { nu += Math.trunc(k / 2); ns -= Math.trunc(k / 2) + k % 2; } else { ns -= Math.trunc(k / 2); nu += Math.trunc(k / 2) + k % 2; }
      ndiv = minN;
    } else ndiv = k;
    if (ns * unit < lo) lo = ns * unit;
    if (nu * unit > up) up = nu * unit;
    return { l: lo, u: up, n: ndiv };
  }
  // seq.int(from, to, length.out = n) as R 4.6.0 computes it for pretty(): from + i * by, last element exactly to
  // (checked on 3,000 R pretty() calls, r/b2ref.json; a fill from the upper end differs in the last bit).
  function seqLen(from, to, n) {
    var a = new Array(n), i, by;
    if (n > 0) a[0] = from; if (n > 1) a[n - 1] = to;
    if (n > 2) { by = (to - from) / (n - 1); for (i = 1; i < n - 1; i++) a[i] = from + i * by; }
    return a;
  }
  function range(a) { var lo = Infinity, hi = -Infinity; for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; }
  // base::pretty.default(x, n, min.n) with the default shrink.sml, high.u.bias, u5.bias, f.min, bounds.
  function pretty(x, n, minN) {
    var r = range(x), z = prettyCore(r[0], r[1], n, minN, 0.75, [1.5, 0.5 + 1.5 * 1.5, Math.pow(2, -20)]);
    if (z.n + 1 > MAX_BINS + 1) throw Error('These breakpoints would give ' + z.n.toLocaleString() + ' bins; at most ' + MAX_BINS.toLocaleString() + ' are drawn. Use fewer breaks.');
    var s = seqLen(z.l, z.u, z.n + 1);
    if (z.n) { var delta = Math.abs(z.u - z.l) / z.n; for (var i = 0; i < s.length; i++) if (Math.abs(s[i]) < 1e-14 * delta) s[i] = 0; }
    return s;
  }
  function values(a) {
    if (!Array.isArray(a) || !a.length || a.some(function (x) { return typeof x !== 'number' || !Number.isFinite(x); }))
      throw Error('Empty or non-finite histogram values refused');
    return a;
  }
  var NUM = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i;
  // Breakpoint text as hist(breaks = ...): blank or "Sturges" = default; one number = suggested number of cells;
  // two or more numbers = the breakpoints themselves (sorted, as hist does).
  function parseBreaks(text) {
    var t = String(text == null ? '' : text).trim();
    if (t === '' || /^sturges$/i.test(t)) return { kind: 'Sturges' };
    var tokens = t.split(',');
    if (tokens.some(function (s) { return !NUM.test(s); })) throw Error('Breakpoints must be numbers separated by commas (or blank for Sturges)');
    var nums = tokens.map(Number);
    if (nums.some(function (v) { return !Number.isFinite(v); })) throw Error('Breakpoints must be finite numbers');
    if (nums.length === 1) {
      if (nums[0] < 1) throw Error('A single number is a suggested number of cells and must be at least 1');
      return { kind: 'count', n: Math.min(Math.trunc(nums[0]), 1e6) };
    }
    if (nums.length > MAX_BINS + 1) throw Error('At most ' + MAX_BINS.toLocaleString() + ' bins are drawn; ' + (nums.length - 1).toLocaleString() + ' requested');
    return { kind: 'edges', edges: nums };
  }
  function resolveBreaks(a, spec) {
    values(a);
    if (spec.kind === 'edges') {
      var b = spec.edges.slice().sort(function (x, y) { return x - y; });
      for (var i = 1; i < b.length; i++) if (!(b[i] > b[i - 1])) throw Error('Breakpoints must not repeat (' + b[i] + ' appears twice)');
      return { breaks: b, sorted: b.some(function (v, j) { return v !== spec.edges[j]; }) };
    }
    var n = spec.kind === 'count' ? spec.n : Math.ceil(Math.log2(a.length) + 1);
    return { breaks: pretty(a, n, 1), sorted: false };
  }
  function fmtv(v) { return Number(v.toPrecision(6)).toString(); }
  // hist.default(x, breaks, right = TRUE, include.lowest = TRUE, plot = FALSE) counts and density.
  function histogram(a, b) {
    values(a);
    if (!Array.isArray(b) || b.length < 2) throw Error('At least two breakpoints are needed');
    var nB = b.length, d = [], i, j;
    for (i = 1; i < nB; i++) { d.push(b[i] - b[i - 1]); if (!(d[i - 1] > 0)) throw Error('Breakpoints must be strictly increasing'); }
    var r = range(a), diddle;
    if (nB > 5) { var s = d.slice().sort(function (x, y) { return x - y; }), m = s.length; diddle = m % 2 ? s[(m - 1) / 2] : (s[m / 2 - 1] + s[m / 2]) / 2; }
    else if (nB <= 3) diddle = r[1] - r[0];
    else diddle = Math.min.apply(null, d);
    diddle *= 1e-7;
    var fb = b.map(function (x, i) { return x + (i === 0 ? -diddle : diddle); });
    var counts = d.map(function () { return 0; }), below = 0, above = 0;
    for (i = 0; i < a.length; i++) {
      var x = a[i];
      if (x < fb[0]) { below++; continue; }
      if (x > fb[nB - 1]) { above++; continue; }
      var lo = 1, hi = nB - 1;
      while (lo < hi) { j = (lo + hi) >> 1; if (x <= fb[j]) hi = j; else lo = j + 1; }
      counts[lo - 1]++;
    }
    if (below || above) {
      var e = Error('Breakpoints ' + fmtv(b[0]) + ' to ' + fmtv(b[nB - 1]) + ' leave out ' + (below + above).toLocaleString() + ' of ' + a.length.toLocaleString() +
        ' subset values (' + below.toLocaleString() + ' below, ' + above.toLocaleString() + ' above; values range from ' + fmtv(r[0]) + ' to ' + fmtv(r[1]) + '). ' +
        'Widen the first or last breakpoint to cover that range.');
      e.uncovered = { below: below, above: above, n: a.length, min: r[0], max: r[1] };
      throw e;
    }
    var n = a.length, density = counts.map(function (c, i) { return c / (n * d[i]); });
    if (density.some(function (x) { return !Number.isFinite(x); })) throw Error('Histogram density exceeds the numerical range; use wider breaks');
    return { breaks: b.slice(), counts: counts, density: density, n: n };
  }
  // hh as plot.gosh.rma: one value or two (x histogram height share, y histogram width share); one value is used for both.
  // metafor accepts 0 and 1 but then cannot draw the plot; the page refuses them up front.
  function height(x) {
    var parts = String(x == null ? '' : x).split(','), bad = 'Histogram share hh must be one or two comma-separated numbers, each greater than 0 and less than 1 (metafor default 0.3)';
    if (parts.length > 2) throw Error(bad);
    var v = parts.map(function (t) { t = t.trim(); var n = Number(t); if (t === '' || !NUM.test(t) || !(n > 0 && n < 1)) throw Error(bad); return n; });
    return v.length === 1 ? [v[0], v[0]] : v;
  }
  // Exact double as an R hexadecimal literal (R parses it to the same double; decimal parsing in R is not guaranteed exact).
  function hexDouble(v) {
    if (v === 0) return Object.is(v, -0) ? '-0' : '0';
    var dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, Math.abs(v));
    var hi = dv.getUint32(0), lo = dv.getUint32(4), e = (hi >>> 20) & 0x7ff;
    var mant = ((hi & 0xfffff).toString(16).padStart(5, '0') + lo.toString(16).padStart(8, '0')).replace(/0+$/, '');
    var lead = e === 0 ? '0' : '1', exp = e === 0 ? -1022 : e - 1023;
    return (v < 0 ? '-' : '') + '0x' + lead + (mant ? '.' + mant : '') + 'p' + exp;
  }
  var api = { histogram: histogram, pretty: pretty, prettyCore: prettyCore, seqLen: seqLen, parseBreaks: parseBreaks, resolveBreaks: resolveBreaks, height: height, hexDouble: hexDouble, HH_DEFAULT: HH_DEFAULT, MAX_BINS: MAX_BINS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  var el = function (id) { return document.getElementById(id); };
  var panel = el('alm-parity-b2'); if (!panel) return;
  panel.className = 'panel'; panel.style.gridColumn = '1 / -1'; panel.style.minWidth = '0';
  panel.setAttribute('aria-labelledby', 'b2-title');
  panel.innerHTML = '<h2 id="b2-title">Marginal histograms (as metafor plot.gosh.rma xhist / yhist)</h2>' +
    '<p>Histograms of the estimate and I² over the same subset fits as the summary above, binned exactly as R <code>hist()</code> ' +
    '(right-closed intervals, lowest value included, probability density). Subsets overlap, so bars are not independent observations. ' +
    'Drawn as separate panels; the scatter above is unchanged.</p>' +
    '<p><label><input id="b2-xhist" type="checkbox" checked> Estimate histogram (xhist)</label> ' +
    '<label><input id="b2-yhist" type="checkbox" checked> I² histogram (yhist)</label></p>' +
    '<p><label>Estimate breaks <input id="b2-xbreaks" type="text" placeholder="Sturges" aria-describedby="b2-breaks-help"></label> ' +
    '<label>I² breaks <input id="b2-ybreaks" type="text" placeholder="Sturges" aria-describedby="b2-breaks-help"></label></p>' +
    '<p id="b2-breaks-help" class="hint">As <code>breaks</code> in R: blank or Sturges = R’s default pretty breaks; one number = suggested number of cells; ' +
    'two or more comma-separated numbers = the breakpoints (sorted, as R does). At most ' + MAX_BINS.toLocaleString() + ' bins.</p>' +
    '<p><label>Histogram share hh <input id="b2-height" type="text" inputmode="decimal" value="' + HH_DEFAULT + '"></label> ' +
    '<span class="hint">share of the figure given to the histograms, as <code>hh</code>: one value, or two (estimate height, I² width); metafor default ' + HH_DEFAULT + '.</span></p>' +
    '<button id="b2-refresh" type="button">Refresh marginal histograms</button>' +
    '<p id="b2-status" role="status" aria-live="polite">Refresh to plot the current inputs.</p>' +
    '<p id="b2-error" role="alert"></p>' +
    '<div style="overflow:auto"><svg id="b2-x-plot" role="img" aria-label="Histogram of subset estimates" hidden></svg>' +
    '<svg id="b2-y-plot" role="img" aria-label="Histogram of subset I squared" hidden></svg></div>' +
    '<details><summary>Bin edges, counts and densities</summary><pre id="b2-bins" style="overflow:auto"></pre></details>' +
    '<p><button id="b2-json" type="button" disabled>Download reproducible histogram JSON</button> ' +
    '<button id="b2-r" type="button" disabled>Download R script (reproduces and checks these bins)</button></p>';
  var state = null, cache = null;
  var IDS = ['src', 'model', 'n-sample', 'b2-xbreaks', 'b2-ybreaks', 'b2-height'];
  function key() { return JSON.stringify(IDS.map(function (id) { return el(id) ? el(id).value : null; }).concat(['b2-xhist', 'b2-yhist'].map(function (id) { return el(id).checked; }))); }
  function clear(message, isError) {
    state = null;
    el('b2-status').textContent = isError ? 'No histogram shown.' : (message || 'Refresh to plot the current inputs.');
    el('b2-error').textContent = isError ? message : '';
    el('b2-bins').textContent = '';
    ['x', 'y'].forEach(function (axis) { var s = el('b2-' + axis + '-plot'); s.replaceChildren(); s.hidden = true; });
    el('b2-json').disabled = true; el('b2-r').disabled = true;
  }
  function svgNode(tag, attrs, text) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    if (text !== undefined) n.textContent = text; return n;
  }
  // Figure sizes follow the plot.gosh.rma layout: histogram : scatter = hh : (1 - hh) of the 600 x 420 scatter figure.
  function draw(axis, h, label, hhs, show) {
    var svg = el('b2-' + axis + '-plot'); svg.replaceChildren(); svg.hidden = !show; if (!show) return;
    var hh = axis === 'x' ? hhs[0] : hhs[1], ratio = hh / (1 - hh), W = axis === 'x' ? 600 : Math.max(40, Math.round(600 * ratio)), H = axis === 'x' ? Math.max(40, Math.round(420 * ratio)) : 420;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.dataset.hh = String(hh); svg.dataset.ratio = String(ratio);
    var b = h.breaks, lo = b[0], span = b[b.length - 1] - lo, max = Math.max.apply(null, h.density) || 1, pad = 18;
    h.counts.forEach(function (count, i) {
      var f0 = (b[i] - lo) / span, f1 = (b[i + 1] - lo) / span, g = h.density[i] / max, at;
      at = axis === 'x' ? { x: pad + (W - 2 * pad) * f0, width: Math.max(0, (W - 2 * pad) * (f1 - f0)), y: H - pad - (H - 2 * pad) * g, height: (H - 2 * pad) * g }
        : { y: H - pad - (H - 2 * pad) * f1, height: Math.max(0, (H - 2 * pad) * (f1 - f0)), x: pad, width: (W - 2 * pad) * g };
      at.fill = 'var(--accent, #4a7)'; at.stroke = 'var(--panel, #fff)'; at['data-count'] = count; at['data-density'] = h.density[i];
      var bar = svgNode('rect', at);
      bar.append(svgNode('title', {}, (i === 0 ? '[' : '(') + fmtv(b[i]) + ', ' + fmtv(b[i + 1]) + ']: ' + count + ' subsets; density ' + fmtv(h.density[i])));
      svg.append(bar);
    });
    svg.append(svgNode('text', { x: 4, y: 12, 'font-size': 11, fill: 'currentColor' }, label));
  }
  function refresh() {
    try {
      var hh = height(el('b2-height').value);
      var xs = parseBreaks(el('b2-xbreaks').value), ys = parseBreaks(el('b2-ybreaks').value);
      // The subset fits depend only on the page inputs: capture once per input set, re-bin for every setting.
      var ik = window.AlmGoshSummary.inputsKey();
      if (!cache || cache.key !== ik) { cache = null; cache = window.AlmGoshSummary.capture(); }
      var s = cache;
      var ex = s.rows.map(function (r) { return r.estimate; }), ei = s.rows.map(function (r) { return r.I2; });
      var xr = resolveBreaks(ex, xs), yr = resolveBreaks(ei, ys);
      var x = histogram(ex, xr.breaks), y = histogram(ei, yr.breaks);
      var show = { x: el('b2-xhist').checked, y: el('b2-yhist').checked };
      state = { key: key(), x: x, y: y, summary: s, settings: { hh: hh, xhist: show.x, yhist: show.y, xbreaks: xs, ybreaks: ys } };
      draw('x', x, 'Estimate (density)', hh, show.x); draw('y', y, 'I² % (density)', hh, show.y);
      el('b2-bins').textContent = JSON.stringify({ estimate: x, I2: y }, null, 1);
      el('b2-error').textContent = '';
      el('b2-status').textContent = s.n.toLocaleString() + ' subset fits' + (s.sampled
        ? ' from the page’s random draws (not metafor’s draws, so not metafor’s histogram).'
        : ' (all non-empty subsets, as metafor::gosh).') +
        ' Estimate: ' + (x.breaks.length - 1) + ' bins; I²: ' + (y.breaks.length - 1) + ' bins.' +
        (xr.sorted || yr.sorted ? ' Breakpoints were sorted into increasing order, as R does.' : '');
      el('b2-json').disabled = false; el('b2-r').disabled = false;
      return state;
    } catch (e) { clear('Refused: ' + e.message, true); return null; }
  }
  function current() {
    if (state && state.key !== key()) clear('Inputs or settings changed. Refresh marginal histograms.');
    return state;
  }
  function need() { var s = current(); if (!s) throw Error('Inputs or settings changed, or no current histogram. Refresh marginal histograms.'); return s; }
  function json() {
    var s = need();
    return JSON.stringify({ schema: 'allmeta-gosh-marginals-v1', implementation: 'gosh parity-b2 (hist.default + pretty port)',
      validatedAgainst: 'R 4.6.0, metafor 5.2.1, graphics::hist.default', userAgent: (typeof navigator === 'object' && navigator.userAgent) || null,
      inputs: { model: s.summary.model, k: s.summary.k, yi: s.summary.studies.map(function (t) { return t.yi; }), sei: s.summary.studies.map(function (t) { return t.sei; }),
        draws: el('n-sample').value, sampled: s.summary.sampled },
      settings: s.settings, subsets: s.summary.rows.map(function (r) { return { members: r.members, estimate: r.estimate, I2: r.I2 }; }),
      histograms: { estimate: s.x, I2: s.y } }, null, 1) + '\n';
  }
  function rBreaks(spec, h) { return spec.kind === 'edges' ? 'c(' + h.breaks.map(hexDouble).join(', ') + ')' : spec.kind === 'count' ? String(spec.n) : '"Sturges"'; }
  // R script: refits the same subsets with metafor, bins them with hist(), stops if any bin differs, then draws plot.gosh.rma.
  // No user text (labels) is written into it: numbers are exact hexadecimal literals.
  function rScript() {
    var s = need(), m = s.summary, st = s.settings;
    var L = ['# GOSH marginal histograms exported by Ahmadmeta gosh. Run in R with metafor installed.',
      'library(metafor)', 'cat("metafor", as.character(packageVersion("metafor")), "\\n")',
      'yi  <- c(' + m.studies.map(function (t) { return hexDouble(t.yi); }).join(', ') + ')',
      'sei <- c(' + m.studies.map(function (t) { return hexDouble(t.sei); }).join(', ') + ')',
      'res <- rma(yi, sei = sei, method = "' + (m.model === 'DL' ? 'DL' : 'FE') + '")'];
    if (!m.sampled) {
      L.push('g <- gosh(res, progbar = FALSE)  # all ' + m.n + ' non-empty subsets, as the page', 'est <- g$res$estimate; i2 <- g$res$I2');
    } else {
      L.push('# The page drew its own random subsets (not metafor\'s); refit exactly those memberships.',
        'members <- list(' + m.rows.map(function (r) { return 'c(' + r.members.join(',') + ')'; }).join(', ') + ')',
        'fits <- lapply(members, function(i) rma(yi[i], sei = sei[i], method = res$method))',
        'est <- sapply(fits, function(f) c(f$beta)); i2 <- sapply(fits, function(f) f$I2)');
    }
    L.push('hx <- hist(est, breaks = ' + rBreaks(st.xbreaks, s.x) + ', plot = FALSE)',
      'hy <- hist(i2, breaks = ' + rBreaks(st.ybreaks, s.y) + ', plot = FALSE)',
      'stopifnot(identical(as.numeric(hx$counts), c(' + s.x.counts.join(', ') + ')), identical(as.numeric(hy$counts), c(' + s.y.counts.join(', ') + ')))',
      'cat("bin counts match the page\\n")');
    if (!m.sampled) L.push('plot(g, xhist = ' + (st.xhist ? 'TRUE' : 'FALSE') + ', yhist = ' + (st.yhist ? 'TRUE' : 'FALSE') + ', hh = ' + (st.hh[0] === st.hh[1] ? String(st.hh[0]) : 'c(' + st.hh[0] + ', ' + st.hh[1] + ')') +
      ', breaks = list(' + rBreaks(st.xbreaks, s.x) + ', ' + rBreaks(st.ybreaks, s.y) + '))');
    return L.join('\n') + '\n';
  }
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type })), a = document.createElement('a');
    a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  el('b2-refresh').addEventListener('click', refresh);
  ['b2-xhist', 'b2-yhist'].forEach(function (id) { el(id).addEventListener('change', function () { if (state) refresh(); }); });
  IDS.forEach(function (id) { var n = el(id); if (!n) return; ['input', 'change'].forEach(function (ev) { n.addEventListener(ev, function () { if (state) clear('Inputs or settings changed. Refresh marginal histograms.'); }); }); });
  [['b2-json', json, 'gosh-marginals.json', 'application/json'], ['b2-r', rScript, 'gosh-marginals.R', 'text/plain']].forEach(function (d) {
    el(d[0]).addEventListener('click', function () { var t; try { t = d[1](); } catch (e) { clear(e.message); return; } download(d[2], t, d[3]); });
  });
  var cards = el('m-n');
  if (cards && typeof MutationObserver === 'function') new MutationObserver(function () { current(); }).observe(cards, { childList: true, characterData: true, subtree: true });
  if (typeof setInterval === 'function') setInterval(function () { if (state) current(); }, 1000);
  // A getter must be defined on the exported object itself (Object.assign would copy its value once, at load).
  var pub = Object.assign({}, api, { refresh: refresh, clear: clear, json: json, rScript: rScript });
  Object.defineProperty(pub, 'state', { get: function () { return current(); }, enumerable: true });
  window.AlmGoshParityB2 = pub;
})();
