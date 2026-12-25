/* Panel for pubbias-tests/clustered-selection.js. Reads its own box (cluster, effect, variance), because the page's
 * main data have no cluster column. */
(function (root) {
  'use strict';
  var last = null, run = 0;
  function $(id) { return document.getElementById(id); }
  function whole(text, lo, hi, label) {
    var t = String(text).trim(), n = Number(t);
    if (!t || !Number.isInteger(n) || n < lo || n > hi) throw new Error(label + ' must be a whole number from ' + lo + ' to ' + hi + '.');
    return n;
  }
  function parse(text) {
    var rows = [], first = true;
    String(text).split(/\r?\n/).forEach(function (l, i) {
      if (!l.trim() || /^\s*#/.test(l)) return;
      var f = l.split(/[,\t;]/).map(function (x) { return x.trim(); }), header = first && f.length === 3 && isNaN(Number(f[1])) && isNaN(Number(f[2]));
      first = false;
      if (header) return;
      if (f.length !== 3 || !f[0] || f[1] === '' || f[2] === '' || !isFinite(Number(f[1])) || !(Number(f[2]) > 0) || !isFinite(Number(f[2])))
        throw new Error('Line ' + (i + 1) + ' must hold cluster, effect, variance (decimal point, variance above 0).');
      rows.push({ cluster: f[0], yi: Number(f[1]), vi: Number(f[2]) });
    });
    if (!rows.length) throw new Error('Enter one row per effect: cluster, effect, variance.');
    return rows;
  }
  function f3(x) { var a = Math.abs(x); return a !== 0 && (a < 0.001 || a >= 1e5) ? x.toExponential(2) : x.toFixed(3); }
  function ci(c) { return f3(c[0]) + ' to ' + f3(c[1]); }
  function clear(msg, cls) {
    last = null; $('csel-r').disabled = true; $('csel-body').innerHTML = '';
    $('csel-status').textContent = msg || ''; $('csel-status').className = cls || 'help';
  }
  function start() {
    var id = ++run, rows, opts, g;
    clear('Computing…');
    try {
      rows = parse($('csel-data').value);
      opts = { less: $('csel-dir').value === 'less', draws: whole($('csel-draws').value, 199, 4999, 'Bootstrap samples'), seed: whole($('csel-seed').value, 0, 2147483647, 'Seed') };
      g = root.AlmClusteredSelection.bootstrapSteps(rows, opts);
    } catch (e) { clear(e.message, 'err'); return; }
    (function step() {
      if (id !== run) return;
      try {
        var t = Date.now(), r;
        do { r = g.next(); } while (!r.done && Date.now() - t < 100);
        if (!r.done) { $('csel-status').textContent = 'Computing: ' + r.value + ' of ' + opts.draws; setTimeout(step, 0); return; }
        show(r.value, rows, opts);
      } catch (e) { clear(e.message, 'err'); }
    })();
  }
  function show(f, rows, opts) {
    last = { f: f, rows: rows, opts: opts };
    [['Mean effect before selection', f3(f.mean), ci(f.bootstrap.mean), ci(f.robust.mean)],
     ['Variance between true effects (τ²)', f3(f.tau2), ci(f.bootstrap.tau2), '—'],
     ['Relative chance that a non-significant effect is reported (λ)', f3(f.lambda), ci(f.bootstrap.lambda), ci(f.robust.lambda)]].forEach(function (c) {
      var tr = document.createElement('tr');
      c.forEach(function (x, j) { var td = document.createElement(j ? 'td' : 'th'); if (!j) td.setAttribute('scope', 'row'); td.textContent = x; tr.appendChild(td); });
      $('csel-body').appendChild(tr);
    });
    $('csel-status').textContent = f.k + ' effects in ' + f.m + ' clusters; ' + f.bootstrap.draws + ' bootstrap samples, seed ' + opts.seed +
      (f.bootstrap.failed ? '; ' + f.bootstrap.failed + ' samples could not be fitted and are left out' : '') + '.' +
      (f.m < 30 ? ' Fewer than 30 clusters: treat the intervals with caution.' : '');
    $('csel-r').disabled = false;
  }
  function rScript(s) {
    var n = function (x) { return String(Number(x)); }, ids = new Map();
    s.rows.forEach(function (r) { if (!ids.has(r.cluster)) ids.set(r.cluster, ids.size + 1); });
    return ['# One-step selection model for effects nested in studies (doi:10.1017/rsm.2026.10117)',
      '# App: mean ' + n(s.f.mean) + ', cluster-robust SE ' + n(s.f.se[0]) + ', bootstrap interval ' + s.f.bootstrap.mean.map(n).join(' to '),
      '# Needs: install.packages(c("metaselection", "metafor"))', 'library(metaselection)',
      'd <- data.frame(study = c(' + s.rows.map(function (r) { return ids.get(r.cluster); }).join(', ') + '),',
      '  y = c(' + s.rows.map(function (r) { return n(r.yi); }).join(', ') + '),',
      '  v = c(' + s.rows.map(function (r) { return n(r.vi); }).join(', ') + '))',
      'alt <- "' + (s.opts.less ? 'less' : 'greater') + '"',
      'print(selection_model(data = d, yi = y, vi = v, cluster = study, steps = 0.025, alternative = alt))',
      'set.seed(' + s.opts.seed + ')   # R draws other samples than the app, so the bootstrap limits differ slightly',
      'print(selection_model(data = d, yi = y, vi = v, cluster = study, steps = 0.025, alternative = alt,',
      '  bootstrap = "two-stage", CI_type = "percentile", R = 399))',
      '# metafor treats all effects as independent:', 'library(metafor)',
      'print(selmodel(rma(y, v, data = d, method = "ML"), type = "stepfun", steps = 0.025, alternative = alt))', 'sessionInfo()', ''].join('\n');
  }
  function download() {
    if (!last) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rScript(last)], { type: 'text/plain' })); a.download = 'clustered-selection.R';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  if (typeof document === 'object' && $('csel-run')) {
    $('csel-run').addEventListener('click', start); $('csel-r').addEventListener('click', download);
    ['csel-data', 'csel-dir', 'csel-draws', 'csel-seed'].forEach(function (i) { $(i).addEventListener('input', function () { run++; clear(''); }); });
  }
  var api = { parse: parse, rScript: rScript };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmClusteredSelectionUI = api;
})(typeof window === 'object' ? window : globalThis);
