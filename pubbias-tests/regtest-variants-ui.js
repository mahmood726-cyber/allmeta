/* pubbias-tests #alm-regtest panel: every option of metafor::regtest() (model, predictor, tau^2 estimator, test)
 * with the limit estimate and its CI, and ranktest() with exact = TRUE / FALSE. Computation: regtest-variants.js.
 * Reads the same study set as the main table (window.__almPubBiasEngine.analysisSet) and never writes to it. */
(function () {
  'use strict';
  const R = window.AlmRegtest, el = (id) => document.getElementById(id);
  if (!R || !el('alm-regtest')) return;
  const PRED_LABEL = { sei: 'standard error (sei)', vi: 'sampling variance (vi)', ni: 'sample size (ni)', ninv: '1 / sample size (ninv)', sqrtni: 'square root of sample size (sqrtni)', sqrtninv: '1 / square root of sample size (sqrtninv)' };
  const LIMIT_LABEL = { sei: 'as sei → 0', vi: 'as vi → 0', ninv: 'as ni → ∞', sqrtninv: 'as ni → ∞' };
  let last = null;

  const fmt = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? String(v) : Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : v.toFixed(4));
  const fmtP = (v) => (Number.isNaN(v) ? '—' : v < 1e-4 ? v.toExponential(2) : v.toFixed(4));
  function opts() {
    return { model: el('rtv-model').value, predictor: el('rtv-pred').value, method: el('rtv-method').value, test: el('rtv-test').value, exact: el('rtv-exact').checked };
  }
  // Sample sizes typed for effect/SE input: positive numbers separated by commas, semicolons, tabs, spaces or new lines.
  function parseNi(text, k) {
    const tokens = String(text).split(/[\s,;]+/).filter(Boolean);
    const bad = tokens.find((t) => !/^[+]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) || !(Number(t) > 0));
    if (bad !== undefined) throw Error('Sample size "' + bad + '" is not a positive number.');
    if (tokens.length !== k) throw Error('Enter one sample size per study: ' + k + ' studies but ' + tokens.length + ' sample sizes.');
    return tokens.map(Number);
  }
  function syncControls() {
    const lm = el('rtv-model').value === 'lm', binary = el('format').value === 'binary';
    el('rtv-method').disabled = lm; el('rtv-test').disabled = lm;
    const needN = R.N_PREDICTORS.includes(el('rtv-pred').value);
    el('rtv-ni-wrap').hidden = !needN || binary;
    el('rtv-ni-binary').hidden = !needN || !binary;
  }
  function clear(msg) {
    last = null;
    el('rtv-body').replaceChildren();
    el('rtv-rcall').textContent = '';
    el('rtv-csv').disabled = true;
    el('rtv-status').textContent = msg || 'Not calculated for the current input.';
    el('rtv-note').textContent = '';
  }
  function row(tbody, label, text, key, value) {
    const tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
    th.scope = 'row'; th.textContent = label; td.textContent = text;
    if (key) { td.dataset.rtvKey = key; td.dataset.rtvValue = String(value); }
    tr.append(th, td); tbody.append(tr);
  }
  function compute() {
    const E = window.__almPubBiasEngine;
    if (!E) throw Error('The page engine is not loaded.');
    const binary = el('format').value === 'binary', set = E.analysisSet(binary, el('src').value), rows = set.rows, k = rows.length;
    const o = opts(), yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    let ni = null;
    if (R.N_PREDICTORS.includes(o.predictor)) ni = binary ? rows.map((r) => r.n1 + r.n2) : parseNi(el('rtv-ni').value, k);
    const reg = R.regtest(yi, vi, Object.assign({}, o, { ni }));
    let rank;
    try { rank = R.ranktest(yi, vi, { exact: o.exact }); } catch (e) { rank = { error: e.message }; }
    return { o, k, binary, excluded: set.excluded.length, reg, rank };
  }
  function render(res) {
    const { o, reg, rank } = res, body = el('rtv-body');
    body.replaceChildren();
    const stat = reg.ddf === null ? 'z' : 't(' + reg.ddf + ')';
    row(body, 'Model', reg.model === 'lm' ? 'weighted regression with multiplicative dispersion (model = "lm")' : (reg.method === 'FE' ? 'fixed-effects' : 'mixed-effects') + ' meta-regression (model = "rma", τ² ' + reg.method + ', test = "' + reg.test + '")');
    row(body, 'Predictor', PRED_LABEL[reg.predictor]);
    row(body, 'Test for funnel plot asymmetry: ' + stat, fmt(reg.zval), 'zval', reg.zval);
    row(body, 'p-value', fmtP(reg.pval), 'pval', reg.pval);
    row(body, 'Bias coefficient (slope) and SE', fmt(reg.beta[1]) + ' (SE ' + fmt(reg.se[1]) + ')', 'slope', reg.beta[1]);
    if (reg.est !== undefined) {
      row(body, 'Limit estimate (' + LIMIT_LABEL[reg.predictor] + ')', fmt(reg.est), 'est', reg.est);
      row(body, 'Limit estimate 95% CI (' + (reg.ddf === null ? 'normal' : 't') + ')', fmt(reg.ciLb) + ' to ' + fmt(reg.ciUb), 'ci', reg.ciLb + ' ' + reg.ciUb);
    } else row(body, 'Limit estimate', 'not defined for this predictor (as in regtest(): only sei, vi, ninv and sqrtninv have a limit at 0)');
    if (reg.tau2 !== null) row(body, 'Residual τ² of the regression model', fmt(reg.tau2), 'tau2', reg.tau2);
    else row(body, 'Residual dispersion σ² (lm)', fmt(reg.sigma2), 'sigma2', reg.sigma2);
    if (rank.error) row(body, 'Rank correlation test', 'not calculated: ' + rank.error);
    else {
      row(body, 'Rank correlation test: Kendall’s τ', fmt(rank.tau), 'rank_tau', rank.tau);
      row(body, 'Rank correlation test: p-value (' + rank.method + ')', fmtP(rank.pval), 'rank_pval', rank.pval);
    }
    el('rtv-rcall').textContent = '# yi = effects, vi = SE^2' + (R.N_PREDICTORS.includes(o.predictor) ? ', ni = sample sizes' + (res.binary ? ' (n1 + n2)' : '') : '') + '\nlibrary(metafor)\n' + R.rCall(o) + '\n' + R.rankCall(o);
    el('rtv-status').textContent = 'k = ' + res.k + ' studies' + (res.excluded ? ' (' + res.excluded + ' excluded as in the main table)' : '') + '. ' +
      (res.k < 10 ? 'Fewer than 10 studies: asymmetry tests have low power and are unreliable (Sterne 2011).' : '');
    el('rtv-note').textContent = reg.note || '';
    el('rtv-csv').disabled = false;
  }
  // Every entry point re-reads #format first: other scripts set it without an input/change event (the extended-tests
  // example loader sets it to binary and clicks #btn-run), and the visible sample-size inputs must match what compute() reads.
  function run() {
    syncControls();
    try { last = compute(); render(last); } catch (e) { clear('Not calculated: ' + e.message); }
  }
  function csv() {
    if (!last) return;
    const { reg, rank, o } = last, lines = ['quantity,value'];
    const add = (k, v) => lines.push(k + ',' + (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"'));
    add('model', reg.model); add('predictor', reg.predictor); add('method', reg.method); add('test', reg.test); add('k', reg.k);
    add('statistic', reg.zval); add('df', reg.ddf); add('pval', reg.pval); add('slope', reg.beta[1]); add('slope_se', reg.se[1]);
    add('intercept', reg.beta[0]); add('intercept_se', reg.se[0]);
    add('limit_est', reg.est); add('limit_ci_lb', reg.ciLb); add('limit_ci_ub', reg.ciUb); add('tau2', reg.tau2);
    add('ranktest_tau', rank.tau); add('ranktest_pval', rank.pval); add('ranktest_method', rank.method || rank.error);
    add('r_call', R.rCall(o));
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'regtest-variants.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  el('rtv-run').addEventListener('click', run);
  el('rtv-csv').addEventListener('click', csv);
  for (const id of ['rtv-model', 'rtv-pred', 'rtv-method', 'rtv-test', 'rtv-exact']) el(id).addEventListener('change', () => { syncControls(); clear(); });
  el('rtv-ni').addEventListener('input', () => clear());
  for (const id of ['src', 'format']) if (el(id)) { el(id).addEventListener('input', () => { syncControls(); clear(); }); el(id).addEventListener('change', () => { syncControls(); clear(); }); }
  if (el('btn-run')) el('btn-run').addEventListener('click', () => { syncControls(); clear(); });
  syncControls();
  window.AlmRegtestUI = { run, csv, last: () => last, clear, sync: syncControls };
})();
