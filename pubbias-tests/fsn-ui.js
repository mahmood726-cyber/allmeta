/* pubbias-tests "Fail-safe N" panel (#alm-fsn): reads the studies above with the page's own parser and study set,
 * runs fsn.js (a port of metafor::fsn), shows the result and the R call, and offers a CSV. Results clear whenever the
 * studies or the panel's options change. */
(function () {
  'use strict';
  const F = window.AlmPubbiasFsn, el = (id) => document.getElementById(id);
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const SHOW = { alpha: ['Rosenthal', 'Binomial', 'Rosenberg', 'General'], pool: ['Rosenthal'], weighted: ['Orwin'], method: ['General'], target: ['Orwin', 'General'] };
  let state = null;

  const fmtNum = (v) => !Number.isFinite(v) ? String(v) : v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-4) ? v.toExponential(4) : v.toFixed(4);
  const fmtP = (v) => v < 1e-4 ? v.toExponential(2) : v.toFixed(4);
  const r17 = (v) => { const s = v.toPrecision(17); return String(Number(s)) === String(v) ? String(v) : s; };

  function syncControls() {
    const type = el('fsn-type').value;
    for (const [k, types] of Object.entries(SHOW)) el('fsn-' + k + '-wrap').hidden = !types.includes(type);
  }
  function inputKey() { return el('format').value + '\n' + el('src').value; }

  function options() {
    const type = el('fsn-type').value, o = { type };
    if (SHOW.alpha.includes(type)) {
      const a = el('fsn-alpha').value.trim();
      if (!NUM.test(a) || !(Number(a) > 0 && Number(a) < 0.5)) throw Error('α must be a number between 0 and 0.5.');
      o.alpha = Number(a);
    }
    if (type === 'Rosenthal') o.pool = el('fsn-pool').value;
    if (type === 'Orwin') o.weighted = el('fsn-weighted').value === 'true';
    if (type === 'General') o.method = el('fsn-method').value;
    if (SHOW.target.includes(type)) {
      const t = el('fsn-target').value.trim();
      if (t) { if (!NUM.test(t)) throw Error('The target effect must be a number (or blank for the default).'); o.target = Number(t); }
    }
    return o;
  }

  function studies() {
    const E = window.__almPubBiasEngine, binary = el('format').value === 'binary';
    // The page parsers refuse (with line numbers) on any unreadable line; 2x2 input uses the main table's study set.
    const set = E.analysisSet(binary, el('src').value), rows = set.rows;
    return { yi: rows.map((r) => r.te), vi: rows.map((r) => r.se * r.se), binary, excluded: set.excluded.length, kInput: set.kInput };
  }

  function rows(r) {
    const out = [['Type', r.type + (r.pool ? ' (' + r.pool + ')' : '') + (r.method ? ' (' + r.method + ')' : '') + (r.weighted === false ? ' (unweighted)' : ''), 'type']];
    out.push(['Fail-safe N', r.ubSign + (Number.isFinite(r.fsnum) ? String(r.fsnum) : 'Inf'), 'fsnum', r.fsnum]);
    out.push(['Studies (k)', String(r.k), 'k', r.k]);
    if (r.type === 'Orwin' || r.type === 'Rosenberg' || r.type === 'General') out.push(['Average effect size', fmtNum(r.est), 'est', r.est]);
    if (r.type === 'General' && r.method !== 'EE') out.push(['τ² (' + r.method + ')', fmtNum(r.tau2), 'tau2', r.tau2]);
    if (r.type !== 'Orwin') out.push(['Observed significance level' + (r.type === 'Rosenthal' && r.pool === 'stouffer' ? ' (one-sided)' : r.type === 'Rosenthal' ? ' (Fisher)' : r.type === 'Binomial' ? ' (sign test)' : ' (two-sided)'), fmtP(r.pval), 'pval', r.pval]);
    if (Number.isFinite(r.target)) out.push(['Target effect size', fmtNum(r.target), 'target', r.target]);
    else out.push(['Target significance level α', String(r.alpha), 'alpha', r.alpha]);
    if (r.type === 'General' && r.fsnum > 0 && Number.isFinite(r.fsnum)) {
      out.push(['Average effect with file drawer', fmtNum(r.estFsn), 'estFsn', r.estFsn]);
      if (r.method !== 'EE') out.push(['τ² with file drawer', fmtNum(r.tau2Fsn), 'tau2Fsn', r.tau2Fsn]);
      out.push(['Significance level with file drawer (two-sided)', fmtP(r.pvalFsn), 'pvalFsn', r.pvalFsn]);
    }
    return out;
  }

  function rScript(s, o) {
    const call = F.rCall(o).split('\n');
    return call[0] + '\n# Studies as analysed on this page (' + (s.binary ? 'log odds ratios and their variances from the 2x2 input' : 'effects and SE²') + ')\n'
      + 'yi <- c(' + s.yi.map(r17).join(', ') + ')\nvi <- c(' + s.vi.map(r17).join(', ') + ')\n' + call.slice(1).join('\n')
      + (o.type === 'General' ? '\n# fsn() fits rma() with metafor\'s default convergence control; this page solves for tau^2 exactly, so N can differ (by one or more where the default stopping rule moves tau^2).' : '') + '\n';
  }

  function clear(msg) {
    state = null;
    el('fsn-body').replaceChildren(); el('fsn-rcall').textContent = ''; el('fsn-csv').disabled = true;
    el('fsn-status').textContent = msg || 'Not calculated.';
  }

  function render(result, s, o) {
    const body = el('fsn-body'); body.replaceChildren();
    for (const [label, text, key, v] of rows(result)) {
      const tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
      th.scope = 'row'; th.textContent = label; td.textContent = text; td.dataset.fsnKey = key;
      if (v !== undefined) td.dataset.fsnValue = String(v);
      tr.append(th, td); body.append(tr);
    }
    el('fsn-rcall').textContent = rScript(s, o);
    el('fsn-csv').disabled = false;
  }

  function run() {
    try {
      const o = options(), s = studies();
      if (s.yi.length < 2) throw Error('fail-safe N needs at least 2 studies (k = ' + s.yi.length + ').');
      const result = F.fsn(s.yi, s.vi, o);
      state = { result, studies: s, options: o, key: inputKey() };
      render(result, s, o);
      el('fsn-status').textContent = 'Fail-safe N (' + o.type + ') calculated for k = ' + s.yi.length + ' studies'
        + (s.excluded ? '; ' + s.excluded + ' of ' + s.kInput + ' input studies excluded, as in the main table' : '') + '.'
        + (result.caution ? ' Caution: ' + result.caution : '')
        + (result.logTail ? ' A study\u2019s one-sided p-value is below 1e-300 (|z| > 38.5): R\u2019s fsn(pool = "fisher") fails there, so log p-values were used (as pnorm(log.p = TRUE)).' : '');
      return result;
    } catch (e) {
      clear('Refused: ' + e.message);
      return null;
    }
  }

  function csv() {
    if (!state || state.key !== inputKey()) return null;
    const r = state.result, q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const lines = ['quantity,value'];
    for (const k of ['type', 'pool', 'method', 'weighted', 'k', 'fsnum', 'ubSign', 'est', 'tau2', 'pval', 'alpha', 'target', 'estFsn', 'tau2Fsn', 'pvalFsn'])
      if (r[k] !== null && !(typeof r[k] === 'number' && Number.isNaN(r[k]))) lines.push(k + ',' + q(r[k]));
    lines.push('r_call,' + q(F.rCall(state.options).replace(/\n/g, '; ')));
    return lines.join('\n') + '\n';
  }
  function download() {
    const text = csv();
    if (!text) { clear('The studies changed since the calculation: calculate again.'); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'pubbias-fail-safe-n.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const stale = () => { if (state) clear('Inputs changed: press Calculate fail-safe N.'); };
  el('fsn-type').addEventListener('change', () => { syncControls(); stale(); });
  for (const id of ['fsn-alpha', 'fsn-pool', 'fsn-weighted', 'fsn-method', 'fsn-target', 'src', 'format']) {
    el(id).addEventListener('input', stale); el(id).addEventListener('change', stale);
  }
  // Other code on the page may set #src or #format with no event (the extras panel's worked example does): after any
  // click or change, compare the studies the shown result was computed from with the current ones.
  const recheck = () => { if (state && state.key !== inputKey()) stale(); };
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(recheck, 0), true);
  el('fsn-run').addEventListener('click', run);
  el('fsn-csv').addEventListener('click', download);
  syncControls();
  window.AlmPubbiasFsnUI = { run, csv, snapshot: () => state };
})();
