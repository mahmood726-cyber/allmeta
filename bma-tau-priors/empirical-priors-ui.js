/* Panel "Informative prior for the heterogeneity, from earlier meta-analyses" of the tau-priors page.
 * Numerics: empirical-priors.js (AlmEmpiricalPriors). Reads the studies of the page's input box through window.__almBmaParse;
 * changes nothing in the model-averaging results above it. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  const E = window.AlmEmpiricalPriors, el = (id) => document.getElementById(id);
  function attach() {
    const host = el('alm-emp'); if (!host || host.dataset.ready || !E) return; host.dataset.ready = '1'; host.style.minWidth = '0'; host.style.gridColumn = '1 / -1';
    const mk = (tag, attrs, text) => { const e = document.createElement(tag); Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k])); if (text !== undefined) e.textContent = text; return e; };
    host.append(mk('h2', { id: 'emp-h' }, 'Informative prior for the heterogeneity, from earlier meta-analyses'));
    host.append(mk('p', { class: 'note', id: 'emp-note' }, 'Optional. With few studies the data say little about τ. Turner and colleagues (2015, log odds ratios) and Rhodes and colleagues (2015, standardised mean differences) derived priors for τ² from the meta-analyses of the Cochrane Database, by type of outcome and of comparison (R: bayesmeta TurnerEtAlPrior, RhodesEtAlPrior). Choose the setting that fits the studies in the box above; the effect μ keeps a flat prior. The estimates must be on the scale the prior was made for.'));
    const grid = mk('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr));gap:0.5rem;align-items:end' });
    const field = (id, label, node) => { const w = mk('label', { for: id, style: 'display:block;font-size:0.85rem' }, label); node.id = id; node.style.cssText = 'display:block;width:100%;max-width:100%;min-width:0'; node.setAttribute('aria-describedby', 'emp-note'); const d = mk('div', { style: 'min-width:0' }); d.append(w, node); grid.append(d); return node; };
    const opt = (sel, list) => { sel.replaceChildren(); list.forEach((o) => sel.append(mk('option', { value: o[0] }, o[1]))); };
    const source = field('emp-source', 'Effect measure of the studies', mk('select'));
    opt(source, [['turner', 'Log odds ratios: Turner 2015, log-normal prior'], ['rhodes', 'Standardised mean differences: Rhodes 2015, log-t prior']]);
    const outcome = field('emp-outcome', 'Type of outcome', mk('select'));
    const c1 = field('emp-c1', 'First intervention', mk('select')), c2 = field('emp-c2', 'Second intervention (comparator)', mk('select'));
    const cl = E.COMPARATORS.map((c) => [c, c === 'placebo / control' ? 'Placebo or control' : c === 'pharmacological' ? 'Pharmacological' : 'Non-pharmacological']);
    opt(c1, cl); opt(c2, cl); c2.value = 'placebo / control';
    const area = field('emp-area', 'Medical area (Rhodes only)', mk('select'));
    opt(area, [['other', 'Any area except respiratory diseases and cancer'], ['respiratory', 'Respiratory diseases'], ['cancer', 'Cancer']]);
    const level = field('emp-level', 'Probability of the intervals', mk('select')); opt(level, [['0.95', '95%'], ['0.9', '90%'], ['0.99', '99%']]);
    host.append(grid);
    const impWrap = mk('p', { id: 'emp-implied-wrap', style: 'margin:0.5rem 0' }), implied = mk('input', { type: 'checkbox', id: 'emp-implied' });
    impWrap.append(implied, mk('label', { for: 'emp-implied' }, ' Use the implied value −2.85 in place of the printed −3.85 for this setting')); impWrap.hidden = true; host.append(impWrap);
    const priorP = mk('p', { id: 'emp-prior' }), pnotes = mk('p', { id: 'emp-prior-notes', class: 'note' }); host.append(priorP, pnotes);
    const bar = mk('div', { style: 'display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.5rem' });
    const run = mk('button', { type: 'button', id: 'emp-run', class: 'primary' }, 'Calculate with this prior'), dl = mk('button', { type: 'button', id: 'emp-csv', disabled: '' }, 'Download CSV for this prior');
    bar.append(run, dl); host.append(bar);
    const status = mk('p', { id: 'emp-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.'), out = mk('div', { id: 'emp-out' }); host.append(status, out);
    const fmt = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? (Math.abs(x) !== 0 && Math.abs(x) < 1e-4 ? x.toExponential(2) : x.toFixed(d === undefined ? 4 : d)) : '—');
    let last = null, key = null;
    const inputs = [source, outcome, c1, c2, area, level, implied];
    const currentKey = () => el('src').value + '\u0000' + inputs.map((i) => (i.type === 'checkbox' ? String(i.checked) : i.value)).join('\u0000');
    function fillOutcomes() {
      const t = source.value === 'turner' ? E.TURNER : E.RHODES, keep = outcome.value;
      opt(outcome, [['', 'General setting (all outcomes and comparisons)']].concat(t.outcomes.map((o) => [o, o.charAt(0).toUpperCase() + o.slice(1)])));
      if ([''].concat(t.outcomes).indexOf(keep) >= 0) outcome.value = keep;
    }
    function currentPrior() {
      const general = outcome.value === '';
      return source.value === 'turner' ? E.turner(general ? undefined : { outcome: outcome.value, comparator1: c1.value, comparator2: c2.value })
        : E.rhodes(general ? undefined : { outcome: outcome.value, comparator1: c1.value, comparator2: c2.value, area: area.value, implied: implied.checked });
    }
    function describe() {
      const general = outcome.value === ''; c1.disabled = c2.disabled = general; area.disabled = general || source.value !== 'rhodes';
      const cellShown = source.value === 'rhodes' && !general && area.value === 'other' && outcome.value === E.RHODES.outcomes[5] && (c1.value === 'non-pharmacological' || c2.value === 'non-pharmacological');
      impWrap.hidden = !cellShown; if (!cellShown) implied.checked = false;
      let p; try { p = currentPrior(); } catch (e) { priorP.textContent = e.refusal ? 'No prior for this choice: ' + e.message : 'No prior: ' + e.message; priorP.removeAttribute('data-location'); priorP.removeAttribute('data-scale'); pnotes.textContent = ''; pnotes.hidden = true; return null; }
      const s = E.priorSummary(p);
      priorP.setAttribute('data-location', String(p.tau2[0])); priorP.setAttribute('data-scale', String(p.tau2[1])); priorP.setAttribute('data-family', p.family);
      priorP.textContent = 'Prior: log(τ²) is ' + (p.family === 'log-normal' ? 'normal with mean ' + p.tau2[0] + ' and standard deviation ' + p.tau2[1] : 'Student t with 5 degrees of freedom, location ' + p.tau2[0] + ' and scale ' + p.tau2[1]) +
        (general ? ' (general setting)' : ' (' + p.comparison + (p.area ? '; area: ' + p.area : '') + ')') + '. It puts the median of τ at ' + fmt(s.tau.median) + ' (95% of the prior between ' + fmt(s.tau.lower) + ' and ' + fmt(s.tau.upper) + '), and the median of τ² at ' + fmt(s.tau2.median) + '.';
      pnotes.textContent = p.notes.join(' '); pnotes.hidden = !p.notes.length;
      return p;
    }
    function clear(msg) { last = null; key = null; out.replaceChildren(); dl.disabled = true; status.textContent = msg || 'Not calculated for the current input.'; }
    function calculate() {
      let rows, res, p;
      try {
        const parsed = window.__almBmaParse(el('src').value);
        if (parsed.errors.length) { const e = new Error('line ' + parsed.errors[0].line + ' of the input: ' + parsed.errors[0].reason + '.'); e.refusal = true; throw e; }
        rows = parsed.rows; p = currentPrior();
        res = E.posterior(rows.map((r) => r.yi), rows.map((r) => r.vi), p, { level: Number(level.value) });
        res.notes = parsed.notes.map((n) => 'Check your data, the results may be wrong: line ' + n.line + ': ' + n.reason + '.').concat(res.notes);
      } catch (e) { clear(e.refusal ? 'Not calculated: ' + e.message : 'Not calculated: unexpected error (' + e.message + ').'); return; }
      last = { res, rows }; key = currentKey();
      const pct = Math.round(res.level * 100), table = mk('table', { id: 'emp-table', 'aria-labelledby': 'emp-h' }), thead = mk('thead'), hr = mk('tr'), tb = mk('tbody', { id: 'emp-body' });
      ['Quantity', 'Mean', 'SD', 'Median', pct + '% interval, equal tails', pct + '% interval, shortest'].forEach((h) => hr.append(mk('th', { scope: 'col' }, h))); thead.append(hr); table.append(thead);
      [['mu', 'Pooled effect μ'], ['tau', 'Heterogeneity τ'], ['theta', 'Effect in a new study']].forEach((q) => {
        const d = res[q[0]], tr = mk('tr'); tr.append(mk('th', { scope: 'row', style: 'text-transform:none' }, q[1]));
        const cell = (k, text, value) => { const td = mk('td', { 'data-key': q[0] + '.' + k }, text); if (value !== undefined) td.setAttribute('data-value', String(value)); tr.append(td); };
        cell('mean', fmt(d.mean), d.mean); cell('sd', fmt(d.sd), d.sd); cell('median', fmt(d.median), d.median);
        cell('central', fmt(d.central[0]) + ' to ' + fmt(d.central[1]), d.central.join(' ')); cell('shortest', fmt(d.shortest[0]) + ' to ' + fmt(d.shortest[1]), d.shortest.join(' '));
        tb.append(tr);
      });
      table.append(tb);
      const wrap = mk('div', { style: 'overflow-x:auto' }); wrap.append(table);
      const extra = mk('p', { id: 'emp-extra' }, 'τ²: median ' + fmt(res.tau2.median) + ', ' + pct + '% interval ' + fmt(res.tau2.central[0]) + ' to ' + fmt(res.tau2.central[1]) + '. Probability that μ is below 0: ' + fmt(res.mu.pBelow0) + '.');
      extra.setAttribute('data-p-below-0', String(res.mu.pBelow0));
      const notes = mk('p', { id: 'emp-notes', class: 'note' }, res.notes.join(' ')); notes.hidden = !res.notes.length;
      const det = mk('details'), pre = mk('pre', { id: 'emp-r', style: 'white-space:pre-wrap;overflow-x:auto' }, E.rCode(rows, p, res.level)); det.append(mk('summary', {}, 'Equivalent R code (bayesmeta)'), pre);
      out.replaceChildren(wrap, extra, notes, det); dl.disabled = false;
      status.textContent = 'Calculated for ' + res.k + ' studies.';
    }
    run.addEventListener('click', calculate);
    dl.addEventListener('click', () => {
      if (!last || key !== currentKey()) { clear(); return; }
      const blob = new Blob([E.csv(last.res)], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = mk('a', { href: url, download: 'heterogeneity-prior.csv' });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
    });
    const changed = () => { describe(); if (key !== null) clear(); else if (status.textContent.indexOf('Not calculated:') === 0) clear('Not calculated.'); };
    source.addEventListener('change', () => { fillOutcomes(); changed(); });
    [outcome, c1, c2, area, level, implied].forEach((i) => i.addEventListener('change', changed));
    el('src').addEventListener('input', () => { if (key !== null) clear(); });
    fillOutcomes(); describe();
    E.panel = { calculate, last: () => last };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach();
})();
