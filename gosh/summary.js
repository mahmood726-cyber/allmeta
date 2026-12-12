/* GOSH full subset summary and per-subset downloads (as metafor::print.gosh.rma and gosh()$res / $incl).
 * Captures the existing page engine through __almGoshValidationRun (as plus.js does), restores the page state,
 * and never changes the summary cards, plot, exports or validation panels.
 */
(function () {
  'use strict';
  var STATS = ['mean', 'min', 'q1', 'median', 'q3', 'max'];
  var ROWS = [['k', 'k (studies in subset)'], ['QE', 'Q'], ['I2', 'I² (%)'], ['H2', 'H²'], ['tau2', 'τ²'], ['tau', 'τ'], ['estimate', 'Estimate']];
  var RES_COLUMNS = ['k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate'];
  var el = function (id) { return document.getElementById(id); };
  var panel = el('alm-summary');
  if (!panel) return;
  panel.className = 'panel'; panel.style.gridColumn = '1 / -1'; panel.style.minWidth = '0';
  panel.innerHTML = '<style>#alm-summary table{border-collapse:collapse;font-size:.85rem}' +
    '#alm-summary th,#alm-summary td{padding:.35rem .6rem;border-bottom:1px solid var(--border);white-space:nowrap;text-align:right}' +
    '#alm-summary th[scope=row]{text-align:left}#alm-summary caption{text-align:left;padding:.5rem 0}</style>' +
    '<h2>Full subset summary and per-subset downloads</h2>' +
    '<p>Mean, minimum, quartiles (type 7) and maximum of every subset quantity, as <code>print()</code> of a ' +
    '<code>metafor::gosh()</code> result, plus the per-subset results and study-membership tables.</p>' +
    '<button type="button" id="sum-refresh">Refresh summary from current inputs</button>' +
    '<p id="sum-status" role="status" aria-live="polite">Refresh to summarise the current inputs.</p>' +
    '<p id="sum-fits"></p>' +
    '<div style="overflow:auto"><table id="sum-table" hidden><caption>Summary over all fitted subsets</caption><thead></thead><tbody></tbody></table></div>' +
    '<p><button type="button" id="sum-dl-res" disabled>Download per-subset results (CSV)</button> ' +
    '<button type="button" id="sum-dl-incl" disabled>Download study membership (CSV)</button></p>';

  var state = null;

  function finite(x) { if (typeof x !== 'number' || !Number.isFinite(x)) throw Error('Non-finite subset value refused'); return x; }
  // Two-pass mean (as R mean.default: sum/n plus the mean residual correction).
  function mean(a) {
    var n = a.length, s = 0, i, t = 0;
    for (i = 0; i < n; i++) s += a[i];
    var m = s / n;
    for (i = 0; i < n; i++) t += a[i] - m;
    return m + t / n;
  }
  // R quantile() type 7.
  function q7(sorted, p) {
    var n = sorted.length, h = (n - 1) * p, lo = Math.floor(h);
    if (lo + 1 >= n) return sorted[n - 1];
    return sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]);
  }
  // Fixed-point text as R 4.6.0 formatC(x, format = "f", digits = d) prints it (print.gosh.rma via fmtx): the exact
  // binary value, cut after 19 decimals, then rounded half-to-even; sign kept (also for -0). Measured on this R build
  // (lane p13v r/fmt.json: 12,018 of 12,018 values x digits 2/3/4 match; cuts at 18-20 decimals all match, 17 or 21 do not).
  // Number#toFixed differs on exact ties (0.03125 -> 0.0313; R 0.0312) and R prints 0.00025 as 0.0002.
  var CUT = 19;
  function formatFixed(v, d) {
    if (!Number.isFinite(v)) return String(v);
    var neg = v < 0 || Object.is(v, -0), dv = new DataView(new ArrayBuffer(8));
    dv.setFloat64(0, Math.abs(v));
    var hi = dv.getUint32(0), bexp = (hi >>> 20) & 0x7ff, ten = BigInt(10), two = BigInt(2), one = BigInt(1);
    var mant = (BigInt(hi & 0xfffff) << BigInt(32)) | BigInt(dv.getUint32(4)), e;
    if (bexp === 0) e = -1074; else { mant = mant | (one << BigInt(52)); e = bexp - 1075; }
    var n = mant * (ten ** BigInt(CUT));
    n = e >= 0 ? n << BigInt(e) : n / (one << BigInt(-e)); // floor(|x| * 10^CUT)
    var sc = ten ** BigInt(CUT - d), q = n / sc, twice = (n % sc) * two;
    if (twice > sc || (twice === sc && (q & one) === one)) q = q + one;
    var t = q.toString();
    if (d > 0) { while (t.length <= d) t = '0' + t; t = t.slice(0, t.length - d) + '.' + t.slice(t.length - d); }
    return (neg ? '-' : '') + t;
  }
  function summarise(values) {
    var s = values.slice().sort(function (a, b) { return a - b; });
    return { mean: finite(mean(values)), min: s[0], q1: finite(q7(s, 0.25)), median: finite(q7(s, 0.5)), q3: finite(q7(s, 0.75)), max: s[s.length - 1] };
  }

  // One subset as a metafor gosh res row. gosh's H2 is QE/(k-1) for FE and DL alike (not truncated at 1);
  // a single-study subset has QE 0, I2 0, H2 1, tau2 0.
  function resRow(p, model) {
    var k = p.members.length, tau2 = (model === 'DL' && k > 1) ? finite(p.tau2) : 0;
    var H2 = k === 1 ? 1 : finite(p.Q / (k - 1));
    return { members: p.members.slice(), k: k, QE: finite(p.Q), I2: finite(p.I2), H2: H2, tau2: tau2, tau: Math.sqrt(tau2), estimate: finite(p.mu) };
  }

  function derive(a) {
    if (!a || !a.summary || ['FE', 'DL'].indexOf(a.summary.model) < 0) throw Error('Need 3 through 100 valid studies');
    var k = a.summary.k, model = a.summary.model, studies = a.summary.studies;
    var rows = a.points.map(function (p) {
      if (!Array.isArray(p.members) || !p.members.length || p.k !== p.members.length ||
          p.members.some(function (i) { return !Number.isInteger(i) || i < 1 || i > k; }) || new Set(p.members).size !== p.members.length) throw Error('Invalid subset membership');
      return resRow(p, model);
    });
    if (!rows.length || (!a.summary.sampled && rows.length !== Math.pow(2, k) - 1)) throw Error('Missing subset coverage');
    // metafor order: stable sort by subset size of the generation order (Array sort is stable).
    rows = rows.map(function (r, i) { return [r, i]; }).sort(function (x, y) { return x[0].k - y[0].k || x[1] - y[1]; }).map(function (x) { return x[0]; });
    var shown = ROWS.filter(function (r) { return model === 'DL' || (r[0] !== 'tau2' && r[0] !== 'tau'); });
    var table = shown.map(function (r) { return { key: r[0], label: r[1], stats: summarise(rows.map(function (x) { return x[r[0]]; })) }; });
    return { k: k, model: model, sampled: a.summary.sampled, n: rows.length, rows: rows, table: table, labels: studies.map(function (s) { return s.label; }),
      studies: studies.map(function (s) { return { yi: s.te, sei: s.se }; }) };
  }

  function inputsKey() { return JSON.stringify(['src', 'model', 'n-sample'].map(function (id) { var n = el(id); return n ? n.value : null; })); }
  function capture() {
    // The capture runs the lifecycle-wrapped page run(); keep its notices as the user last saw them.
    var notices = ['analysis-status', 'analysis-stale'].map(function (id) { var n = el(id); return n ? [n, n.hidden] : null; }).filter(Boolean);
    var snap = window.__almGoshValidationSnapshot(), a, refusal = '', key = inputsKey();
    try {
      window.alm.urlState.withoutWrites(function () {
        a = window.__almGoshValidationRun(el('src').value, el('model').value, el('n-sample').value);
        refusal = el('input-error').textContent || el('sample-error').textContent;
      });
    } finally {
      window.__almGoshValidationRestore(snap);
      notices.forEach(function (x) { x[0].hidden = x[1]; });
    }
    if (!a || !a.summary) throw Error(refusal || 'Need 3 through 100 valid studies');
    var d = derive(a); d.key = key; return d;
  }

  function csvRes(s) {
    var lines = ['row,' + RES_COLUMNS.join(',')];
    s.rows.forEach(function (r, i) { lines.push((i + 1) + ',' + RES_COLUMNS.map(function (c) { return String(r[c]); }).join(',')); });
    return lines.join('\n') + '\n';
  }
  function csvIncl(s) {
    var head = ['row']; for (var j = 1; j <= s.k; j++) head.push(String(j));
    var lines = [head.join(',')];
    s.rows.forEach(function (r, i) {
      var inSet = new Set(r.members), cells = [String(i + 1)];
      for (var j = 1; j <= s.k; j++) cells.push(inSet.has(j) ? 'TRUE' : 'FALSE');
      lines.push(cells.join(','));
    });
    return lines.join('\n') + '\n';
  }
  // Exact UTF-8 byte size of csvRes / csvIncl (ASCII only), computed without building the text.
  function csvBytes(s, kind) {
    var b = 0, i, j;
    if (kind === 'res') {
      b = ('row,' + RES_COLUMNS.join(',')).length + 1;
      s.rows.forEach(function (r, i) { b += String(i + 1).length + RES_COLUMNS.length + 1; RES_COLUMNS.forEach(function (c) { b += String(r[c]).length; }); });
      return b;
    }
    b = 3 + 1; for (j = 1; j <= s.k; j++) b += 1 + String(j).length;
    for (i = 0; i < s.rows.length; i++) b += String(i + 1).length + 1 + s.k * 6 - s.rows[i].members.length;
    return b;
  }
  function sizeText(b) {
    return b < 1000 ? b.toLocaleString() + ' bytes' : b < 1e6 ? (b / 1e3).toFixed(1) + ' kB' : (b / 1e6).toFixed(1) + ' MB';
  }
  var DL_LABEL = { 'sum-dl-res': 'Download per-subset results (CSV', 'sum-dl-incl': 'Download study membership (CSV' };
  function label(id, bytes) {
    var b = el(id);
    if (bytes === undefined) { b.textContent = DL_LABEL[id] + ')'; delete b.dataset.bytes; return; }
    b.dataset.bytes = String(bytes); b.textContent = DL_LABEL[id] + ', ' + sizeText(bytes) + ')';
  }
  function download(name, text) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }

  function clear(message) {
    state = null;
    el('sum-status').textContent = message || 'Refresh to summarise the current inputs.';
    el('sum-fits').textContent = '';
    el('sum-table').hidden = true; el('sum-table').tHead.replaceChildren(); el('sum-table').tBodies[0].replaceChildren();
    el('sum-dl-res').disabled = true; el('sum-dl-incl').disabled = true;
    label('sum-dl-res'); label('sum-dl-incl');
  }
  function render(s) {
    state = s;
    el('sum-status').textContent = s.sampled
      ? 'Over the page’s ' + s.n.toLocaleString() + ' random draws (sizes uniform from 2 to k, fixed seed, repeats kept). metafor draws differently, so these are not metafor’s numbers. ' +
        (s.k <= 30 ? 'For 16 to 30 studies the exact-enumeration panel below can enumerate every subset; it reports summaries of the estimate, I² and Q (and τ² for DerSimonian-Laird), not this full table.'
          : 'With more than 30 studies, no panel here enumerates every subset.')
      : 'All ' + s.n.toLocaleString() + ' non-empty subsets of ' + s.k + ' studies (' + (s.model === 'DL' ? 'DerSimonian-Laird' : 'fixed effect') + '), in metafor::gosh order.';
    el('sum-fits').textContent = 'Model fits attempted: ' + s.n.toLocaleString() + ' (all succeeded; the page refuses the analysis if any subset fit fails).' +
      (s.model === 'FE' ? ' τ² and τ are 0 in every fixed-effect subset and are listed only in the per-subset download.' : '');
    var t = el('sum-table'), hr = document.createElement('tr'), th0 = document.createElement('th');
    th0.scope = 'col'; th0.textContent = 'Quantity'; hr.append(th0);
    STATS.forEach(function (q) { var th = document.createElement('th'); th.scope = 'col'; th.textContent = q; hr.append(th); });
    t.tHead.replaceChildren(hr);
    var body = t.tBodies[0]; body.replaceChildren();
    s.table.forEach(function (row) {
      var tr = document.createElement('tr'), th = document.createElement('th');
      tr.dataset.row = row.key; th.scope = 'row'; th.textContent = row.label; tr.append(th);
      STATS.forEach(function (q) {
        var td = document.createElement('td'), v = row.stats[q];
        td.dataset.stat = q; td.dataset.value = String(v); td.textContent = formatFixed(v, 4); tr.append(td);
      });
      body.append(tr);
    });
    t.hidden = false;
    el('sum-dl-res').disabled = false; el('sum-dl-incl').disabled = false;
    label('sum-dl-res', csvBytes(s, 'res')); label('sum-dl-incl', csvBytes(s, 'incl'));
    return s;
  }
  function refresh() { try { return render(capture()); } catch (e) { clear('Refused: ' + e.message); return null; } }

  el('sum-refresh').addEventListener('click', refresh);
  // Inputs can change without an input event (CSV import, bus load, undo, examples): re-check before export.
  function current() { if (state && state.key !== inputsKey()) clear('Inputs changed. Refresh the summary before using it.'); return state; }
  el('sum-dl-res').addEventListener('click', function () { if (current()) download('gosh-subsets-res.csv', csvRes(state)); });
  el('sum-dl-incl').addEventListener('click', function () { if (current()) download('gosh-subsets-incl.csv', csvIncl(state)); });
  // Inputs assigned by code with no event and no page run (e.g. src.value = ...): mark the table stale within a second.
  if (typeof setInterval === 'function') setInterval(function () { if (state) current(); }, 1000);
  // Any later page run (programmatic loads included) rewrites the summary cards; drop a summary whose inputs differ.
  var cards = el('m-n');
  if (cards && typeof MutationObserver === 'function') new MutationObserver(function () { current(); }).observe(cards, { childList: true, characterData: true, subtree: true });
  // A changed input invalidates the summary and its downloads: never export a stale result.
  ['src', 'model', 'n-sample'].forEach(function (id) {
    var node = el(id); if (!node) return;
    ['input', 'change'].forEach(function (ev) { node.addEventListener(ev, function () { if (state) clear('Inputs changed. Refresh the summary before using it.'); }); });
  });
  window.AlmGoshSummary = { derive: derive, csvRes: csvRes, csvIncl: csvIncl, csvBytes: csvBytes, formatFixed: formatFixed, capture: capture, inputsKey: inputsKey, refresh: refresh, clear: clear, STATS: STATS, RES_COLUMNS: RES_COLUMNS, get state() { return current(); } };
})();
