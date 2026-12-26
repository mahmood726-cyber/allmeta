/* pubbias-tests "Sensitivity analysis with fixed selection weights" panel (#alm-fixw): reads the studies above with the
 * page's own parser and study set, runs fixed-weights.js (the step-function selection model of metafor::selmodel with
 * every weight fixed, as Vevea & Woods 2005), shows the table, the weights and the R code, and offers a CSV.
 * Results clear whenever the studies or the panel's options change. Nothing else on the page is changed. */
(function () {
  'use strict';
  const F = window.AlmFixedWeights, el = (id) => document.getElementById(id);
  if (!F || !el('fixw-run')) return;
  let last = null;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v) => (!Number.isFinite(v) ? '—' : v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-4) ? v.toExponential(3) : v.toFixed(4));
  const fmtP = (p) => (!Number.isFinite(p) ? '—' : p < 1e-4 ? '< 0.0001' : p.toFixed(4));
  const DASH = ['', '6 3', '2 3', '8 3 2 3', '1 4'];

  function studies() {
    const E = window.__almPubBiasEngine, binary = el('format').value === 'binary';
    const set = E.analysisSet(binary, el('src').value), rows = set.rows;
    return { yi: rows.map((r) => r.te), vi: rows.map((r) => r.se * r.se), excluded: set.excluded.length, kInput: set.kInput };
  }
  function clear(msg, refused) {
    last = null;
    el('fixw-out').innerHTML = ''; el('fixw-rcall').textContent = ''; el('fixw-csv').disabled = true;
    const s = el('fixw-status'); s.textContent = msg || 'Not calculated for the current input.'; s.classList.toggle('fixw-refused', !!refused);
  }
  function sync() { const custom = el('fixw-set').value === 'custom'; el('fixw-custom').hidden = !custom; }

  function options() {
    const lv = el('fixw-level').value.trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(lv) || !(Number(lv) >= 0.5 && Number(lv) < 1)) { const e = Error('The confidence level must be a number from 0.5 to below 1, for example 0.95.'); e.refusal = true; throw e; }
    return { alternative: el('fixw-alt').value, model: el('fixw-model').value, level: Number(lv) };
  }
  function scenarios(opts) {
    if (el('fixw-set').value === 'vw') {
      if (opts.alternative === 'two.sided') { const e = Error('The Vevea and Woods weights are defined for one-sided p-values. Choose the direction that selection favours, or enter your own cut-points and weights.'); e.refusal = true; throw e; }
      return F.vwScenarios();
    }
    const steps = F.parseList(el('fixw-steps').value, 'cut-points'), delta = F.parseList(el('fixw-delta').value, 'weights');
    const sp = F.spec(steps, delta);
    return [{ id: 'custom', label: 'Your weights', steps: sp.steps, delta: sp.delta }];
  }

  function intervalLabel(steps, j) { return j === 0 ? 'p ≤ ' + steps[0] : steps[j - 1] + ' < p ≤ ' + steps[j]; }

  function plot(S) {
    const W = 640, H = 240, L = 52, R = 12, T = 14, B = 40, rows = S.rows.filter((r) => !r.error || r.delta);
    const top = Math.max(1, ...rows.map((r) => Math.max(...r.delta)));
    const x = (p) => L + p * (W - L - R), y = (w) => T + (1 - w / top) * (H - T - B);
    let s = '<svg id="fixw-plot" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-labelledby="fixw-plot-t" style="max-width:100%;height:auto">' +
      '<title id="fixw-plot-t">Relative probability of publication by p-value under each set of weights</title>' +
      '<rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '" fill="none" stroke="currentColor" stroke-opacity="0.4"/>';
    for (const p of [0, 0.25, 0.5, 0.75, 1]) s += '<text x="' + x(p) + '" y="' + (H - B + 16) + '" text-anchor="middle" font-size="11" fill="currentColor">' + p + '</text>';
    for (const w of [0, top / 2, top]) s += '<text x="' + (L - 6) + '" y="' + (y(w) + 4) + '" text-anchor="end" font-size="11" fill="currentColor">' + Number(w.toFixed(2)) + '</text>';
    s += '<text x="' + x(0.5) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="12" fill="currentColor">' + (S.unadjusted.alternativeShown === 'two.sided' ? 'Two-sided' : 'One-sided') + ' p-value</text>' +
      '<text transform="translate(13 ' + (T + (H - T - B) / 2) + ') rotate(-90)" text-anchor="middle" font-size="12" fill="currentColor">Weight</text>';
    rows.forEach((r, q) => {
      let d = '', prev = 0;
      r.steps.forEach((st, j) => { d += (j === 0 ? 'M' : 'L') + x(prev).toFixed(1) + ' ' + y(r.delta[j]).toFixed(1) + 'L' + x(st).toFixed(1) + ' ' + y(r.delta[j]).toFixed(1); prev = st; });
      s += '<path class="fixw-curve" data-scenario="' + esc(r.id) + '" d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + (q % 2 ? 1.5 : 2.2) + '"' + (DASH[q % DASH.length] ? ' stroke-dasharray="' + DASH[q % DASH.length] + '"' : '') + '/>';
    });
    s += '</svg><ul class="fixw-legend">' + rows.map((r, q) => '<li><svg width="46" height="10" aria-hidden="true"><line x1="0" y1="5" x2="46" y2="5" stroke="currentColor" stroke-width="' + (q % 2 ? 1.5 : 2.2) + '"' +
      (DASH[q % DASH.length] ? ' stroke-dasharray="' + DASH[q % DASH.length] + '"' : '') + '/></svg> ' + esc(r.label) + '</li>').join('') + '</ul>';
    return s;
  }

  function render(S, opts, st) {
    const pct = Number((100 * opts.level).toPrecision(6)) + '%', u = S.unadjusted, re = opts.model === 'RE';
    const cell = (key, v, txt) => '<td data-key="' + key + '"' + (Number.isFinite(v) ? ' data-value="' + v + '"' : '') + '>' + txt + '</td>';
    const line = (id, label, r, change) => '<tr data-row="' + esc(id) + '"><th scope="row">' + esc(label) + '</th>' + cell('mu', r.mu, fmt(r.mu)) + cell('se', r.se, fmt(r.se)) +
      cell('lower', r.lower, fmt(r.lower)) + cell('upper', r.upper, fmt(r.upper)) + cell('p', r.p, fmtP(r.p)) + (re ? cell('tau2', r.tau2, fmt(r.tau2)) + cell('seTau2', r.seTau2, fmt(r.seTau2)) : '') +
      cell('change', change, change === null ? '—' : (change > 0 ? '+' : '') + fmt(change)) + cell('logLik', r.logLik, fmt(r.logLik)) + '</tr>';
    let h = '<div style="overflow-x:auto"><table id="fixw-table"><caption>Mean effect ' + (re ? 'and between-study variance ' : '') + 'under each set of selection weights: ' + u.k + ' studies, ' +
      (re ? 'random effects by maximum likelihood' : 'equal effects') + ', ' + (opts.alternative === 'two.sided' ? 'two-sided p-values' : 'one-sided p-values, selection favouring ' + (opts.alternative === 'greater' ? 'positive' : 'negative') + ' effects') + '</caption>' +
      '<thead><tr><th scope="col">Selection weights</th><th scope="col">Mean &mu;</th><th scope="col">SE</th><th scope="col">' + pct + ' CI lower</th><th scope="col">' + pct + ' CI upper</th><th scope="col">p-value</th>' +
      (re ? '<th scope="col">&tau;&sup2;</th><th scope="col">SE of &tau;&sup2;</th>' : '') + '<th scope="col">Change in &mu;</th><th scope="col">Log-likelihood</th></tr></thead><tbody>' + line('unadjusted', 'No selection (unadjusted)', u, null);
    const cols = re ? 9 : 7;
    for (const r of S.rows) h += r.error ? '<tr data-row="' + esc(r.id) + '" class="fixw-notfit"><th scope="row">' + esc(r.label) + '</th><td colspan="' + cols + '">Not fitted: ' + esc(r.error) + '</td></tr>' : line(r.id, r.label, r, r.change);
    h += '</tbody></table></div>';
    const ok = S.rows.filter((r) => !r.error);
    if (ok.length) {
      const big = ok.reduce((a, b) => (Math.abs(b.change) > Math.abs(a.change) ? b : a));
      const sig = (r) => Number.isFinite(r.lower) && (r.lower > 0 || r.upper < 0);
      const flip = ok.filter((r) => sig(r) !== sig(u));
      h += '<p id="fixw-reading">' + (ok.length > 1 ? 'Largest change in the mean: ' + (big.change > 0 ? '+' : '') + fmt(big.change) + ' (' + esc(big.label.toLowerCase()) + '). ' : '') +
        (flip.length ? 'The ' + pct + ' interval ' + (sig(u) ? 'excludes 0 without selection but includes 0 under: ' : 'includes 0 without selection but excludes 0 under: ') + flip.map((r) => esc(r.label.toLowerCase())).join('; ') + '.'
          : 'The ' + pct + ' interval ' + (sig(u) ? 'excludes' : 'includes') + ' 0 without selection and under ' + (ok.length > 1 ? 'every set of weights' : 'these weights') + '.') +
        ' The weights are assumptions, not estimates: the table shows how far the result moves if selection of that strength took place, not whether it did.</p>';
    }
    // weights by interval
    const ref = ok[0] || S.rows[0], steps = ref.steps, same = S.rows.every((r) => r.steps.length === steps.length && r.steps.every((x, j) => x === steps[j]));
    if (same) {
      h += '<details id="fixw-weights" open><summary>Weights and number of studies in each p-value interval</summary><div style="overflow-x:auto"><table><thead><tr><th scope="col">Interval</th><th scope="col">Studies</th>' +
        S.rows.map((r) => '<th scope="col">' + esc(r.label) + '</th>').join('') + '</tr></thead><tbody>' +
        steps.map((_, j) => '<tr><th scope="row">' + intervalLabel(steps, j) + '</th><td data-key="count">' + (ok[0] ? ok[0].counts[j] : '—') + '</td>' + S.rows.map((r) => '<td>' + r.delta[j] + '</td>').join('') + '</tr>').join('') +
        '</tbody></table></div></details>';
    }
    h += plot(S);
    // the same note under several sets of weights is printed once, with the sets it applies to
    const notes = [], by = new Map(), fits = [{ label: 'No selection', notes: u.notes }].concat(ok);
    for (const r of fits) for (const n of r.notes) { if (!by.has(n)) by.set(n, []); by.get(n).push(r.label); }
    for (const [n, labels] of by) notes.push((labels.length === fits.length && fits.length > 1 ? 'Every fit' : labels.map(esc).join('; ')) + ': ' + esc(n));
    if (u.k < 10) notes.push('With ' + u.k + ' studies the adjusted estimates are imprecise; read the table as a rough guide.');
    if (st.excluded) notes.push(st.excluded + ' of ' + st.kInput + ' input studies excluded (no information on the odds ratio), as in the main table.');
    notes.push('metafor computes the standard errors by numerical differentiation and weightr gives none for fixed weights; here they come from the exact second derivatives of the log-likelihood.');
    h += '<ul id="fixw-notes">' + notes.map((n) => '<li>' + n + '</li>').join('') + '</ul>';
    el('fixw-out').innerHTML = h;
  }

  function run() {
    let st, opts, scen;
    try { opts = options(); st = studies(); scen = scenarios(opts); }
    catch (e) { clear('Not calculated: ' + e.message, true); return; }
    try {
      const S = F.sensitivity(st.yi, st.vi, scen, opts);
      S.unadjusted.alternativeShown = opts.alternative;
      render(S, opts, st);
      el('fixw-rcall').textContent = F.rScript(scen, opts);
      const ok = S.rows.filter((r) => !r.error);
      const s = el('fixw-status'); s.classList.toggle('fixw-refused', !ok.length);
      s.textContent = ok.length ? 'Fitted ' + ok.length + ' selection model' + (ok.length === 1 ? '' : 's') + ' with fixed weights to ' + S.unadjusted.k + ' studies: mean ' + fmt(S.unadjusted.mu) + ' without selection, ' +
        (ok.length === 1 ? fmt(ok[0].mu) + ' with these weights.' : fmt(Math.min(...ok.map((r) => r.mu))) + ' to ' + fmt(Math.max(...ok.map((r) => r.mu))) + ' with selection.')
        : 'Not calculated: ' + S.rows[0].error;
      last = { S, opts, scen }; el('fixw-csv').disabled = !ok.length;
    } catch (e) { clear('Not calculated: ' + e.message, true); }
  }
  function csv() {
    if (!last) return;
    const blob = new Blob([F.toCSV(last.S)], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'fixed-selection-weights.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }

  el('fixw-run').addEventListener('click', run);
  el('fixw-csv').addEventListener('click', csv);
  el('fixw-set').addEventListener('change', () => { sync(); clear(); });
  for (const id of ['fixw-alt', 'fixw-model']) el(id).addEventListener('change', () => clear());
  for (const id of ['fixw-steps', 'fixw-delta', 'fixw-level']) el(id).addEventListener('input', () => clear());
  for (const id of ['src', 'format']) if (el(id)) el(id).addEventListener(id === 'src' ? 'input' : 'change', () => clear());
  if (el('btn-run')) el('btn-run').addEventListener('click', () => clear());
  sync();
  window.AlmFixedWeightsUI = { run, clear, last: () => last };
})();
