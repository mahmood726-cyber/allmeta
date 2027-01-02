/* p-curve page, "p-uniform*" panel (#alm-pstar): reads the panel's own table of effects with standard errors (or
 * variances), runs puni-star.js (puniform::puni_star, method "ML") and shows the estimate of the effect and of the
 * between-study variance with profile-likelihood intervals and likelihood-ratio tests, the studies with their
 * significance, the R code and a CSV download. Results clear whenever an input of the panel changes. */
(function () {
  'use strict';
  const P = window.AlmPuniStar, el = (id) => document.getElementById(id);
  if (!P || !el('alm-pstar')) return;
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const INPUTS = ['pst-data', 'pst-scale', 'pst-side', 'pst-alpha', 'pst-level'];
  let state = null;

  const fmt = (v) => v === undefined || v === null || Number.isNaN(v) ? 'no answer' : v === Infinity ? 'no upper limit' : v === -Infinity ? 'no lower limit'
    : v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4) ? v.toExponential(4) : String(Number(v.toPrecision(5)));
  const fmtP = (v) => !Number.isFinite(v) ? 'no answer' : v === 0 ? '< 1e-300' : v < 1e-4 ? v.toExponential(3) : v.toFixed(4);
  const r17 = (v) => { const s = v.toPrecision(17); return String(Number(s)) === String(v) ? String(v) : s; };
  const inputKey = () => INPUTS.map((id) => el(id).value).join('\u0001');

  function number(id, name) {
    const t = el(id).value.trim();
    if (!NUM.test(t) || !(Number(t) > 0 && Number(t) < 1)) throw Error(name + ' must be a number between 0 and 1 (for example ' + (id === 'pst-alpha' ? '0.05' : '0.95') + ').');
    return Number(t);
  }

  /* "0,5, 0,04" split at commas would be read as other numbers without complaint. A comma-separated line is taken
   * to use decimal commas when a number that would be used has a leading zero ("04"), or when the field before the
   * used numbers is a number too and none of them has a decimal point. `used` counts the trailing fields read. */
  function decimalCommas(text, f, used) {
    if (/[;\t]/.test(text) || !/,/.test(text)) return false;
    if (/\d,\d+\s+[-+]?\d/.test(text)) return true;                              // "0,5 0,04"
    const nums = f.slice(-used).filter((t) => NUM.test(t));
    if (nums.some((t) => /^[-+]?0\d/.test(t))) return true;
    const before = f[f.length - used - 1];
    return before !== undefined && /^[-+]?\d+$/.test(before) && nums.length >= 2 && nums.every((t) => /^[-+]?\d+$/.test(t));
  }

  /* One study per line: [label] effect spread, separated by spaces, tabs, commas or semicolons. The last two fields
   * are the numbers; anything before them is the study's label. A first line without any digit and with at least two
   * fields is a heading; a single word is read as a data row and refused. */
  /* The heading row is skipped by position, so its words were never read: SE before the effect, a variance or an SD under the wrong
   * scale, or a sample size column all passed and moved the numbers (the last two fields are taken as effect and spread).
   * Refuses a heading that says so; a heading it cannot place is left alone. tail = how many numeric columns the page reads. */
  function headingProblem(f, isVar, tail, delimited) {
    const SE = /^(se|sei|s\.?e\.?|std\.?\s*err(or)?|standard\s*error)$/i, VAR = /^(var|variance|vi|v|se\^?2|se2|squared\s*se)$/i, SD = /^(sd|std\.?\s*dev(iation)?|standard\s*deviation)$/i;
    const EFF = /^(est|estimate|effect|effect\s*size|yi|te|y|d|g|smd|md|rd|logor|logrr|loghr|log\s*(or|rr|hr)|ln\s*(or|rr|hr)|fisher'?s?\s*z|z)$/i;
    if (delimited && f.length > tail + 1) return 'the heading has ' + f.length + ' columns (' + f.join(', ') + '). This panel reads a label, then ' + (tail === 2 ? 'the effect and its ' : 'the effect, its ') + (isVar ? 'variance' : 'standard error') + (tail === 3 ? ' and c or r' : '') + ': remove the extra columns (sample size, year...).';
    const eff = f[f.length - tail], spr = f[f.length - tail + 1];
    if (SE.test(eff) && (EFF.test(spr))) return 'the headings put "' + eff + '" before "' + spr + '", but this panel reads the effect first and then its ' + (isVar ? 'variance' : 'standard error') + '.';
    if (SD.test(spr)) return 'the column "' + spr + '" is a standard deviation, not a ' + (isVar ? 'variance' : 'standard error') + ' (an SD is not an SE: SE = SD / sqrt(n)).';
    if (isVar && SE.test(spr)) return 'the column "' + spr + '" is a standard error but the scale above is set to variance: change the scale, or give variances.';
    if (!isVar && VAR.test(spr)) return 'the column "' + spr + '" is a variance but the scale above is set to standard error: change the scale, or give standard errors.';
    return null;
  }

  function readData() {
    const isVar = el('pst-scale').value === 'var', what = isVar ? 'variance' : 'standard error';
    const lines = el('pst-data').value.split(/\r?\n/).map((l, i) => ({ text: l.trim(), raw: l, no: i + 1 })).filter((l) => l.text !== '' && l.text[0] !== '#');
    const labels = [], yi = [], vi = [], spread = [];
    lines.forEach((l, idx) => {
      const sep = /[;\t]/.test(l.text) ? /[;\t]/ : /,/.test(l.text) ? /,/ : /\s+/;
      const cells = l.raw.split(sep).map((t) => t.trim()), f = cells.filter((t) => t !== '');
      // Blank cells are skipped below. One among the last two would move the cells before it into its place: "Smith, 2010, 0.42,"
      // was read as effect 2010 and variance 0.42.
      if (sep.source !== '\\s+' && /\d/.test(l.text) && cells.slice(-2).includes('')) throw Error('line ' + l.no + ' ("' + l.text.slice(0, 40) + '") has an empty cell where the effect or its ' + what + ' should be. Fill it in, leave the study out, or delete a separator too many at the end of the line.');
      if (decimalCommas(l.text, f, 2)) throw Error('line ' + l.no + ' looks like it uses decimal commas ("' + l.text.slice(0, 40) + '"): write numbers with a decimal point.');
      const a = f[f.length - 2], b = f[f.length - 1];
      if (f.length < 2 || !NUM.test(a) || !NUM.test(b)) {
        if (idx === 0 && f.length >= 2 && !/\d/.test(l.text)) { const why = headingProblem(f, isVar, 2, sep.source !== '\\s+'); if (why) throw Error('line ' + l.no + ': ' + why); return; }   // heading line: no digit and at least two fields
        throw Error('line ' + l.no + ' ("' + l.text.slice(0, 40) + '") needs an effect and its ' + what + ' as plain numbers with a decimal point.');
      }
      const y = Number(a), s = Number(b);
      if (!Number.isFinite(y) || !Number.isFinite(s)) throw Error('line ' + l.no + ' has a number that is too large.');
      if (!(s > 0)) throw Error('line ' + l.no + ': the ' + what + ' must be above 0.');
      labels.push(f.length > 2 ? f.slice(0, -2).join(' ') : 'Study ' + (yi.length + 1)); yi.push(y); spread.push(s); vi.push(isVar ? s : s * s);
    });
    if (yi.length < 2) throw Error('enter at least two studies, one per line: effect and ' + what + '.');
    return { labels, yi, vi, spread, isVar };
  }

  function rScript(st) {
    const o = st.options, d = st.data;
    return '# p-uniform* (van Aert & van Assen), maximum likelihood, as on the page\nlibrary(puniform)\n'
      + 'yi <- c(' + d.yi.map(r17).join(', ') + ')\nvi <- c(' + d.vi.map(r17).join(', ') + ')\n'
      + 'puni_star(yi = yi, vi = vi, side = "' + o.side + '", alpha = ' + o.alpha + ', method = "ML")\n'
      + '# puni_star() prints 95% intervals only' + (o.level !== 0.95 ? ' (the page was asked for ' + r17(100 * o.level) + '%)' : '') + '. It searches the effect within (-2, 2) and tau within (0, 2), the\n'
      + '# limits within 3 of the estimate, and stops its searches at a tolerance of about 1e-4, so the last digits differ\n'
      + '# from the page, and effects on a scale far from standardised differences should be rescaled before the call.\n';
  }

  function clear(msg, refused) {
    state = null;
    el('pst-out').hidden = true; el('pst-csv').disabled = true;
    for (const id of ['pst-body', 'pst-studies', 'pst-notes']) el(id).replaceChildren();
    el('pst-rcall').textContent = ''; el('pst-used').textContent = '';
    el('pst-status').textContent = msg || 'Not calculated.'; el('pst-status').classList.toggle('pst-refused', !!refused);
  }
  function cell(tr, text, key, value, left) {
    const td = document.createElement('td'); td.textContent = text; td.dataset.key = key;
    if (value !== undefined) td.dataset.value = String(value); if (left) td.className = 'pst-text'; tr.append(td);
  }
  function render(st) {
    const r = st.fit, pct = r17(100 * r.level) + '%', body = el('pst-body'); body.replaceChildren();
    el('pst-ci-head').textContent = pct + ' interval (profile likelihood)';
    const rows = [
      { id: 'effect', label: 'Average effect', est: r.est, lo: r.lower, hi: r.upper, stat: r.L0, p: r.p0, test: 'effect = 0' },
      { id: 'tau2', label: 'Between-study variance (tau²)', est: r.tau2, lo: r.tau2Lower, hi: r.tau2Upper, stat: r.Lhet, p: r.pHet, test: 'tau² = 0' },
      { id: 'tau', label: 'Between-study standard deviation (tau)', est: Math.sqrt(r.tau2), lo: Math.sqrt(r.tau2Lower), hi: Math.sqrt(r.tau2Upper) }];
    for (const q of rows) {
      const tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = q.label; tr.dataset.row = q.id; tr.append(th);
      cell(tr, fmt(q.est), 'estimate', q.est); cell(tr, fmt(q.lo) + ' to ' + fmt(q.hi), 'interval', q.lo + ' ' + q.hi);
      if (q.stat === undefined) { cell(tr, '', 'statistic'); cell(tr, '', 'p'); }
      else { cell(tr, fmt(q.stat) + ' (' + q.test + ')', 'statistic', q.stat); cell(tr, fmtP(q.p), 'p', q.p); }
      body.append(tr);
    }
    const sb = el('pst-studies'); sb.replaceChildren();
    const zc = st.zcv, d = st.data;
    d.yi.forEach((y, i) => {
      const tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = d.labels[i]; tr.append(th); tr.dataset.study = String(i + 1);
      const se = Math.sqrt(d.vi[i]);
      cell(tr, fmt(y), 'effect', y); cell(tr, fmt(se), 'se', se); cell(tr, fmt(y / se), 'z', y / se);
      cell(tr, fmt((st.options.side === 'left' ? -1 : 1) * zc * se), 'critical', (st.options.side === 'left' ? -1 : 1) * zc * se);
      cell(tr, r.significant[i] ? 'Yes' : 'No', 'significant', r.significant[i] ? 1 : 0, true);
      sb.append(tr);
    });
    el('pst-used').textContent = r.k + ' studies, ' + r.ksig + ' of them statistically significant in the ' + (r.side === 'right' ? 'positive' : 'negative') + ' direction (two-sided level ' + r.alpha
      + ', so one-sided p below ' + r17(r.alpha / 2) + '). Log-likelihood at the maximum: ' + fmt(r.logLik) + '.';
    const notes = el('pst-notes'); notes.replaceChildren();
    for (const n of r.notes) { const li = document.createElement('li'); li.textContent = n; notes.append(li); }
    el('pst-notes-wrap').hidden = r.notes.length === 0;
    el('pst-rcall').textContent = rScript(st);
    el('pst-out').hidden = false; el('pst-csv').disabled = false;
  }

  function run() {
    try {
      const d = readData();
      const o = { side: el('pst-side').value, alpha: number('pst-alpha', 'The significance level'), level: number('pst-level', 'The confidence level') };
      const fit = P.fit(d.yi, d.vi, o);
      state = { data: d, options: o, fit, zcv: P._prepare(d.yi, d.vi, o).zcv, key: inputKey() };
      render(state);
      el('pst-status').classList.remove('pst-refused');
      el('pst-status').textContent = 'p-uniform* fitted to ' + fit.k + ' studies (' + fit.ksig + ' significant).';
      return state;
    } catch (e) {
      clear('Refused: ' + e.message, true);
      return null;
    }
  }

  function csv() {
    if (!state || state.key !== inputKey()) return null;
    const q = (v) => { let t = String(v); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === '-' && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }, d = state.data, r = state.fit;
    const lines = P.toCSV(r).trim().split(/\r?\n/);
    lines.push('study,effect,variance,significant');
    d.yi.forEach((y, i) => lines.push([q(d.labels[i]), r17(y), r17(d.vi[i]), r.significant[i] ? 'yes' : 'no'].join(',')));
    for (const n of r.notes) lines.push('note,' + q(n));
    lines.push('r_code,' + q(rScript(state).trim().replace(/\n/g, '; ')));
    return lines.join('\n') + '\n';
  }
  function download() {
    const text = csv();
    if (!text) { clear('The inputs changed since the calculation: run again.'); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'p-uniform-star.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const stale = () => { if (state) clear('Inputs changed: press Run p-uniform*.'); };
  for (const id of INPUTS) { el(id).addEventListener('input', stale); el(id).addEventListener('change', stale); }
  const recheck = () => { if (state && state.key !== inputKey()) stale(); };
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(recheck, 0), true);
  el('pst-run').addEventListener('click', run);
  el('pst-csv').addEventListener('click', download);
  window.AlmPuniStarUI = { run, csv, snapshot: () => state };
})();
