/* p-curve page, "Hybrid method" panel (#alm-hybrid): conventional studies (published when significant) analysed
 * together with replications (published whatever the result). Reads the panel's own table (effect, standard error or
 * variance, and c or r per study), runs AlmPuniStar.fit with the conventional flags (puniform::hybrid, maximum
 * likelihood) and AlmPuniStar.hybrid (hybrid, hybrid^0, hybrid^R of van Aert & van Assen 2018), and shows both tables,
 * the R code and a CSV download. Results clear whenever an input of the panel changes. */
(function () {
  'use strict';
  const P = window.AlmPuniStar, el = (id) => document.getElementById(id);
  if (!P || !el('alm-hybrid')) return;
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const INPUTS = ['hyb-data', 'hyb-scale', 'hyb-side', 'hyb-alpha', 'hyb-level'];
  const TYPE = { c: 1, conventional: 1, original: 1, o: 1, 1: 1, r: 0, replication: 0, rep: 0, preregistered: 0, 0: 0 };
  let state = null;

  const fmt = (v) => v === undefined || v === null || Number.isNaN(v) ? 'no answer' : v === Infinity ? 'no upper limit' : v === -Infinity ? 'no lower limit'
    : v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4) ? v.toExponential(4) : String(Number(v.toPrecision(5)));
  const fmtP = (v) => !Number.isFinite(v) ? 'no answer' : v === 0 ? '< 1e-300' : v < 1e-4 ? v.toExponential(3) : v.toFixed(4);
  const r17 = (v) => { const s = v.toPrecision(17); return String(Number(s)) === String(v) ? String(v) : s; };
  const inputKey = () => INPUTS.map((id) => el(id).value).join('\u0001');

  function number(id, name, example) {
    const t = el(id).value.trim();
    if (!NUM.test(t) || !(Number(t) > 0 && Number(t) < 1)) throw Error(name + ' must be a number between 0 and 1 (for example ' + example + ').');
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

  /* One study per line: [label] effect spread type. type: c (conventional) or r (replication). A first line without
   * any digit and with at least two fields is a heading; a single word is read as a data row and refused. */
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
    const isVar = el('hyb-scale').value === 'var', what = isVar ? 'variance' : 'standard error';
    const lines = el('hyb-data').value.split(/\r?\n/).map((l, i) => ({ text: l.trim(), raw: l, no: i + 1 })).filter((l) => l.text !== '' && l.text[0] !== '#');
    const labels = [], yi = [], vi = [], conv = [];
    lines.forEach((l, idx) => {
      const sep = /[;\t]/.test(l.text) ? /[;\t]/ : /,/.test(l.text) ? /,/ : /\s+/;
      const cells = l.raw.split(sep).map((t) => t.trim()), f = cells.filter((t) => t !== '');
      // Blank cells are skipped below. One among the last three would move the cells before it into its place: "Smith, 2010, 0.42, , c"
      // was read as effect 2010 and variance 0.42.
      if (sep.source !== '\\s+' && /\d/.test(l.text) && cells.slice(-3).includes('')) throw Error('line ' + l.no + ' ("' + l.text.slice(0, 40) + '") has an empty cell where the effect, its ' + what + ' or c/r should be. Fill it in, leave the study out, or delete a separator too many at the end of the line.');
      if (decimalCommas(l.text, f, 3)) throw Error('line ' + l.no + ' looks like it uses decimal commas ("' + l.text.slice(0, 40) + '"): write numbers with a decimal point.');
      const a = f[f.length - 3], b = f[f.length - 2], c = (f[f.length - 1] || '').toLowerCase();
      if (f.length < 3 || !NUM.test(a) || !NUM.test(b) || !Object.prototype.hasOwnProperty.call(TYPE, c)) {
        if (idx === 0 && f.length >= 2 && !/\d/.test(l.text)) { const why = headingProblem(f, isVar, 3, sep.source !== '\\s+'); if (why) throw Error('line ' + l.no + ': ' + why); return; }   // heading line: no digit and at least two fields
        if (f.length >= 3 && NUM.test(a) && NUM.test(b)) throw Error('line ' + l.no + ': the last entry must be c (conventional study) or r (replication), not "' + f[f.length - 1] + '".');
        throw Error('line ' + l.no + ' ("' + l.text.slice(0, 40) + '") needs an effect, its ' + what + ' (plain numbers with a decimal point) and c or r.');
      }
      const y = Number(a), s = Number(b);
      if (!Number.isFinite(y) || !Number.isFinite(s)) throw Error('line ' + l.no + ' has a number that is too large.');
      if (!(s > 0)) throw Error('line ' + l.no + ': the ' + what + ' must be above 0.');
      labels.push(f.length > 3 ? f.slice(0, -3).join(' ') : 'Study ' + (yi.length + 1)); yi.push(y); vi.push(isVar ? s : s * s); conv.push(TYPE[c]);
    });
    if (yi.length < 2) throw Error('enter at least two studies, one per line: effect, ' + what + ' and c or r.');
    if (!conv.includes(1)) throw Error('mark at least one study as conventional (c). With replications only, an ordinary meta-analysis applies.');
    if (!conv.includes(0)) throw Error('mark at least one study as a replication (r). With conventional studies only, use the p-uniform* panel above.');
    return { labels, yi, vi, conv };
  }

  function rScript(st) {
    const o = st.options, d = st.data, left = o.side === 'left';
    const args = 'yi = yi, vi = vi, conventional = conventional, side = "' + o.side + '"' + (o.alpha !== 0.05 ? ', alpha = ' + o.alpha : '');
    return '# Hybrid method (van Aert & van Assen), as on the page\nlibrary(puniform)\n'
      + 'yi <- c(' + d.yi.map(r17).join(', ') + ')\nvi <- c(' + d.vi.map(r17).join(', ') + ')\nconventional <- c(' + d.conv.join(', ') + ')\n'
      + 'hybrid(' + args + ')                                      # maximum likelihood, Wald\n'
      + 'hybrid(' + args + ', control = list(type = "profile"))    # likelihood-ratio test and profile limits\n'
      + (left ? '# hybrid() 0.2.8 stops with an error for side = "left" in the next call: mirror the effects instead\n'
        + 'hybrid(yi = -yi, vi = vi, conventional = conventional, side = "right"' + (o.alpha !== 0.05 ? ', alpha = ' + o.alpha : '') + ', control = list(implementation = "two"))   # then change the signs back\n'
        : 'hybrid(' + args + ', control = list(implementation = "two"))   # hybrid, hybrid^0, hybrid^R\n')
      + '# hybrid() prints 95% intervals only' + (o.level !== 0.95 ? ' (the first table of the page was asked for ' + r17(100 * o.level) + '%)' : '') + ' and stops its searches at about 1e-4.\n';
  }

  function clear(msg, refused) {
    state = null;
    el('hyb-out').hidden = true; el('hyb-csv').disabled = true;
    for (const id of ['hyb-ml-body', 'hyb-two-body', 'hyb-studies', 'hyb-notes']) el(id).replaceChildren();
    el('hyb-rcall').textContent = ''; el('hyb-used').textContent = ''; el('hyb-two-note').textContent = '';
    el('hyb-status').textContent = msg || 'Not calculated.'; el('hyb-status').classList.toggle('hyb-refused', !!refused);
  }
  function cell(tr, text, key, value, left) {
    const td = document.createElement('td'); td.textContent = text; td.dataset.key = key;
    if (value !== undefined) td.dataset.value = String(value); if (left) td.className = 'hyb-text'; tr.append(td);
  }
  function head(tr, label, id) { const th = document.createElement('th'); th.scope = 'row'; th.textContent = label; tr.dataset.row = id; tr.append(th); }

  function render(st) {
    const r = st.fit, pct = r17(100 * r.level) + '%', body = el('hyb-ml-body'); body.replaceChildren();
    el('hyb-wald-head').textContent = pct + ' interval (Wald)'; el('hyb-prof-head').textContent = pct + ' interval (profile likelihood)';
    const rows = [
      { id: 'effect', label: 'Average effect', est: r.est, se: r.se, wl: r.waldLower, wu: r.waldUpper, z: r.zWald, pz: r.pWald, lo: r.lower, hi: r.upper, stat: r.L0, p: r.p0 },
      { id: 'tau2', label: 'Between-study variance (tau²)', est: r.tau2, se: r.seTau2, lo: r.tau2Lower, hi: r.tau2Upper, stat: r.Lhet, p: r.pHet },
      { id: 'tau', label: 'Between-study standard deviation (tau)', est: Math.sqrt(r.tau2), lo: Math.sqrt(r.tau2Lower), hi: Math.sqrt(r.tau2Upper) }];
    for (const q of rows) {
      const tr = document.createElement('tr'); head(tr, q.label, q.id);
      cell(tr, fmt(q.est), 'estimate', q.est);
      cell(tr, q.se === undefined ? '' : Number.isFinite(q.se) ? fmt(q.se) : 'not available', 'se', q.se);
      if (q.wl === undefined) { cell(tr, '', 'wald'); cell(tr, '', 'z'); }
      else if (!Number.isFinite(q.se)) { cell(tr, 'not available', 'wald'); cell(tr, '', 'z'); }
      else { cell(tr, fmt(q.wl) + ' to ' + fmt(q.wu), 'wald', q.wl + ' ' + q.wu); cell(tr, 'z = ' + fmt(q.z) + ', p = ' + fmtP(q.pz), 'z', q.z + ' ' + q.pz); }
      cell(tr, fmt(q.lo) + ' to ' + fmt(q.hi), 'profile', q.lo + ' ' + q.hi);
      if (q.stat === undefined) cell(tr, '', 'lr'); else cell(tr, fmt(q.stat) + ', p = ' + fmtP(q.p), 'lr', q.stat + ' ' + q.p);
      body.append(tr);
    }
    const tb = el('hyb-two-body'); tb.replaceChildren();
    const two = st.two;
    el('hyb-two-wrap').hidden = !two;
    if (two) {
      const k = two.k, statName = k === 2 ? 'x = ' : 'z = ';
      const line = (id, label, o, stat, p, extra) => {
        const tr = document.createElement('tr'); head(tr, label, id);
        cell(tr, fmt(o.est), 'estimate', o.est);
        cell(tr, Number.isFinite(o.lower) ? fmt(o.lower) + ' to ' + fmt(o.upper) : 'none', 'interval', o.lower + ' ' + o.upper);
        cell(tr, stat, 'statistic', o.statistic !== undefined ? o.statistic : o.z); cell(tr, p, 'p', o.p); cell(tr, extra || '', 'note', undefined, true);
        tb.append(tr);
      };
      const hy = two.hybrid, exact = Number.isFinite(hy.pExact) && k > 2 ? 'Exact p (sum of ' + k + ' uniforms): ' + fmtP(hy.pExact) + '; the p beside it is the normal approximation puniform prints.' : (k === 2 ? 'Exact for two studies.' : '');
      line('hybrid', 'Hybrid', hy, statName + fmt(hy.statistic), fmtP(hy.p), exact);
      tb.lastChild.querySelector('td[data-key="note"]').dataset.value = String(hy.pExact);
      if (two.hybrid0.setToZero) line('hybrid0', 'Hybrid⁰', two.hybrid0, '', '', 'Set to 0: the average conditional probability at effect 0 is ' + fmt(two.ave) + ', above 0.5.');
      else line('hybrid0', 'Hybrid⁰', two.hybrid0, statName + fmt(hy.statistic), fmtP(hy.p), 'Same as hybrid: the average conditional probability at effect 0 is ' + fmt(two.ave) + ', not above 0.5.');
      if (two.hybridR.usesHybrid) line('hybridR', 'Hybridᴿ', two.hybridR, statName + fmt(hy.statistic), fmtP(hy.p), 'Same as hybrid: the conventional studies together have two-sided p = ' + fmtP(two.conventionalP) + ', below ' + r17(two.alpha / 2) + '.');
      else line('hybridR', 'Hybridᴿ', two.hybridR, 'z = ' + fmt(two.hybridR.statistic), fmtP(two.hybridR.p), 'Replications only: the conventional studies together have two-sided p = ' + fmtP(two.conventionalP) + ', not below ' + r17(two.alpha / 2) + '.');
      line('fixed', 'Fixed effect, all studies (no correction)', two.fixed, 'z = ' + fmt(two.fixed.z), fmtP(two.fixed.p), '');
      line('replications', 'Fixed effect, replications only', two.replications, 'z = ' + fmt(two.replications.z), fmtP(two.replications.p), '');
    }
    el('hyb-two-note').textContent = two ? '' : 'Hybrid, hybrid⁰ and hybridᴿ are not shown: ' + st.twoRefused;
    const sb = el('hyb-studies'); sb.replaceChildren();
    const d = st.data, sgn = st.options.side === 'left' ? -1 : 1;
    d.yi.forEach((y, i) => {
      const tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = d.labels[i]; tr.append(th); tr.dataset.study = String(i + 1);
      const se = Math.sqrt(d.vi[i]);
      cell(tr, d.conv[i] ? 'Conventional' : 'Replication', 'type', d.conv[i], true);
      cell(tr, fmt(y), 'effect', y); cell(tr, fmt(se), 'se', se); cell(tr, fmt(y / se), 'z', y / se);
      cell(tr, sgn * y > st.zcv * se ? 'Yes' : 'No', 'significant', sgn * y > st.zcv * se ? 1 : 0, true);
      cell(tr, two ? fmt(two.q0[i]) : '', 'q0', two ? two.q0[i] : undefined);
      sb.append(tr);
    });
    el('hyb-used').textContent = r.k + ' studies: ' + r.kconv + ' conventional (' + r.ksig + ' of them significant in the ' + (r.side === 'right' ? 'positive' : 'negative') + ' direction at two-sided level ' + r.alpha + ') and '
      + (r.k - r.kconv) + ' replication' + (r.k - r.kconv === 1 ? '' : 's') + '. Log-likelihood at the maximum: ' + fmt(r.logLik) + '.';
    const notes = el('hyb-notes'); notes.replaceChildren();
    for (const n of st.notes) { const li = document.createElement('li'); li.textContent = n; notes.append(li); }
    el('hyb-notes-wrap').hidden = st.notes.length === 0;
    el('hyb-rcall').textContent = rScript(st);
    el('hyb-out').hidden = false; el('hyb-csv').disabled = false;
  }

  function run() {
    try {
      const d = readData();
      const o = { side: el('hyb-side').value, alpha: number('hyb-alpha', 'The significance level', '0.05'), level: number('hyb-level', 'The confidence level', '0.95') };
      const fit = P.fit(d.yi, d.vi, { side: o.side, alpha: o.alpha, level: o.level, conventional: d.conv });
      let two = null, twoRefused = '';
      try { two = P.hybrid(d.yi, d.vi, d.conv, { side: o.side, alpha: o.alpha }); } catch (e) { if (!e.refusal) throw e; twoRefused = e.message; }
      const notes = fit.notes.filter((n) => !/^With \d+ studies/.test(n));
      if (!Number.isFinite(fit.se)) notes.push('The Wald standard error is not available: the second derivatives of the log-likelihood do not give a positive variance at the estimate. Use the profile-likelihood interval and the likelihood-ratio test.');
      else if (fit.tau2 === 0) notes.push('tau² is estimated at 0, the edge of its range. The Wald standard error shown is the one puniform prints (from the full matrix of second derivatives); with tau² held at 0 it is ' + fmt(fit.seTauFixed) + '. The profile-likelihood interval does not depend on that choice.');
      if (fit.k < 10) notes.push('With ' + fit.k + ' studies the between-study variance is poorly determined; the Wald interval in particular can be too narrow.');
      state = { data: d, options: o, fit, two, twoRefused, notes, zcv: P._prepare(d.yi, d.vi, o).zcv, key: inputKey() };
      render(state);
      el('hyb-status').classList.remove('hyb-refused');
      el('hyb-status').textContent = 'Hybrid method fitted to ' + fit.kconv + ' conventional ' + (fit.kconv === 1 ? 'study' : 'studies') + ' and ' + (fit.k - fit.kconv) + ' replication' + (fit.k - fit.kconv === 1 ? '' : 's') + '.';
      return state;
    } catch (e) {
      clear('Refused: ' + e.message, true);
      return null;
    }
  }

  function csv() {
    if (!state || state.key !== inputKey()) return null;
    const q = (v) => { let t = String(v); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === '-' && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }, d = state.data, r = state.fit, t = state.two;
    const n = (x) => (x === undefined || x === null || Number.isNaN(x) ? '' : x === Infinity ? 'Inf' : x === -Infinity ? '-Inf' : String(x));
    const lines = ['method,quantity,estimate,se,lower,upper,statistic,p,note'];
    lines.push(['maximum likelihood (Wald)', 'effect', n(r.est), n(r.se), n(r.waldLower), n(r.waldUpper), n(r.zWald), n(r.pWald), q(r17(100 * r.level) + '% interval')].join(','));
    lines.push(['maximum likelihood (profile)', 'effect', n(r.est), '', n(r.lower), n(r.upper), n(r.L0), n(r.p0), q(r17(100 * r.level) + '% interval; likelihood-ratio test')].join(','));
    lines.push(['maximum likelihood (profile)', 'tau2', n(r.tau2), n(r.seTau2), n(r.tau2Lower), n(r.tau2Upper), n(r.Lhet), n(r.pHet), q('likelihood-ratio test, p halved')].join(','));
    if (t) {
      lines.push(['hybrid', 'effect', n(t.hybrid.est), '', n(t.hybrid.lower), n(t.hybrid.upper), n(t.hybrid.statistic), n(t.hybrid.p), q('95% interval; exact p ' + n(t.hybrid.pExact))].join(','));
      lines.push(['hybrid0', 'effect', n(t.hybrid0.est), '', n(t.hybrid0.lower), n(t.hybrid0.upper), n(t.hybrid0.statistic), n(t.hybrid0.p), q(t.hybrid0.setToZero ? 'set to 0' : 'same as hybrid')].join(','));
      lines.push(['hybridR', 'effect', n(t.hybridR.est), '', n(t.hybridR.lower), n(t.hybridR.upper), n(t.hybridR.statistic), n(t.hybridR.p), q(t.hybridR.usesHybrid ? 'same as hybrid' : 'replications only')].join(','));
      lines.push([q('fixed effect, all studies'), 'effect', n(t.fixed.est), n(t.fixed.se), n(t.fixed.lower), n(t.fixed.upper), n(t.fixed.z), n(t.fixed.p), ''].join(','));
      lines.push([q('fixed effect, replications only'), 'effect', n(t.replications.est), n(t.replications.se), n(t.replications.lower), n(t.replications.upper), n(t.replications.z), n(t.replications.p), ''].join(','));
    } else lines.push(['hybrid', 'effect', '', '', '', '', '', '', q('Not shown: ' + state.twoRefused)].join(','));
    lines.push('study,type,effect,variance');
    d.yi.forEach((y, i) => lines.push([q(d.labels[i]), d.conv[i] ? 'conventional' : 'replication', r17(y), r17(d.vi[i])].join(',')));
    for (const note of state.notes) lines.push('note,' + q(note));
    lines.push('r_code,' + q(rScript(state).trim().replace(/\n/g, '; ')));
    return lines.join('\n') + '\n';
  }
  function download() {
    const text = csv();
    if (!text) { clear('The inputs changed since the calculation: run again.'); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'hybrid-method.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const stale = () => { if (state) clear('Inputs changed: press Run hybrid method.'); };
  for (const id of INPUTS) { el(id).addEventListener('input', stale); el(id).addEventListener('change', stale); }
  const recheck = () => { if (state && state.key !== inputKey()) stale(); };
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(recheck, 0), true);
  el('hyb-run').addEventListener('click', run);
  el('hyb-csv').addEventListener('click', download);
  window.AlmHybridUI = { run, csv, snapshot: () => state };
})();
