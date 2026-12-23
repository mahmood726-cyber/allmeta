/* pubbias-tests: panel for the extra meta::metabias tests on two-by-two data (engine: metabias-binary.js).
 * Re-renders whenever the main results table is redrawn, from the same study set (the page's analysisSet). */
(function () {
  'use strict';
  const M = window.AlmMetabiasBinary, el = id => document.getElementById(id);
  const REASONS = {
    'k-below-3': 'needs at least 3 studies',
    'singular-design': 'the predictor is the same for every study, so the regression is undefined',
    'same-precision': 'all studies have the same precision',
    'perfect-fit': 'the regression fits exactly, so its standard error is zero',
    'degenerate-table': 'a study has only one possible table given its margins',
    'rank-correlation-undefined': 'the rank correlation is undefined (all values tied)'
  };
  const fmt = v => Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : v.toFixed(4);
  const fmtP = v => v < 1e-4 ? v.toExponential(2) : v.toFixed(4);
  function cell(tr, text, key, v) {
    const td = document.createElement('td'); td.textContent = text;
    if (key) { td.dataset.mbKey = key; td.dataset.mbValue = String(v); }
    tr.append(td); return td;
  }
  function render() {
    const body = el('mb-body'), status = el('mb-status');
    if (!body || !M) return;
    body.replaceChildren(); window._almLastMetabiasBinary = null;
    if (el('format').value !== 'binary') { status.textContent = 'These tests need two-by-two input (events and group sizes); choose that input format above.'; return; }
    let set, all;
    try { set = window.__almPubBiasEngine.analysisSet(true, el('src').value); all = window.__almPubBiasEngine.parseBinary(el('src').value); }
    catch (e) { status.textContent = 'Not run: ' + e.message; return; }
    const res = M.compute(set.rows, all);
    window._almLastMetabiasBinary = res;
    status.textContent = 'k = ' + res.k + (set.excluded.length ? ' (' + set.excluded.length + ' of ' + set.kInput + ' input studies excluded, as in the main table)' : '')
      + (res.k < 10 ? '. Fewer than 10 studies: meta::metabias does not run these tests by default (k.min = 10); read them as illustrative.' : '.');
    const shown = M.TESTS.slice();
    if (res.tests.ruckerAll) shown.splice(1, 0, { key: 'ruckerAll', label: 'Rücker arcsine, all ' + all.length + ' input studies (as R: metabin(sm = "ASD") keeps the excluded ones)' });
    for (const { key, label } of shown) {
      const r = res.tests[key], tr = document.createElement('tr'), th = document.createElement('th');
      th.scope = 'row'; th.textContent = label; tr.append(th);
      if (r.status !== 'ok') { const td = cell(tr, 'Refused: ' + (REASONS[r.reason] || r.reason)); td.colSpan = 4; td.dataset.mbRefusal = key; body.append(tr); continue; }
      const v = r.values, rank = key === 'schwarzer';
      cell(tr, (rank ? 'z = ' : 't(' + v.df + ') = ') + fmt(v.statistic), key + '.statistic', v.statistic);
      cell(tr, fmtP(v.p), key + '.p', v.p);
      if (rank) cell(tr, 'Kendall S = ' + v.ks + ' (SE ' + fmt(v.seKs) + ')', key + '.ks', v.ks);
      else cell(tr, fmt(v.bias) + ' (SE ' + fmt(v.seBias) + ')', key + '.bias', v.bias);
      cell(tr, v.p < 0.05 ? 'p < 0.05' : 'p ≥ 0.05');
      body.append(tr);
    }
  }
  const target = el('body');
  if (target && window.MutationObserver) new MutationObserver(render).observe(target, { childList: true });
  if (el('format')) el('format').addEventListener('change', render);
  render();
  window.__almMetabiasBinaryRender = render;
})();
