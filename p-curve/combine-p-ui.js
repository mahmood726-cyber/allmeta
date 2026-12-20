/* p-curve page, "Combining p-values" panel (#alm-comb): reads the panel's own table of p-values (optional columns for
 * weights, degrees of freedom and direction) and an optional correlation matrix, runs combine-p.js (the methods of the
 * R packages metap 1.14 and poolr 1.2-0) and shows one row per method, the R code and a CSV download.
 * Results clear whenever an input of the panel changes. */
(function () {
  'use strict';
  const C = window.AlmCombineP, el = (id) => document.getElementById(id);
  if (!C || !el('alm-comb')) return;
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const INPUTS = ['comb-data', 'comb-sided', 'comb-rank', 'comb-alpha', 'comb-vote', 'comb-trunc', 'comb-R', 'comb-adjust', 'comb-side'];
  const COLS = { p: 'p', pval: 'p', pvalue: 'p', 'p-value': 'p', weight: 'weight', weights: 'weight', w: 'weight', df: 'df', k: 'df', sign: 'sign', direction: 'sign', dir: 'sign' };
  const POOLR = ['fisher', 'stouffer', 'invchisq', 'binomtest', 'bonferroni', 'tippett'];
  let state = null;

  const fmt = (v) => v === undefined || v === null ? '' : !Number.isFinite(v) ? (Number.isNaN(v) ? 'no answer' : String(v))
    : v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4) ? v.toExponential(4) : String(Number(v.toPrecision(6)));
  const fmtP = (v) => !Number.isFinite(v) ? 'no answer' : v === 0 ? '< 1e-300' : v < 1e-4 ? v.toExponential(3) : v.toFixed(5);
  const r17 = (v) => { const s = v.toPrecision(17); return String(Number(s)) === String(v) ? String(v) : s; };
  const inputKey = () => INPUTS.map((id) => el(id).value).join('\u0001');

  function number(id, name, test, rule) {
    const t = el(id).value.trim();
    if (!NUM.test(t) || !test(Number(t))) throw Error(name + ' must be ' + rule + '.');
    return Number(t);
  }

  /* A comma between digits is ambiguous: "0,05" is 0.05 with a decimal comma but also p = 0 with the value 5. A line with
   * no decimal point is taken to use decimal commas when a field of 0 or 1 is followed directly by digits ("0,10"), or a
   * field after a comma starts with a zero and more digits ("05"). Decimal points always win: "0.05, 5" is read as given. */
  function decimalComma(line) {
    if (line.indexOf(',') < 0 || /\d\.\d|\.\d/.test(line)) return false;
    return /(^|[\s;])[01],\d/.test(line) || /,0\d/.test(line);
  }

  /* One study per line: p, then optionally weight and df (in that order), or the columns named in a first heading line
   * (p, weight, df, sign). Separators: spaces, tabs, commas or semicolons. */
  function readData() {
    const lines = el('comb-data').value.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '' && l[0] !== '#');
    if (!lines.length) throw Error('enter at least two p-values, one per line.');
    const split = (l) => l.split(/[\s,;]+/).filter((t) => t !== '');
    let cols = ['p', 'weight', 'df'], first = split(lines[0]), start = 0, named = false;
    if (first.some((t) => !NUM.test(t) && !/^[+-]$/.test(t))) {
      cols = first.map((t) => {
        const c = COLS[t.toLowerCase()];
        if (!c) throw Error('the heading "' + t + '" is not known (use p, weight, df, sign).');
        return c;
      });
      if (new Set(cols).size !== cols.length) throw Error('a column is named twice in the heading line.');
      if (!cols.includes('p')) throw Error('the heading line names no column "p".');
      start = 1; named = true;
    }
    const d = { p: [], weight: [], df: [], sign: [], has: {} };
    for (let i = start; i < lines.length; i++) {
      const t = split(lines[i]), where = 'line ' + (i + 1) + ' ("' + lines[i] + '")';
      if (decimalComma(lines[i])) throw Error(where + ' looks like it uses a decimal comma ("0,05" would be read as p = 0 and a weight of 5): write numbers with a decimal point.');
      if (named ? t.length !== cols.length : t.length > 3) throw Error(where + ' has ' + t.length + ' values, but ' + (named ? cols.length + ' columns are named' : 'at most 3 are read (p, weight, df)') + '.');
      if (i > start && t.length !== d.width) throw Error(where + ' has ' + t.length + ' values; the lines before it have ' + d.width + '.');
      d.width = t.length;
      t.forEach((tok, j) => {
        const c = cols[j];
        if (c === 'sign') {
          const s = tok === '+' || tok === '1' || tok === '+1' ? 1 : tok === '-' || tok === '-1' ? -1 : 0;
          if (!s) throw Error(where + ': the direction must be + or - (or 1 / -1).');
          d.sign.push(s);
        } else {
          if (!NUM.test(tok)) throw Error(where + ': "' + tok + '" is not a plain number.');
          d[c].push(Number(tok));
        }
        d.has[c] = true;
      });
    }
    if (d.p.length < 2) throw Error('at least two p-values are needed (' + d.p.length + ' given).');
    d.p.forEach((x, i) => { if (!(x >= 0 && x <= 1)) throw Error('p-value ' + (i + 1) + ' (' + x + ') does not lie between 0 and 1.'); });
    if (d.has.weight) d.weight.forEach((x, i) => { if (!(x > 0)) throw Error('weight ' + (i + 1) + ' (' + x + ') must be positive.'); });
    if (d.has.df) d.df.forEach((x, i) => { if (!(x > 0)) throw Error('degrees of freedom ' + (i + 1) + ' (' + x + ') must be positive.'); });
    return d;
  }
  function readR(k) {
    const text = el('comb-R').value.trim();
    if (text === '') return null;
    const rows = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '').map((l) => l.split(/[\s,;]+/).filter((t) => t !== ''));
    if (rows.length !== k || rows.some((r) => r.length !== k)) throw Error('the correlation matrix must have ' + k + ' rows of ' + k + ' numbers (one row and one column per p-value).');
    return rows.map((r, i) => r.map((t, j) => {
      if (!NUM.test(t)) throw Error('correlation matrix, row ' + (i + 1) + ', column ' + (j + 1) + ': "' + t + '" is not a plain number.');
      return Number(t);
    }));
  }

  function note(r) {
    const n = [];
    if (r.critp !== undefined) n.push('critical p at ' + r.alpha + ': ' + fmt(r.critp));
    if (r.id === 'votep' && r.pos !== undefined) n.push(r.pos + ' below ' + fmt(Math.min(r.alpha, 1 - r.alpha)) + ', ' + r.neg + ' above ' + fmt(Math.max(r.alpha, 1 - r.alpha)));
    if (r.id === 'truncated' && r.included !== undefined) n.push(r.included + ' of ' + r.k + ' p-values below ' + r.ptrunc);
    if (r.id === 'truncated' && r.atCut > 0) n.push(r.atCut + (r.atCut === 1 ? ' p-value is' : ' p-values are') + ' equal to the truncation point: ' + (r.atCut === 1 ? 'it enters' : 'they enter') + ' the statistic but ' + (r.atCut === 1 ? 'is' : 'are') + ' not counted as included, as in metap');
    if (r.id === 'sump' && Number.isFinite(r.conservativeP)) n.push('conservative p (sum^k / k!): ' + fmtP(r.conservativeP));
    if (r.m !== undefined) n.push('effective number of tests ' + r.m);
    return n.concat(r.warnings || []).join('; ');
  }

  function rScript(st) {
    const d = st.data, o = st.options, vec = (a) => 'c(' + a.map(r17).join(', ') + ')';
    let s = 'library(metap)   # 1.14\n';
    if (o.twoSided) {
      s += 'p2 <- ' + vec(d.p) + '   # two-sided, as entered\n'
        + 'p <- two2one(p2' + (d.has.sign ? ', invert = c(' + d.sign.map((x) => (x < 0 ? 'TRUE' : 'FALSE')).join(', ') + ')' : '') + ')\n';
    } else s += 'p <- ' + vec(d.p) + '\n';
    if (d.has.weight) s += 'w <- ' + vec(d.weight) + '\n';
    if (d.has.df) s += 'df <- ' + vec(d.df) + '\n';
    s += 'sumlog(p); sumz(p); ' + (d.has.weight ? 'sumz(p, weights = w); ' : '') + 'logitp(p); meanz(p)' + (st.p.length >= 4 ? '; meanp(p)' : '') + '\n'
      + 'sump(p)   # floating-point series: unreliable for a large sum of p (R warns above 20)\n'
      + 'minimump(p, alpha = ' + o.alpha + '); maximump(p, alpha = ' + o.alpha + '); wilkinsonp(p, r = ' + o.rank + ', alpha = ' + o.alpha + ')\n'
      + 'votep(p, alpha = ' + o.vote + '); truncated(p, ptrunc = ' + o.trunc + ')   # truncated() needs the package TFisher\n'
      + (d.has.df ? 'invchisq(p, k = df); invt(p, k = df)\n' : '');
    s += 'library(poolr)   # 1.2-0\n';
    if (st.R && o.adjust !== 'none') {
      s += 'R <- matrix(' + vec(st.R.flat()) + ', nrow = ' + st.p.length + ', byrow = TRUE)\n';
      const arg = ', adjust = "' + o.adjust + '", R = R' + (o.adjust === 'generalized' ? ', side = ' + o.side : '');
      s += (o.adjust === 'generalized' ? ['fisher', 'stouffer', 'invchisq'] : POOLR).map((f) => f + '(p' + arg + (f === 'binomtest' ? ', alpha = ' + o.alpha : '') + ')').join('; ') + '\n';
      if (o.adjust === 'generalized') s += '# poolr reads the covariances from a table with 4 decimals (mvnlookup) at correlations rounded to 3 decimals;\n# this page computes them at the correlations given, so expect differences from about the 3rd significant digit.\n';
    } else s += POOLR.map((f) => f + '(p' + (f === 'binomtest' ? ', alpha = ' + o.alpha : '') + ')').join('; ') + '\n';
    return s;
  }

  function clear(msg) {
    state = null;
    el('comb-out').hidden = true; el('comb-csv').disabled = true;
    for (const id of ['comb-metap-body', 'comb-poolr-body', 'comb-warnings']) el(id).replaceChildren();
    el('comb-rcall').textContent = ''; el('comb-used').textContent = '';
    el('comb-status').textContent = msg || 'Not calculated.';
  }
  function row(body, r, extra) {
    const tr = document.createElement('tr'), th = document.createElement('th');
    th.scope = 'row'; th.textContent = r.label; tr.append(th); tr.dataset.combRow = r.id;
    const cells = [{ text: r.rfun + '()', key: 'rfun', code: true }].concat(extra || [],
      [{ text: r.statistic === undefined || Number.isNaN(r.statistic) ? '' : fmt(r.statistic) + ' (' + r.statName + ')', key: 'statistic', value: r.statistic },
        { text: r.df === undefined ? '' : fmt(r.df), key: 'df', value: r.df }, { text: fmtP(r.p), key: 'p', value: r.p }, { text: String(r.k), key: 'k', value: r.k }, { text: note(r), key: 'note', left: true }]);
    for (const c of cells) {
      const td = document.createElement('td');
      if (c.code) { const code = document.createElement('code'); code.textContent = c.text; td.append(code); } else td.textContent = c.text;
      td.dataset.combKey = c.key; if (c.value !== undefined) td.dataset.combValue = String(c.value); if (c.left || c.code) td.className = 'comb-text';
      tr.append(td);
    }
    body.append(tr);
  }
  function refusedRow(body, id, label, rfun, message, cols) {
    const tr = document.createElement('tr'), th = document.createElement('th'), a = document.createElement('td'), b = document.createElement('td'), code = document.createElement('code');
    th.scope = 'row'; th.textContent = label; code.textContent = rfun + '()'; a.append(code); a.className = 'comb-text';
    b.colSpan = cols; b.className = 'comb-text'; b.textContent = message; b.dataset.combKey = 'refused';
    tr.dataset.combRow = id; tr.append(th, a, b); body.append(tr);
  }

  function render(st) {
    const warn = el('comb-warnings'); warn.replaceChildren();
    for (const w of st.warnings) { const p = document.createElement('p'); p.className = 'comb-warn'; p.textContent = w; warn.append(p); }
    const mb = el('comb-metap-body'); mb.replaceChildren();
    for (const r of st.metap) { if (r.refused) refusedRow(mb, r.id, r.label, r.rfun, r.refused, 5); else row(mb, r); }
    const pb = el('comb-poolr-body'); pb.replaceChildren();
    for (const r of st.poolr) { if (r.refused) refusedRow(pb, r.id, r.label, r.rfun, r.refused, 6); else row(pb, r, [{ text: r.adjust, key: 'adjust' }]); }
    const o = st.options, d = st.data;
    el('comb-used').textContent = st.p.length + ' p-values, ' + (o.twoSided ? 'entered as two-sided and converted to one-sided with two2one() (' + (d.has.sign ? 'halved where the direction is +, 1 − p/2 where it is −' : 'all halved') + ')' : 'taken as one-sided, as entered')
      + '. Each method uses the p-values R would use: Fisher and the truncated product need p > 0, Stouffer, the logit and the mean of z need 0 < p < 1; the "k" column shows how many were used.'
      + (st.R && o.adjust !== 'none' ? ' Dependence: ' + (o.adjust === 'generalized' ? 'generalized method (Brown, Strube), the correlations being those of ' + (o.side === 2 ? 'two-sided' : 'one-sided') + ' test statistics.' : 'effective number of tests by the method "' + o.adjust + '".') : ' The second table treats the p-values as independent' + (st.R ? ' (a matrix is given but the adjustment is "none")' : '') + '.');
    el('comb-rcall').textContent = rScript(st);
    el('comb-out').hidden = false; el('comb-csv').disabled = false;
  }

  function run() {
    try {
      const d = readData();
      const o = { twoSided: el('comb-sided').value === 'two', adjust: el('comb-adjust').value, side: Number(el('comb-side').value) };
      o.rank = number('comb-rank', 'The rank r', (v) => Number.isInteger(v) && v >= 1, 'a whole number of at least 1');
      o.alpha = number('comb-alpha', 'The significance level', (v) => v > 0 && v < 1, 'a number between 0 and 1');
      o.vote = number('comb-vote', 'The vote-counting limit', (v) => v > 0 && v < 1, 'a number between 0 and 1');
      o.trunc = number('comb-trunc', 'The truncation point', (v) => v > 0 && v <= 1, 'a number above 0 and at most 1');
      if (d.has.sign && !o.twoSided) throw Error('a direction column is only used with two-sided p-values: choose "Two-sided" or remove the column.');
      const p = o.twoSided ? C.two2one(d.p, null, d.has.sign ? d.sign.map((s) => s < 0) : null) : d.p.slice();
      const R = readR(p.length);
      if (!R && o.adjust !== 'none') throw Error('the adjustment "' + o.adjust + '" needs the correlation matrix of the tests.');
      const warnings = [];
      const guard = (id, label, rfun, f) => { try { return f(); } catch (e) { return { id, label, rfun, refused: e.message }; } };
      const metap = [C.sumlog(p), C.sumz(p)];
      if (d.has.weight) { const r = C.sumz(p, d.weight); r.id = 'sumz-weighted'; metap.push(r); }
      metap.push(C.logitp(p), C.meanz(p), C.meanp(p), C.sump(p), C.minimump(p, o.alpha), C.maximump(p, o.alpha));
      { const r = C.wilkinsonp(p, o.rank, o.alpha); r.label = 'Wilkinson: ' + (r.rank || o.rank) + (['', 'st', 'nd', 'rd'][(r.rank || o.rank) < 4 ? (r.rank || o.rank) : 0] || 'th') + ' smallest p'; metap.push(r); }
      metap.push(C.votep(p, o.vote), C.truncated(p, o.trunc));
      if (d.has.df) metap.push(guard('invchisq', 'Lancaster: inverse chi-square', 'invchisq', () => C.invchisq(p, d.df)), guard('invt', 'Inverse t', 'invt', () => C.invt(p, d.df)));
      const funs = o.adjust === 'generalized' ? POOLR.slice(0, 3) : POOLR;
      const poolr = funs.map((f) => guard('poolr-' + f, f, f, () => C.poolr(f, p, { adjust: o.adjust, R: o.adjust === 'none' ? null : R, side: o.side, alpha: o.alpha })));
      if (R && o.adjust !== 'none') {
        const ev = C.jacobiValues(R);
        if (ev[ev.length - 1] < -1e-8) warnings.push('Impossible correlation matrix: it is not positive semi-definite (smallest eigenvalue ' + fmt(ev[ev.length - 1]) + '), so it cannot be the correlation matrix of any set of tests. The poolr rows that use it (every adjustment other than none) are not valid, because the effective number of tests and the covariances are computed from it. Check the entries (a typo or a sign is the usual cause) before using them.');
      }
      if (p.some((x) => x === 0)) warnings.push('A p-value of exactly 0 is given: Fisher, Stouffer and the other methods that need p > 0 leave it out, as R does ("Some studies omitted"). If it stands for a very small p-value, enter that value (for example 1e-20).');
      state = { data: d, options: o, p, R, metap, poolr, warnings, key: inputKey() };
      render(state);
      el('comb-status').textContent = 'Combined ' + p.length + ' p-values with ' + metap.length + ' methods for independent tests and ' + poolr.length + ' poolr functions (adjust = "' + o.adjust + '").';
      return state;
    } catch (e) {
      clear('Refused: ' + e.message);
      return null;
    }
  }

  function csv() {
    if (!state || state.key !== inputKey()) return null;
    const q = (v) => '"' + String(v).replace(/"/g, '""') + '"', o = state.options, d = state.data;
    const num = (v) => (v === undefined || v === null || Number.isNaN(v) ? '' : v);
    const lines = ['package,method,r_function,adjust,statistic,statistic_name,df,p_value,k_used,note'];
    const put = (pkg, r) => lines.push(r.refused ? [pkg, q(r.label), r.rfun, r.adjust || '', '', '', '', '', '', q('Refused: ' + r.refused)].join(',')
      : [pkg, q(r.label), r.rfun, r.adjust || '', num(r.statistic), q(r.statName || ''), num(r.df), num(r.p), r.k, q(note(r))].join(','));
    state.metap.forEach((r) => put('metap', r)); state.poolr.forEach((r) => put('poolr', r));
    lines.push('section,item,value');
    for (const [k, v] of [['p_values_entered_as', o.twoSided ? 'two-sided' : 'one-sided'], ['wilkinson_rank', o.rank], ['alpha', o.alpha], ['vote_alpha', o.vote], ['ptrunc', o.trunc], ['adjust', o.adjust], ['side', o.side], ['engine', C.VERSION]]) lines.push(['setting', k, q(v)].join(','));
    state.p.forEach((x, i) => lines.push(['p_value', i + 1, q(r17(x) + (o.twoSided ? ' (entered ' + r17(d.p[i]) + (d.has.sign ? ', direction ' + (d.sign[i] > 0 ? '+' : '-') : '') + ')' : '') + (d.has.weight ? ' weight ' + r17(d.weight[i]) : '') + (d.has.df ? ' df ' + r17(d.df[i]) : ''))].join(',')));
    if (state.R) state.R.forEach((r, i) => lines.push(['correlation_row', i + 1, q(r.map(r17).join(' '))].join(',')));
    for (const w of state.warnings) lines.push('warning,,' + q(w));
    lines.push('r_code,,' + q(rScript(state).trim().replace(/\n/g, '; ')));
    return lines.join('\n') + '\n';
  }
  function download() {
    const text = csv();
    if (!text) { clear('The inputs changed since the calculation: combine again.'); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'combined-p-values.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const stale = () => { if (state) clear('Inputs changed: press Combine p-values.'); };
  for (const id of INPUTS) { el(id).addEventListener('input', stale); el(id).addEventListener('change', stale); }
  const recheck = () => { if (state && state.key !== inputKey()) stale(); };
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(recheck, 0), true);
  el('comb-run').addEventListener('click', run);
  el('comb-csv').addEventListener('click', download);
  window.AlmCombinePUI = { run, csv, snapshot: () => state };
})();
