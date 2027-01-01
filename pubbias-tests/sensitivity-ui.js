/* pubbias-tests "Sensitivity analysis for publication bias" panel (#alm-sens): reads the studies above with the page's
 * own parser and study set, runs sensitivity.js (the method of the R package PublicationBias 2.4.0), and shows the corrected
 * estimate, the worst case, the S-values, a table over selection ratios, the significance funnel and the R code.
 * Results clear whenever the studies or the panel's options change. */
(function () {
  'use strict';
  const S = window.AlmPubbiasSens, el = (id) => document.getElementById(id);
  if (!S || !el('alm-sens')) return;
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const ETAS = [1, 2, 3, 5, 10, 20, 50, 100, 200];
  const INPUTS = ['sens-model', 'sens-favor', 'sens-eta', 'sens-tails', 'sens-q', 'sens-alpha', 'sens-level', 'sens-max', 'sens-small', 'sens-cluster'];
  const SVG = 'http://www.w3.org/2000/svg';
  let state = null;

  const fmt = (v) => !Number.isFinite(v) ? (Number.isNaN(v) ? 'not estimable' : String(v)) : v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-4) ? v.toExponential(3) : v.toFixed(4);
  const fmtP = (v) => !Number.isFinite(v) ? 'not estimable' : v < 1e-4 ? v.toExponential(2) : v.toFixed(4);
  const fmtEta = (v) => v >= 1000 ? v.toPrecision(4) : v >= 100 ? v.toFixed(1) : v >= 10 ? v.toFixed(2) : v.toFixed(3);
  const fmtDf = (v) => v === Infinity ? 'normal' : Number.isFinite(v) ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : 'not estimable';
  const r17 = (v) => { const s = v.toPrecision(17); return String(Number(s)) === String(v) ? String(v) : s; };
  const pct = (level) => String(Math.round(level * 1e6) / 1e4) + '%';
  function inputKey() { return el('format').value + '\n' + el('src').value; }

  function number(id, name, test, rule) {
    const t = el(id).value.trim();
    if (!NUM.test(t) || !test(Number(t))) throw Error(name + ' must be ' + rule + '.');
    return Number(t);
  }
  function studies() {
    const E = window.__almPubBiasEngine, binary = el('format').value === 'binary';
    const set = E.analysisSet(binary, el('src').value), rows = set.rows;
    return { yi: rows.map((r) => r.te), vi: rows.map((r) => r.se * r.se), binary, excluded: set.excluded.length, kInput: set.kInput };
  }
  function options(s) {
    const o = { model: el('sens-model').value, small: el('sens-small').value === 'true', tails: Number(el('sens-tails').value) };
    o.eta = number('sens-eta', 'The selection ratio η', (v) => v >= 1, 'a number of at least 1');
    o.q = number('sens-q', 'q', () => true, 'a number');
    o.alphaSelect = number('sens-alpha', 'The significance threshold α', (v) => v > 0 && v < 1, 'a number between 0 and 1');
    o.ciLevel = number('sens-level', 'The confidence level', (v) => v > 0 && v < 1, 'a number between 0 and 1 (for example 0.95)');
    o.max = number('sens-max', 'The largest η searched', (v) => v > 1, 'a number above 1');
    const labels = el('sens-cluster').value.split(/[\s,;]+/).filter((t) => t !== '');
    if (labels.length && labels.length !== s.yi.length) throw Error('there must be one cluster label per study (' + s.yi.length + ' studies analysed, ' + labels.length + ' labels given).');
    o.cluster = labels.length ? labels : null;
    const fav = el('sens-favor').value;
    if (fav === 'auto') {
      let wy = 0, w = 0; s.yi.forEach((y, i) => { wy += y / s.vi[i]; w += 1 / s.vi[i]; });
      o.favorPositive = wy / w > 0; o.favorAuto = true;
    } else o.favorPositive = fav === 'positive';
    return o;
  }

  function svalText(sv, what, q, max) {
    const target = what === 'est' ? 'the pooled estimate' : 'its confidence limit';
    if (sv.status === 'value') return [fmtEta(sv.value), 'Affirmative results would need to be at least ' + fmtEta(sv.value) + ' times more likely to be published than the others to move ' + target + ' to ' + q + '.'];
    if (sv.status === 'above_max') return ['> ' + max + (Number.isFinite(sv.value) ? ' (' + fmtEta(sv.value) + ')' : ''), Number.isFinite(sv.value)
      ? 'Selection would have to be stronger than the largest ratio considered: ' + fmtEta(sv.value) + ' times.'
      : 'Not reached for any selection ratio up to ' + max + '.'];
    if (sv.status === 'contains_q') return ['–', 'The uncorrected confidence interval already contains ' + q + '.'];
    if (sv.reason === 'beyond') return ['Not possible', 'The uncorrected confidence interval already lies beyond ' + q + ', on the side that is not favoured.'];
    if (sv.reason === 'not_estimable') return ['Not possible', 'The confidence limit cannot be estimated: all studies belong to one cluster.'];
    return ['Not possible', 'No amount of selection for affirmative results could move ' + target + ' to ' + q
      + (sv.reason === 'below_one' || sv.reason === 'at_q' ? '.' : ': the non-affirmative studies alone do not reach it.')];
  }

  function rScript(st) {
    const s = st.studies, o = st.options, L = (b) => (b ? 'TRUE' : 'FALSE');
    const cl = o.cluster ? 'cluster <- c(' + o.cluster.map((c) => JSON.stringify(c)).join(', ') + ')\n' : '';
    const common = (o.cluster ? 'cluster = cluster, ' : '');
    const tailArgs = 'model_type = "' + o.model + '", favor_positive = ' + L(o.favorPositive) + ', alpha_select = ' + o.alphaSelect + ', ci_level = ' + o.ciLevel + ', small = ' + L(o.small);
    return 'library(PublicationBias)   # 2.4.0\n# Studies as analysed on this page (' + (s.binary ? 'log odds ratios and their variances from the 2x2 input' : 'effects and SE^2') + ')\n'
      + 'yi <- c(' + s.yi.map(r17).join(', ') + ')\nvi <- c(' + s.vi.map(r17).join(', ') + ')\n' + cl
      + 'pubbias_meta(yi = yi, vi = vi, ' + common + 'selection_ratio = ' + o.eta + ', selection_tails = ' + o.tails + ', ' + tailArgs + ', return_worst_meta = TRUE)$stats\n'
      + 'pubbias_svalue(yi = yi, vi = vi, ' + common + 'q = ' + o.q + ', ' + tailArgs + ', selection_ratio_max = ' + o.max + ')$stats\n'
      + 'significance_funnel(yi = yi, vi = vi, favor_positive = ' + L(o.favorPositive) + ', alpha_select = ' + o.alphaSelect + ')\n'
      + '# Differences to expect: R\'s robust S-values come from optimize() (tolerance about 1e-4) and are capped at selection_ratio_max;\n'
      + '# this page solves for them exactly. R\'s robust worst-case interval is always 95%. R fits tau^2 with metafor\'s default\n'
      + '# stopping rule, which can move the robust results from the 5th significant digit on. The robust S-values in R use\n'
      + '# alpha_select = 0.05 inside the search whatever is asked for.\n';
  }

  function funnel(st) {
    const svg = el('sens-funnel'), r = st.result, s = st.studies, o = st.options;
    for (const n of Array.from(svg.querySelectorAll(':scope > :not(title):not(desc)'))) n.remove();
    const W = 640, H = 380, m = { l: 62, r: 16, t: 14, b: 46 };
    const se = s.vi.map(Math.sqrt), seMax = Math.max(...se) * 1.05, zc = S.qnormUpper(o.alphaSelect / 2);
    const pooled = [r.uncorrected.estimate, r.worst.estimate].filter(Number.isFinite);
    let x0 = Math.min(...s.yi, ...pooled, 0), x1 = Math.max(...s.yi, ...pooled, 0);
    const pad = (x1 - x0 || 1) * 0.06; x0 -= pad; x1 += pad;
    const X = (v) => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => H - m.b - v / seMax * (H - m.t - m.b);
    const add = (name, attrs, text) => { const n = document.createElementNS(SVG, name); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text !== undefined) n.textContent = text; svg.append(n); return n; };
    add('line', { x1: m.l, y1: Y(0), x2: W - m.r, y2: Y(0), stroke: 'currentColor' });
    add('line', { x1: m.l, y1: m.t, x2: m.l, y2: Y(0), stroke: 'currentColor' });
    const ticks = (lo, hi, n) => { const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / n))), f = (hi - lo) / n / step, st2 = step * (f > 5 ? 10 : f > 2 ? 5 : f > 1 ? 2 : 1), out = []; for (let v = Math.ceil(lo / st2) * st2; v <= hi + 1e-12; v += st2) out.push(Math.abs(v) < st2 * 1e-9 ? 0 : v); return out; };
    for (const v of ticks(x0, x1, 6)) { add('line', { x1: X(v), y1: Y(0), x2: X(v), y2: Y(0) + 5, stroke: 'currentColor' }); add('text', { x: X(v), y: Y(0) + 18, 'text-anchor': 'middle' }, String(Number(v.toPrecision(6)))); }
    for (const v of ticks(0, seMax, 5)) { add('line', { x1: m.l - 5, y1: Y(v), x2: m.l, y2: Y(v), stroke: 'currentColor' }); add('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, String(Number(v.toPrecision(6)))); }
    add('text', { x: (m.l + W - m.r) / 2, y: H - 8, 'text-anchor': 'middle' }, 'Point estimate');
    add('text', { x: 14, y: (m.t + Y(0)) / 2, 'text-anchor': 'middle', transform: 'rotate(-90 14 ' + (m.t + Y(0)) / 2 + ')' }, 'Standard error');
    // "just significant" lines: estimate = +-z * SE
    const dirs = o.tails === 2 ? [1, -1] : [o.favorPositive ? 1 : -1];
    for (const d of dirs) {
      const seEnd = Math.min(seMax, (d > 0 ? x1 : -x0) / zc);
      if (seEnd > 0) add('line', { x1: X(0), y1: Y(0), x2: X(d * zc * seEnd), y2: Y(seEnd), stroke: 'currentColor', 'stroke-dasharray': '5 4', 'stroke-opacity': 0.6, class: 'sens-sigline' });
    }
    s.yi.forEach((y, i) => {
      const a = r.affirm[i];
      add('circle', { cx: X(y), cy: Y(se[i]), r: 5, fill: a ? 'var(--warn)' : 'none', 'fill-opacity': a ? 0.75 : 0, stroke: a ? 'var(--warn)' : 'currentColor', 'stroke-width': 1.5, class: a ? 'sens-aff' : 'sens-non' });
    });
    const diamond = (v, cls, fill) => { if (Number.isFinite(v)) add('path', { d: 'M' + X(v) + ' ' + (Y(0) - 9) + ' l7 9 l-7 9 l-7 -9 z', fill, stroke: 'currentColor', 'stroke-width': 1.5, class: cls }); };
    diamond(r.worst.estimate, 'sens-d-worst', 'var(--panel)');
    diamond(r.uncorrected.estimate, 'sens-d-all', 'currentColor');
    el('sens-funnel-desc').textContent = r.kAff + ' affirmative and ' + r.kNon + ' non-affirmative studies; uncorrected estimate ' + fmt(r.uncorrected.estimate) + ', worst-case estimate ' + fmt(r.worst.estimate) + '.';
    el('sens-funnel-cap').textContent = 'Significance funnel. Filled circles: affirmative studies (' + r.kAff + '); open circles: non-affirmative (' + r.kNon + '). Dashed line: just significant at α = ' + o.alphaSelect
      + '. Diamonds on the axis: uncorrected estimate (filled) and worst-case estimate (open), both from the ' + (o.model === 'robust' ? 'robust' : 'fixed') + ' model (R’s significance_funnel() draws common-effect estimates there by default).';
  }

  function clear(msg) {
    state = null;
    el('sens-out').hidden = true; el('sens-csv').disabled = true; el('sens-warnings').replaceChildren();
    for (const id of ['sens-est-body', 'sens-sval-body', 'sens-grid-body']) el(id).replaceChildren();
    el('sens-rcall').textContent = ''; el('sens-method-note').textContent = '';
    el('sens-status').textContent = msg || 'Not calculated.';
  }
  function row(body, head, cells, key) {
    const tr = document.createElement('tr'), th = document.createElement('th');
    th.scope = 'row'; th.textContent = head; tr.append(th); if (key) tr.dataset.sensRow = key;
    for (const c of cells) { const td = document.createElement('td'); td.textContent = c.text; if (c.key) td.dataset.sensKey = c.key; if (c.value !== undefined) td.dataset.sensValue = String(c.value); if (c.left) td.className = 'sens-text'; tr.append(td); }
    body.append(tr);
  }
  const statCells = (f, withDf) => [{ text: fmt(f.estimate), key: 'estimate', value: f.estimate }, { text: fmt(f.se), key: 'se', value: f.se },
    { text: Number.isFinite(f.lo) ? fmt(f.lo) + ' to ' + fmt(f.hi) : 'not estimable', key: 'ci', value: f.lo + ',' + f.hi }, { text: fmtP(f.p), key: 'p', value: f.p }].concat(withDf ? [{ text: fmtDf(f.df), key: 'df', value: f.df }] : []);

  function render(st) {
    const r = st.result, o = st.options, sv = st.svalue;
    const warn = el('sens-warnings'); warn.replaceChildren();
    for (const w of st.warnings) { const p = document.createElement('p'); p.className = 'sens-warn'; p.textContent = w; warn.append(p); }
    el('sens-ci-head').textContent = el('sens-ci-head2').textContent = pct(o.ciLevel) + ' CI';
    const eb = el('sens-est-body'); eb.replaceChildren();
    row(eb, 'Uncorrected (η = 1)', statCells(r.uncorrected, true), 'uncorrected');
    row(eb, 'Corrected (η = ' + o.eta + ')', statCells(r.corrected, true), 'corrected');
    row(eb, 'Worst case (' + r.kNon + ' non-affirmative ' + (r.kNon === 1 ? 'study' : 'studies') + ' only)', statCells(r.worst, true), 'worst');
    const sb = el('sens-sval-body'); sb.replaceChildren();
    if (st.svalueError) row(sb, 'S-values', [{ text: 'Refused', key: 'sval-error' }, { text: st.svalueError, left: true }], 'sval-error');
    else for (const what of ['est', 'ci']) {
      const [short, reading] = svalText(sv[what], what, o.q, o.max);
      row(sb, what === 'est' ? 'Move the estimate to q = ' + o.q : 'Move the confidence limit to q = ' + o.q,
        [{ text: short, key: 'sval-' + what, value: sv[what].status === 'value' || Number.isFinite(sv[what].value) ? sv[what].value : sv[what].status }, { text: reading, left: true }], 'sval-' + what);
      sb.lastChild.dataset.sensStatus = sv[what].status;
    }
    const gb = el('sens-grid-body'); gb.replaceChildren();
    for (const g of st.grid) row(gb, String(g.eta), statCells(g, false), 'eta-' + g.eta);
    funnel(st);
    el('sens-method-note').textContent = 'Affirmative: two-sided p below ' + o.alphaSelect + (o.tails === 2 ? ', in either direction' : ' and ' + (o.favorPositive ? 'a positive' : 'a negative') + ' estimate')
      + (o.favorAuto ? ' (direction taken from the pooled estimate)' : '') + '. ' + r.kAff + ' of ' + r.k + ' studies are affirmative.'
      + (o.model === 'robust' ? ' Robust model: weights η/(vi + τ²) or 1/(vi + τ²) with τ² = ' + fmt(r.tau2) + ' (REML, all studies), sandwich standard errors over ' + r.clusters + ' cluster' + (r.clusters === 1 ? '' : 's')
        + (o.small ? ' with the small-sample adjustment and Satterthwaite degrees of freedom of robumeta.' : ' with the N/(N − 1) factor.')
        : ' Fixed model: common-effect weights η/vi or 1/vi' + (o.small ? ', t limits on k − 1 degrees of freedom.' : ', normal limits.'))
      + (o.tails === 2 ? ' The S-values always assume one-tailed selection, as in R.' : '')
      + (o.model === 'robust' && r.kNon > 1 && Math.abs(o.ciLevel - 0.95) > 1e-12 && Number.isFinite(r.worstR95.lo) ? ' The worst-case interval here is at ' + pct(o.ciLevel) + '; R prints the 95% interval (' + fmt(r.worstR95.lo) + ' to ' + fmt(r.worstR95.hi) + ') whatever level is asked for.' : '');
    el('sens-rcall').textContent = rScript(st);
    el('sens-out').hidden = false; el('sens-csv').disabled = false;
  }

  function run() {
    try {
      const s = studies();
      if (s.yi.length < 2) throw Error('the analysis needs at least 2 studies (k = ' + s.yi.length + ').');
      const o = options(s);
      const eng = { model: o.model, favorPositive: o.favorPositive, alphaSelect: o.alphaSelect, ciLevel: o.ciLevel, small: o.small, tails: o.tails, max: o.max };
      const result = S.meta(s.yi, s.vi, o.cluster, o.eta, eng);
      const warnings = result.warnings.slice();
      let svalue = null, svalueError = null;
      try { svalue = S.svalue(s.yi, s.vi, o.cluster, o.q, eng); } catch (e) { svalueError = e.message; }
      const etas = ETAS.includes(o.eta) ? ETAS : ETAS.concat([o.eta]).sort((a, b) => a - b);
      const grid = etas.map((eta) => S.corrected(result.prepared, eta));
      if (result.corrected.oneCluster) warnings.push('All studies belong to one cluster, so the robust standard error cannot be estimated (R prints a standard error of about 1e-17, or infinity). Use the fixed model or give the clusters.');
      else if (result.worst.oneCluster) warnings.push('The non-affirmative studies all belong to one cluster, so the robust worst-case standard error cannot be estimated (R prints a standard error of about 1e-17 with the small-sample adjustment, and NaN without it).');
      if (result.corrected.droppedEigen || result.worst.droppedEigen) warnings.push('The variances are so small that robumeta’s small-sample adjustment discards them (its fixed 1e-10 cut-off): standard errors here repeat what R prints, but rescaling the effects (for example ×1000) gives the intended adjustment.');
      state = { result, svalue, svalueError, grid, studies: s, options: o, warnings, key: inputKey() };
      render(state);
      el('sens-status').textContent = 'Sensitivity analysis calculated for k = ' + s.yi.length + ' studies (' + result.kAff + ' affirmative, ' + result.kNon + ' non-affirmative)'
        + (s.excluded ? '; ' + s.excluded + ' of ' + s.kInput + ' input studies excluded, as in the main table' : '') + '.';
      return state;
    } catch (e) {
      clear('Refused: ' + e.message);
      return null;
    }
  }

  function csv() {
    if (!state || state.key !== inputKey()) return null;
    const q = (v) => '"' + String(v).replace(/"/g, '""') + '"', o = state.options, r = state.result, lines = ['section,item,estimate,se,ci_lower,ci_upper,p_value,df'];
    const stat = (sec, item, f) => lines.push([sec, q(item), f.estimate, f.se, f.lo, f.hi, f.p, f.df].join(','));
    stat('estimate', 'uncorrected (eta = 1)', r.uncorrected); stat('estimate', 'corrected (eta = ' + o.eta + ')', r.corrected); stat('estimate', 'worst case (non-affirmative only)', r.worst);
    for (const g of state.grid) stat('eta_grid', g.eta, g);
    lines.push('section,item,value,status');
    if (state.svalueError) lines.push('svalue,refused,' + q(state.svalueError) + ',');
    else for (const what of ['est', 'ci']) lines.push(['svalue', what === 'est' ? 'estimate to q' : 'confidence limit to q', Number.isFinite(state.svalue[what].value) ? state.svalue[what].value : '', state.svalue[what].status].join(','));
    for (const [k, v] of [['model', o.model], ['favor_positive', o.favorPositive], ['selection_ratio', o.eta], ['selection_tails', o.tails], ['q', o.q], ['alpha_select', o.alphaSelect], ['ci_level', o.ciLevel], ['small', o.small],
      ['selection_ratio_max', o.max], ['k', r.k], ['k_affirmative', r.kAff], ['k_nonaffirmative', r.kNon], ['clusters', r.clusters], ['tau2_reml', r.tau2]]) lines.push(['setting', k, q(v), ''].join(','));
    state.studies.yi.forEach((y, i) => lines.push(['study', i + 1, q(r17(y) + ' ' + r17(state.studies.vi[i]) + (o.cluster ? ' ' + o.cluster[i] : '')), r.affirm[i] ? 'affirmative' : 'non-affirmative'].join(',')));
    for (const w of state.warnings) lines.push('warning,,' + q(w) + ',');
    lines.push('r_code,,' + q(rScript(state).trim().replace(/\n/g, '; ')) + ',');
    return lines.join('\n') + '\n';
  }
  function download() {
    const text = csv();
    if (!text) { clear('The studies changed since the calculation: run the analysis again.'); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'pubbias-sensitivity.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const stale = () => { if (state) clear('Inputs changed: press Run publication bias sensitivity.'); };
  for (const id of INPUTS.concat(['src', 'format'])) { el(id).addEventListener('input', stale); el(id).addEventListener('change', stale); }
  const recheck = () => { if (state && state.key !== inputKey()) stale(); };
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(recheck, 0), true);
  el('sens-run').addEventListener('click', run);
  el('sens-csv').addEventListener('click', download);
  window.AlmPubbiasSensUI = { run, csv, snapshot: () => state };
})();
