/* GOSH panel "All subsets with another tau^2 estimator" (engine: gosh/estimators.js).
 * Optional and separate: the page's FE/DL scatter, cards, summary panel, exports and _almLastGosh() are untouched.
 * Reads the studies with the page's own parser (__almGoshParse) when the user presses the button; results are cleared
 * whenever the input or the panel's options change, and are re-checked against the input before any download.
 */
(function () {
  'use strict';
  var E = window.AlmGoshEstimators, el = function (id) { return document.getElementById(id); };
  var panel = el('alm-gosh-est');
  if (!panel || !E) return;
  var NS = 'http://www.w3.org/2000/svg';
  var LABEL = { k: 'k (studies in subset)', QE: 'QE', I2: 'I² (%)', H2: 'H²', tau2: 'τ²', tau: 'τ', estimate: 'Estimate' };
  panel.className = 'panel'; panel.style.gridColumn = '1 / -1'; panel.style.minWidth = '0';
  panel.innerHTML = '<style>#alm-gosh-est table{border-collapse:collapse;font-size:.85rem}' +
    '#alm-gosh-est th,#alm-gosh-est td{padding:.35rem .6rem;border-bottom:1px solid var(--border);white-space:nowrap;text-align:right}' +
    '#alm-gosh-est th[scope=row]{text-align:left}#alm-gosh-est caption{text-align:left;padding:.5rem 0}' +
    '#alm-gosh-est pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.8rem}#gest-plot{max-width:840px;margin:1rem auto}' +
    '#alm-gosh-est .gest-row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:end}#alm-gosh-est .gest-row label{margin:0}</style>' +
    '<h2 id="gest-title">All subsets with another τ² estimator (exact, k ≤ 15)</h2>' +
    '<p id="gest-note">Optional. The scatter, cards and summary above use fixed effect or DerSimonian-Laird and do not change. ' +
    'This panel refits every non-empty subset with the estimator you choose, as <code>metafor::gosh(rma(yi, sei = sei, method = ...))</code>: ' +
    'REML is metafor’s default. It enumerates all 2<sup>k</sup> − 1 subsets for 3 to 15 studies; it does not sample. ' +
    'Iterative estimators stop at <code>threshold = 1e-10</code> (never below a step’s rounding noise), <code>maxiter = 1000</code>. ' +
    'The R call below scales <code>threshold</code> by max(1, range(yi)², max(sei)²), so that <code>rma()</code> does not stop on large-unit subsets the page fits (on unit-scale data it is 1e-10); <code>tol</code> stays 1e-10. ' +
    'With that looser threshold R can fit a subset the page records as NA after <code>maxiter</code> (tight-control R stops there too), so the count of failed subsets and the summary can differ; and with “Record NA” unchecked, the page’s own fits of failed subsets are not in R’s output. ' +
    'metafor’s defaults (threshold 1e-5, PM root tolerance about 1e-4) stop earlier, so default-control R output can differ in about the 5th decimal.</p>' +
    '<div class="gest-row"><label for="gest-method">τ² estimator <select id="gest-method" aria-describedby="gest-note">' +
    E.METHODS.map(function (m) { return '<option value="' + m + '"' + (m === 'REML' ? ' selected' : '') + '>' + E.LABELS[m] + '</option>'; }).join('') +
    '</select></label>' +
    '<label for="gest-mirror"><input type="checkbox" id="gest-mirror" checked> Record NA where the page predicts metafor’s <code>rma()</code> stops (as <code>gosh()</code>; on large-scale data R can also stop on subsets the page fits)</label>' +
    '<button type="button" id="gest-run">Fit all subsets with this estimator</button></div>' +
    '<p id="gest-status" role="status" aria-live="polite">Not calculated.</p>' +
    '<p id="gest-fits"></p>' +
    '<div style="overflow:auto"><table id="gest-table" hidden><caption>Summary over all fitted subsets (as print.gosh.rma)</caption><thead></thead><tbody></tbody></table></div>' +
    '<svg id="gest-plot" viewBox="0 0 600 420" role="img" aria-label="GOSH scatter for the chosen estimator: subset estimate against I²" hidden></svg>' +
    '<p><button type="button" id="gest-dl-res" disabled>Download per-subset results (CSV)</button> ' +
    '<button type="button" id="gest-dl-incl" disabled>Download study membership (CSV)</button></p>' +
    '<details id="gest-r-box" hidden><summary>R call for this panel (same model and estimator; see the note on where it can differ)</summary><pre id="gest-r"></pre></details>';

  var state = null;
  function inputsKey() { return JSON.stringify([el('src') ? el('src').value : '', el('gest-method').value, el('gest-mirror').checked]); }
  function fmt(v) {
    if (!Number.isFinite(v)) return 'NA';
    return window.AlmGoshSummary && window.AlmGoshSummary.formatFixed ? window.AlmGoshSummary.formatFixed(v, 4) : v.toFixed(4);
  }
  function clear(message) {
    state = null;
    el('gest-status').textContent = message || 'Not calculated.';
    el('gest-fits').textContent = '';
    var t = el('gest-table'); t.hidden = true; t.tHead.replaceChildren(); t.tBodies[0].replaceChildren();
    el('gest-plot').replaceChildren(); el('gest-plot').hidden = true;
    el('gest-dl-res').disabled = true; el('gest-dl-incl').disabled = true;
    el('gest-r').textContent = ''; el('gest-r-box').hidden = true;
  }
  function ticks(lo, hi) { var out = []; for (var i = 0; i <= 4; i++) out.push(lo + (hi - lo) * i / 4); return out; }
  function tickText(values) {
    for (var d = 0; d <= 10; d++) { var s = values.map(function (v) { return v.toFixed(d); }); if (new Set(s).size === values.length) return s; }
    return values.map(String);
  }
  function draw(res) {
    var svg = el('gest-plot'); svg.replaceChildren();
    var xs = [], ys = [];
    for (var r = 0; r < res.n; r++) if (res.fit[r]) { xs.push(res.estimate[r]); ys.push(res.I2[r]); }
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if (!(x1 > x0)) { x0 -= 0.5; x1 += 0.5; }
    if (!(y1 > y0)) { y0 = Math.max(0, y0 - 1); y1 = y0 + 2; }
    var L = 70, T = 20, W = 510, H = 330;
    var X = function (v) { return L + (v - x0) / (x1 - x0) * W; }, Y = function (v) { return T + H - (v - y0) / (y1 - y0) * H; };
    function add(tag, attrs, text) { var n = document.createElementNS(NS, tag); for (var a in attrs) n.setAttribute(a, attrs[a]); if (text !== undefined) n.textContent = text; svg.append(n); return n; }
    add('rect', { x: L, y: T, width: W, height: H, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.4' });
    var d = [];
    for (var i = 0; i < xs.length; i++) d.push('M' + X(xs[i]).toFixed(1) + ' ' + Y(ys[i]).toFixed(1) + 'h2v2h-2z');
    add('path', { d: d.join(''), fill: 'var(--accent, #2a6cae)', 'fill-opacity': xs.length > 2000 ? '0.35' : '0.7', 'data-points': String(xs.length) });
    var xt = ticks(x0, x1), yt = ticks(y0, y1), xl = tickText(xt), yl = tickText(yt);
    xt.forEach(function (v, i) { add('text', { x: X(v), y: T + H + 16, 'text-anchor': 'middle', 'font-size': '11', fill: 'currentColor' }, xl[i]); });
    yt.forEach(function (v, i) { add('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': '11', fill: 'currentColor' }, yl[i]); });
    add('text', { x: L + W / 2, y: T + H + 36, 'text-anchor': 'middle', 'font-size': '12', fill: 'currentColor' }, 'Estimate (' + res.method + ')');
    add('text', { x: 16, y: T + H / 2, 'text-anchor': 'middle', 'font-size': '12', fill: 'currentColor', transform: 'rotate(-90 16 ' + (T + H / 2) + ')' }, 'I² (%)');
    svg.setAttribute('aria-label', 'GOSH scatter, ' + res.method + ': estimate against I² for ' + xs.length.toLocaleString() + ' fitted subsets');
    svg.hidden = false;
  }
  function render(res, studies) {
    var tab = E.summary(res);
    state = { res: res, key: inputsKey(), studies: studies, table: tab };
    var name = E.LABELS[res.method];
    el('gest-status').textContent = 'All ' + res.n.toLocaleString() + ' non-empty subsets of ' + res.k + ' studies refitted with ' + name +
      ', in metafor::gosh order (' + Math.round(res.ms).toLocaleString() + ' ms).';
    var fails = Object.keys(res.reasons).map(function (r) { return res.reasons[r].toLocaleString() + ' × ' + r; }).join('; ');
    el('gest-fits').textContent = 'Model fits attempted: ' + res.n.toLocaleString() + '. Model fits succeeded: ' + res.nFit.toLocaleString() + '.' +
      (res.nRFails ? (res.mirrorNA ? ' Recorded as NA, as metafor::gosh would: ' : ' metafor’s rma() would stop here (recorded as NA by gosh); the page reports its own fit for these, flagged in the CSV: ') + fails + '.' : '') +
      (res.fullFails ? ' rma() stops on all ' + res.k + ' studies with this estimator, so metafor::gosh() cannot be run on this input; there is no R counterpart to compare.' : '');
    var t = el('gest-table'), hr = document.createElement('tr'), th0 = document.createElement('th');
    th0.scope = 'col'; th0.textContent = 'Quantity'; hr.append(th0);
    E.STATS.forEach(function (q) { var th = document.createElement('th'); th.scope = 'col'; th.textContent = q; hr.append(th); });
    t.tHead.replaceChildren(hr);
    var body = t.tBodies[0]; body.replaceChildren();
    tab.forEach(function (row) {
      var tr = document.createElement('tr'), th = document.createElement('th');
      tr.dataset.row = row.key; th.scope = 'row'; th.textContent = LABEL[row.key]; tr.append(th);
      E.STATS.forEach(function (q) { var td = document.createElement('td'), v = row.stats[q]; td.dataset.stat = q; td.dataset.value = String(v); td.textContent = fmt(v); tr.append(td); });
      body.append(tr);
    });
    t.hidden = false;
    draw(res);
    el('gest-dl-res').disabled = false; el('gest-dl-incl').disabled = false;
    el('gest-r').textContent = E.rCall(studies.map(function (s) { return s.te; }), studies.map(function (s) { return s.se; }), res.method);
    el('gest-r-box').hidden = false;
    return state;
  }
  function run() {
    clear('Calculating…');
    try {
      if (typeof window.__almGoshParse !== 'function') throw new Error('The page parser is not available.');
      var studies = window.__almGoshParse(el('src').value);
      if (studies.length < E.MIN_K) throw new Error('Enter at least ' + E.MIN_K + ' valid studies; found ' + studies.length + '.');
      if (studies.length > E.MAX_K) throw new Error('This panel enumerates every subset and is limited to ' + E.MAX_K + ' studies (32,767 subsets); found ' + studies.length + '. Sampled subsets with these estimators are not offered.');
      var res = E.enumerate(studies.map(function (s) { return s.te; }), studies.map(function (s) { return s.se; }), el('gest-method').value, { mirrorNA: el('gest-mirror').checked });
      if (!res.nFit) throw new Error('All model fits failed.');
      return render(res, studies);
    } catch (e) { clear('Not calculated: ' + e.message); return null; }
  }
  function current() { if (state && state.key !== inputsKey()) clear('Inputs changed. Fit again to use the current inputs.'); return state; }
  function download(name, text) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }
  el('gest-run').addEventListener('click', run);
  el('gest-dl-res').addEventListener('click', function () { if (current()) download('gosh-' + state.res.method + '-res.csv', E.csvRes(state.res)); });
  el('gest-dl-incl').addEventListener('click', function () { if (current()) download('gosh-' + state.res.method + '-incl.csv', E.csvIncl(state.res)); });
  ['gest-method', 'gest-mirror', 'src'].forEach(function (id) {
    var node = el(id); if (!node) return;
    ['input', 'change'].forEach(function (ev) { node.addEventListener(ev, function () { if (state) clear('Inputs changed. Fit again to use the current inputs.'); }); });
  });
  // Inputs set by code (CSV import, bus, examples, undo) without an event: page runs rewrite the cards; re-check then.
  var cards = el('m-n');
  if (cards && typeof MutationObserver === 'function') new MutationObserver(function () { current(); }).observe(cards, { childList: true, characterData: true, subtree: true });
  if (typeof setInterval === 'function') setInterval(function () { if (state) current(); }, 1000);
  window.AlmGoshEstimatorsPanel = { run: run, clear: clear, inputsKey: inputsKey, get state() { return current(); } };
})();
