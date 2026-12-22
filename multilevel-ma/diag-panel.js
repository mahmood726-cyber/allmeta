/* multilevel-ma/diag-panel.js: the "Influence of single studies" panel (#alm-mldiag).
 * Leaves each study out in turn and refits the multilevel model (che-engine.js, AlmCHE.diagnostics): estimate
 * without the study, Cook's distance, DFBETAS, the deleted-residual test of the study as an outlier, and its
 * share of the weight. In R: cooks.distance, dfbetas, rstudent, rstandard (cluster = study) and hatvalues of
 * metafor::rma.mv. Reads the Effect sizes box as the main analysis does; the tables above are not touched. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  var finite = Number.isFinite;
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function show(v) {
    if (!finite(v)) return 'not available';
    if (v === 0) return '0';
    return Math.abs(v) >= 1e-4 ? Number(v.toPrecision(5)).toString() : v.toExponential(3);
  }
  function showP(p) { return !finite(p) ? 'not available' : p < 1e-4 ? p.toExponential(2) : Number(p.toPrecision(4)).toString(); }
  var FLAG = { Cook: "Cook's distance above 0.455", DFBETAS: 'DFBETAS beyond ±1', outlier: 'outlier test significant after Bonferroni correction' };

  function mount() {
    var host = document.getElementById('alm-mldiag'), src = document.getElementById('src'), E = root.AlmCHE;
    if (!host || !src || !E || host.dataset.mounted) return;
    host.dataset.mounted = '1';
    host.setAttribute('aria-labelledby', 'mldiag-title');
    host.append(el('h2', { id: 'mldiag-title' }, 'Influence of single studies (leave one study out)'));
    host.append(el('p', { id: 'mldiag-note' }, 'Optional, and separate from the tables above, which are unchanged. Each study is left out in turn with all its effect sizes and the model is fitted again, variances included. Cook’s distance and DFBETAS say how far the pooled estimate moves; the outlier test asks whether the study’s effect sizes fit the model estimated from the other studies. In R: cooks.distance, dfbetas and rstudent of metafor::rma.mv with cluster = study. With correlation 0 the model is the three-level model of this page; a correlation above 0 gives the correlated and hierarchical effects working model of the panel above.'));
    var controls = el('div', { role: 'group', 'aria-label': 'Study influence options', style: 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center' });
    var rho = el('input', { id: 'mldiag-rho', type: 'text', inputmode: 'decimal', value: '0', size: '5', 'aria-describedby': 'mldiag-note' });
    var model = el('select', { id: 'mldiag-model' });
    model.append(el('option', { value: 'CHE' }, 'Study and effect-size variances'), el('option', { value: 'CE' }, 'Study variance only'));
    var method = el('select', { id: 'mldiag-method' });
    method.append(el('option', { value: 'REML' }, 'REML (rma.mv default)'), el('option', { value: 'ML' }, 'Maximum likelihood (ML)'));
    var run = el('button', { type: 'button', id: 'mldiag-run' }, 'Calculate study influence');
    var dl = el('button', { type: 'button', id: 'mldiag-csv', disabled: '' }, 'Download study influence CSV');
    controls.append(el('label', { for: 'mldiag-rho' }, 'Assumed correlation within a study'), rho, el('label', { for: 'mldiag-model' }, 'Random effects'), model,
      el('label', { for: 'mldiag-method' }, 'Estimation'), method, run, dl);
    host.append(controls);
    var status = el('p', { id: 'mldiag-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.');
    var warn = el('p', { id: 'mldiag-warn', hidden: '' });
    host.append(status, warn);
    var wrap = el('div', { style: 'overflow-x:auto' }), t = el('table', { 'aria-label': 'Influence of each study' }), tr0 = el('tr'), th0 = el('thead'), body = el('tbody', { id: 'mldiag-body' });
    ['Study', 'Effect sizes', 'Share of weight', 'Estimate without it', 'CI lower', 'CI upper', 'Cook’s distance', 'DFBETAS', 'Outlier test X²', 'df', 'p', 'Flag'].forEach(function (h) { tr0.append(el('th', { scope: 'col' }, h)); });
    th0.append(tr0); t.append(el('caption', {}, 'Each row: the model fitted without that study'), th0, body); wrap.append(t); host.append(wrap);
    var details = el('details', { id: 'mldiag-r' }); details.append(el('summary', {}, 'Equivalent R code (metafor)'));
    var pre = el('pre', { id: 'mldiag-rcode', style: 'white-space:pre-wrap;font-size:.8rem' }); details.append(pre); host.append(details);

    var last = null, key = null;
    var currentKey = function () { return [src.value, rho.value, model.value, method.value].join('\u0000'); };
    function clear(msg) { last = null; key = null; body.replaceChildren(); pre.textContent = ''; dl.disabled = true; warn.hidden = true; warn.textContent = ''; status.textContent = msg; }
    function cell(tr, k, v, fmt) { var td = el('td', { 'data-key': k }, (fmt || show)(v)); if (finite(v)) td.setAttribute('data-value', String(v)); tr.append(td); }
    function readRho() {
      var s = rho.value.trim();
      if (/^[+-]?\d+,\d+$/.test(s)) throw Object.assign(new Error('Write the correlation with a decimal point (for example 0.6), not a comma.'), { refusal: true });
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) throw Object.assign(new Error('The assumed correlation must be a number of at least 0 and below 1 (0 for the three-level model of this page).'), { refusal: true });
      return Number(s);
    }
    function calculate() {
      var parse = root.__almMlmaParse;
      if (typeof parse !== 'function') { clear('Not calculated: the page parser is not available.'); return null; }
      var odd = []; src.value.split(/\r?\n/).forEach(function (l, i) { if (/[;\t]/.test(l)) odd.push(i + 1); });
      key = currentKey();
      if (odd.length) { clear('Not calculated: line ' + odd[0] + ' contains a semicolon or a tab. Write each row as study, effect, SE with commas between the fields and decimal points in the numbers.'); return null; }
      var dropped = [];
      src.value.trim().split(/\r?\n/).forEach(function (l, i) { if (l.trim() && parse(l).length === 0) dropped.push(i + 1); });
      // parseFloat accepts numeric prefixes: refuse malformed effect/SE tokens before fitting.
      var numRe = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, badNum = null;
      src.value.split(/\r?\n/).forEach(function (l, i) {
        if (badNum || !l.trim() || parse(l).length === 0) return;
        var parts = l.split(',').map(function (x) { return x.trim(); });
        [1, 2].forEach(function (j) { if (!badNum && !numRe.test(parts[j])) badNum = { line: i + 1, text: parts[j] }; });
      });
      if (badNum) { clear('Not calculated: line ' + badNum.line + ' has "' + badNum.text + '", which is not wholly a number (the effect and the SE must be plain numbers with a decimal point).'); return null; }
      var rows = parse(src.value).map(function (r) { return { cluster: r.study, y: r.te, v: r.se * r.se }; }), d;
      try { d = E.diagnostics(rows, { rho: readRho(), model: model.value, method: method.value }); }
      catch (e) { clear(e.refusal ? 'Not calculated: ' + e.message : 'Not calculated: unexpected error (' + e.message + ').'); return null; }
      last = d; body.replaceChildren();
      d.studies.forEach(function (x) {
        var tr = el('tr', { 'data-study': x.study }); tr.append(el('th', { scope: 'row' }, x.study));
        cell(tr, 'n', x.n); cell(tr, 'hat', x.hat);
        if (x.error) { tr.append(el('td', { colspan: '9', 'data-key': 'error' }, 'Cannot be fitted without this study: ' + x.error)); body.append(tr); return; }
        cell(tr, 'mu', x.deleted.mu); cell(tr, 'lower', x.deleted.lower); cell(tr, 'upper', x.deleted.upper); cell(tr, 'cook', x.cook); cell(tr, 'dfbetas', x.dfbetas);
        cell(tr, 'X2', x.deleted.X2); cell(tr, 'df', x.deleted.df); cell(tr, 'p', x.deleted.p, showP);
        tr.append(el('td', { 'data-key': 'flags' }, x.flags.map(function (f) { return FLAG[f]; }).join('; ')));
        body.append(tr);
      });
      var notes = [], flagged = d.studies.filter(function (x) { return x.flags.length; }), failed = d.studies.filter(function (x) { return x.error; });
      if (dropped.length) notes.push((dropped.length === 1 ? 'Row ' + dropped[0] + ' is' : 'Rows ' + dropped.join(', ') + ' are') + ' not read by the main analysis and ' + (dropped.length === 1 ? 'is' : 'are') + ' not used here either.');
      notes.push('With all ' + d.m + ' studies the estimate is ' + show(d.fit.mu) + ' (between-study variance ' + show(d.fit.tau2) + ', within-study variance ' + show(d.fit.omega2) + ').');
      d.studies.forEach(function (x) { if (x.partial) notes.push('Study ' + x.study + ': ' + x.partial); });
      notes.push(flagged.length ? 'Flagged: ' + flagged.map(function (x) { return x.study; }).join(', ') + '.' : 'No study is flagged.');
      notes.push('Flags: Cook’s distance above 0.455 (the median of chi-square with 1 df, the rule metafor uses for ordinary models), DFBETAS beyond ±1, or an outlier test with p below 0.05 divided by the number of studies tested, which is a convention of this page, not a rule of metafor (influence() flags nothing of the kind) (' + showP(d.bonferroni) + '). The rules are conventions, not tests of whether a study is wrong.');
      if (failed.length) notes.push('Not estimable without: ' + failed.map(function (x) { return x.study; }).join(', ') + '.');
      warn.textContent = notes.join(' '); warn.hidden = false;
      pre.textContent = E.rCallDiagnostics(rows, d.fit);
      dl.disabled = false;
      status.textContent = 'Calculated: ' + d.studies.length + ' studies left out in turn (' + d.fit.method + ', assumed correlation ' + d.fit.rho + ', k = ' + d.fit.k + ' effect sizes).';
      return d;
    }
    run.addEventListener('click', function () {
      status.textContent = 'Calculating…'; run.disabled = true;
      setTimeout(function () { try { calculate(); } finally { run.disabled = false; } }, 0);
    });
    dl.addEventListener('click', function () {
      if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return; }
      var url = URL.createObjectURL(new Blob([E.csvDiagnostics(last)], { type: 'text/csv' }));
      var a = el('a', { href: url, download: 'multilevel-study-influence.csv' }); document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    });
    var stale = function () { if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
    [src, rho].forEach(function (x) { x.addEventListener('input', stale); });
    [model, method].forEach(function (x) { x.addEventListener('change', stale); });
    setInterval(stale, 200); // programmatic edits (CSV upload, undo, URL restore) do not fire input events
    E.diagPanel = { calculate: calculate, last: function () { return last; } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
