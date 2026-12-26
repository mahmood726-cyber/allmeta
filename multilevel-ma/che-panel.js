/* multilevel-ma/che-panel.js: the "Correlated and hierarchical effects" panel (#alm-che).
 * Reads the rows of the Effect sizes box exactly as the main analysis does (window.__almMlmaParse), fits the
 * working model of che-engine.js for the chosen assumed correlation, and shows the pooled estimate with the
 * cluster-robust (CR2) standard error, Satterthwaite degrees of freedom, the model-based and metafor robust()
 * lines, a table over a range of correlations, R code and a CSV. The tables above it are not touched. */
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
    if (!finite(v)) return String(v);
    if (v === 0) return '0';
    return Math.abs(v) >= 1e-4 ? Number(v.toPrecision(6)).toString() : v.toExponential(4);
  }
  function showP(p) { return !finite(p) ? String(p) : p < 1e-4 ? p.toExponential(2) : Number(p.toPrecision(4)).toString(); }
  var SENS = [0, 0.2, 0.4, 0.6, 0.8, 0.9];

  function mount() {
    var host = document.getElementById('alm-che'), src = document.getElementById('src'), E = root.AlmCHE;
    if (!host || !src || !E || host.dataset.mounted) return;
    host.dataset.mounted = '1';
    host.setAttribute('aria-labelledby', 'che-title');
    host.append(el('h2', { id: 'che-title' }, 'Correlated and hierarchical effects (robust variance estimation)'));
    host.append(el('p', { id: 'che-note' }, 'Optional, and separate from the tables above, which are unchanged. The three-level model above treats the effect sizes of one study as having independent sampling errors. When they come from the same participants they are correlated. This panel fits the working model of Pustejovsky and Tipton (2022): the sampling errors within a study share one assumed correlation, with a between-study and (CHE) a within-study variance, and reports the cluster-robust CR2 standard error with Satterthwaite degrees of freedom, which stays valid when the assumed correlation is wrong. In R: metafor::vcalc and rma.mv with random = ~ 1 | study/esid, then clubSandwich::coef_test(vcov = "CR2").'));
    var controls = el('div', { role: 'group', 'aria-label': 'Correlated effects options', style: 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center' });
    var rho = el('input', { id: 'che-rho', type: 'text', inputmode: 'decimal', value: '0.6', size: '5', 'aria-describedby': 'che-note' });
    var model = el('select', { id: 'che-model' });
    model.append(el('option', { value: 'CHE' }, 'CHE: study and effect-size variances'), el('option', { value: 'CE' }, 'CE: study variance only'));
    var method = el('select', { id: 'che-method' });
    method.append(el('option', { value: 'REML' }, 'REML (rma.mv default)'), el('option', { value: 'ML' }, 'Maximum likelihood (ML)'));
    var level = el('select', { id: 'che-level' });
    [['0.95', '95%'], ['0.9', '90%'], ['0.99', '99%']].forEach(function (o) { level.append(el('option', { value: o[0] }, o[1])); });
    var run = el('button', { type: 'button', id: 'che-run' }, 'Fit correlated effects model');
    var dl = el('button', { type: 'button', id: 'che-csv', disabled: '' }, 'Download correlated effects CSV');
    controls.append(el('label', { for: 'che-rho' }, 'Assumed correlation within a study'), rho, el('label', { for: 'che-model' }, 'Working model'), model,
      el('label', { for: 'che-method' }, 'Estimation'), method, el('label', { for: 'che-level' }, 'Confidence level'), level, run, dl);
    host.append(controls);
    var status = el('p', { id: 'che-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.');
    var warn = el('p', { id: 'che-warn', hidden: '' });
    host.append(status, warn);

    function table(id, label, heads) {
      var wrap = el('div', { style: 'overflow-x:auto' }), t = el('table', { 'aria-label': label }), tr = el('tr'), th = el('thead'), tb = el('tbody', { id: id });
      heads.forEach(function (h) { tr.append(el('th', { scope: 'col' }, h)); });
      th.append(tr); t.append(el('caption', {}, label), th, tb); wrap.append(t); host.append(wrap);
      return tb;
    }
    var body = table('che-body', 'Pooled estimate under the working model', ['Standard error', 'Estimate', 'SE', 'Test', 'df', 'Statistic', 'p', 'CI lower', 'CI upper']);
    var comp = table('che-comp', 'Variance components and fit', ['Quantity', 'Value']);
    var sens = table('che-sens', 'How the result depends on the assumed correlation', ['Correlation', 'Estimate', 'Between-study variance', 'Within-study variance', 'CR2 SE', 'df', 'CI lower', 'CI upper', 'p']);
    var details = el('details', { id: 'che-r' }); details.append(el('summary', {}, 'Equivalent R code (metafor + clubSandwich)'));
    var pre = el('pre', { id: 'che-rcode', style: 'white-space:pre-wrap;font-size:.8rem' }); details.append(pre); host.append(details);

    var last = null, lastSens = null, key = null;
    var currentKey = function () { return [src.value, rho.value, model.value, method.value, level.value].join('\u0000'); };
    function clear(msg) {
      last = null; lastSens = null; key = null; body.replaceChildren(); comp.replaceChildren(); sens.replaceChildren(); pre.textContent = '';
      dl.disabled = true; warn.hidden = true; warn.textContent = ''; status.textContent = msg;
    }
    function cell(tr, k, v, fmt) {
      var td = el('td', { 'data-key': k }, (fmt || show)(v));
      if (finite(v)) td.setAttribute('data-value', String(v));
      tr.append(td);
    }
    function readRho() {
      var s = rho.value.trim();
      if (/^[+-]?\d+,\d+$/.test(s)) throw Object.assign(new Error('Write the correlation with a decimal point (for example 0.6), not a comma.'), { refusal: true });
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) throw Object.assign(new Error('The assumed correlation must be a number of at least 0 and below 1 (for example 0.6).'), { refusal: true });
      return Number(s);
    }
    function calculate() {
      var parse = root.__almMlmaParse;
      if (typeof parse !== 'function') { clear('Not calculated: the page parser is not available.'); return null; }
      var parsed = parse(src.value), dropped = [];
      src.value.trim().split(/\r?\n/).forEach(function (l, i) { if (l.trim() && parse(l).length === 0) dropped.push(i + 1); });
      // The main parser uses parseFloat, which reads "0.2junk" as 0.2: this panel refuses a row whose effect or SE is not wholly a number.
      var numRe = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, badNum = null;
      src.value.trim().split(/\r?\n/).forEach(function (l, i) {
        if (badNum || !l.trim() || /[;\t]/.test(l) || parse(l).length === 0) return;
        var parts = l.split(',').map(function (x) { return x.trim(); });
        [1, 2].forEach(function (j) { if (!badNum && !numRe.test(parts[j])) badNum = { line: i + 1, text: parts[j] }; });
      });
      if (badNum) { clear('Not calculated: line ' + badNum.line + ' has "' + badNum.text + '", which is not wholly a number (the effect and the SE must be plain numbers with a decimal point).'); return null; }
      var rows = parsed.map(function (r) { return { cluster: r.study, y: r.te, v: r.se * r.se }; });
      var opts, r, sv;
      key = currentKey();
      // The box is read as comma-separated with decimal points. A semicolon or tab means another layout
      // (often decimal commas), which that reading would turn into wrong numbers without any error.
      var odd = []; src.value.split(/\r?\n/).forEach(function (l, i) { if (/[;\t]/.test(l)) odd.push(i + 1); });
      if (odd.length) { clear('Not calculated: line ' + odd[0] + ' contains a semicolon or a tab. Write each row as study, effect, SE with commas between the fields and decimal points in the numbers.'); return null; }
      try {
        opts = { rho: readRho(), model: model.value, method: method.value, level: Number(level.value) };
        r = E.fit(rows, opts);
        sv = E.sensitivity(rows, SENS.indexOf(opts.rho) < 0 ? SENS.concat([opts.rho]).sort(function (a, b) { return a - b; }) : SENS, opts);
      } catch (e) {
        if (!e.refusal) { clear('Not calculated: unexpected error (' + e.message + ').'); return null; }
        clear('Not calculated: ' + e.message); return null;
      }
      last = r; lastSens = sv;
      body.replaceChildren(); comp.replaceChildren(); sens.replaceChildren();
      [['cr2', 'Cluster-robust CR2, Satterthwaite df (clubSandwich)', r.cr2], ['cr1', 'Cluster-robust, df = studies − 1 (metafor robust)', r.cr1], ['model', 'Model-based (rma.mv)', r.modelBased]].forEach(function (x) {
        var tr = el('tr', { 'data-line': x[0] }), o = x[2]; tr.append(el('th', { scope: 'row' }, x[1]));
        cell(tr, x[0] + '.mu', r.mu); cell(tr, x[0] + '.se', o.se); tr.append(el('td', {}, o.test));
        if (o.df === undefined) tr.append(el('td', {}, '')); else cell(tr, x[0] + '.df', o.df);
        cell(tr, x[0] + '.stat', o.stat); cell(tr, x[0] + '.p', o.p, showP); cell(tr, x[0] + '.lower', o.lower); cell(tr, x[0] + '.upper', o.upper);
        body.append(tr);
      });
      var total = r.tau2 + r.omega2;
      [['tau2', 'Between-study variance', r.tau2], ['omega2', 'Within-study variance' + (r.model === 'CE' ? ' (fixed at 0 in the CE model)' : ''), r.omega2],
        ['tau', 'Between-study SD', Math.sqrt(r.tau2)], ['omega', 'Within-study SD', Math.sqrt(r.omega2)],
        ['icc', 'Share of the heterogeneity that is between studies', total > 0 ? r.tau2 / total : NaN],
        ['logLik', (r.method === 'REML' ? 'Restricted log-likelihood' : 'Log-likelihood'), r.logLik], ['k', 'Effect sizes', r.k], ['studies', 'Studies', r.studies]].forEach(function (x) {
        var tr = el('tr'); tr.append(el('th', { scope: 'row' }, x[1])); cell(tr, x[0], x[2]); comp.append(tr);
      });
      sv.forEach(function (x) {
        var tr = el('tr', { 'data-rho': String(x.rho) }); tr.append(el('th', { scope: 'row' }, String(x.rho) + (x.rho === r.rho ? ' (chosen)' : '')));
        if (x.error) { tr.append(el('td', { colspan: '8' }, 'Not fitted: ' + x.error)); sens.append(tr); return; }
        cell(tr, 'sens.mu', x.mu); cell(tr, 'sens.tau2', x.tau2); cell(tr, 'sens.omega2', x.omega2); cell(tr, 'sens.se', x.cr2.se); cell(tr, 'sens.df', x.cr2.df);
        cell(tr, 'sens.lower', x.cr2.lower); cell(tr, 'sens.upper', x.cr2.upper); cell(tr, 'sens.p', x.cr2.p, showP); sens.append(tr);
      });
      var notes = r.notes.slice();
      if (dropped.length) notes.unshift((dropped.length === 1 ? 'Row ' + dropped[0] + ' is' : 'Rows ' + dropped.join(', ') + ' are') + ' not read by the main analysis (it needs a study, a numeric effect and a positive SE) and ' + (dropped.length === 1 ? 'is' : 'are') + ' not used here either.');
      var fitted = sv.filter(function (x) { return !x.error; });
      if (fitted.length > 1) {
        var lo = Math.min.apply(null, fitted.map(function (x) { return x.mu; })), hi = Math.max.apply(null, fitted.map(function (x) { return x.mu; }));
        notes.push('Across the assumed correlations in the last table the estimate runs from ' + show(lo) + ' to ' + show(hi) + '.');
      }
      warn.textContent = notes.join(' '); warn.hidden = !notes.length;
      pre.textContent = E.rCall(rows, r);
      dl.disabled = false;
      status.textContent = 'Calculated: ' + r.model + ', ' + r.method + ', assumed correlation ' + r.rho + ', k = ' + r.k + ' effect sizes in ' + r.studies + ' studies.';
      return r;
    }
    run.addEventListener('click', function () {
      status.textContent = 'Calculating…'; run.disabled = true;
      setTimeout(function () { try { calculate(); } finally { run.disabled = false; } }, 0);
    });
    dl.addEventListener('click', function () {
      if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return; }
      var url = URL.createObjectURL(new Blob([E.csv(last, lastSens)], { type: 'text/csv' }));
      var a = el('a', { href: url, download: 'multilevel-correlated-effects.csv' }); document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    });
    var stale = function () { if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
    [src, rho].forEach(function (x) { x.addEventListener('input', stale); });
    [model, method, level].forEach(function (x) { x.addEventListener('change', stale); });
    setInterval(stale, 200); // programmatic edits (CSV upload, undo, URL restore) do not fire input events
    E.panel = { calculate: calculate, last: function () { return last; }, sensitivity: function () { return lastSens; } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
