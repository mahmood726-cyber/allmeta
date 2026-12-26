/* multilevel-ma/influence-panel.js: "Which study drives the result" panel (#alm-infl): leave-one-study-out Cook's
 * distance and DFBETAS for the REML three-level model, plus an orchard plot. Reads the Effect sizes box as the
 * page does (window.__almMlmaParse). The tables above it are not touched. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  var finite = Number.isFinite;
  function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
  var show = function (v) { return !finite(v) ? '-' : v === 0 ? '0' : Math.abs(v) >= 1e-4 ? Number(v.toPrecision(5)).toString() : v.toExponential(3); };

  function mount() {
    var host = document.getElementById('alm-infl'), src = document.getElementById('src'), E = root.AlmMlmaInfluence;
    if (!host || !src || !E || host.dataset.mounted) return;
    host.dataset.mounted = '1';
    host.setAttribute('aria-labelledby', 'infl-title');
    host.append(el('h2', { id: 'infl-title' }, 'Which study drives the result (leave-one-study-out) and orchard plot'));
    host.append(el('p', {}, 'Optional, and separate from the tables above, which are unchanged. The three-level REML model is refitted without each study in turn (both variance components re-estimated), as metafor::cooks.distance and dfbetas do with cluster = study. Cook\'s distance is the squared change in the pooled estimate in units of its full-data variance; DFBETAS is the same change in units of the standard error of the full-data estimate with the variance components held at their leave-one-out values (as metafor does). There is no agreed cut-off: read the largest values against the rest and look at the study. The orchard plot shows every effect, the pooled estimate with its 95% confidence interval and the 95% prediction interval (normal quantile, estimate plus or minus 1.96 times the square root of the variances).'));
    var run = el('button', { type: 'button', id: 'infl-run' }, 'Run leave-one-study-out');
    var dl = el('button', { type: 'button', id: 'infl-csv', disabled: '' }, 'Download influence CSV');
    host.append(el('div', { role: 'group', 'aria-label': 'Influence options' }), run, dl);
    var status = el('p', { id: 'infl-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.');
    var plot = el('div', { id: 'infl-orchard' });
    var wrap = el('div', { style: 'overflow-x:auto' }), t = el('table', { 'aria-label': 'Leave-one-study-out influence' }), th = el('thead'), tr = el('tr'), tb = el('tbody', { id: 'infl-body' });
    ['Study left out', 'Effects', 'Estimate without it', 'SE without it', 'Change', "Cook's distance", 'DFBETAS'].forEach(function (h) { tr.append(el('th', { scope: 'col' }, h)); });
    th.append(tr); t.append(el('caption', {}, 'Leave-one-study-out influence'), th, tb); wrap.append(t);
    var details = el('details', { id: 'infl-r' }); details.append(el('summary', {}, 'Equivalent R code (metafor)'));
    var pre = el('pre', { id: 'infl-rcode', style: 'white-space:pre-wrap;font-size:.8rem' }); details.append(pre);
    host.append(status, plot, wrap, details);
    var last = null, key = null;
    function clear(msg) { last = null; key = null; tb.replaceChildren(); plot.replaceChildren(); pre.textContent = ''; dl.disabled = true; status.textContent = msg; }
    function calculate() {
      var parse = root.__almMlmaParse;
      if (typeof parse !== 'function') { clear('Not calculated: the page parser is not available.'); return; }
      var odd = null; src.value.split(/\r?\n/).forEach(function (l, i) { if (odd === null && /[;\t]/.test(l)) odd = i + 1; });
      if (odd !== null) { clear('Not calculated: line ' + odd + ' contains a semicolon or a tab. Write each row as study, effect, SE with commas and decimal points.'); return; }
      var parsed = parse(src.value);
      var rows = parsed.map(function (r) { return { cluster: r.study, y: r.te, v: r.se * r.se }; });
      var inf;
      try { inf = E.influence(rows); } catch (e) { if (!e.refusal) throw e; clear('Not calculated: ' + e.message); return; }
      last = inf; key = src.value; tb.replaceChildren();
      var unused = []; src.value.split(/\r?\n/).forEach(function (l, i) { if (l.trim() && !parse(l).length) unused.push(i + 1); });
      var noted = inf.rows.filter(function (x) { return x.note; });
      var maxCook = Math.max.apply(null, inf.rows.map(function (x) { return finite(x.cook) ? x.cook : -1; }));
      inf.rows.forEach(function (x) {
        var r = el('tr'); if (x.cook === maxCook) r.setAttribute('data-largest', '1');
        var vals = [x.cluster, x.k, x.mu, x.se, x.delta, x.cook, x.dfbetas];
        vals.forEach(function (v, i) { var td = el('td', { 'data-key': ['study', 'k', 'mu', 'se', 'delta', 'cook', 'dfbetas'][i] }, i === 0 ? String(v) : i === 1 ? String(v) : (x.error ? '-' : show(v))); if (i > 1 && finite(v)) td.setAttribute('data-value', String(v)); r.append(td); });
        tb.append(r);
      });
      var f = inf.full, s2 = f.sigma2Between + f.sigma2Within, sp = Math.sqrt(f.se * f.se + s2);
      plot.innerHTML = E.orchard(rows, { mu: f.mu, ciLo: f.mu - 1.959963984540054 * f.se, ciHi: f.mu + 1.959963984540054 * f.se, piLo: f.mu - 1.959963984540054 * sp, piHi: f.mu + 1.959963984540054 * sp });
      pre.textContent = E.rCall(rows);
      dl.disabled = false;
      status.textContent = 'Full-data estimate ' + show(f.mu) + ' (SE ' + show(f.se) + '), ' + inf.rows.length + ' studies. Largest Cook\'s distance: ' + inf.rows.filter(function (x) { return x.cook === maxCook; })[0].cluster + '.' +
        (unused.length ? (unused.length === 1 ? ' Line ' + unused[0] + ' is' : ' Lines ' + unused.join(', ') + ' are') + ' not used, as in the main analysis (each line needs a study, a numeric effect and a positive SE).' : '') +
        (noted.length ? ' ' + noted.map(function (x) { return x.cluster + ': ' + x.note; }).join('; ') + '.' : '');
    }
    run.addEventListener('click', calculate);
    var stale = function () { if (key !== null && key !== src.value) clear('Not calculated: the data changed. Run again.'); };
    src.addEventListener('input', stale);
    setInterval(stale, 200); // upload, undo and a shared link change the box without an input event
    dl.addEventListener('click', function () {
      stale(); if (!last) return;
      var a = el('a', { href: URL.createObjectURL(new Blob([E.csv(last)], { type: 'text/csv' })), download: 'multilevel-influence.csv' });
      document.body.append(a); a.click(); a.remove();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
