/* Index plots, influence table and Baujat options for the influence page (parity batch 1).
 * Pure drawing/formatting of values the page has already computed: no statistic is calculated here except the
 * reference lines, whose definitions are Viechtbauer & Cheung (2010) and the metafor 5.2-1 help pages. No metafor code.
 * Plot contract: marks carry data-i (0-based) and data-value (shortest round-trip double); lines data-line, data-value;
 * axes data-lo, data-hi, data-scale. On a log axis positions are linear in log(value); data-lo/hi stay in data units.
 */
(function (global) {
  'use strict';
  var keys = ['rstudent', 'dffits', 'cook', 'covr', 'tau2del', 'qedel', 'hat', 'weight', 'dfbetas'];
  var fields = ['resid', 'dffits', 'cooksD', 'covRatio', 'loo_tau2', 'loo_Q', 'hat', 'weight', 'dfbetas'];
  var names = ['Studentized deleted residuals', 'DFFITS', "Cook's distance", 'Covariance ratio', 'Leave-one-out tau-squared', 'Leave-one-out Q', 'Hat values', 'Weights in %', 'DFBETAS'];
  var columns = ['rstudent_z', 'dffits', 'cooks_d', 'cov_ratio', 'tau2_del', 'qe_del', 'hat', 'weight_percent', 'dfbetas'];
  var PANELS = keys.map(function (key, i) { return { key: key, id: 'par-idx-' + key, title: names[i] + ' (index plot)', field: fields[i], ylab: names[i] }; });
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function attrs(o) { return Object.keys(o).map(function (k) { return ' ' + k + '="' + esc(o[k]) + '"'; }).join(''); }
  // A printed study name longer than this is shortened with an ellipsis; the full name stays in a title (and in every data attribute and export).
  var SHOW = 60;
  function short(v) { var a = Array.from(String(v)); return a.length > SHOW ? a.slice(0, SHOW - 1).join('') + '…' : String(v); }
  function line(o) { return '<line' + attrs(o) + '/>'; }
  function text(s, o) { return '<text' + attrs(Object.assign({ fill: 'currentColor' }, o)) + '>' + esc(s) + '</text>'; }
  function linesFor(key, full, k) {
    var t = 3 * Math.sqrt(1 / (k - 1));
    var all = { rstudent: [['zero', 0], ['lower', -1.959963984540054], ['upper', 1.959963984540054]], dffits: [['zero', 0], ['lower', -t], ['upper', t]], cook: [['cutoff', 0.4549364231195727]], covr: [['one', 1]], tau2del: [['full', full.tau2]], qedel: [['full', full.Q], ['df', full.df]], hat: [['mean', 1 / k], ['cutoff', 3 / k]], weight: [['mean', 100 / k]], dfbetas: [['zero', 0], ['lower', -1], ['upper', 1]] };
    if (!all[key]) throw new Error('Unknown panel: ' + key);
    return all[key].map(function (x) { return { name: x[0], value: x[1] }; });
  }
  function limits(values, log) {
    var a = values.filter(function (v) { return Number.isFinite(v) && (!log || v > 0); }).map(function (v) { return log ? Math.log(v) : v; });
    if (!a.length) return log ? [1, Math.E] : [0, 1];
    var lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), r = hi - lo;
    if (!Number.isFinite(r)) throw new Error('values too large to draw');
    if (r < 1e-290 || r <= 1e-9 * (log ? Math.max(1, Math.abs(lo), Math.abs(hi)) : Math.max(Math.abs(lo), Math.abs(hi)))) {
      var v = lo / 2 + hi / 2, pad = v === 0 ? 1 : Math.max(0.05 * Math.abs(v), 1e-290);
      lo = v - pad; hi = v + pad;
    } else { lo -= r * 0.04; hi += r * 0.04; }
    return log ? [Math.exp(lo), Math.exp(hi)] : [lo, hi];
  }
  function panelModel(key, diag, full, options) {
    options = options || {};
    var p = PANELS.find(function (p) { return p.key === key; });
    if (!p) throw new Error('Unknown panel: ' + key);
    var log = key === 'covr' && options.logcov !== false;
    var m = Object.assign({}, p, { k: diag.length, scale: log ? 'log' : 'linear', label: options.label || 'number', marks: [], lines: linesFor(key, full, diag.length), missing: [], labels: [] });
    diag.forEach(function (d, i) {
      var label = options.label === 'name' ? String(d.label) : String(i + 1), value = d[p.field];
      m.labels.push(label);
      if (!Number.isFinite(value) || (log && value <= 0)) m.missing.push(i);
      else m.marks.push({ i: i, value: value, label: label, name: String(d.label), influential: !!d.influential });
    });
    m.lines = m.lines.filter(function (l) { return Number.isFinite(l.value) && (!log || l.value > 0); });
    var lim = limits(m.marks.map(function (d) { return d.value; }).concat(m.lines.map(function (l) { return l.value; })), log);
    m.lo = lim[0]; m.hi = lim[1]; return m;
  }
  function ticks(lo, hi, log) {
    var out = [], e, v;
    if (log && hi / lo > 20) {
      for (e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
        [1, 2, 5].forEach(function (n) { var v = n * Math.pow(10, e); if (v >= lo && v <= hi) out.push(v); });
      }
      if (out.length > 7) { var stride = Math.ceil(out.length / 7); out = out.filter(function (_, i) { return i % stride === 0; }); }
    } else {
      var raw = (hi - lo) / 5, power = Math.pow(10, Math.floor(Math.log10(raw))), ratio = raw / power;
      var step = (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10) * power;
      if (!(step > 0) || !Number.isFinite(lo / step) || !Number.isFinite(hi / step)) return [lo, hi];
      for (var i = Math.ceil(lo / step), n = 0; i <= Math.floor(hi / step) && n < 20; i++, n++) {
        v = Number((i * step).toPrecision(15)); if (v >= lo && v <= hi) out.push(v === 0 ? 0 : v);
      }
    }
    return out.length >= 2 ? out : [lo, hi];
  }
  function tickText(v) {
    if (v === 0) return '0';
    if (Math.abs(v) < 1e-6 || Math.abs(v) >= 1e12) return v.toExponential();
    for (var d = 0; d <= 20; d++) { var s = v.toFixed(d); if (Number(s) === v) return s; }
    return String(v);
  }
  // Tooltip number: 6 significant figures, trailing zeros trimmed; numerical residue (the diagnostics are
  // unit-free, so |v| < 1e-12) prints as an unsigned 0 rather than -2.48e-16.
  function tipNum(v) {
    if (!Number.isFinite(v)) return String(v);
    return Math.abs(v) < 1e-12 ? '0' : String(Number(v.toPrecision(6)));
  }
  function position(v, lo, hi, p0, p1, log) {
    if (log) { v = Math.log(v); lo = Math.log(lo); hi = Math.log(hi); }
    return p0 + (v - lo) / (hi - lo) * (p1 - p0);
  }
  function axis(a, lo, hi, log, p0, p1, fixed, values, labels, rotate) {
    var x = a === 'x';
    var s = '<g class="par-axis"' + attrs({ 'data-axis': a, 'data-lo': lo, 'data-hi': hi, 'data-scale': log ? 'log' : 'linear' }) + '>';
    s += line({ class: 'par-axis-line', 'data-axis': a, x1: x ? p0 : fixed, y1: x ? fixed : p0, x2: x ? p1 : fixed, y2: x ? fixed : p1, stroke: 'currentColor' });
    (values || ticks(lo, hi, log)).forEach(function (v, i) {
      var p = position(v, lo, hi, p0, p1, log);
      s += '<g class="par-tick"' + attrs({ 'data-axis': a, 'data-tick': v }) + '>';
      s += line({ x1: x ? p : fixed, y1: x ? fixed : p, x2: x ? p : fixed - 5, y2: x ? fixed + 5 : p, stroke: 'currentColor' });
      var at = { x: x ? p : fixed - 8, y: x ? fixed + 18 : p, 'text-anchor': x ? 'middle' : 'end', 'dominant-baseline': 'central' };
      if (rotate) { at.transform = 'rotate(-90 ' + p + ' ' + (fixed + 10) + ')'; at.y = fixed + 10; at['text-anchor'] = 'end'; }
      var lab = labels ? String(labels[i]) : tickText(v), shown = short(lab);
      s += (shown !== lab ? '<title>' + esc(lab) + '</title>' : '') + text(shown, at) + '</g>';
    });
    return s + '</g>';
  }
  function shape(infl) { return infl ? '<path d="M 0 -5 L 5 0 L 0 5 L -5 0 Z" fill="var(--flag)"/>' : '<circle cx="0" cy="0" r="4" fill="var(--accent)"/>'; }
  function note(missing, y) { return missing.length ? text('x: ' + missing.map(function (i) { return i + 1; }).join(', ') + ' undefined, not drawn', { class: 'par-note', x: 70, y: y }) : ''; }
  function renderPanel(m) {
    var width = Math.max(600, 90 + 16 * m.k), bottom = m.label === 'name' ? Math.max(40, 16 + 7 * Math.max.apply(null, m.labels.map(function (s) { return short(s).length; }).concat([0]))) : 40;
    var height = 30 + 170 + bottom + 25, right = width - 20, y0 = 200, y1 = 30, log = m.scale === 'log';
    var xp = function (i) { return position(i + 1, 0.5, m.k + 0.5, 70, right, false); };
    var yp = function (v) { return position(v, m.lo, m.hi, y0, y1, log); };
    var s = '<title>' + esc(m.title) + '</title>';
    s += axis('x', 0.5, m.k + 0.5, false, 70, right, y0, m.labels.map(function (_, i) { return i + 1; }), m.labels, m.label === 'name');
    s += axis('y', m.lo, m.hi, log, y0, y1, 70);
    s += text('Study', { x: (70 + right) / 2, y: height - 20, 'text-anchor': 'middle' });
    s += text(m.ylab, { x: 15, y: 115, transform: 'rotate(-90 15 115)', 'text-anchor': 'middle' });
    m.lines.forEach(function (l) { s += line({ class: 'par-line', 'data-line': l.name, 'data-value': l.value, x1: 70, y1: yp(l.value), x2: right, y2: yp(l.value), stroke: 'var(--warn)', 'stroke-dasharray': '5 4' }); });
    var run = [];
    function flush() { if (run.length >= 2) s += '<path class="par-conn"' + attrs({ d: run.map(function (d, i) { return (i ? 'L ' : 'M ') + xp(d.i) + ' ' + yp(d.value); }).join(' '), fill: 'none', stroke: 'var(--accent)' }) + '/>'; run = []; }
    m.marks.forEach(function (d) { if (run.length && d.i !== run[run.length - 1].i + 1) flush(); run.push(d); }); flush();
    m.marks.forEach(function (d) { s += '<g class="par-mark"' + attrs({ 'data-i': d.i, 'data-value': d.value, 'data-label': d.label, 'data-influential': d.influential, transform: 'translate(' + xp(d.i) + ' ' + yp(d.value) + ')' }) + '><title>' + esc(d.name + ': ' + tipNum(d.value)) + '</title>' + shape(d.influential) + '</g>'; });
    s += note(m.missing, height - 5);
    return { viewBox: '0 0 ' + width + ' ' + height, width: width, height: height, inner: s };
  }
  function baujatModel(bj, diag, options) {
    options = options || {};
    var m = { symbol: options.symbol || 'number', xlab: options.xlab || 'Squared Pearson residual', ylab: options.ylab || 'Influence on overall result', grid: !!options.grid, marks: [], missing: [] };
    diag.forEach(function (d, i) { var x = bj.x[i], y = bj.y[i]; if (!Number.isFinite(x) || !Number.isFinite(y)) m.missing.push(i); else m.marks.push({ i: i, x: x, y: y, value: y, name: String(d.label), label: m.symbol === 'label' ? String(d.label) : String(i + 1), influential: !!d.influential }); });
    m.xlim = options.xlim ? options.xlim.slice() : limits(m.marks.map(function (d) { return d.x; }), false);
    m.ylim = options.ylim ? options.ylim.slice() : limits(m.marks.map(function (d) { return d.y; }), false);
    return m;
  }
  function renderBaujat(m) {
    var xp = function (v) { return position(v, m.xlim[0], m.xlim[1], 70, 580, false); }, yp = function (v) { return position(v, m.ylim[0], m.ylim[1], 260, 30, false); };
    var s = '<title>Baujat plot</title>' + axis('x', m.xlim[0], m.xlim[1], false, 70, 580, 260) + axis('y', m.ylim[0], m.ylim[1], false, 260, 30, 70);
    s += text(m.xlab, { x: 325, y: 300, 'text-anchor': 'middle' }) + text(m.ylab, { x: 15, y: 145, transform: 'rotate(-90 15 145)', 'text-anchor': 'middle' });
    s += '<defs><clipPath id="par-baujat-clip"><path d="M 70 30 H 580 V 260 H 70 Z"/></clipPath></defs><g clip-path="url(#par-baujat-clip)">';
    if (m.grid) {
      ticks(m.xlim[0], m.xlim[1], false).forEach(function (v) { s += line({ class: 'par-grid', x1: xp(v), x2: xp(v), y1: 30, y2: 260, stroke: 'currentColor', opacity: 0.2 }); });
      ticks(m.ylim[0], m.ylim[1], false).forEach(function (v) { s += line({ class: 'par-grid', x1: 70, x2: 580, y1: yp(v), y2: yp(v), stroke: 'currentColor', opacity: 0.2 }); });
    }
    m.marks.forEach(function (d) { s += '<g class="par-mark"' + attrs({ 'data-i': d.i, 'data-x': d.x, 'data-y': d.y, 'data-value': d.y, 'data-label': d.label, 'data-influential': d.influential, transform: 'translate(' + xp(d.x) + ' ' + yp(d.y) + ')' }) + '><title>' + esc(d.name + ': ' + tipNum(d.x) + ', ' + tipNum(d.y)) + '</title>' + (m.symbol === 'point' ? shape(false) : text(short(d.label), { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central' })) + '</g>'; });
    return { viewBox: '0 0 600 320', width: 600, height: 320, inner: s + '</g>' + note(m.missing, 317) };
  }
  function parseDigits(s) { s = String(s).trim(); if (!/^\d+$/.test(s) || Number(s) > 12) throw new Error('digits must be an integer from 0 to 12'); return Number(s); }
  function parseLimits(s, axisName) {
    s = String(s).trim(); if (!s) return null;
    var parts = s.split(','), decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    var a = parts.map(function (p) { return Number(p.trim()); }), span = a[1] - a[0];
    if (parts.length !== 2 || !parts.every(function (p) { return decimal.test(p.trim()); }) || !a.every(Number.isFinite) || !Number.isFinite(span) || !(span > 1e-290) || !(span > 1e-9 * Math.max(Math.abs(a[0]), Math.abs(a[1])))) throw new Error(axisName + ' limits must be finite decimal min, max with a meaningful positive span');
    return a;
  }
  function tableHtml(diag, options) {
    options = options || {}; var digits = parseDigits(options.digits === undefined ? 4 : options.digits);
    var s = '<caption>Influence diagnostics' + (options.infonly ? ' (influential studies only)' : '') + '; * = influential</caption><thead><tr><th scope="col">Study</th>' + columns.concat(['influential']).map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>', count = 0;
    diag.forEach(function (d, i) { if (options.infonly && !d.influential) return; count++; var name = String(d.label), shown = short(name); s += '<tr data-i="' + i + '"><th scope="row"' + (shown !== name ? attrs({ title: name, 'aria-label': name }) : '') + '>' + esc(shown) + '</th>'; fields.forEach(function (f, j) { var v = d[f], ok = Number.isFinite(v); s += '<td data-key="' + columns[j] + '" data-value="' + (ok ? String(v) : '') + '">' + (ok ? v.toFixed(digits) : '-') + '</td>'; }); s += '<td data-key="influential" data-value="' + !!d.influential + '">' + (d.influential ? '*' : '') + '</td></tr>'; });
    return s + (count ? '' : '<tr><td colspan="11">No influential studies</td></tr>') + '</tbody>';
  }
  function clean(v) { if (typeof v === 'number') return Number.isFinite(v) ? v : null; if (v === undefined) return null; if (Array.isArray(v)) return v.map(clean); if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = clean(v[k]); }); return o; } return v; }
  function exportObject(state) {
    var d = state.diag, f = state.full, retained = state.lines || d.map(function (_, i) { return i + 1; }), lines = {};
    keys.forEach(function (k) { lines[k] = linesFor(k, f, d.length); });
    return clean({ schema: 'influence-parity-v1', batches: [1], app_version: state.version, input: d.map(function (r, i) { return { study: r.label, index: i + 1, yi: r.te, sei: r.se, input_line: retained[i] }; }), model: { method: 'REML', test: 'z', level: 95, weights_kind: 'std', tau2_kind: 'estimated', transform: 'none', k: d.length, dropped_rows: [], estimate: f.mu, se: f.seMu, stat: f.z, test_df: null, p: f.p, ci_lb: f.ciLo, ci_ub: f.ciHi, tau2: f.tau2, I2: f.I2, H2: f.H2, Q: f.Q, Qp: f.Qp, Q_df: f.df, user_weights: null, fixed_tau2: null, retained_input_lines: retained }, options: state.options, lines: lines, studies: d.map(function (r, i) { var row = { study: r.label, index: i + 1 }; columns.forEach(function (c, j) { row[c] = r[fields[j]]; }); row.influential = !!r.influential; row.baujat_x = state.baujat.x[i]; row.baujat_y = state.baujat.y[i]; return row; }), not_in_this_batch: ['rstudent_resid', 'rstudent_se', 'rstandard_resid', 'rstandard_se', 'rstandard_z', 'cond_resid', 'cond_se', 'cond_z',
      'response', 'pearson', 'radial_x', 'radial_z', 'qq_theoretical', 'qq_sample', 'se_tau2', 'tau', 'leave-one-out table', 'cluster', 'transform', 'matrices'] });
  }
  function csv(obj, cell) { var cols = ['study', 'index'].concat(columns, ['influential', 'baujat_x', 'baujat_y']); return [cols.join(',')].concat(obj.studies.map(function (r) { return cols.map(function (c) { return cell(r[c]); }).join(','); })).join('\r\n') + '\r\n'; }
  // ---- DOM part ---------------------------------------------------------------------------
  // host: { getFull, getDiag, getRows, getBaujat, csvCell, download, buildR, isLocked, version }.
  // Reads the page's finished results; never writes into an existing element.
  function attach(host) {
    var $ = function (id) { return document.getElementById(id); };
    var root = $('par-panel');
    if (!root) return null;
    var current = null; // { src, lines } of the analysis these results belong to; null = nothing to show
    var NOT_RUN = 'Run the analysis first.';

    function wipe() {
      PANELS.forEach(function (p) { var s = $(p.id); s.innerHTML = ''; s.removeAttribute('viewBox'); s.style.width = ''; s.parentNode.hidden = true; });
      $('par-baujat').innerHTML = ''; $('par-baujat').removeAttribute('viewBox');
      $('par-infl-table').innerHTML = '';
      $('par-idx-note').textContent = '';
    }
    function options() {
      var text = function (id) { return $(id).value; };
      return {
        panels: PANELS.map(function (p) { return p.key; }).filter(function (k) {
          return Array.prototype.some.call($('par-idx-select').options, function (o) { return o.selected && o.value === k; }); }),
        logcov: $('par-idx-logcov').checked, label: text('par-idx-label'), infonly: $('par-idx-infonly').checked,
        digits: parseDigits(text('par-digits')),
        baujat: { symbol: text('par-baujat-symbol'), xlim: parseLimits(text('par-baujat-xlim'), 'x'), ylim: parseLimits(text('par-baujat-ylim'), 'y'),
          xlab: text('par-baujat-xlab').trim(), ylab: text('par-baujat-ylab').trim(), grid: $('par-baujat-grid').checked }
      };
    }
    // The results shown must belong to the text in the input box.
    function ready() { return !!current && $('src').value === current.src && !!host.getDiag() && !!host.getFull(); }
    function state() {
      if (!ready()) throw new Error(NOT_RUN);
      return { diag: host.getDiag(), full: host.getFull(), baujat: host.getBaujat(), lines: current.lines, options: options(), version: host.version() };
    }
    function render() {
      wipe();
      if (!ready()) { $('par-idx-note').textContent = NOT_RUN; return; }
      var s;
      try { s = state(); } catch (e) { $('par-idx-note').textContent = 'Not drawn: ' + e.message; return; }
      var notes = [];
      var note = function (name, missing) { if (missing.length) notes.push(name + ': x ' + missing.map(function (i) { return i + 1; }).join(', ') + ' undefined, not drawn.'); };
      PANELS.forEach(function (p) {
        if (s.options.panels.indexOf(p.key) < 0) return;
        var m = panelModel(p.key, s.diag, s.full, s.options), r = renderPanel(m), svg = $(p.id);
        svg.setAttribute('viewBox', r.viewBox); svg.innerHTML = r.inner; svg.style.width = r.width > 600 ? r.width + 'px' : '';
        svg.style.maxWidth = r.width > 600 ? 'none' : '';
        svg.parentNode.hidden = false; note(p.title, m.missing);
      });
      $('par-infl-table').innerHTML = tableHtml(s.diag, s.options);
      var bm = baujatModel(s.baujat, s.diag, s.options.baujat), b = renderBaujat(bm);
      $('par-baujat').setAttribute('viewBox', b.viewBox); $('par-baujat').innerHTML = b.inner; note('Baujat plot', bm.missing);
      if (!s.options.panels.length) notes.push('No index plot selected.');
      $('par-idx-note').textContent = notes.join(' ');
    }
    function safeRender() {
      try { render(); } catch (e) { current = null; wipe(); $('par-idx-note').textContent = 'Not drawn: ' + e.message; }
    }
    function clear() { current = null; wipe(); }
    function update() {
      clear();
      if (host.isLocked()) return; // corpus replay: nothing to show for its temporary inputs
      var src = $('src').value, lines = [];
      src.split(/\r?\n/).forEach(function (l, i) { if (l.trim()) lines.push(i + 1); });
      if (lines.length !== host.getRows().length) return;
      current = { src: src, lines: lines };
      safeRender();
    }
    // Replay of the published corpus: keep what was shown, put it back afterwards.
    function saved() { return current && { src: current.src, lines: current.lines.slice() }; }
    function restore(was) { current = was || null; safeRender(); }

    // Any edit of the input clears the new results until the analysis is run again.
    ['input', 'change'].forEach(function (type) {
      document.addEventListener(type, function (e) {
        if (e.target.id === 'src' && current && e.target.value !== current.src) { clear(); $('par-idx-note').textContent = NOT_RUN; }
      }, true);
      root.addEventListener(type, function (e) { if (/^par-/.test(e.target.id)) safeRender(); });
    });
    function exporter(id, name, type, make) {
      $(id).addEventListener('click', function () {
        try { host.download(make(), name, type); } catch (e) { $('par-idx-note').textContent = 'Not exported: ' + e.message; }
      });
    }
    var parity = function () { return exportObject(state()); };
    global.__almInfluenceParity = parity;
    exporter('par-export-json', 'influence-parity.json', 'application/json', function () { return JSON.stringify(parity(), null, 2) + '\n'; });
    exporter('par-export-csv', 'influence-parity-studies.csv', 'text/csv', function () { return csv(parity(), host.csvCell); });
    exporter('par-export-r', 'influence-parity.R', 'text/plain', function () { return host.buildR(parity()); });
    // Mounted on first opening, so that the page's own download list is created exactly as before.
    root.addEventListener('toggle', function () {
      var mount = root.querySelector('.par-plot-mount');
      if (!root.open || !mount || mount.firstChild || !global.alm || !global.alm.plotExport) return;
      global.alm.plotExport({ target: mount, basename: 'influence-parity',
        plots: PANELS.map(function (p) { return { id: p.key, name: p.title, getSvg: function () { return drawn(p.id, p.title); } }; })
          .concat([{ id: 'baujat', name: 'Baujat plot (options)', getSvg: function () { return drawn('par-baujat', 'Baujat plot (options)'); } }]) });
    });
    function drawn(id, title) {
      var svg = $(id);
      if (!svg.getAttribute('viewBox')) throw new Error(title + ' is not drawn');
      return svg;
    }
    return { update: update, clear: clear, saved: saved, restore: restore };
  }

  var api = { PANELS: PANELS, linesFor: linesFor, panelModel: panelModel, renderPanel: renderPanel, baujatModel: baujatModel, renderBaujat: renderBaujat, parseDigits: parseDigits, parseLimits: parseLimits, tableHtml: tableHtml, exportObject: exportObject, csv: csv, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmInfluenceOptions = api;
})(typeof window !== 'undefined' ? window : typeof global !== 'undefined' ? global : this);
