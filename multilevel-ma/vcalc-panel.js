/* multilevel-ma/vcalc-panel.js: the "Covariance matrix from the structure of the estimates" panel (#alm-vcalc).
 * Own data box with a header line (study, yi, vi and any of subgroup, type, obs, grp1, grp2, time1, time2, w1, w2). Builds the
 * covariance matrix of the sampling errors as metafor::vcalc (or clubSandwich::impute_covariance_matrix) does (vcalc.js), shows
 * the correlation matrix of each study with a check that it is a valid one, and fits the multilevel model with that matrix
 * (che-engine.js) with model-based and cluster-robust (CR2) inference. Nothing above it is touched. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  var finite = Number.isFinite;
  function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
  function show(v) { if (!finite(v)) return '—'; if (v === 0) return '0'; return Math.abs(v) >= 1e-4 ? Number(v.toPrecision(5)).toString() : v.toExponential(3); }
  function refuse(m) { throw Object.assign(new Error(m), { refusal: true }); }
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, NUMERIC = { yi: 1, vi: 1, sei: 1, time1: 1, time2: 1, w1: 1, w2: 1 };
  var ALIAS = { study: 'study', cluster: 'study', yi: 'yi', effect: 'yi', vi: 'vi', variance: 'vi', sei: 'sei', se: 'sei', subgroup: 'subgroup', type: 'type', outcome: 'type', obs: 'obs', grp1: 'grp1', grp2: 'grp2',
    group1: 'grp1', group2: 'grp2', time1: 'time1', time: 'time1', time2: 'time2', w1: 'w1', w2: 'w2', n1: 'w1', n2: 'w2' };
  var EXAMPLE = 'study, yi, vi, grp1, grp2, w1, w2\nT1, 0.361, 0.05132, B, A, 40, 38\nT1, -0.414, 0.05013, C, A, 42, 38\nT2, 0.373, 0.07704, B, A, 25, 27\nT2, 0.406, 0.07037, C, A, 30, 27\nT2, 0.259, 0.07275, D, A, 28, 27\n' +
    'T3, 0.475, 0.03306, B, A, 60, 61\nT4, 0.299, 0.03923, B, A, 50, 52\nT4, -0.069, 0.03741, C, A, 55, 52\nT5, 0.465, 0.05887, B, A, 35, 33';

  /* Header line names the columns. Fields are split at tabs, else semicolons, else commas; numbers need decimal points. */
  function parseData(text) {
    var lines = text.split(/\r?\n/).map(function (l, i) { return { s: l, n: i + 1 }; }).filter(function (l) { return l.s.trim() !== ''; });
    if (lines.length < 2) refuse('Give a header line and at least two rows.');
    var head = lines[0].s, sep = head.indexOf('\t') >= 0 ? '\t' : head.indexOf(';') >= 0 ? ';' : ',';
    var cols = head.split(sep).map(function (h) { return h.trim().toLowerCase(); }), names = cols.map(function (h) { return Object.prototype.hasOwnProperty.call(ALIAS, h) ? ALIAS[h] : undefined; });
    cols.forEach(function (h, i) { if (!names[i]) refuse('Column "' + h + '" in the header line is not known. Use study, yi, vi (or sei), subgroup, type, obs, grp1, grp2, time1, time2, w1, w2.'); });
    names.forEach(function (nm, i) { if (names.indexOf(nm) !== i) refuse('The header line names "' + nm + '" twice.'); });
    if (names.indexOf('study') < 0) refuse('The header line needs a "study" column.');
    if (names.indexOf('vi') < 0 && names.indexOf('sei') < 0) refuse('The header line needs a "vi" (variance) or "sei" (standard error) column.');
    if (names.indexOf('vi') >= 0 && names.indexOf('sei') >= 0) refuse('Give either "vi" or "sei", not both.');
    var rows = lines.slice(1).map(function (l) {
      if (sep === ',' && /[;\t]/.test(l.s)) refuse('Line ' + l.n + ' contains a semicolon or a tab, but the header line is separated by commas.');
      var f = l.s.split(sep).map(function (x) { return x.trim(); });
      if (f.length !== names.length) refuse('Line ' + l.n + ' has ' + f.length + ' fields, the header line has ' + names.length + '.' + (sep === ',' && f.length > names.length ? ' Numbers must be written with a decimal point, not a comma.' : ''));
      var r = {};
      names.forEach(function (nm, i) {
        var x = f[i];
        if (x === '') refuse('Line ' + l.n + ': "' + nm + '" is empty.');
        if (NUMERIC[nm]) {
          if (/^[+-]?\d+,\d+$/.test(x)) refuse('Line ' + l.n + ': write "' + x + '" with a decimal point, not a comma.');
          if (!NUM.test(x)) refuse('Line ' + l.n + ': "' + nm + '" must be a number (found "' + x + '").');
          x = Number(x);
          if (!finite(x)) refuse('Line ' + l.n + ': "' + nm + '" must be finite.');
          if (nm === 'sei' && !(x > 0)) refuse('Line ' + l.n + ': the standard error must be positive.');
        }
        if (nm === 'study') r.cluster = x; else if (nm === 'yi') r.y = x; else if (nm === 'vi') r.v = x; else if (nm === 'sei') r.v = x * x; else r[nm] = x;
      });
      if (!(r.v > 0)) refuse('Line ' + l.n + ': the ' + (names.indexOf('sei') >= 0 ? 'standard error' : 'variance') + ' must be positive.');
      return r;
    });
    return { rows: rows, hasY: names.indexOf('yi') >= 0 };
  }
  /* A correlation table: first line = labels, then one line per label (label, values). Empty text = none. */
  function parseTable(text, what) {
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
    if (!lines.length) return null;
    var sep = lines[0].indexOf('\t') >= 0 ? '\t' : lines[0].indexOf(';') >= 0 ? ';' : ',';
    var names = lines[0].split(sep).map(function (x) { return x.trim(); }).filter(function (x, i) { return !(i === 0 && x === ''); });
    if (lines.length !== names.length + 1) refuse('The correlation table ' + what + ' needs a first line with the ' + names.length + ' labels and then one line per label.');
    var M = lines.slice(1).map(function (l, i) {
      var f = l.split(sep).map(function (x) { return x.trim(); });
      if (f.length !== names.length + 1 || f[0] !== names[i]) refuse('The correlation table ' + what + ': line ' + (i + 2) + ' must start with "' + names[i] + '" and then give ' + names.length + ' values.');
      return f.slice(1).map(function (x) { if (!NUM.test(x)) refuse('The correlation table ' + what + ': "' + x + '" is not a number written with a decimal point.'); return Number(x); });
    });
    return { names: names, matrix: M };
  }
  function readNum(input, what, lo, hi) {
    var s = input.value.trim();
    if (s === '') return undefined;
    if (/^[+-]?\d+,\d+$/.test(s)) refuse('Write ' + what + ' with a decimal point, not a comma.');
    if (!NUM.test(s) || !(Number(s) >= lo && Number(s) <= hi)) refuse(what.charAt(0).toUpperCase() + what.slice(1) + ' must be a number from ' + lo + ' to ' + hi + '.');
    return Number(s);
  }

  function mount() {
    var host = document.getElementById('alm-vcalc'), V = root.AlmVcalc, E = root.AlmCHE;
    if (!host || !V || !E || host.dataset.mounted) return;
    host.dataset.mounted = '1'; host.setAttribute('aria-labelledby', 'vc-title'); host.style.minWidth = '0';
    host.append(el('h2', { id: 'vc-title' }, 'Covariance matrix from the structure of the estimates'));
    host.append(el('p', { id: 'vc-note' }, 'Optional, with its own data box; nothing above is changed. Estimates from one study are correlated when they share a control group, come from the same participants at several times, or measure several outcomes. ' +
      'This panel builds the covariance matrix of their sampling errors from that structure, as metafor’s vcalc() does, checks that each study’s correlation matrix is a valid one, and fits the multilevel model with it. ' +
      'Columns: study, yi, vi (or sei), and any of: grp1 and grp2 (the two groups of a contrast; shared groups create correlation), w1 and w2 (their sizes), time1 and time2 (when each was measured; needs an autocorrelation), ' +
      'type (the outcome; needs a correlation between outcomes), obs (repeated estimates of one outcome; needs a correlation), subgroup (independent parts of a study).'));
    var src = el('textarea', { id: 'vc-src', rows: '10', 'aria-label': 'Estimates with their structure: header line, then one row per estimate', spellcheck: 'false', style: 'width:100%;max-width:100%;box-sizing:border-box;font-family:monospace' });
    src.value = EXAMPLE; host.append(src);
    var grid = el('div', { role: 'group', 'aria-label': 'Covariance matrix options', style: 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.5rem 0' });
    var mk = function (id, label, value, size) { var w = el('span', { id: id + '-wrap', style: 'display:inline-flex;gap:.3rem;align-items:center' }), i = el('input', { id: id, type: 'text', inputmode: 'decimal', value: value, size: String(size || 5) }); w.append(el('label', { for: id }, label), i); grid.append(w); return i; };
    var fn = el('select', { id: 'vc-fn', style: 'max-width:100%' });
    fn.append(el('option', { value: 'vcalc' }, 'metafor vcalc()'), el('option', { value: 'impute' }, 'clubSandwich impute_covariance_matrix()'));
    var fw = el('span', { style: 'display:inline-flex;gap:.3rem;align-items:center;flex-wrap:wrap' }); fw.append(el('label', { for: 'vc-fn' }, 'Rule'), fn); grid.append(fw);
    var rhoW = mk('vc-rho-w', 'Correlation between repeated estimates (obs)', ''), rhoB = mk('vc-rho-b', 'Correlation between outcomes (type)', ''), phi = mk('vc-phi', 'Autocorrelation per unit of time (phi)', '');
    var rr = mk('vc-r', 'Constant correlation (r)', '0.6'), ar1 = mk('vc-ar1', 'Autocorrelation (ar1, uses time1)', '');
    var chk = function (id, label) { var w = el('span', { id: id + '-wrap', style: 'display:inline-flex;gap:.3rem;align-items:center' }), i = el('input', { id: id, type: 'checkbox' }); w.append(i, el('label', { for: id }, label)); grid.append(w); return i; };
    var near = chk('vc-nearpd', 'Repair a correlation matrix that is not valid (nearest valid one)'), smooth = chk('vc-smooth', 'Use the mean variance within each study (smooth_vi)');
    host.append(grid);
    var det = el('details', { id: 'vc-tables' }); det.append(el('summary', {}, 'Correlation tables in place of single correlations (optional)'));
    det.append(el('p', {}, 'First line: the labels. Then one line per label: the label and its correlations. A table replaces the single correlation above it.'));
    var tabW = el('textarea', { id: 'vc-tab-w', rows: '4', 'aria-label': 'Correlation table between repeated estimates (labels of obs)', spellcheck: 'false', style: 'width:100%;max-width:100%;box-sizing:border-box;font-family:monospace' });
    var tabB = el('textarea', { id: 'vc-tab-b', rows: '4', 'aria-label': 'Correlation table between outcomes (labels of type)', spellcheck: 'false', style: 'width:100%;max-width:100%;box-sizing:border-box;font-family:monospace' });
    det.append(el('label', { for: 'vc-tab-w' }, 'Between repeated estimates (obs)'), tabW, el('label', { for: 'vc-tab-b' }, 'Between outcomes (type)'), tabB); host.append(det);
    var ctl = el('div', { role: 'group', 'aria-label': 'Model options', style: 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.5rem 0' });
    var model = el('select', { id: 'vc-model', style: 'max-width:100%' }); model.append(el('option', { value: 'CHE' }, 'Study and effect-size variances'), el('option', { value: 'CE' }, 'Study variance only'));
    var method = el('select', { id: 'vc-method' }); method.append(el('option', { value: 'REML' }, 'REML'), el('option', { value: 'ML' }, 'Maximum likelihood (ML)'));
    var level = el('select', { id: 'vc-level' }); [['0.95', '95%'], ['0.9', '90%'], ['0.99', '99%']].forEach(function (o) { level.append(el('option', { value: o[0] }, o[1])); });
    var run = el('button', { type: 'button', id: 'vc-run' }, 'Build covariance matrix and fit');
    var dlV = el('button', { type: 'button', id: 'vc-csv-v', disabled: '' }, 'Download covariance matrix (CSV)'), dlR = el('button', { type: 'button', id: 'vc-csv-r', disabled: '' }, 'Download correlation matrix (CSV)'), dlF = el('button', { type: 'button', id: 'vc-csv', disabled: '' }, 'Download results (CSV)');
    ctl.append(el('label', { for: 'vc-model' }, 'Random effects'), model, el('label', { for: 'vc-method' }, 'Estimation'), method, el('label', { for: 'vc-level' }, 'Confidence level'), level, run, dlV, dlR, dlF); host.append(ctl);
    var status = el('p', { id: 'vc-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.'), notes = el('p', { id: 'vc-notes', hidden: '' }); host.append(status, notes);
    var out = el('div', { id: 'vc-out', hidden: '' }); host.append(out);
    function table(id, label, heads) {
      var wrap = el('div', { style: 'overflow-x:auto' }), t = el('table', { 'aria-label': label }), tr = el('tr'), th = el('thead'), tb = el('tbody', { id: id });
      heads.forEach(function (h) { tr.append(el('th', { scope: 'col', style: 'text-transform:none' }, h)); }); th.append(tr); t.append(el('caption', {}, label), th, tb); wrap.append(t); out.append(wrap); return tb;
    }
    var cl = table('vc-clusters', 'Check of each study’s correlation matrix', ['Study', 'Estimates', 'Largest correlation', 'Smallest eigenvalue', 'Verdict', 'R’s check (warns if an eigenvalue ≤ 2.2e-16)']);
    var pick = el('select', { id: 'vc-show', style: 'max-width:100%' }), pw = el('p', {}); pw.append(el('label', { for: 'vc-show' }, 'Show the correlation matrix of study '), pick); out.append(pw);
    var matWrap = el('div', { style: 'overflow-x:auto' }), mat = el('table', { id: 'vc-rmat', 'aria-label': 'Correlation matrix of the chosen study' }); matWrap.append(mat); out.append(matWrap);
    var fitB = table('vc-fit', 'Pooled estimate with this covariance matrix', ['Standard error', 'Estimate', 'SE', 'df', 'Statistic', 'p', 'CI lower', 'CI upper']);
    var comp = table('vc-comp', 'Variance components', ['Quantity', 'Value']);
    var rdet = el('details', { id: 'vc-r-details' }); rdet.append(el('summary', {}, 'Equivalent R code (metafor, clubSandwich)')); var pre = el('pre', { id: 'vc-rcode', style: 'white-space:pre-wrap;overflow-x:auto;font-size:.8rem' }); rdet.append(pre); host.append(rdet);

    var last = null, key = null;
    var inputs = [src, rhoW, rhoB, phi, rr, ar1, tabW, tabB], selects = [fn, model, method, level, near, smooth];
    var currentKey = function () { return inputs.map(function (x) { return x.value; }).concat([fn.value, model.value, method.value, level.value, near.checked, smooth.checked]).join('\u0000'); };
    function layout() {
      var v = fn.value === 'vcalc';
      var vis = function (id, on) { var w = document.getElementById(id + '-wrap'); w.hidden = !on; w.style.display = on ? 'inline-flex' : 'none'; };
      ['vc-rho-w', 'vc-rho-b', 'vc-phi', 'vc-nearpd'].forEach(function (id) { vis(id, v); });
      ['vc-r', 'vc-ar1', 'vc-smooth'].forEach(function (id) { vis(id, !v); });
      det.hidden = !v;
    }
    function clear(msg) { last = null; key = null; out.hidden = true; notes.hidden = true; notes.textContent = ''; pre.textContent = ''; [dlV, dlR, dlF].forEach(function (b) { b.disabled = true; }); status.textContent = msg; }
    function cell(tr, k, v) { var td = el('td', { 'data-key': k }, /\.p$/.test(k) ? E.formatP(v) : show(v)); if (finite(v)) td.setAttribute('data-value', String(v)); tr.append(td); }
    function showMatrix() {
      mat.replaceChildren(); if (!last) return;
      var c = last.res.clusters[Number(pick.value)] || last.res.clusters[0], hr = el('tr'); hr.append(el('th', { scope: 'col', style: 'text-transform:none' }, 'Row'));
      c.idx.forEach(function (ix) { hr.append(el('th', { scope: 'col', style: 'text-transform:none' }, '#' + (ix + 1))); });
      var th = el('thead'); th.append(hr); var tb = el('tbody');
      c.R.forEach(function (r, a) { var tr = el('tr'); tr.append(el('th', { scope: 'row', style: 'text-transform:none' }, '#' + (c.idx[a] + 1))); r.forEach(function (x, b) { cell(tr, 'r.' + (c.idx[a] + 1) + '.' + (c.idx[b] + 1), x); }); tb.append(tr); });
      mat.append(el('caption', {}, 'Correlation matrix of ' + c.label + (c.repaired ? ' (after repair)' : '') + '; # = row of the data box'), th, tb);
    }
    function calculate() {
      var parsed, res, fit = null, fitErr = null, opts;
      key = currentKey();
      try {
        parsed = parseData(src.value);
        if (fn.value === 'vcalc') {
          opts = { nearpd: near.checked }; var tw = parseTable(tabW.value, 'between repeated estimates'), tb = parseTable(tabB.value, 'between outcomes');
          var a = tw || readNum(rhoW, 'the correlation between repeated estimates', -1, 1), b = tb || readNum(rhoB, 'the correlation between outcomes', -1, 1), p = readNum(phi, 'the autocorrelation', -1, 1);
          if (a !== undefined) opts.rhoWithin = a; if (b !== undefined) opts.rhoBetween = b; if (p !== undefined) opts.phi = p;
          res = V.build(parsed.rows, opts);
        } else res = V.impute(parsed.rows, { r: readNum(rr, 'the constant correlation', -1, 1), ar1: readNum(ar1, 'the autocorrelation', 0, 1), smooth: smooth.checked });
      } catch (e) { clear('Not calculated: ' + (e.refusal ? e.message : 'unexpected error (' + e.message + ').')); return null; }
      var fo = { V: res.V, model: model.value, method: method.value, level: Number(level.value) };
      if (parsed.hasY && res.usable) { try { fit = E.fit(parsed.rows, fo); } catch (e2) { fitErr = e2.refusal ? e2.message : 'unexpected error (' + e2.message + ').'; } }
      last = { res: res, fit: fit, rows: parsed.rows };
      cl.replaceChildren(); pick.replaceChildren(); fitB.replaceChildren(); comp.replaceChildren();
      res.clusters.forEach(function (c, i) {
        var tr = el('tr', { 'data-cluster': c.label }), mx = 0; c.R.forEach(function (r, a) { r.forEach(function (x, b) { if (a !== b && Math.abs(x) > Math.abs(mx)) mx = x; }); });
        tr.append(el('th', { scope: 'row', style: 'text-transform:none' }, c.label)); cell(tr, 'n', c.idx.length); cell(tr, 'maxcorr', c.idx.length > 1 ? mx : NaN); cell(tr, 'eigmin', c.repaired ? c.eigenMinAfter : c.eigenMin);
        tr.append(el('td', { 'data-key': 'status' }, c.repaired ? 'repaired (was ' + c.status + ')' : c.status), el('td', { 'data-key': 'pdR' }, !c.repaired && c.status === 'singular' ? 'rounding decides' : (c.repaired ? c.pdRAfter : c.pdR) ? 'passes' : 'warns'));
        cl.append(tr); pick.append(el('option', { value: String(i) }, c.label + ' (' + c.idx.length + ')'));
      });
      var firstMulti = res.clusters.findIndex(function (c) { return c.idx.length > 1; }); pick.value = String(Math.max(0, firstMulti)); showMatrix();
      if (fit) {
        [['cr2', 'Cluster-robust CR2, Satterthwaite df (clubSandwich)', fit.cr2], ['model', 'Model-based (rma.mv)', fit.modelBased]].forEach(function (x) {
          var tr = el('tr', { 'data-line': x[0] }), o = x[2]; tr.append(el('th', { scope: 'row', style: 'text-transform:none' }, x[1])); cell(tr, x[0] + '.mu', fit.mu); cell(tr, x[0] + '.se', o.se);
          if (o.df === undefined) tr.append(el('td', {}, '')); else cell(tr, x[0] + '.df', o.df);
          cell(tr, x[0] + '.stat', o.stat); cell(tr, x[0] + '.p', o.p); cell(tr, x[0] + '.lower', o.lower); cell(tr, x[0] + '.upper', o.upper); fitB.append(tr);
        });
        [['tau2', 'Between-study variance', fit.tau2], ['omega2', 'Within-study variance' + (fit.model === 'CE' ? ' (fixed at 0)' : ''), fit.omega2], ['logLik', fit.method === 'REML' ? 'Restricted log-likelihood' : 'Log-likelihood', fit.logLik], ['k', 'Effect sizes', fit.k], ['studies', 'Studies', fit.studies]].forEach(function (x) {
          var tr = el('tr'); tr.append(el('th', { scope: 'row', style: 'text-transform:none' }, x[1])); cell(tr, x[0], x[2]); comp.append(tr); });
      }
      var nt = res.notes.slice();
      if (!parsed.hasY) nt.push('No yi column: only the covariance matrix was built.');
      if (fitErr) nt.push('The model was not fitted: ' + fitErr);
      if (fit) nt = nt.concat(fit.notes);
      if (res.spec.subgroup && fit) nt.push('The subgroups make the sampling errors independent; the random effects and the robust standard error are still by study.');
      notes.textContent = nt.join(' '); notes.hidden = !nt.length;
      pre.textContent = V.rCode(parsed.rows, res, parsed.hasY ? fo : null);
      out.hidden = false; dlV.disabled = false; dlR.disabled = false; dlF.disabled = false;
      var nb = res.clusters.filter(function (c) { return c.status !== 'positive definite'; }).length;
      status.textContent = 'Calculated: ' + res.k + ' estimates in ' + res.clusters.length + (res.spec.subgroup && res.call === 'vcalc' ? ' study-subgroup blocks' : ' studies') + '; ' + (nb ? nb + ' correlation ' + (nb === 1 ? 'matrix is' : 'matrices are') + ' not valid' + (res.nearpd ? ' as entered (repaired)' : '') : 'every correlation matrix is valid') +
        (fit ? '; model fitted.' : parsed.hasY ? '; model not fitted.' : '.');
      return last;
    }
    run.addEventListener('click', function () { status.textContent = 'Calculating…'; run.disabled = true; setTimeout(function () { try { calculate(); } finally { run.disabled = false; } }, 0); });
    function download(text, name) { var url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 0); }
    var guard = function () { if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return false; } return true; };
    dlV.addEventListener('click', function () { if (guard()) download(V.csvMatrix(last.rows, last.res, 'V'), 'covariance-matrix.csv'); });
    dlR.addEventListener('click', function () { if (guard()) download(V.csvMatrix(last.rows, last.res, 'R'), 'correlation-matrix.csv'); });
    dlF.addEventListener('click', function () { if (guard()) download(V.csvFit(last.res, last.fit), 'covariance-structure-results.csv'); });
    pick.addEventListener('change', showMatrix);
    var stale = function () { if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
    inputs.forEach(function (x) { x.addEventListener('input', stale); });
    selects.forEach(function (x) { x.addEventListener('change', function () { layout(); stale(); }); });
    layout();
    V.panel = { calculate: calculate, last: function () { return last; }, parseData: parseData, parseTable: parseTable };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
