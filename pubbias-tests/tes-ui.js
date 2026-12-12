/* pubbias-tests #alm-tes panel: test of excess significance, metafor::tes(). Computation: tes.js.
 * Reads the same study set as the main table (window.__almPubBiasEngine.analysisSet) and never writes to it.
 * Results clear whenever the input, the format, the panel's options or the main table change. */
(function () {
  'use strict';
  const T = window.AlmTes, el = (id) => document.getElementById(id);
  if (!T || !el('alm-tes')) return;
  const RE_METHODS = { REML: 'tau2REML', DL: 'tau2DL', PM: 'tau2PM' };
  let last = null, rendering = false;

  const fmt = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? String(v) : Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : v.toFixed(4));
  const fmtP = (v) => (Number.isNaN(v) ? '—' : v < 1e-4 ? (v === 0 ? '< 1e-300' : v.toExponential(2)) : v.toFixed(4));
  // R's quantile(type = 7)
  function quantile(xs, p) {
    const s = xs.slice().sort((a, b) => a - b), h = (s.length - 1) * p, lo = Math.floor(h);
    return lo + 1 < s.length ? s[lo] + (h - lo) * (s[lo + 1] - s[lo]) : s[lo];
  }
  function num(id, what) {
    const t = el(id).value.trim();
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) throw Error(what + ' "' + t + '" is not a number.');
    return Number(t);
  }
  function opts() {
    const o = { alternative: el('tes-alt').value, tesAlternative: el('tes-tesalt').value, correct: el('tes-correct').checked };
    o.test = el('tes-test').value || null;
    o.alpha = num('tes-alpha', 'alpha'); o.tesAlpha = num('tes-tesalpha', 'tes.alpha'); o.H0 = num('tes-h0', 'H0');
    if (!(o.alpha > 0 && o.alpha < 1)) throw Error('alpha must be between 0 and 1.');
    if (!(o.tesAlpha > 0 && o.tesAlpha < 1)) throw Error('tes.alpha must be between 0 and 1.');
    return o;
  }
  function syncControls() {
    const src = el('tes-src').value;
    el('tes-theta-wrap').hidden = src !== 'value';
    el('tes-reltol').disabled = !RE_METHODS[src];
    el('tes-correct').disabled = el('tes-test').value !== 'chi2' && el('tes-test').value !== '';
  }
  function clear(msg) {
    if (rendering) return;
    last = null;
    el('tes-body').replaceChildren();
    el('tes-rcall').textContent = '';
    el('tes-csv').disabled = true;
    el('tes-status').textContent = msg || 'Not calculated for the current input.';
    el('tes-note').textContent = '';
  }
  function row(tbody, label, text, key, value) {
    const tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
    th.scope = 'row'; th.textContent = label; td.textContent = text;
    if (key) { td.dataset.tesKey = key; td.dataset.tesValue = Array.isArray(value) ? value.join(' ') : String(value); }
    tr.append(th, td); tbody.append(tr);
  }
  function compute() {
    const E = window.__almPubBiasEngine;
    if (!E) throw Error('The page engine is not loaded.');
    const binary = el('format').value === 'binary', set = E.analysisSet(binary, el('src').value), rows = set.rows, k = rows.length;
    if (k < 1) throw Error('No studies to analyse.');
    const yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    const o = opts(), srcKind = el('tes-src').value, src = { kind: 'FE' };
    if (srcKind === 'value') { src.kind = 'value'; src.theta = num('tes-theta', 'theta'); o.theta = src.theta; }
    else if (RE_METHODS[srcKind]) {
      if (k < 2) throw Error('A random-effects fit needs at least 2 studies.');
      const fit = window.AlmMaCore.pool(yi, vi, { method: srcKind });
      src.kind = 'RE'; src.method = srcKind; src.fit = fit; o.theta = fit.mu; o.tau2 = fit.tau2;
      o.relTol = el('tes-reltol').value === 'tight' ? 1e-12 : T.UNIROOT_TOL;
    }
    const res = T.tes(yi, vi, o);
    // uniroot()'s tolerance is absolute (1.2e-4): on a small effect scale metafor's theta.lim is coarse. Recompute the
    // root with a tolerance relative to the scale and show it when it differs at the displayed precision.
    let limPrecise = null;
    if (res.thetaLim && res.thetaLim.some((v) => !Number.isNaN(v))) {
      const scale = Math.max(Math.abs(res.theta), Math.abs(o.H0), Math.min.apply(null, vi.map(Math.sqrt)));
      const p = T.tes(yi, vi, Object.assign({}, o, { test: res.test, limTol: 1e-10 * scale })).thetaLim;
      if (p.some((v, i) => fmt(v) !== fmt(res.thetaLim[i]))) limPrecise = p;
    }
    // metafor's default integrate() tolerance (1.2e-4, absolute and relative) can be coarse when the studies' SEs are
    // small next to tau: report the tight-tolerance E and p when they differ visibly.
    let tight = null;
    if (src.kind === 'RE' && o.tau2 > 0 && o.relTol !== 1e-12) {
      const t = T.tes(yi, vi, Object.assign({}, o, { test: res.test, relTol: 1e-12, findLim: false }));
      if (Math.abs(t.E - res.E) > 1e-4 * Math.max(1, res.E) || Math.abs(t.pval - res.pval) > 1e-4) tight = t;
    }
    return { o, src, k, binary, excluded: set.excluded.length, yi, vi, res, limPrecise, tight, terms: T._internal.chooseSum(k, jsOf(res, o)) };
  }
  function jsOf(res, o) {
    const js = []; for (let j = o.tesAlternative === 'greater' ? res.O : 0; j <= (o.tesAlternative === 'less' ? res.O : res.k); j++) js.push(j);
    return js;
  }
  // metafor's two-sided theta.lim is not in numerical order (c(-0.215, -0.678) for negative effects): order a
  // finite pair before labelling it (lower, upper); a pair with an NA stays in metafor's order, unlabelled.
  const ordered = (lim) => (lim.length === 2 && lim.every(Number.isFinite) ? lim.slice().sort((a, b) => a - b) : lim);
  const limLabel = (lim) => (lim.length !== 2 ? '' : lim.every(Number.isFinite) ? ' (lower, upper)' : ' (in metafor\u2019s order)');
  const limKeys = (lim, sfx) => (lim.length !== 2 ? ['theta_lim' + sfx] : lim.every(Number.isFinite) ? ['theta_lim_lower' + sfx, 'theta_lim_upper' + sfx] : ['theta_lim_1' + sfx, 'theta_lim_2' + sfx]);
  const srcLabel = (src) => (src.kind === 'RE' ? 'random-effects fit, rma(method = "' + src.method + '"): θ = ' + fmt(src.fit.mu) + ', τ² = ' + fmt(src.fit.tau2) + (src.fit.tau2 > 0 ? ' (power averaged over N(θ, τ²))' : ' (τ² = 0: as the fixed-effect power)')
    : src.kind === 'value' ? 'given value θ = ' + fmt(src.theta) : 'fixed-effect (inverse-variance) estimate θ = ');
  function render(r) {
    const { res, src, o } = r, body = el('tes-body');
    body.replaceChildren();
    row(body, 'θ used for the power of each study', src.kind === 'FE' ? srcLabel(src) + fmt(res.theta) : srcLabel(src), 'theta', res.theta);
    row(body, 'Observed number of significant findings', res.O + ' (out of ' + res.k + ')', 'O', res.O);
    row(body, 'Expected number of significant findings', fmt(res.E), 'E', res.E);
    row(body, 'Observed / expected', fmt(res.OEratio), 'OEratio', res.OEratio);
    if (res.k > 5) {
      const q = [0, 0.25, 0.5, 0.75, 1].map((p) => quantile(res.power, p));
      row(body, 'Estimated power of the tests (min, q1, median, q3, max)', q.map(fmtP).join(', '), 'power_quantiles', q);
    } else row(body, 'Estimated power of each study’s test', res.power.map(fmtP).join(', '), 'power', res.power);
    const how = res.test === 'chi2' ? 'X² = ' + fmt(res.X2) + ', df = 1' : res.test === 'binom' ? 'binomial test' : 'exact test';
    row(body, 'Test of excess significance (' + res.tesAlternative + ')', 'p = ' + fmtP(res.pval) + ' (' + how + (res.autoTest ? ', metafor’s default choice' : '') + ')', 'pval', res.pval);
    if (res.test === 'chi2') row(body, 'Chi-square statistic', fmt(res.X2), 'X2', res.X2);
    if (res.thetaLim) {
      const lim = ordered(res.thetaLim), txt = lim.map((v) => (Number.isNaN(v) ? 'not estimable' : fmt(v))).join(', ');
      const where = lim.some((v) => !Number.isNaN(v)) ? ' (where p = ' + (res.tesAlternative === 'two.sided' ? res.tesAlpha / 2 : res.tesAlpha) + ')' : '';
      row(body, 'Limit estimate θ_lim' + limLabel(res.thetaLim), txt + where, 'theta_lim', lim);
      if (r.limPrecise) row(body, 'θ_lim to a tolerance relative to the effect scale' + limLabel(r.limPrecise), ordered(r.limPrecise).map((v) => (Number.isNaN(v) ? 'not estimable' : fmt(v))).join(', ') +
        ' (metafor\u2019s uniroot() stops within an absolute 1.2e-4, coarse on this scale)', 'theta_lim_precise', ordered(r.limPrecise));
    }
    const data = 'yi <- c(' + r.yi.map(String).join(', ') + ')\nvi <- c(' + r.vi.map(String).join(', ') + ')';
    el('tes-rcall').textContent = '# yi = effects, vi = SE^2 of the ' + r.k + ' studies analysed' + (r.binary ? ' (log odds ratios)' : '') + '\nlibrary(metafor)\n' + data + '\n' + T.rCall(o, src);
    el('tes-status').textContent = 'k = ' + r.k + ' studies' + (r.excluded ? ' (' + r.excluded + ' excluded as in the main table)' : '') + '.';
    const notes = [];
    if (res.test === 'exact' && r.terms > 1e6) notes.push('The exact test here sums the distribution by convolution; metafor enumerates every subset with combn() (' + r.terms.toExponential(2) + ' terms), which can take very long in R or stop with "Number of combinations too large".');
    if (r.tight) notes.push('metafor\u2019s default integration tolerance (rel.tol = abs.tol = 1.2e-4) is coarse for these studies: with rel.tol = 1e-12 (choose it above), E = ' + fmt(r.tight.E) + ' and p = ' + fmtP(r.tight.pval) + '.');
    if (res.thetaLim && res.thetaLim.every(Number.isNaN)) notes.push('θ_lim is not estimable: the test’s p-value does not cross tes.alpha between H0 and θ (as metafor reports).');
    notes.push('A small p suggests ' + (res.tesAlternative === 'less' ? 'fewer' : res.tesAlternative === 'two.sided' ? 'more or fewer' : 'more') + ' significant studies than their power predicts' + (res.tesAlternative === 'two.sided' ? ' (compare observed with expected for the direction)' : '') + '. The test has low power with few studies and assumes one common θ (Ioannidis and Trikalinos 2007).');
    el('tes-note').textContent = notes.join(' ');
    el('tes-csv').disabled = false;
  }
  function run() {
    try {
      const r = compute();
      rendering = true;
      try { render(r); } finally { rendering = false; }
      last = r;
    } catch (e) { rendering = false; clear('Not calculated: ' + e.message); }
  }
  function csv() {
    if (!last) return;
    const { res, src, o } = last, lines = ['quantity,value'];
    const add = (k, v) => lines.push(k + ',' + (v === null || v === undefined || Number.isNaN(v) ? 'NA' : typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"'));
    add('theta_source', src.kind === 'RE' ? 'rma ' + src.method : src.kind === 'value' ? 'given' : 'fixed-effect');
    add('theta', res.theta); add('tau2', src.kind === 'RE' ? src.fit.tau2 : null); add('H0', res.H0);
    add('alternative', res.alternative); add('alpha', res.alpha); add('k', res.k); add('O', res.O); add('E', res.E); add('OEratio', res.OEratio);
    add('test', res.test); add('X2', res.X2); add('pval', res.pval); add('tes_alternative', res.tesAlternative); add('tes_alpha', res.tesAlpha);
    if (res.thetaLim) ordered(res.thetaLim).forEach((v, i) => add(limKeys(res.thetaLim, '')[i], v));
    if (last.limPrecise) ordered(last.limPrecise).forEach((v, i) => add(limKeys(last.limPrecise, '_scaled_tol')[i], v));
    res.power.forEach((p, i) => add('power_study_' + (i + 1), p));
    add('r_call', T.rCall(o, src));
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'excess-significance.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  el('tes-run').addEventListener('click', run);
  el('tes-csv').addEventListener('click', csv);
  for (const id of ['tes-src', 'tes-test', 'tes-tesalt', 'tes-alt', 'tes-correct', 'tes-reltol']) el(id).addEventListener('change', () => { syncControls(); clear(); });
  for (const id of ['tes-alpha', 'tes-tesalpha', 'tes-h0', 'tes-theta']) el(id).addEventListener('input', () => clear());
  for (const id of ['src', 'format']) if (el(id)) { el(id).addEventListener('input', () => clear()); el(id).addEventListener('change', () => clear()); }
  // Data loaded by the page's own buttons (examples, bus, undo) sets #src without an event, then re-runs the main
  // table: a change to the main table clears this panel too.
  if (el('body') && typeof MutationObserver === 'function') new MutationObserver(() => clear()).observe(el('body'), { childList: true, subtree: true, characterData: true });
  syncControls();
  window.AlmTesUI = { run, csv, last: () => last, clear };
})();
