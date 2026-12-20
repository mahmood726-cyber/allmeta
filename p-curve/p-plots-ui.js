/* p-curve page, "Albatross and Schweder-Spjotvoll plots" panel (#alm-pplots): own table of p-values and sample sizes,
 * p-plots.js for the numbers (the R package metap 1.14: albatros(), schweder()), two SVG pictures, a table of the lines,
 * R code and a CSV download. Results clear whenever an input of the panel changes. Nothing else on the page is touched. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var P = window.AlmPPlots, host = document.getElementById('alm-pplots');
  if (!P || !host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  var NS = 'http://www.w3.org/2000/svg', NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, finite = Number.isFinite;
  function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
  function sv(tag, attrs, text) { var e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
  function refuse(m) { throw Object.assign(new Error(m), { refusal: true }); }
  function show(v) { return !finite(v) ? '—' : v === 0 ? '0' : Math.abs(v) >= 1e-4 ? String(Number(v.toPrecision(5))) : v.toExponential(3); }
  var EXAMPLE = 'p n\n0.01365 46\n0.3488 50\n0.00001101 75\n0.4078 87\n0.00001511 60\n0.004164 60\n0.01898 61\n0.1688 37\n0.4497 40\n0.05844 44\n0.6595 30\n0.0927 29\n0.7657 44\n0.05844 29\n0.0000873 77\n0.3093 39\n0.3587 37\n0.5986 25\n0.3658 95\n0.9031 62\n0.816 37\n0.9292 99';
  var COLS = { p: 'p', pval: 'p', pvalue: 'p', 'p-value': 'p', n: 'n', size: 'n', sign: 'sign', direction: 'sign', dir: 'sign' };

  host.setAttribute('aria-labelledby', 'pp-title');
  host.append(el('h2', { id: 'pp-title' }, 'Albatross and Schweder–Spjøtvoll plots'));
  host.append(el('p', { id: 'pp-note', class: 'hint' }, 'Separate from the p-curve above, with its own data. The albatross plot shows the p-value of each study against its sample size, with contours of constant effect size, for when studies report too little for a meta-analysis (Harrison et al. 2017). ' +
    'The Schweder–Spjøtvoll plot shows the p-values in order: true null hypotheses fall on a straight line, and its slope estimates how many there are. The numbers are those of the R package metap (albatros, schweder).'));
  var data = el('textarea', { id: 'pp-data', rows: '8', spellcheck: 'false', 'aria-describedby': 'pp-data-hint', style: 'width:100%;max-width:100%;box-sizing:border-box;font-family:monospace' }); data.value = EXAMPLE;
  var dl = el('label', { for: 'pp-data' }); dl.append(el('span', {}, 'p-values and sample sizes, one study per line')); host.append(dl, data);
  host.append(el('p', { id: 'pp-data-hint', class: 'hint' }, 'Each line: the p-value, then the total sample size. A first line may name the columns: p, n, sign (+ or −, the direction of the effect, needed for two-sided p-values). Decimal points, not commas. The example is the exercise-training data of metap (dat.metap$zhang), rounded.'));
  var ctl = el('div', { role: 'group', 'aria-label': 'Plot options', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));gap:.6rem;margin:.5rem 0' });
  function field(id, label, node) { var l = el('label', { for: id }); l.append(el('span', {}, label), node); node.id = id; node.style.maxWidth = '100%'; ctl.append(l); return node; }
  function select(opts) { var s = el('select'); opts.forEach(function (o) { s.append(el('option', { value: o[0] }, o[1])); }); return s; }
  var sided = field('pp-sided', 'p-values are', select([['one', 'One-sided, small = effect in the tested direction (metap)'], ['two', 'Two-sided, with a direction column (sign)']]));
  var type = field('pp-type', 'Contours of', select([['smd', 'Standardised mean difference'], ['or', 'Odds ratio'], ['corr', 'Correlation (Fisher z, metap)'], ['beta', 'Correlation or standardised beta (Harrison eq. 7)'], ['none', 'No contours']]));
  var vals = field('pp-vals', 'Contour values', el('input', { type: 'text', value: '0.25, 0.5, 1', autocomplete: 'off' }));
  var yscale = field('pp-yscale', 'Scale for the sample size', select([['sqrt', 'Square root (metap default)'], ['classic', '(log10 n)², as the Stata version'], ['n', 'n']]));
  var frac = field('pp-frac', 'Least-squares line: fraction of the largest p (empty = none)', el('input', { type: 'text', value: '0.5', inputmode: 'decimal', autocomplete: 'off' }));
  host.append(ctl);
  var actions = el('div', { class: 'actions' }), run = el('button', { type: 'button', id: 'pp-run', class: 'primary' }, 'Draw the plots'), csvB = el('button', { type: 'button', id: 'pp-csv', disabled: '' }, 'Download plot data (CSV)');
  actions.append(run, csvB); host.append(actions);
  var status = el('p', { id: 'pp-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.'), notes = el('p', { id: 'pp-notes', class: 'hint', hidden: '' }); host.append(status, notes);
  var out = el('div', { id: 'pp-out', hidden: '' }); host.append(out);
  var two = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr));gap:.8rem' }); out.append(two);
  var figA = el('figure', { style: 'margin:0;min-width:0' }), figS = el('figure', { style: 'margin:0;min-width:0' }); two.append(figA, figS);
  var svgA = sv('svg', { id: 'pp-albatross', viewBox: '0 0 520 400', role: 'img', 'aria-labelledby': 'pp-alb-cap', style: 'width:100%;height:auto;max-width:640px' });
  var svgS = sv('svg', { id: 'pp-schweder', viewBox: '0 0 520 400', role: 'img', 'aria-labelledby': 'pp-sch-cap', style: 'width:100%;height:auto;max-width:640px' });
  figA.append(svgA, el('figcaption', { id: 'pp-alb-cap', class: 'hint' }, '')); figS.append(svgS, el('figcaption', { id: 'pp-sch-cap', class: 'hint' }, ''));
  var wrap = el('div', { style: 'overflow-x:auto' }), tab = el('table', { id: 'pp-table', 'aria-label': 'Lines of the Schweder–Spjøtvoll plot and limits of the albatross plot' });
  tab.append(el('caption', {}, 'Numbers behind the plots')); var th = el('thead'), hr = el('tr'); ['Quantity', 'Value'].forEach(function (h) { hr.append(el('th', { scope: 'col', style: 'text-transform:none' }, h)); }); th.append(hr);
  var body = el('tbody', { id: 'pp-body' }); tab.append(th, body); wrap.append(tab); out.append(wrap);
  var det = el('details'); det.append(el('summary', {}, 'Equivalent R code (metap)')); var pre = el('pre', { id: 'pp-rcode', style: 'white-space:pre-wrap;overflow-x:auto;font-size:.8rem' }); det.append(pre); out.append(det);

  function read() {
    var lines = data.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l !== '' && l[0] !== '#'; });
    if (!lines.length) refuse('enter at least two studies, one per line.');
    var split = function (l) { return l.split(/[\s;]+|,\s+|,(?=[^\d])/).filter(function (t) { return t !== ''; }); };
    lines.forEach(function (l, i) { if (/\d,\d/.test(l)) refuse('line ' + (i + 1) + ' ("' + l + '") has a comma between digits. Write decimal points and separate the columns with spaces.'); });
    var cols = ['p', 'n'], first = split(lines[0]), start = 0;
    if (first.some(function (t) { return !NUM.test(t) && !/^[+\-−]$/.test(t); })) {
      cols = first.map(function (t) { var c = COLS[t.toLowerCase()]; if (!c) refuse('the heading "' + t + '" is not known (use p, n, sign).'); return c; });
      if (new Set(cols).size !== cols.length) refuse('a column is named twice in the heading line.');
      if (cols.indexOf('p') < 0) refuse('the heading line names no column "p".');
      start = 1;
    }
    var d = { p: [], n: [], sign: [], hasN: cols.indexOf('n') >= 0, hasSign: cols.indexOf('sign') >= 0 };
    for (var i = start; i < lines.length; i++) {
      var t = split(lines[i]), where = 'line ' + (i + 1) + ' ("' + lines[i] + '")';
      if (start === 0 && t.length === 1) { cols = ['p']; d.hasN = false; }
      if (t.length !== cols.length) refuse(where + ' has ' + t.length + ' values, but ' + cols.length + (cols.length === 1 ? ' column is' : ' columns are') + ' expected (' + cols.join(', ') + ').');
      t.forEach(function (tok, j) {
        var c = cols[j];
        if (c === 'sign') { var s = tok === '+' || tok === '1' || tok === '+1' ? 1 : tok === '-' || tok === '−' || tok === '-1' ? -1 : 0; if (!s) refuse(where + ': the direction must be + or - (or 1 / -1).'); d.sign.push(s); return; }
        if (!NUM.test(tok)) refuse(where + ': "' + tok + '" is not a plain number.');
        var v = Number(tok);
        if (c === 'p' && !(v >= 0 && v <= 1)) refuse(where + ': a p-value must be between 0 and 1.');
        if (c === 'n' && !(v > 0)) refuse(where + ': the sample size must be positive.');
        d[c].push(v);
      });
    }
    if (d.p.length < 2) refuse('enter at least two studies.');
    return d;
  }
  function readVals() {
    var t = vals.value.trim(); if (/\d,\d/.test(t)) refuse('separate the contour values with a comma and a space or with spaces (0.25, 0.5), and write decimal points.');
    var a = t.split(/[\s,;]+/).filter(function (x) { return x !== ''; });
    if (!a.length) refuse('give at least one contour value, or choose "No contours".');
    return a.map(function (x) { if (!NUM.test(x)) refuse('contour value "' + x + '" is not a plain number.'); return Number(x); });
  }

  var W = 520, H = 400, M = { l: 56, r: 16, t: 14, b: 58 };
  function frame(svg, title, xl, yl, xticks, yticks, xlab, ylab) {
    svg.replaceChildren(sv('title', {}, title));
    var sx = function (x) { return M.l + (x - xl[0]) / (xl[1] - xl[0]) * (W - M.l - M.r); }, sy = function (y) { return H - M.b - (y - yl[0]) / (yl[1] - yl[0]) * (H - M.t - M.b); };
    var id = svg.id + '-clip', defs = sv('defs'), cp = sv('clipPath', { id: id }); cp.append(sv('rect', { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b })); defs.append(cp); svg.append(defs);
    svg.append(sv('rect', { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: 'none', stroke: 'currentColor', 'stroke-width': '1' }));
    var lastX = -Infinity;
    xticks.slice().sort(function (u, v) { return u.at - v.at; }).forEach(function (t) { if (t.at < xl[0] - 1e-9 || t.at > xl[1] + 1e-9) return; var x = sx(t.at); svg.append(sv('line', { x1: x, x2: x, y1: H - M.b, y2: H - M.b + 5, stroke: 'currentColor' }));
      if (x - lastX < 26) return; lastX = x; svg.append(sv('text', { x: x, y: H - M.b + 17, 'text-anchor': 'middle', 'font-size': '10', fill: 'currentColor' }, t.label)); });
    var lastY = Infinity;
    yticks.forEach(function (t) { if (t.at < yl[0] - 1e-9 || t.at > yl[1] + 1e-9) return; var y = sy(t.at); svg.append(sv('line', { x1: M.l - 5, x2: M.l, y1: y, y2: y, stroke: 'currentColor' }));
      if (lastY - y < 11) return; lastY = y; svg.append(sv('text', { x: M.l - 8, y: y + 3.5, 'text-anchor': 'end', 'font-size': '10', fill: 'currentColor' }, t.label)); });
    svg.append(sv('text', { x: (M.l + W - M.r) / 2, y: H - 8, 'text-anchor': 'middle', 'font-size': '12', fill: 'currentColor' }, xlab));
    svg.append(sv('text', { x: 14, y: (M.t + H - M.b) / 2, 'text-anchor': 'middle', 'font-size': '12', fill: 'currentColor', transform: 'rotate(-90 14 ' + (M.t + H - M.b) / 2 + ')' }, ylab));
    return { sx: sx, sy: sy, clip: 'url(#' + id + ')' };
  }
  var DASH = ['', '6 3', '2 3', '8 3 2 3', '1 2', '10 4'];
  function drawAlbatross(a) {
    var f = frame(svgA, 'Albatross plot', a.xlims, a.ylims, a.xticks, a.yticks, a.sided === 'two' ? 'Two-sided p-value, by direction of the effect' : 'One-sided p-value (right: in the tested direction; left: against it)', 'Sample size');
    svgA.append(sv('line', { x1: f.sx(0), x2: f.sx(0), y1: M.t, y2: H - M.b, stroke: 'currentColor', 'stroke-opacity': '0.35', 'stroke-dasharray': '3 3' }));
    a.contours.forEach(function (c, i) {
      [1, -1].forEach(function (side) {
        var pts = c.points.filter(function (q) { return finite(q.y); }).map(function (q) { return f.sx(side * q.x).toFixed(2) + ',' + Math.max(-2000, Math.min(4000, f.sy(q.y))).toFixed(2); }).join(' ');
        svgA.append(sv('polyline', { points: pts, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-dasharray': DASH[i % DASH.length], 'clip-path': f.clip, 'data-contour': String(c.value), 'data-side': side > 0 ? 'right' : 'left' }));
      });
      var q = c.points.find(function (z) { return finite(z.y) && z.y >= a.ylims[1]; }) || c.points[c.points.length - 1], lx = Math.min(W - M.r - 4, f.sx(q.x)), ly = Math.max(M.t + 10 + i * 0, Math.min(H - M.b - 4, f.sy(Math.min(q.y, a.ylims[1])) + 11));
      svgA.append(sv('text', { x: lx - 3, y: ly, 'text-anchor': 'end', 'font-size': '10', fill: 'currentColor', 'data-contour-label': String(c.value) }, String(c.value)));
    });
    a.points.forEach(function (q) { var c = sv('circle', { cx: f.sx(q.x).toFixed(2), cy: f.sy(q.y).toFixed(2), r: '4', fill: 'var(--accent, #2a6f97)', 'fill-opacity': '0.75', stroke: 'currentColor', 'stroke-width': '0.6', 'clip-path': f.clip, 'data-study': String(q.study + 1), 'data-x': String(q.x), 'data-y': String(q.y) });
      c.append(sv('title', {}, 'Study ' + (q.study + 1) + ': p = ' + q.p + ', n = ' + q.n)); svgA.append(c); });
    document.getElementById('pp-alb-cap').textContent = 'Albatross plot: ' + a.points.length + ' studies' + (a.contours.length ? '; contours for ' + P.CONTOURS[a.type].label + ' ' + a.contours.map(function (c) { return c.value; }).join(', ') + ' (computed at every position; line styles in that order: solid, dashed, dotted)' : '') + '.';
  }
  function drawSchweder(s) {
    var k = s.k, xt = [], step = Math.max(1, Math.ceil((k + 1) / 10)), i; for (i = 0; i <= k + 1; i += step) xt.push({ at: i, label: String(i) });
    var f = frame(svgS, 'Schweder–Spjøtvoll plot', [0, k + 1], [0, 1], xt, [0, 0.2, 0.4, 0.6, 0.8, 1].map(function (v) { return { at: v, label: String(v) }; }), 'Rank of p (1 = smallest)', 'p');
    var line = function (L, dash, key) { svgS.append(sv('line', { x1: f.sx(0), y1: f.sy(L.a), x2: f.sx(k + 1), y2: f.sy(L.a + L.b * (k + 1)), stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-dasharray': dash, 'clip-path': f.clip, 'data-line': key })); };
    line(s.bh, '', 'bh'); if (s.ls) line(s.ls, '2 3', 'ls');
    s.p.forEach(function (v, j) { svgS.append(sv('circle', { cx: f.sx(s.x[j]).toFixed(2), cy: f.sy(v).toFixed(2), r: '3.5', fill: 'var(--accent, #2a6f97)', 'fill-opacity': '0.75', stroke: 'currentColor', 'stroke-width': '0.6', 'data-rank': String(s.x[j]), 'data-p': String(v) })); });
    document.getElementById('pp-sch-cap').textContent = 'Schweder–Spjøtvoll plot of ' + k + ' p-values. Solid: lowest-slope line of Benjamini and Hochberg' + (s.ls ? '; dotted: least-squares line through (' + (k + 1) + ', 1) from the ' + s.ls.used + ' largest p-values' : '') + '.';
  }

  var last = null, key = null, inputs = [data, vals, frac], selects = [sided, type, yscale];
  var currentKey = function () { return inputs.concat(selects).map(function (x) { return x.value; }).join('\u0001'); };
  function clear(msg) { last = null; key = null; out.hidden = true; notes.hidden = true; notes.textContent = ''; csvB.disabled = true; status.textContent = msg; }
  function row(k, label, v) { var tr = el('tr'); tr.append(el('th', { scope: 'row', style: 'text-transform:none' }, label)); var td = el('td', { 'data-key': k }, show(v)); if (finite(v)) td.setAttribute('data-value', String(v)); tr.append(td); body.append(tr); }
  function calculate() {
    var d, a = null, s, fr = null, nt = [];
    key = currentKey();
    try {
      d = read();
      var two2 = sided.value === 'two';
      if (two2 && !d.hasSign) refuse('two-sided p-values need a direction for every study: add a heading line "p n sign" and + or - on each line.');
      var ft = frac.value.trim();
      if (ft !== '') { if (/^\d+,\d+$/.test(ft)) refuse('write the fraction with a decimal point, not a comma.'); if (!NUM.test(ft)) refuse('the fraction must be a number above 0 and at most 1, or empty.'); fr = Number(ft); }
      var p1 = two2 ? d.p.map(function (v, i) { return d.sign[i] > 0 ? v / 2 : 1 - v / 2; }) : d.p;
      try { s = P.schweder(p1, { frac: fr }); }
      catch (e2) {                                     // the least-squares line cannot be fitted: draw the rest and say why
        if (!e2.refusal || fr === null || !(fr > 0 && fr <= 1) || !/^The (least-squares line cannot|fraction is too small)/.test(e2.message)) throw e2;
        s = P.schweder(p1, { frac: null }); nt.push('No least-squares line: ' + e2.message.replace(/^The least-squares line cannot be fitted: n/, 'n').replace(/^The fraction/, 'the fraction')); fr = null;
      }
      if (d.hasN) a = P.albatross(d.p, d.n, { sided: sided.value, sign: d.sign, yscale: yscale.value, type: type.value === 'none' ? null : type.value, contvals: type.value === 'none' ? [] : readVals() });
      else nt.push('No sample sizes: only the Schweder–Spjøtvoll plot is drawn.');
    } catch (e) { clear('Not calculated: ' + (e.refusal ? e.message : 'unexpected error (' + e.message + ').')); return null; }
    last = { d: d, a: a, s: s, frac: fr };
    body.replaceChildren();
    figA.hidden = !a; if (a) drawAlbatross(a);
    drawSchweder(s);
    row('k', 'p-values plotted (Schweder–Spjøtvoll)', s.k);
    row('bh.b', 'Lowest-slope line: slope', s.bh.b); row('bh.a', 'Lowest-slope line: intercept', s.bh.a); row('bh.nulls', 'Estimated number of true null hypotheses (1 / slope, at most all)', s.bh.nulls);
    if (s.ls) { row('ls.b', 'Least-squares line: slope', s.ls.b); row('ls.a', 'Least-squares line: intercept', s.ls.a); row('ls.used', 'Least-squares line: p-values used', s.ls.used); row('ls.nulls', 'Estimated number of true null hypotheses (1 / slope, at most all)', s.ls.nulls); }
    if (a) { row('alb.n', 'Studies on the albatross plot', a.points.length); row('alb.xlim', 'Albatross plot: p-value at the edge of the axis', Math.pow(10, -a.xlims[1])); row('alb.xmax', 'Albatross plot: axis limit in plotting units', a.xlims[1]); row('alb.ymin', 'Albatross plot: lower limit (transformed)', a.ylims[0]); row('alb.ymax', 'Albatross plot: upper limit (transformed)', a.ylims[1]);
      a.contours.forEach(function (c) { var pr = sided.value === 'two' ? 0.05 : 0.025; row('alb.contour.' + c.value, 'Contour ' + c.value + ': sample size at ' + (sided.value === 'two' ? 'two-sided p = 0.05' : 'one-sided p = 0.025'), P.contourN(a.type, pr, c.value, sided.value)); }); }
    nt = nt.concat(a ? a.notes : [], s.notes);
    if (two2) nt.push('For the Schweder–Spjøtvoll plot the two-sided p-values were turned into one-sided ones with their direction.');
    notes.textContent = nt.join(' '); notes.hidden = !nt.length;
    pre.textContent = P.rCode(d.hasN ? d : { p: d.p, sign: d.sign }, a, s, { frac: fr, twoSided: two2 });
    out.hidden = false; csvB.disabled = false;
    status.textContent = 'Calculated for ' + d.p.length + ' studies.';
    return last;
  }
  run.addEventListener('click', calculate);
  csvB.addEventListener('click', function () {
    if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return; }
    var url = URL.createObjectURL(new Blob([P.csv(last.a, last.s)], { type: 'text/csv' })), a = el('a', { href: url, download: 'p-value-plots.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  });
  var stale = function () { if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
  inputs.forEach(function (x) { x.addEventListener('input', stale); }); selects.forEach(function (x) { x.addEventListener('change', stale); });
  type.addEventListener('change', function () { var dv = { smd: '0.25, 0.5, 1', or: '1.5, 2, 4', corr: '0.25, 0.5, 0.8', beta: '0.1, 0.25, 0.5' }[type.value]; if (dv) vals.value = dv; vals.disabled = type.value === 'none'; stale(); });
  P.panel = { calculate: calculate, last: function () { return last; }, read: read };
})();
