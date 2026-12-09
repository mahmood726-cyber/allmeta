/* Panel: three-level REML and ML fits, likelihood-ratio test of each level, level-specific I^2,
 * information criteria and t inference with dfs = "contain". Engine: levels-engine.js.
 * The panel has buttons only (no form fields), so the original page's autosave key set is unchanged.
 */
(function () {
  'use strict';
  var mount = document.getElementById('alm-levels');
  if (!mount || !window.AlmMultilevelLevels) return;
  function node(tag, text, parent) { var n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function num(x, d) { return Number.isFinite(x) ? x.toFixed(d === undefined ? 4 : d) : '—'; }
  function pv(p) { return !Number.isFinite(p) ? '—' : p < 1e-4 ? p.toExponential(2) : p.toFixed(4); }
  function cell(tr, text, value, key) { var td = node('td', text, tr); if (key) { td.dataset.quantity = key; td.dataset.value = String(value); } return td; }
  var DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  // Same strict reading as the extras panel above: refuse a malformed row, never drop it.
  function rows() {
    var lines = document.getElementById('src').value.trim().split(/\r?\n/).filter(function (x) { return x.trim(); });
    return lines.map(function (line, i) {
      var a = line.split(',').map(function (x) { return x.trim(); });
      if (a.length < 3 || !a[0] || !DECIMAL.test(a[1] || '') || !DECIMAL.test(a[2] || '') || !Number.isFinite(Number(a[1])) || !Number.isFinite(Number(a[2])) || Number(a[2]) <= 0) {
        throw Error('Row ' + (i + 1) + ': need a study label, a finite effect and a positive standard error');
      }
      return { cluster: a[0], y: Number(a[1]), v: Number(a[2]) * Number(a[2]) };
    });
  }
  var NAMES = { full: 'Three-level (both variances)', no_between: 'Without between-study level (σ²_between = 0)', no_within: 'Without within-study level (σ²_within = 0)' };

  function render(r, target) {
    target.replaceChildren();
    ['REML', 'ML'].forEach(function (m) {
      var x = r[m];
      node('h3', m + ' fit', target);
      var t1 = node('table', undefined, target); node('caption', m + ': variance components and level-specific I² (Cheung 2014)', t1);
      var b1 = node('tbody', undefined, t1);
      [['σ²_between (level 3, between studies)', x.full.sigma2_between, 'sigma2_between', x.I2.between, 'I2_between'],
       ['σ²_within (level 2, within studies)', x.full.sigma2_within, 'sigma2_within', x.I2.within, 'I2_within']].forEach(function (q) {
        var tr = node('tr', undefined, b1); var th = node('th', q[0], tr); th.scope = 'row'; th.style.textTransform = 'none';
        cell(tr, num(q[1], 5), q[1], m + '.' + q[2]); cell(tr, 'I² ' + num(q[3], 1) + '%', q[3], m + '.' + q[4]);
      });
      var trT = node('tr', undefined, b1); var thT = node('th', 'Total heterogeneity', trT); thT.scope = 'row'; thT.style.textTransform = 'none';
      cell(trT, '', null); cell(trT, 'I² ' + num(x.I2.total, 1) + '%', x.I2.total, m + '.I2_total');

      var t2 = node('table', undefined, target); node('caption', m + ': likelihood-ratio test of each level (full vs reduced model)', t2);
      var h = node('tr', undefined, node('thead', undefined, t2));
      ['Model', 'Parameters', 'logLik', 'AIC', 'BIC', 'AICc', 'LRT (1 df)', 'p', 'p (boundary 50:50)'].forEach(function (s) { node('th', s, h).scope = 'col'; });
      var b2 = node('tbody', undefined, t2);
      ['full', 'no_between', 'no_within'].forEach(function (key) {
        var f = x[key], test = key === 'full' ? null : x[key === 'no_between' ? 'lrt_between' : 'lrt_within'];
        var tr = node('tr', undefined, b2); var th = node('th', NAMES[key], tr); th.scope = 'row'; th.style.textTransform = 'none';
        cell(tr, String(f.parms), f.parms, m + '.' + key + '.parms');
        ['logLik', 'AIC', 'BIC', 'AICc'].forEach(function (s) { cell(tr, num(f[s], 3), f[s], m + '.' + key + '.' + s); });
        if (test) {
          var lk = m + '.' + (key === 'no_between' ? 'lrt_between' : 'lrt_within');
          cell(tr, num(test.LRT, 3), test.LRT, lk + '.LRT'); cell(tr, pv(test.pval), test.pval, lk + '.pval'); cell(tr, pv(test.pval_mixture), test.pval_mixture, lk + '.pval_mixture');
        } else { cell(tr, '—'); cell(tr, '—'); cell(tr, '—'); }
      });

      var t3 = node('table', undefined, target); node('caption', m + ': pooled effect (three-level model)', t3);
      var b3 = node('tbody', undefined, t3);
      var tz = node('tr', undefined, b3); node('th', 'Estimate (SE), z test', tz).scope = 'row';
      cell(tz, num(x.full.mu) + ' (' + num(x.full.se) + ')', x.full.mu, m + '.mu');
      cell(tz, '95% CI [' + num(x.full.ci_lb) + ', ' + num(x.full.ci_ub) + ']', x.full.ci_lb, m + '.ci_lb_z');
      cell(tz, 'p = ' + pv(x.full.pval), x.full.pval, m + '.p_z');
      var tt = node('tr', undefined, b3); node('th', 't test, df = ' + x.t.df + ' (clusters − 1, dfs = "contain")', tt).scope = 'row';
      cell(tt, 't = ' + num(x.t.tval, 3), x.t.tval, m + '.t');
      cell(tt, '95% CI [' + num(x.t.ci_lb) + ', ' + num(x.t.ci_ub) + ']', x.t.ci_lb, m + '.ci_lb_t');
      cell(tt, 'p = ' + pv(x.t.pval), x.t.pval, m + '.p_t');
    });
    var q = node('p', undefined, target);
    q.textContent = 'Residual heterogeneity Q_E(' + r.QE.df + ') = ' + num(r.QE.Q, 3) + ', p = ' + pv(r.QE.pval) + '. k = ' + r.k + ' effects in ' + r.clusters + ' studies.';
    q.dataset.quantity = 'QE'; q.dataset.value = String(r.QE.Q);
    node('p', 'p is the chi-square(1) p-value reported by metafor anova(); because a variance is tested on its zero boundary that p is conservative, and the 50:50 chi-square mixture p (half of it) is shown beside it. I² uses the typical sampling variance (k − 1)/tr(P) with W = diag(1/v), as in the metafor FAQ.', target).className = 'note';
  }

  var result = null, source = null;
  node('h2', 'Tests of each level, ML/REML and level-specific I²', mount);
  node('p', 'Fits the three-level model by REML and by ML, refits it with each variance component fixed at zero, and compares the fits by likelihood-ratio test, as metafor rma.mv / anova / fitstats do. Uses the rows in the Effect sizes box above.', mount);
  var controls = node('div', undefined, mount); controls.style.cssText = 'display:flex;flex-wrap:wrap;gap:.5rem';
  var go = node('button', 'Test each level', controls); go.type = 'button'; go.id = 'alm-levels-run';
  var exp = node('button', 'Export level tests (JSON)', controls); exp.type = 'button'; exp.id = 'alm-levels-export'; exp.disabled = true;
  var status = node('p', 'Ready.', mount); status.id = 'alm-levels-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  var out = node('div', undefined, mount); out.id = 'alm-levels-output'; out.style.overflowX = 'auto';

  function calculate() {
    source = document.getElementById('src').value;
    try {
      result = window.AlmMultilevelLevels.analyse(rows());
      render(result, out); status.textContent = 'Level tests calculated.'; exp.disabled = false; return result;
    } catch (e) {
      result = null; exp.disabled = true; out.replaceChildren();
      var p = node('p', e.message, out); p.setAttribute('role', 'alert'); p.dataset.refusal = '';
      status.textContent = 'Level tests refused: ' + e.message; return null;
    }
  }
  go.onclick = function () { status.textContent = 'Calculating…'; go.disabled = true; setTimeout(function () { try { calculate(); } finally { go.disabled = false; } }, 0); };
  function exportText() {
    if (!result || source !== document.getElementById('src').value) throw Error('Level tests out of date — calculate again');
    return JSON.stringify({ _schema: 'mlma-level-tests-v1', model: 'Three-level, intercept-only, diagonal sampling V (metafor rma.mv ~ 1 | study/effect)', result: result }, null, 2);
  }
  exp.onclick = function () {
    try { var url = URL.createObjectURL(new Blob([exportText()], { type: 'application/json' })); var a = node('a'); a.href = url; a.download = 'multilevel-level-tests.json'; a.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 0); }
    catch (e) { status.textContent = e.message; }
  };
  function stale() { if (source !== null && source !== document.getElementById('src').value) { result = null; source = null; exp.disabled = true; out.replaceChildren(); status.textContent = 'Level tests out of date — calculate again'; } }
  document.getElementById('src').addEventListener('input', stale); setInterval(stale, 250);
  window.AlmMultilevelLevelsUI = { calculate: calculate, exportText: exportText, rows: rows };
})();
