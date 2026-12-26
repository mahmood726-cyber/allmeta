/* pubbias-tests #alm-trimfill panel: trim and fill with every option of metafor::trimfill() (estimator L0/R0/Q0,
 * side, the model's tau^2 estimator) next to meta::trimfill() (type L/R, ma.common). Computation:
 * trimfill-options.js. The panel is built here and placed after the Results panel, so index.html needs only the
 * script tag. It reads the same study set as the main table (window.__almPubBiasEngine.analysisSet) and never
 * writes to the main table or its trimFill() object. */
(function () {
  'use strict';
  const T = window.AlmTrimfillOptions, el = (id) => document.getElementById(id);
  const results = el('body') && el('body').closest('section');
  if (!T || !results || el('alm-trimfill')) return;
  const METHOD_LABEL = { REML: 'REML (rma default)', DL: 'DerSimonian–Laird (DL)', PM: 'Paule–Mandel (PM)', ML: 'Maximum likelihood (ML)', HE: 'Hedges (HE)', SJ: 'Sidik–Jonkman (SJ)', EB: 'Empirical Bayes (EB)', HS: 'Hunter–Schmidt (HS)', FE: 'Fixed effect (FE)' };
  const section = document.createElement('section');
  section.id = 'alm-trimfill'; section.className = 'panel';
  section.setAttribute('aria-labelledby', 'tfo-title'); section.style.cssText = 'grid-column:1/-1;min-width:0';
  section.innerHTML = `<style>
    #alm-trimfill .tfo-controls { display:grid; grid-template-columns:repeat(auto-fit,minmax(13rem,1fr)); gap:0.6rem; margin:0.5rem 0; }
    #alm-trimfill button { padding:0.45rem 0.85rem; border-radius:6px; border:1px solid var(--accent); background:var(--panel); color:var(--ink); font-weight:600; cursor:pointer; }
    #alm-trimfill button.primary { background:var(--accent); color:#fff; }
    #alm-trimfill button:focus-visible, #alm-trimfill select:focus-visible, #alm-trimfill input:focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
    #alm-trimfill button:disabled { opacity:0.55; cursor:not-allowed; }
    #alm-trimfill table { font-size:0.85rem; }
    #alm-trimfill tbody th { text-transform:none; letter-spacing:0; font-size:0.85rem; color:var(--ink); font-weight:500; text-align:left; }
    #alm-trimfill pre { background:var(--accent-soft); padding:0.5rem; border-radius:6px; overflow-x:auto; font-size:0.8rem; }
  </style>
  <h2 id="tfo-title">Trim and fill with every option (metafor <code>trimfill</code> and meta <code>trimfill</code>)</h2>
  <p id="tfo-help">Optional. The trim-and-fill row above is fixed: L0 estimator, REML model, side chosen by metafor&rsquo;s rule. Here you choose the estimator (L0, R0 or Q0), the side of the missing studies, and the &tau;&sup2; estimator of the model, as <code>metafor::trimfill(rma(yi, vi, method = ...), side, estimator)</code>. metafor trims, picks the side and refits the filled data with the model&rsquo;s own method. Next to it is <code>meta::trimfill(metagen(...))</code>, which takes the side from the sign of Egger&rsquo;s intercept and by default trims about the common-effect mean (<code>ma.common = TRUE</code>), with average ranks for ties; it has types L and R but no Q0. You get k0 with its standard error (and, for R0, metafor&rsquo;s p-value for k0), the filled estimate with SE, 95% CI and p, &tau;&sup2; and I&sup2;. Same studies as the table above. Matched to metafor 4.8-0 and meta 8.3-0 (<code>hub/shared/tests/unit/b3-trimfill-options.test.mjs</code>).</p>
  <div class="tfo-controls">
    <label for="tfo-est">Estimator of k0
      <select id="tfo-est" aria-describedby="tfo-help"><option value="L0" selected>L0 (default)</option><option value="R0">R0</option><option value="Q0">Q0 (metafor only)</option></select></label>
    <label for="tfo-side">Side of the missing studies
      <select id="tfo-side"><option value="auto" selected>Automatic (each package&rsquo;s own rule)</option><option value="left">Left</option><option value="right">Right</option></select></label>
    <label for="tfo-method">&tau;&sup2; estimator of the model
      <select id="tfo-method">${T.METHODS.map((m) => `<option value="${m}"${m === 'REML' ? ' selected' : ''}>${METHOD_LABEL[m]}</option>`).join('')}</select></label>
    <label for="tfo-macommon" style="display:flex;gap:0.4rem;align-items:center"><input type="checkbox" id="tfo-macommon" checked> meta: trim about the common-effect mean (ma.common = TRUE, meta&rsquo;s default)</label>
  </div>
  <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin:0.5rem 0">
    <button type="button" id="tfo-run" class="primary">Run trim and fill</button>
    <button type="button" id="tfo-csv" disabled>Download trim and fill (CSV)</button>
  </div>
  <p id="tfo-status" role="status" aria-live="polite">Not calculated.</p>
  <p id="tfo-note" role="note"></p>
  <div style="overflow-x:auto">
    <table aria-labelledby="tfo-title">
      <thead><tr><th scope="col">Quantity</th><th scope="col">metafor <code>trimfill()</code></th><th scope="col">meta <code>trimfill()</code></th></tr></thead>
      <tbody id="tfo-body"></tbody>
    </table>
  </div>
  <p style="margin:0.5rem 0 0.2rem">R code for the same analyses:</p>
  <pre id="tfo-rcall" role="region" tabindex="0" aria-label="R code for this trim and fill"></pre>`;
  results.insertAdjacentElement('afterend', section);

  let last = null;
  const fmt = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? String(v) : Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : v.toFixed(4));
  const fmtP = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : v < 1e-4 ? v.toExponential(2) : v.toFixed(4));
  const opts = () => ({ estimator: el('tfo-est').value, side: el('tfo-side').value, method: el('tfo-method').value, maCommon: el('tfo-macommon').checked });

  function clear(msg) {
    last = null;
    el('tfo-body').replaceChildren();
    el('tfo-rcall').textContent = '';
    el('tfo-csv').disabled = true;
    el('tfo-status').textContent = msg || 'Not calculated for the current input.';
    el('tfo-note').textContent = '';
  }
  function compute() {
    const E = window.__almPubBiasEngine;
    if (!E) throw Error('The page engine is not loaded.');
    const binary = el('format').value === 'binary', set = E.analysisSet(binary, el('src').value), rows = set.rows;
    if (rows.length < 3) throw Error('Trim and fill needs at least 3 studies; there ' + (rows.length === 1 ? 'is ' : 'are ') + rows.length + '.');
    const o = opts(), yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    let mf, mt;
    try { mf = T.trimfill(yi, vi, { method: o.method, estimator: o.estimator, side: o.side }); } catch (e) { mf = { error: e.message }; }
    if (o.estimator === 'Q0') mt = { error: 'not available: meta::trimfill() has type "L" or "R" only' };
    else {
      try {
        mt = T.metaTrimfill(yi, vi, { type: o.estimator === 'R0' ? 'R' : 'L', left: o.side === 'auto' ? null : o.side === 'left',
          maCommon: o.method === 'FE' ? true : o.maCommon, methodTau: o.method === 'FE' ? 'REML' : o.method });
      } catch (e) { mt = { error: e.message }; }
    }
    return { o, k: rows.length, excluded: set.excluded.length, binary, mf, mt, yi, vi };
  }
  // One row: label, metafor text/value, meta text/value. Values go in data attributes for tests and the CSV.
  function row(label, key, a, b) {
    const tr = document.createElement('tr'), th = document.createElement('th');
    th.scope = 'row'; th.textContent = label; tr.append(th);
    for (const [cell, pkg] of [[a, 'metafor'], [b, 'meta']]) {
      const td = document.createElement('td');
      td.textContent = cell.text;
      if (key) { td.dataset.tfoKey = key; td.dataset.tfoPkg = pkg; if (cell.value !== undefined) td.dataset.tfoValue = String(cell.value); }
      tr.append(td);
    }
    el('tfo-body').append(tr);
  }
  const c = (text, value) => ({ text, value });
  function render(res) {
    const { o, mf, mt } = res, fe = o.method === 'FE';
    el('tfo-body').replaceChildren();
    const na = (x) => c(x.error ? 'not calculated: ' + x.error : '—');
    const mfit = mf.error ? null : mf.fit, mtf = mt.error ? null : (fe ? mt.common : mt.random);
    const get = (x, f) => (x && !x.error ? f(x) : na(x || {}));
    row('Side of the missing studies', 'side',
      get(mf, (x) => c(x.side + (x.sideAuto ? ' (metafor’s rule: sign of the slope of rma(yi, vi, mods = sqrt(vi)))' : ' (chosen)'), x.side)),
      get(mt, (x) => c((x.left ? 'left' : 'right') + (x.leftAuto ? ' (meta’s rule: sign of Egger’s intercept, ' + fmt(x.egger) + ')' : ' (chosen)'), x.left ? 'left' : 'right')));
    row('Estimator', 'estimator', get(mf, (x) => c('estimator = "' + x.estimator + '"', x.estimator)), get(mt, (x) => c('type = "' + x.type + '"', x.type)));
    row('Missing studies k0', 'k0', get(mf, (x) => c(String(x.k0), x.k0)), get(mt, (x) => c(String(x.k0), x.k0)));
    row('Standard error of k0 (se.k0)', 'se_k0', get(mf, (x) => c(fmt(x.seK0), x.seK0)), c('not reported by meta'));
    row('p-value for k0 (R0 only: P(k0 or more) under no missing studies)', 'p_k0', get(mf, (x) => c(x.estimator === 'R0' ? fmtP(x.pK0) : '— (R0 only)', x.pK0)), c('not reported by meta'));
    row('Iterations', 'iterations', get(mf, (x) => c(String(x.iterations), x.iterations)), get(mt, (x) => c(String(x.nIter), x.nIter)));
    row('Trimmed mean used to fill', 'trimmed_mean', get(mf, (x) => c(fmt(x.trimmedMean) + ' (' + (fe ? 'fixed-effect' : 'τ² ' + o.method) + ')', x.trimmedMean)),
      get(mt, (x) => c(fmt(x.trimmedMean) + ' (' + (x.maCommon ? 'common-effect, ma.common = TRUE' : 'random-effects, τ² ' + x.methodTau + ', ma.common = FALSE') + ')', x.trimmedMean)));
    row('Studies after filling', 'k_all', get(mf, (x) => c(String(x.kAll), x.kAll)), get(mt, (x) => c(String(x.kAll), x.kAll)));
    row('Model for the filled data', 'model', get(mf, () => c(fe ? 'fixed-effect (method = "FE")' : 'random-effects, τ² ' + o.method, o.method)),
      get(mt, (x) => c(fe ? 'common-effect (TE.common)' : 'random-effects, method.tau = "' + x.methodTau + '"', fe ? 'common' : x.methodTau)));
    const fitRows = [['Filled estimate', 'est', (f) => c(fmt(f.est), f.est)], ['SE', 'se', (f) => c(fmt(f.se), f.se)],
      ['95% CI', 'ci', (f) => c(fmt(f.ciLb) + ' to ' + fmt(f.ciUb), f.ciLb + ' ' + f.ciUb)], ['z', 'zval', (f) => c(fmt(f.zval), f.zval)], ['p-value', 'pval', (f) => c(fmtP(f.pval), f.pval)]];
    for (const [label, key, f] of fitRows) row(label, key, mfit ? f(mfit) : na(mf), mtf ? f(mtf) : na(mt));
    row('τ²', 'tau2', mfit ? c(fmt(mfit.tau2), mfit.tau2) : na(mf), mtf ? c(fe ? '0 (common effect)' : fmt(mt.tau2), fe ? 0 : mt.tau2) : na(mt));
    row('I² (metafor: from τ²; meta: from Q)', 'I2', mfit ? c(fmt(mfit.I2) + '%', mfit.I2) : na(mf), mtf ? c(fmt(mt.I2) + '%', mt.I2) : na(mt));
    el('tfo-rcall').textContent = '# yi = effects, vi = SE^2' + (res.binary ? ' (log odds ratios from the 2x2 counts, as in the table above)' : '') +
      '\nlibrary(metafor)\n' + T.rCall(o) + '\n\nlibrary(meta)\n' + T.metaRCall(o);
    el('tfo-status').textContent = 'k = ' + res.k + ' studies' + (res.excluded ? ' (' + res.excluded + ' excluded as in the main table)' : '') + '. ' +
      (res.k < 10 ? 'Fewer than 10 studies: trim and fill is unreliable (Sterne 2011). ' : '') + 'Trim and fill is a sensitivity analysis, not a correction.';
    const notes = [];
    if (!mf.error && !mt.error) {
      const fm = mf.fit.est, tm = (fe ? mt.common : mt.random).est;
      if (mf.k0 === mt.k0 && Math.abs(fm - tm) <= 1e-8 * Math.max(1, Math.abs(fm))) notes.push('metafor and meta agree: k0 = ' + mf.k0 + '.');
      else {
        const why = [];
        if (mf.side !== (mt.left ? 'left' : 'right')) why.push('they impute on different sides (metafor’s rule uses the slope on sqrt(vi) of the ' + o.method + ' model, meta’s the sign of Egger’s intercept)');
        if (mt.maCommon && !fe) why.push('meta trims about the common-effect mean, metafor about the ' + o.method + ' random-effects mean');
        if (!why.length) why.push('meta ranks tied distances by their average and rounds R0 differently');
        notes.push('metafor and meta differ (k0 ' + mf.k0 + ' vs ' + mt.k0 + '): ' + why.join('; ') + '.');
      }
    }
    if (o.side === 'auto' && o.estimator === 'L0' && o.method === 'REML') notes.push('These are the settings of the trim-and-fill row above (k0 is the same; that row stops REML at metafor’s default threshold, this panel at 1e-12, so the estimate may differ in the 6th decimal).');
    // Tied effects with different SEs: k0 and the estimate can depend on the order of those rows, in R as here.
    const N = window.AlmTrimFillNotes;
    if (N && res.yi) {
      const mtOpts = { type: o.estimator === 'R0' ? 'R' : 'L', left: o.side === 'auto' ? null : o.side === 'left', maCommon: fe ? true : o.maCommon, methodTau: fe ? 'REML' : o.method };
      const a = mf.error ? null : N.orderCheck(res.yi, res.vi, (y, v) => { const r = T.trimfill(y, v, { method: o.method, estimator: o.estimator, side: o.side }); return { k0: r.k0, est: r.fit.est }; });
      const b = mt.error ? null : N.orderCheck(res.yi, res.vi, (y, v) => { const r = T.metaTrimfill(y, v, mtOpts); return { k0: r.k0, est: (fe ? r.common : r.random).est }; });
      if (a) notes.push('metafor column. ' + N.orderText(a));
      if (b) notes.push('meta column. ' + N.orderText(b));
      // Distances equal within rounding (metafor column; the meta column already ranks them as ties).
      const t = mf.error || !N.tieCheck ? null : N.tieCheck({ k0: mf.k0, est: mf.fit.est }, () => { const r = T.trimfill(res.yi, res.vi, { method: o.method, estimator: o.estimator, side: o.side, tieTol: N.TIE_TOL }); return { k0: r.k0, est: r.fit.est }; });
      if (t) notes.push('metafor column. ' + N.tieText(t));
    }
    el('tfo-note').textContent = notes.join(' ');
    el('tfo-csv').disabled = false;
  }
  function run() {
    try { last = compute(); render(last); } catch (e) { clear('Not calculated: ' + e.message); }
  }
  function csvCell(v) { return v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v)) ? '' : typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"'; }
  function csvText() {
    if (!last) return '';
    const { o, mf, mt } = last, fe = o.method === 'FE', ff = mf.error ? null : mf.fit, tf = mt.error ? null : (fe ? mt.common : mt.random);
    const lines = ['quantity,metafor,meta'], add = (q, a, b) => lines.push(q + ',' + csvCell(a) + ',' + csvCell(b));
    add('k', last.k, last.k); add('tau2_method', o.method, fe ? 'common' : (mt.methodTau || ''));
    add('error', mf.error, mt.error);
    add('estimator', o.estimator, mt.type); add('side_requested', o.side, o.side);
    add('side', mf.side, mt.error ? null : (mt.left ? 'left' : 'right'));
    add('k0', mf.k0, mt.k0); add('se_k0', mf.seK0, null); add('p_k0', mf.pK0, null); add('iterations', mf.iterations, mt.nIter);
    add('trimmed_mean', mf.trimmedMean, mt.trimmedMean); add('ma_common', null, mt.error ? null : String(mt.maCommon).toUpperCase());
    for (const k of ['est', 'se', 'zval', 'pval', 'ciLb', 'ciUb']) add(k, ff && ff[k], tf && tf[k]);
    add('tau2', ff && ff.tau2, tf && (fe ? 0 : mt.tau2)); add('I2', ff && ff.I2, tf && mt.I2);
    const n = Math.max((mf.filled || []).length, (mt.filled || []).length);
    for (let i = 0; i < n; i++) {
      const a = (mf.filled || [])[i], b = (mt.filled || [])[i];
      add('filled_' + (i + 1) + '_yi', a && a.yi, b && b.yi); add('filled_' + (i + 1) + '_vi', a && a.vi, b && b.vi);
    }
    add('r_call', T.rCall(o), T.metaRCall(o));
    return lines.join('\n') + '\n';
  }
  function csv() {
    if (!last) return;
    const blob = new Blob([csvText()], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'trimfill-options.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  el('tfo-run').addEventListener('click', run);
  el('tfo-csv').addEventListener('click', csv);
  for (const id of ['tfo-est', 'tfo-side', 'tfo-method', 'tfo-macommon']) el(id).addEventListener('change', () => clear());
  for (const id of ['src', 'format']) if (el(id)) { el(id).addEventListener('input', () => clear()); el(id).addEventListener('change', () => clear()); }
  // Any re-run of the main analysis (Run, CSV upload, example datasets, the bus, undo) rewrites #body: clear then too.
  if (window.MutationObserver) new MutationObserver(() => { if (last) clear(); }).observe(el('body'), { childList: true });
  window.AlmTrimfillOptionsUI = { run, csv, csvText, last: () => last, clear };
})();
