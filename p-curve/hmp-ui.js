/* p-curve page, "Harmonic mean p-value" panel (#alm-hmp): reads the panel's own list of p-values (optional weights),
 * runs hmp.js and shows the combined p-value under four rules, with Cauchy, Bonferroni and Fisher beside them.
 * Results clear whenever an input of the panel changes. */
(function () {
  'use strict';
  const H = window.AlmHmp, el = (id) => document.getElementById(id);
  if (!H || !el('alm-hmp')) return;
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, INPUTS = ['hmp-data', 'hmp-alpha'];
  let state = null;
  const sig = (v) => (v !== 0 && Math.abs(v) < 1e-4 ? v.toExponential(3) : String(Number(v.toPrecision(4))));
  const fmtP = (v) => (!Number.isFinite(v) ? 'no answer' : v < 1e-300 ? '< 1e-300' : v > 0.9999 && v < 1 ? '> 0.9999' : sig(v));
  const inputKey = () => INPUTS.map((id) => el(id).value).join('\u0001');

  /* One p-value per line, then optionally its weight. */
  function readData() {
    const lines = el('hmp-data').value.split(/\r?\n/).map((l, i) => ({ text: l.trim(), raw: l, no: i + 1 })).filter((l) => l.text !== '' && l.text[0] !== '#');
    const p = [], w = []; let width = 0;
    lines.forEach((l, idx) => {
      const where = 'line ' + l.no + ' ("' + l.text.slice(0, 40) + '")', f = l.text.split(/[\s,;]+/).filter((t) => t !== '');
      if (idx === 0 && !/\d/.test(l.text) && /^p\b/i.test(l.text)) return;                                            // heading: p weight
      // An empty p-value cell was dropped by the split below, so the weight beside it became the p-value (",0.2" was read as p = 0.2).
      if (/[,;\t]/.test(l.raw) && /\d/.test(l.text) && l.raw.split(/[,;\t]/)[0].trim() === '') throw Error(where + ' has an empty p-value cell: fill it in, or delete the line.');
      if (/^[+-]?\d+\s*,\s*\d+/.test(l.text)) throw Error(where + ' looks like it uses a decimal comma: write numbers with a decimal point.');
      if (/^[<>=≤≥]/.test(l.text)) throw Error(where + ' is a limit, not a number: enter the limit itself (for "p < 0.001" enter 0.001, which can only make the combined p larger).');
      if (f.length > 2) throw Error(where + ' has ' + f.length + ' values; a line holds a p-value and, optionally, its weight.');
      f.forEach((t) => { if (!NUM.test(t)) throw Error(where + ': "' + t.slice(0, 20) + '" is not a plain number.'); });
      if (width && f.length !== width) throw Error(where + ': give a weight on every line or on none.');
      width = f.length; p.push(Number(f[0])); if (f.length === 2) w.push(Number(f[1]));
    });
    return { p, w: w.length ? w : null };
  }

  function rScript(d) {
    const vec = (a) => 'c(' + a.join(', ') + ')';
    return 'library(harmonicmeanp)   # 3.0.1\np <- ' + vec(d.p) + '\n' + (d.w ? 'w <- ' + vec(d.w) + '; w <- w / sum(w)\n' : 'w <- rep(1 / length(p), length(p))\n')
      + 'hmp.stat(p, w)                         # the harmonic mean p-value\np.hmp(p, w, L = length(p))             # the Landau row\nqharmonicmeanp(' + d.alpha + ', L = length(p))      # its threshold for the harmonic mean\n'
      + '# The rows "exact if independent" and "valid under any dependence" are not in the package.\n';
  }
  function clear(msg, refused) {
    state = null; el('hmp-out').hidden = true;
    for (const id of ['hmp-body', 'hmp-notes']) el(id).replaceChildren();
    for (const id of ['hmp-summary', 'hmp-rcall']) el(id).textContent = '';
    el('hmp-status').textContent = msg; el('hmp-status').classList.toggle('hmp-refused', !!refused);
  }
  function render(d, r) {
    const body = el('hmp-body'); body.replaceChildren();
    const rows = [
      ['exact', 'Harmonic mean, exact if independent', r.pExact, r.thresholds.exact, 'The p-values come from different participants.'],
      ['landau', 'Harmonic mean, Landau (Wilson 2019; harmonicmeanp)', r.pLandau, r.thresholds.landau, 'Same setting; the large-number approximation used in R.'],
      ['arbitrary', 'Harmonic mean, valid under any dependence', r.pArbitrary, r.thresholds.arbitrary, 'Overlapping or unknown data. Cautious: the harmonic mean × ' + sig(r.aK) + '.'],
      ['cauchy', 'Cauchy combination (Liu and Xie)', r.pCauchy, null, Number.isFinite(r.pCauchy) ? 'Exact if independent; approximate for small p if correlated.' : 'Cannot be used with a p-value of exactly 1.'],
      ['bonferroni', d.w ? 'Bonferroni, weighted' : 'Bonferroni', r.pBonferroni, null, 'Valid under any dependence.'],
      ['fisher', 'Fisher', r.pFisher, null, 'Only if independent.' + (d.w ? ' Ignores the weights.' : '')]];
    for (const [id, name, p, limit, use] of rows) {
      const tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = name; tr.dataset.row = id; tr.append(th);
      const cell = (text, key, value) => { const td = document.createElement('td'); td.textContent = text; td.dataset.key = key; if (value !== undefined) td.dataset.value = String(value); tr.append(td); };
      cell(fmtP(p), 'p', p); cell(limit === null ? '' : sig(limit), 'threshold', limit === null ? undefined : limit); cell(use, 'use'); body.append(tr);
    }
    el('hmp-limit-head').textContent = 'Harmonic mean must be at most (level ' + r.alpha + ')';
    const says = (p) => (p <= r.alpha ? 'at or below' : 'above');
    el('hmp-summary').textContent = 'Harmonic mean of the ' + r.k + ' p-values: ' + fmtP(r.hmp) + '. If they are independent, the combined p is ' + fmtP(r.pExact) + ' (' + says(r.pExact) + ' ' + r.alpha
      + '). With no assumption about how they are related, it is ' + fmtP(r.pArbitrary) + ' (' + says(r.pArbitrary) + ' ' + r.alpha + ').';
    const notes = [];
    if (r.hmp <= r.alpha && r.pExact > r.alpha) notes.push('The harmonic mean itself is below ' + r.alpha + ' but its p-value is not. Do not read the harmonic mean as a p-value here.');
    if (r.allSignificant) notes.push('Every p-value is below 0.05. If studies were left out because they were not significant, the combined p-value is far too small and should not be used.');
    if (r.topShare > 0.5) notes.push('One study supplies ' + Math.round(100 * r.topShare) + '% of the sum behind the harmonic mean, so the result rests mostly on that study.');
    if (!r.equal) notes.push('Weights were divided by their sum. They must be chosen without looking at the p-values. The Landau row uses the number of p-values and not how unequal the weights are, as R does; the exact row uses the weights themselves.');
    for (const n of notes) { const li = document.createElement('li'); li.textContent = n; el('hmp-notes').append(li); }
    el('hmp-rcall').textContent = rScript(d); el('hmp-out').hidden = false;
  }
  function run() {
    clear('Not calculated.');
    try {
      const d = readData(), a = el('hmp-alpha').value.trim();
      if (!NUM.test(a)) throw Error('the significance level must be a number such as 0.05.');
      d.alpha = Number(a);
      const r = H.fit(d.p, d.w, { alpha: d.alpha });
      render(d, r); state = { data: d, fit: r, key: inputKey() };
      el('hmp-status').textContent = 'Combined ' + r.k + ' p-values.';
    } catch (e) { clear('Refused: ' + e.message, true); }
    return state;
  }
  const stale = () => { if (state) clear('Inputs changed: press Combine.'); };
  for (const id of INPUTS) for (const ev of ['input', 'change']) el(id).addEventListener(ev, stale);
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(() => { if (state && state.key !== inputKey()) stale(); }, 0), true);
  el('hmp-run').addEventListener('click', run);
  el('hmp-copy').addEventListener('click', () => {
    const src = el('src'), t = src ? src.value.split(/\s+/).filter((v) => v !== '') : [];
    if (!t.length) { clear('Refused: the p-curve box above is empty.', true); return; }
    el('hmp-data').value = t.join('\n'); clear('Copied ' + t.length + ' entries from the p-curve box: press Combine.');
  });
  window.AlmHmpUI = { run, snapshot: () => state };
})();
