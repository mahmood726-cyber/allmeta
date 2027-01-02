/* Panel for rve-meta/cwb.js. mount(getState) builds it inside #cwb-body; getState() returns the page's last fit
 * { fitRows, coefNames, rho, model } or null. invalidate() rebuilds it after the page refits. */
(function (root) {
  'use strict';
  var getState = null, last = null, run = 0;
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function num(x) { return String(Number(x.toPrecision(15))); }
  function fmtP(p) { return p < 0.0001 ? '<0.0001' : p.toFixed(4); }

  function whole(text, lo, hi, label) {
    var t = String(text).trim(), n = Number(t);
    if (!t || !Number.isInteger(n) || n < lo || n > hi) throw new Error(label + ' must be a whole number from ' + lo + ' to ' + hi + '.');
    return n;
  }
  function parseDraws(text) { return whole(text, 199, 19999, 'Number of random sign patterns'); }
  function parseSeed(text) { return whole(text, 0, 2147483647, 'Seed'); }

  // A finished (or running) bootstrap belongs to the coefficient selection, draws and seed it was run with. When any of
  // them changes the result and its R download are removed, so they never describe a different test than the controls.
  function staleClear() {
    run++; last = null;
    var o = $('cwb-out'); if (o) o.innerHTML = '';
    var b = $('cwb-run'); if (b) b.disabled = false;
  }

  function build() {
    var box = $('cwb-body');
    box.innerHTML = '';
    var s = getState();
    if (!s || s.model !== 'CORR') {
      box.appendChild(el('p', { 'class': 'note info' }, s ? 'Available for the correlated effects (CORR) model only.' : 'Fit the model first.'));
      return;
    }
    var fs = el('fieldset', { id: 'cwb-coefs' });
    fs.appendChild(el('legend', {}, 'Coefficients to test together (all equal to 0)'));
    s.coefNames.forEach(function (n, i) {
      var lab = el('label', { 'class': 'check' }), cb = el('input', { type: 'checkbox', value: String(i) });
      if (s.coefNames.length === 1 || i > 0) cb.checked = true;
      cb.addEventListener('change', staleClear);
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + n + ' '));
      fs.appendChild(lab);
    });
    box.appendChild(fs);
    var m = new Set(s.fitRows.map(function (r) { return r.cluster; })).size;
    [['cwb-draws', 'Random sign patterns (used above 14 clusters)', '1999'], ['cwb-seed', 'Seed (used above 14 clusters)', '1']].forEach(function (d) {
      var f = el('div', { 'class': 'field' });
      f.appendChild(el('label', { 'for': d[0] }, d[1]));
      var inp = el('input', { id: d[0], type: 'number', value: d[2], inputmode: 'numeric' });
      inp.disabled = m <= 14;
      inp.addEventListener('input', staleClear); inp.addEventListener('change', staleClear);
      f.appendChild(inp); box.appendChild(f);
    });
    var b = el('button', { type: 'button', id: 'cwb-run', 'class': 'secondary' }, 'Run cluster wild bootstrap');
    b.addEventListener('click', start);
    box.appendChild(b);
    box.appendChild(el('div', { id: 'cwb-out', role: 'status', 'aria-live': 'polite' }));
  }

  function fail(msg) { last = null; var o = $('cwb-out'); o.innerHTML = ''; o.appendChild(el('p', { 'class': 'err', role: 'alert' }, msg)); }

  function start() {
    var s = getState(), out = $('cwb-out'), id = ++run, test, opts;
    last = null;
    if (!s) { fail('Fit the model first.'); return; }
    try {
      test = Array.prototype.filter.call(document.querySelectorAll('#cwb-coefs input'), function (c) { return c.checked; }).map(function (c) { return Number(c.value); });
      if (!test.length) throw new Error('Choose at least one coefficient.');
      opts = { rho: s.rho, draws: parseDraws($('cwb-draws').value), seed: parseSeed($('cwb-seed').value) };
    } catch (e) { fail(e.message); return; }
    out.textContent = 'Computing…';
    $('cwb-run').disabled = true;
    function finish(msg) { if (id !== run) return; $('cwb-run').disabled = false; if (msg) fail(msg); }
    setTimeout(function () {
      if (id !== run) return;
      try {
        var r = root.AlmRveCwb.test(s.fitRows, test, null, opts);
        var g = test.length === 1 ? root.AlmRveCwb.intervalSteps(s.fitRows, test[0], 0.95, opts) : null;
        var res = { result: r, test: test, names: test.map(function (t) { return s.coefNames[t]; }), opts: opts, rows: s.fitRows, coefNames: s.coefNames, interval: null };
        if (!g) { show(res); finish(); return; }
        (function step() {
          if (id !== run) return;
          try { var x = g.next(); if (x.done) { res.interval = x.value; show(res); finish(); } else setTimeout(step, 0); }
          catch (e) { finish(e.message); }
        })();
      } catch (e) { finish(e.message); }
    }, 20);
  }

  function show(res) {
    var r = res.result, out = $('cwb-out'), iv = res.interval;
    last = res; out.innerHTML = '';
    var line = el('p', { 'class': 'summary-line' });
    line.appendChild(document.createTextNode('Test that ' + res.names.join(', ') + (res.names.length > 1 ? ' are all 0' : ' is 0') + ': F = ' + r.F.toFixed(3) + ', p = '));
    line.appendChild(el('strong', { id: 'cwb-p', 'data-p': String(r.p) }, fmtP(r.p)));
    line.appendChild(document.createTextNode(r.exact
      ? ' (all ' + r.patterns + ' distinct sign patterns of ' + r.m + ' clusters; no simulation error).'
      : ' (' + r.patterns + ' random sign patterns, seed ' + res.opts.seed + '; Monte Carlo SE ' + Math.sqrt(r.p * (1 - r.p) / r.patterns).toFixed(4) + ').'));
    out.appendChild(line);
    if (iv) out.appendChild(el('p', { id: 'cwb-ci' }, res.names[0] + ' = ' + iv.estimate.toFixed(3) + ', 95% bootstrap interval ' +
      (iv.lower === null ? 'no lower limit' : iv.lower.toFixed(3)) + ' to ' + (iv.upper === null ? 'no upper limit' : iv.upper.toFixed(3)) + ' (values the test does not reject at 5%).'));
    if (r.exact && 1 / r.patterns > 0.05) out.appendChild(el('p', { 'class': 'note' }, 'With ' + r.m + ' clusters the smallest possible p-value is ' + (1 / r.patterns).toFixed(3) + ', so this test cannot reach 5% significance.'));
    if (r.singular) out.appendChild(el('p', { 'class': 'note' }, r.singular + ' patterns gave a singular robust covariance and were counted as at least as extreme as the data, which makes p larger.'));
    var b = el('button', { type: 'button', id: 'cwb-r', 'class': 'secondary' }, 'Download R script (wildmeta)');
    b.addEventListener('click', function () {
      if (!last) return;
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([rScript(last)], { type: 'text/plain' })); a.download = 'rve-wild-bootstrap.R';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    out.appendChild(b);
  }

  // R script: robumeta fit, the wildmeta test and the clubSandwich HTZ test; the app's values are in comments.
  function rScript(res) {
    var p = res.rows[0].X.length, ids = new Map(), L = [], j, r = res.result;
    res.rows.forEach(function (x) { if (!ids.has(x.cluster)) ids.set(x.cluster, ids.size + 1); });
    function col(name, f) { return '  ' + name + ' = c(' + res.rows.map(f).join(', ') + ')'; }
    L.push('# Cluster wild bootstrap for a correlated-effects RVE model (doi:10.1002/jrsm.1554)');
    L.push('# App result: F = ' + num(r.F) + ', p = ' + num(r.p) + (r.exact ? ' (exact, ' + r.patterns + ' sign patterns)' : ' (' + r.patterns + ' random sign patterns)'));
    L.push('# wildmeta draws random signs, so its p-value varies with the seed around the exact value.');
    L.push('# Needs: install.packages(c("robumeta", "clubSandwich", "wildmeta"))');
    L.push('library(robumeta); library(clubSandwich); library(wildmeta)', '', 'd <- data.frame(');
    var cols = [col('study', function (x) { return ids.get(x.cluster); }), col('y', function (x) { return num(x.yi); }), col('v', function (x) { return num(x.vi); })];
    for (j = 1; j < p; j++) cols.push(col('x' + j, (function (k) { return function (x) { return num(x.X[k]); }; })(j)));
    L.push(cols.join(',\n'), ')');
    for (j = 1; j < p; j++) L.push('# x' + j + ' = ' + String(res.coefNames[j]).replace(/[\r\n]+/g, ' '));
    var terms = []; for (j = 1; j < p; j++) terms.push('x' + j);
    L.push('fit <- robu(y ~ ' + (terms.join(' + ') || '1') + ', data = d, studynum = study, var.eff.size = v, rho = ' + num(res.opts.rho) + ', small = TRUE)');
    var con = 'constrain_zero(c(' + res.test.map(function (t) { return t + 1; }).join(', ') + '))';
    L.push('print(Wald_test_cwb(fit, constraints = ' + con + ', R = 1999, seed = 1))');
    L.push('print(Wald_test(fit, constraints = ' + con + ', vcov = "CR2", test = "HTZ"))', 'sessionInfo()');
    return L.join('\n') + '\n';
  }

  function invalidate() { run++; last = null; if (getState && $('cwb-body')) build(); }
  function mount(fn) { getState = fn; if ($('cwb-body')) build(); }
  var api = { mount: mount, invalidate: invalidate, rScript: rScript, parseDraws: parseDraws, parseSeed: parseSeed };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmRveCwbUI = api;
})(typeof window === 'object' ? window : globalThis);
