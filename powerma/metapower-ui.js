/* powerma/metapower-ui.js: the "Power of a meta-analysis" panel (#alm-metapower), a front end to metapower.js.
 * Four tests (pooled effect, homogeneity, subgroups within studies, moderator between studies), as the R package
 * metapower. Each number is shown twice: as metapower returns it, and without metapower's rounding of
 * intermediate values (for the homogeneity test under random effects: the exact distribution). */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  var finite = Number.isFinite;
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function refuse(msg) { var e = new Error(msg); e.refusal = true; throw e; }
  function num(text, name) {
    var s = String(text).trim();
    if (s === '') refuse(name + ' is empty.');
    if (/^[+-]?\d+,\d+$/.test(s)) refuse(name + ': write the number with a decimal point (for example 0.5), not a comma.');
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) refuse(name + ' is not a number.');
    return Number(s);
  }
  function list(text, name) {                      // values separated by spaces, semicolons or new lines
    var s = String(text).trim(); if (s === '') refuse(name + ' is empty.');
    return s.split(/[\s;]+/).filter(Boolean).map(function (t, i) { return num(t, name + ' (value ' + (i + 1) + ')'); });
  }
  function tables(text, name) {                    // one table per line: a b c d
    var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) refuse(name + ' is empty.');
    return lines.map(function (l, i) {
      var t = l.split(/[\s;,]+/).filter(Boolean);
      if (t.length !== 4) refuse(name + ', line ' + (i + 1) + ': four counts a b c d are needed (' + t.length + ' found).');
      return t.map(function (x) { return num(x, name + ', line ' + (i + 1)); });
    });
  }
  function show(v) { return v === null || v === undefined ? '' : Number.isNaN(v) ? 'NaN' : !finite(v) ? String(v) : v === 0 ? '0' : Math.abs(v) >= 1e-4 ? Number(v.toPrecision(6)).toString() : v.toExponential(3); }
  function pct(v) { return finite(v) ? (100 * v).toFixed(1) + '%' : Number.isNaN(v) ? 'NaN (R gives no value)' : ''; }

  function mount() {
    var host = document.getElementById('alm-metapower'), M = root.AlmMetaPower;
    if (!host || !M || host.dataset.mounted) return;
    host.dataset.mounted = '1';
    host.setAttribute('aria-labelledby', 'mp-title');
    host.append(el('h2', { id: 'mp-title' }, 'Power of a meta-analysis (pooled effect, homogeneity, subgroups, moderators)'));
    host.append(el('p', { id: 'mp-note' }, 'Separate from the required information size above. For a planned meta-analysis of k studies of equal size: the chance that the test of the pooled effect, the test of homogeneity, or the test between subgroups or moderator levels will be significant. Same model as the R package metapower (Hedges and Pigott 2001, 2004; Jackson and Turner 2017). Each value is shown as metapower returns it and without metapower’s rounding of intermediate values.'));
    var form = el('div', { role: 'group', 'aria-label': 'Meta-analysis power inputs', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.5rem;align-items:end' });
    function field(id, label, node) { var w = el('div'); var l = el('label', { for: id }, label); l.style.display = 'block'; node.id = id; node.style.width = '100%'; w.append(l, node); form.append(w); return node; }
    function select(opts) { var s = el('select'); opts.forEach(function (o) { s.append(el('option', { value: o[0] }, o[1])); }); return s; }
    function text(v) { return el('input', { type: 'text', inputmode: 'decimal', value: v }); }
    var test = field('mp-test', 'Test', select([['mpower', 'Pooled effect'], ['homogen_power', 'Homogeneity (Q)'], ['subgroup_power', 'Subgroups inside every study'], ['mod_power', 'Moderator between studies']]));
    var es = field('mp-es', 'Effect size', select([['d', 'Standardised mean difference (d)'], ['r', 'Correlation (r)'], ['or', 'Odds ratio (from a 2×2 table)']]));
    var effect = field('mp-effect', 'Expected effect size', text('0.25'));
    var effects = field('mp-effects', 'Expected effect size in each group (separated by spaces)', text('0.1 0.5'));
    var tab = field('mp-table', '2×2 table a b c d (one line per group)', el('textarea', { rows: '3', spellcheck: 'false' })); tab.value = '10 10 5 15';
    var n = field('mp-n', 'Participants per study', text('40'));
    var k = field('mp-k', 'Number of studies (k)', text('10'));
    var i2 = field('mp-i2', 'Heterogeneity I² (0 to 0.9999)', text('0.5'));
    var alpha = field('mp-alpha', 'Significance level', text('0.05'));
    var tails = field('mp-tails', 'Sides', select([['two-tailed', 'Two-sided'], ['one-tailed', 'One-sided']]));
    host.append(form);
    var buttons = el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.5rem' });
    var run = el('button', { type: 'button', id: 'mp-run' }, 'Calculate meta-analysis power');
    var dl = el('button', { type: 'button', id: 'mp-csv', disabled: '' }, 'Download meta-analysis power CSV');
    buttons.append(run, dl); host.append(buttons);
    var status = el('p', { id: 'mp-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.');
    var warn = el('p', { id: 'mp-warn', hidden: '' });
    host.append(status, warn);
    function mkTable(id, caption, heads) { var w = el('div', { style: 'overflow-x:auto' }), t = el('table', { 'aria-label': caption }), tr = el('tr'), th = el('thead'), tb = el('tbody', { id: id }); heads.forEach(function (h) { tr.append(el('th', { scope: 'col' }, h)); }); th.append(tr); t.append(el('caption', {}, caption), th, tb); w.append(t); host.append(w); return tb; }
    var body = mkTable('mp-body', 'Power', ['Quantity', 'As metapower returns it', 'Without rounding (exact)']);
    var curve = mkTable('mp-curve', 'Power by number of studies (without rounding)', ['Studies', 'Common-effect', 'Random-effects']);
    var details = el('details', { id: 'mp-r' }); details.append(el('summary', {}, 'Equivalent R code (metapower)'));
    var pre = el('pre', { id: 'mp-rcode', style: 'white-space:pre-wrap;font-size:.8rem' }); details.append(pre); host.append(details);

    function layout() {
      var t = test.value, grp = t === 'subgroup_power' || t === 'mod_power', or = es.value === 'or';
      effect.parentNode.hidden = grp || or; effects.parentNode.hidden = !grp || or; tab.parentNode.hidden = !or; tails.parentNode.hidden = t !== 'mpower';
      curve.closest('div').hidden = t === 'homogen_power';
    }
    var last = null, key = null, lastRows = null;
    var inputs = [test, es, effect, effects, tab, n, k, i2, alpha, tails];
    var currentKey = function () { return inputs.map(function (x) { return x.value; }).join('\u0000'); };
    function clear(msg) { last = null; key = null; lastRows = null; body.replaceChildren(); curve.replaceChildren(); pre.textContent = ''; dl.disabled = true; warn.hidden = true; warn.textContent = ''; status.textContent = msg; }
    function row(tb, label, keyName, a, b) {
      var tr = el('tr'); tr.append(el('th', { scope: 'row' }, label));
      [['r', a], ['exact', b]].forEach(function (c) { var td = el('td', { 'data-key': keyName + '.' + c[0] }, typeof c[1] === 'string' ? c[1] : pct(c[1])); if (typeof c[1] === 'number' && finite(c[1])) td.setAttribute('data-value', String(c[1])); tr.append(td); });
      tb.append(tr);
    }
    function calculate() {
      key = currentKey();
      var t = test.value, o, r;
      try {
        o = { esType: es.value, studySize: num(n.value, 'Participants per study'), k: num(k.value, 'Number of studies'), i2: num(i2.value, 'I²'), p: num(alpha.value, 'Significance level'), testType: tails.value };
        var grp = t === 'subgroup_power' || t === 'mod_power';
        if (es.value === 'or') { var ts = tables(tab.value, 'The 2×2 table'); if (grp) { o.conTables = ts; o.nGroups = ts.length; } else { if (ts.length !== 1) refuse('Enter one 2×2 table (one line) for this test.'); o.conTable = ts[0]; } }
        else if (grp) { o.effectSizes = list(effects.value, 'Effect sizes'); o.nGroups = o.effectSizes.length; }
        else o.effectSize = num(effect.value, 'Expected effect size');
        r = t === 'mpower' ? M.mpower(o) : t === 'homogen_power' ? M.homogenPower(o) : t === 'subgroup_power' ? M.subgroupPower(o) : M.modPower(o);
      } catch (e) { clear(e.refusal ? 'Not calculated: ' + e.message : 'Not calculated: unexpected error (' + e.message + ').'); return null; }
      last = r; body.replaceChildren(); curve.replaceChildren(); lastRows = [];
      var add = function (label, kn, a, b) { row(body, label, kn, a, b); lastRows.push([label, a, b]); };
      if (t === 'homogen_power') {
        r.sds.forEach(function (sd, i) { add('Common-effect model, true between-study SD = ' + sd + ' standard error' + (sd > 1 ? 's' : ''), 'fixed' + sd, r.r.fixed[i], r.exact.fixed[i]); });
        add('Random-effects model, I² = ' + r.i2, 'random', r.r.random, r.exact.random);
      } else {
        add('Common-effect model', 'fixed', r.r.fixed, r.exact.fixed);
        add('Random-effects model, I² = ' + r.i2, 'random', r.r.random, r.exact.random);
      }
      add('Sampling variance of one estimate', 'variance', show(r.r.variance), show(r.exact.variance));
      if (t === 'mpower' || t === 'homogen_power') add('Effect on the analysis scale', 'effect', show(r.r.effect), show(r.exact.effect));
      if (r.curve) {
        var g = r.nGroups || 1, base = t === 'mod_power' ? g : 1, ks = [];
        [0.5, 1, 1.5, 2, 3, 5].forEach(function (m) { var kk = Math.max(t === 'mpower' ? 2 : g + (t === 'mod_power' ? g : 1), Math.round(m * r.k / base) * base); if (ks.indexOf(kk) < 0) ks.push(kk); });
        r.curve(ks).forEach(function (c) { var tr = el('tr', { 'data-k': String(c.k) }); tr.append(el('th', { scope: 'row' }, String(c.k) + (c.k === r.k ? ' (planned)' : '')));
          [['fixed', c.fixed], ['random', c.random]].forEach(function (x) { var td = el('td', { 'data-key': 'curve.' + x[0], 'data-value': String(x[1]) }, pct(x[1])); tr.append(td); }); curve.append(tr); });
        last.curveRows = r.curve(ks);
      }
      var notes = r.notes.slice();
      if (t === 'subgroup_power') notes.push('Subgroups inside every study: each study reports every subgroup, so each subgroup estimate rests on participants per study divided by the number of groups.');
      if (t === 'mod_power') notes.push('Moderator between studies: the k studies are divided equally over the levels.');
      notes.push('All studies are assumed to have the same size; τ² is taken from I² as I² v / (1 − I²).');
      warn.textContent = notes.join(' '); warn.hidden = false;
      pre.textContent = M.rCall(o, t);
      dl.disabled = false;
      status.textContent = 'Calculated: ' + test.options[test.selectedIndex].textContent + ', k = ' + r.k + ' studies of ' + r.studySize + ' participants.';
      return r;
    }
    run.addEventListener('click', calculate);
    dl.addEventListener('click', function () {
      if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return; }
      var q = function (s) { return '"' + String(s).replace(/"/g, '""') + '"'; }, v = function (x) { return typeof x === 'number' ? (finite(x) ? String(x) : 'NaN') : q(x); };
      var L = ['quantity,as_metapower,without_rounding'].concat(lastRows.map(function (r) { return [q(r[0]), v(r[1]), v(r[2])].join(','); }));
      (last.curveRows || []).forEach(function (c) { L.push([q('Common-effect power with ' + c.k + ' studies'), '', c.fixed].join(',')); L.push([q('Random-effects power with ' + c.k + ' studies'), '', c.random].join(',')); });
      var url = URL.createObjectURL(new Blob([L.join('\r\n') + '\r\n'], { type: 'text/csv' }));
      var a = el('a', { href: url, download: 'meta-analysis-power.csv' }); document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    });
    var stale = function () { layout(); if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
    inputs.forEach(function (x) { x.addEventListener('input', stale); x.addEventListener('change', stale); });
    layout();
    M.panel = { calculate: calculate, last: function () { return last; } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
