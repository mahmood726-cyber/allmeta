/* proportion-ma/glmm-browser-ui.js -- panel #alm-glmm-browser: the binomial-normal GLMM fitted in the browser
 * (glmm-browser.js), beside the R-executed #alm-plus panel, whose results and contracts it does not touch.
 * Input is read as the main table reads it (AlmPropGlmmBrowser.parse: blank lines skipped); results clear whenever the input or
 * the quadrature choice changes. */
(function () {
  'use strict';
  const G = window.AlmPropGlmmBrowser, el = (id) => document.getElementById(id);
  let last = null, lastSig = null;
  const signature = () => JSON.stringify([el('src').value, el('gb-nagq').value]);
  const fmt = (v, d) => v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(d === undefined ? 4 : d);
  const pct = (v) => Number.isFinite(v) ? (100 * v).toFixed(1) + '%' : '—';
  const pfmt = (p) => !Number.isFinite(p) ? '—' : p < 1e-4 ? p.toExponential(2) : p.toFixed(4);
  const ci = (a, b, d) => '[' + fmt(a, d) + '; ' + fmt(b, d) + ']';

  function clear(msg) {
    last = null; lastSig = null;
    el('gb-body').replaceChildren();
    el('gb-csv').disabled = true;
    el('gb-rcode').textContent = '';
    el('gb-status').textContent = msg || 'Not fitted for the current input.';
  }
  function row(key, label, logit, prop) {
    const tr = document.createElement('tr'); tr.dataset.key = key;
    const th = document.createElement('th'); th.scope = 'row'; th.textContent = label; tr.append(th);
    for (const t of [logit, prop]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); }
    return tr;
  }
  // Few-study interval: profile likelihood with the simplified Bartlett correction (Hanada and Sugimoto, Biometrics 2026). Shown beside the Wald
  // interval of the GLMM (which undercovers with few studies); the Wald row above is unchanged. Limits compared with R (lme4) on one example only; coverage simulation: benchmark/beyond-r/glmm-plsbc.
  function plsbcRow(r) {
    const label = 'Few-study 95% CI: profile likelihood + simplified Bartlett correction';
    try {
      const b = window.AlmGlmmPlsbc.plsbc(G_rows, { nAGQ: r.nAGQ });
      if (b.status !== 'ok') return row('plsbc', label, 'not available: ' + b.message, '');
      const e = (v) => !Number.isFinite(v) ? '—' : fmt(1 / (1 + Math.exp(-v)));
      return row('plsbc', label, fmt(b.mu) + ' ' + ci(b.ciLo, b.ciHi), fmt(b.estimate) + ' [' + e(b.ciLo) + '; ' + e(b.ciHi) + ']');
    } catch (err) { return row('plsbc', label, 'not available: ' + err.message, ''); }
  }
  let G_rows = null;
  function render(r) {
    const rows = [row('k', 'Studies (events / total)', String(r.k), r.events + ' / ' + r.total)];
    if (r.status === 'ok') {
      rows.push(
        row('random', 'Random-effects model (GLMM), 95% CI', fmt(r.mu) + ' ' + ci(r.ciLo, r.ciHi), fmt(r.estimate) + ' ' + ci(r.estimateLo, r.estimateHi)),
        plsbcRow(r),
        row('test', 'z, p-value (pooled logit = 0)', fmt(r.z, 2) + ', ' + pfmt(r.p), ''),
        row('common', 'Common-effect model (logistic regression), 95% CI', fmt(r.common.mu) + ' ' + ci(r.common.ciLo, r.common.ciHi), fmt(r.common.estimate) + ' ' + ci(r.common.estimateLo, r.common.estimateHi)),
        row('predict', 'Prediction interval (t, k−1 df)', ci(r.piLo, r.piHi), ci(r.predictLo, r.predictHi)),
        row('tau2', 'τ² ; τ (logit scale)', fmt(r.tau2) + ' ; ' + fmt(r.tau), ''),
        row('I2', 'I² from Wald Q (meta), 95% CI ; H', pct(r.I2) + ' [' + pct(r.I2Lo) + '; ' + pct(r.I2Hi) + '] ; ' + fmt(r.H, 2) + ' ' + ci(r.HLo, r.HHi, 2), ''),
        row('I2metafor', 'I² ; H² (metafor: τ² / (τ² + typical within-study variance))', fmt(r.I2metafor, 2) + '% ; ' + fmt(r.H2metafor, 2), ''),
        row('QWld', 'Heterogeneity, Wald-type Q (df, p)', fmt(r.QE_Wld, 2) + ' (' + r.QE_df + ', ' + pfmt(r.QEp_Wld) + ')', ''),
        row('QLRT', 'Heterogeneity, likelihood-ratio Q (df, p)', fmt(r.QE_LRT, 2) + ' (' + r.QE_df + ', ' + pfmt(r.QEp_LRT) + ')', ''),
        row('fit', 'Objective (lme4 deviance), SE method', fmt(r.deviance, 6) + ', ' + r.seMethod + (r.boundary ? ' (τ² = 0: boundary)' : ''), ''));
    }
    el('gb-body').replaceChildren(...rows);
  }
  function run() {
    let rows;
    try { rows = G.parse(el('src').value); } catch (e) { clear('Not fitted: ' + e.message); return null; }
    const nAGQ = Number(el('gb-nagq').value), r = G.fit(rows, { nAGQ });
    G_rows = rows;
    render(r);
    last = r; lastSig = signature();
    el('gb-rcode').textContent = G.rCode(rows, { nAGQ });
    el('gb-csv').disabled = false;
    el('gb-status').textContent = r.status === 'ok'
      ? 'Fitted in the browser (' + (nAGQ === 7 ? '7-point adaptive Gauss-Hermite quadrature' : 'Laplace approximation') + '), k = ' + r.k + '.'
      : 'Not fitted: ' + r.message;
    return r;
  }
  el('gb-run').addEventListener('click', run);
  for (const id of ['src', 'gb-nagq']) for (const ev of ['input', 'change']) el(id).addEventListener(ev, () => { if (last || lastSig) clear(); });
  // Example/undo/bus actions may set the input programmatically; the main table re-renders when they do.
  new MutationObserver(() => { if (lastSig && lastSig !== signature()) clear(); }).observe(el('res-body'), { childList: true, subtree: true });
  el('gb-csv').addEventListener('click', () => {
    if (!last || lastSig !== signature()) { clear(); return; }
    const url = URL.createObjectURL(new Blob([G.csv(last)], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'proportion-glmm-browser.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });
  window.AlmPropGlmmBrowserUI = { run, clear, last: () => (last && lastSig === signature() ? last : null) };
})();
