/* component-nma: interaction terms in the component network meta-analysis, as netmeta 3.4
 *   C2 <- createC(C, comb.ia = "a+b");  discomb(TE, seTE, treat1, treat2, studlab, C.matrix = C2)   (netcomb(net, C.matrix = C2))
 *
 * The additive model takes the effect of a combination as the sum of its components. An interaction term a * b adds
 * one parameter for the treatments that contain both a and b: how far their joint effect departs from the sum
 * (synergy or antagonism). The fit itself is AlmCnmaMultiarm.fit(..., { interactions }) in cnma-multiarm.js (the C
 * matrix gets one product column per interaction; weights, tau2 and Q are those of the multi-arm panel).
 * This file holds the panel and its helpers:
 *   parseList(text)                 one interaction per line, components separated by +
 *   candidates(treatments, off)     pairs of components that occur together in a treatment of the data
 *   compare(additive, full, stats)  Q of the additive model minus Q of the interaction model (common-effect weights),
 *                                   chi-squared on the number of interaction terms: the test of the interactions
 *   rCode(rows, res), csv(res, cmp)
 * The panel reads the contrasts and the inactive component of the multi-arm panel above it and the page's model,
 * confidence level and preset tau. Nothing else on the page is changed.
 * Checked against netmeta 3.4-0 (validate/interactions-reference.R -> .json; hub/shared/tests/unit/cnma-interactions.test.mjs).
 */
(function (g) {
  'use strict';
  const fail = (msg) => { throw new Error(msg); };

  function parseList(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((line, i) => {
      const t = line.trim();
      if (!t) return;
      if (/[*:|,;]/.test(t)) fail(`Interaction line ${i + 1}: write the components separated by +, for example drug+exercise (found "${t}").`);
      const parts = t.split('+').map((c) => c.trim().toLowerCase());
      if (parts.length < 2 || parts.some((c) => !c)) fail(`Interaction line ${i + 1}: an interaction needs at least two components separated by + (found "${t}").`);
      out.push(parts);
    });
    return out;
  }

  function candidates(treatments, inactive) {
    const off = String(inactive || '').trim().toLowerCase(), set = new Set();
    for (const t of treatments) {
      const cs = [...new Set(String(t).split('+').map((c) => c.trim().toLowerCase()).filter((c) => c && c !== off))].sort();
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) set.add(cs[i] + '+' + cs[j]);
    }
    return [...set].sort();
  }

  function compare(additive, full, stats) {
    const df = full.interactions.length;
    let Q = additive.Q_additive - full.Q_additive;
    if (Math.abs(Q) < 1e-10 * Math.max(1, additive.Q_additive)) Q = 0;
    return { Q, df, p: df > 0 ? (Q <= 0 ? 1 : stats.chisqUpper(Q, df)) : null, Q_additive: additive.Q_additive, df_additive: additive.df_Q_additive, Q_interaction: full.Q_additive, df_interaction: full.df_Q_additive };
  }

  const rStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  function rCode(rows, res) {
    const c = (f) => 'c(' + rows.map(f).join(', ') + ')';
    const extra = (res.level !== 0.95 ? `, level.ma = ${res.level}` : '') + (res.tauPreset !== null ? `, tau.preset = ${res.tauPreset}` : '');
    const lines = [
      '# Component network meta-analysis with interaction terms, as shown on the Ahmadmeta component-nma page',
      'library(netmeta)',
      'd <- data.frame(',
      '  studlab = ' + c((r) => rStr(r.study)) + ',',
      '  treat1 = ' + c((r) => rStr(r.t1)) + ',',
      '  treat2 = ' + c((r) => rStr(r.t2)) + ',',
      '  TE = ' + c((r) => String(r.te)) + ',',
      '  seTE = ' + c((r) => String(r.se)) + ')',
      `additive <- discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = ${res.inactive ? rStr(res.inactive) : 'NULL'}${extra})`,
      'C <- additive$C.matrix',
      ...res.interactions.map((ia) => `C <- createC(C, comb.ia = ${rStr(ia.split(' * ').join('+'))})`),
      `full <- discomb(TE, seTE, treat1, treat2, studlab, data = d, C.matrix = C${extra})`,
      'print(full)',
      '# test of the interaction terms: difference of the two Q statistics',
      `Q <- additive$Q.additive - full$Q.additive; c(Q = Q, df = ${res.interactions.length}, p = pchisq(Q, ${res.interactions.length}, lower.tail = FALSE))`,
    ];
    return lines.join('\n') + '\n';
  }

  function csv(res, cmp) {
    const f = (x) => (x === null || x === undefined || !Number.isFinite(x) ? 'NA' : String(x));
    const q = (s) => { s = String(s); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = ['model,type,name,estimate,se,lower,upper,z,p'];
    for (const model of ['common', 'random']) {
      for (const r of res[model].components) lines.push([model, res.interactions.includes(r.name) ? 'interaction' : 'component', q(r.name), f(r.est), f(r.se), f(r.lower), f(r.upper), f(r.z), f(r.p)].join(','));
      for (const r of res[model].combinations) lines.push([model, 'combination', q(r.name), f(r.est), f(r.se), f(r.lower), f(r.upper), f(r.z), f(r.p)].join(','));
    }
    for (const [key, v] of [['Q_interaction_model', res.Q_additive], ['df_Q_interaction_model', res.df_Q_additive], ['pval_Q_interaction_model', res.pval_Q_additive],
      ['tau2', res.tau2], ['tau', res.tau], ['I2', res.I2], ['Q_additive_model', cmp.Q_additive], ['df_Q_additive_model', cmp.df_additive],
      ['Q_test_of_interactions', cmp.Q], ['df_test_of_interactions', cmp.df], ['pval_test_of_interactions', cmp.p]]) lines.push(['', 'statistic', key, f(v), '', '', '', '', ''].join(','));
    return lines.join('\n') + '\n';
  }

  const api = { parseList, candidates, compare, rCode, csv };

  // ---- panel (browser only) ----
  function mount(doc) {
    const anchor = doc.getElementById('cma-panel');
    const M = g.AlmCnmaMultiarm;
    if (!anchor || !M || doc.getElementById('cia-panel')) return;
    const $ = (id) => doc.getElementById(id);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const sec = doc.createElement('section');
    sec.id = 'cia-panel'; sec.className = 'panel'; sec.setAttribute('data-alm-noautosave', ''); sec.setAttribute('aria-labelledby', 'cia-title');
    sec.style.cssText = 'grid-column:1/-1;min-width:0;max-width:100%';
    sec.innerHTML = [
      '<h2 id="cia-title">Interaction between components</h2>',
      '<p id="cia-note" class="hint">Optional. The additive model takes the effect of a combination to be the sum of its components. An interaction term adds one parameter for the treatments that contain all the named components together: how far their joint effect departs from that sum (below zero or above zero on the scale of your effects). This is <code>netmeta::createC(C, comb.ia = )</code> followed by <code>discomb</code> / <code>netcomb</code> with that <code>C.matrix</code>. The contrasts and the inactive component are those of the multi-arm panel above; model, confidence level and preset &tau; are those of the page.</p>',
      '<label for="cia-src">Interactions &mdash; one per line, components separated by <code>+</code></label>',
      '<textarea id="cia-src" rows="3" style="min-height:3.6rem;max-width:100%" aria-describedby="cia-note cia-cands" autocomplete="off" spellcheck="false">drug+exercise</textarea>',
      '<p id="cia-cands" class="hint"></p>',
      '<button type="button" id="cia-run" class="primary">Fit with interactions</button> ',
      '<button type="button" id="cia-csv" disabled>Download interaction CSV</button> ',
      '<button type="button" id="cia-r" disabled>Download R code</button>',
      '<p id="cia-status" role="status" aria-live="polite">Not calculated.</p>',
      '<div id="cia-out" hidden>',
      '<div class="cia-wrap"><table aria-label="Component and interaction effects"><thead><tr><th scope="col">Term</th><th scope="col">Effect</th><th scope="col">SE</th><th scope="col" id="cia-comp-ci">95% CI</th><th scope="col">p</th></tr></thead><tbody id="cia-comp-body"></tbody></table></div>',
      '<div class="cia-wrap"><table aria-label="Treatment effects versus the inactive component, with interactions"><thead><tr><th scope="col">Treatment</th><th scope="col">Effect</th><th scope="col">SE</th><th scope="col" id="cia-comb-ci">95% CI</th><th scope="col">p</th><th scope="col">Additive model</th></tr></thead><tbody id="cia-comb-body"></tbody></table></div>',
      '<p id="cia-test" style="font-size:0.85rem"></p>',
      '<p id="cia-summary" style="font-size:0.85rem"></p>',
      '</div>',
      '<style>#cia-panel .cia-wrap{overflow-x:auto;max-width:100%;contain:inline-size}#cia-panel button{margin:0.2rem 0}</style>',
    ].join('');
    anchor.insertAdjacentElement('afterend', sec);
    let last = null;
    const fmt = (x, d) => (x === null || !Number.isFinite(x) ? '—' : (Math.abs(x) < 1e-12 ? 0 : x).toFixed(d));
    const fmtP = (p) => (p === null || !Number.isFinite(p) ? '—' : p < 0.0001 ? '< 0.0001' : p.toFixed(4));
    function clear(msg) {
      last = null; $('cia-out').hidden = true; $('cia-csv').disabled = true; $('cia-r').disabled = true;
      $('cia-status').textContent = msg || 'Not calculated for the current input.';
    }
    function options() {
      const val = (id) => {
        const el = $(id); if (!el) return '';
        if (el.validity && el.validity.badInput) fail('The ' + (el.getAttribute('aria-label') || el.id) + ' field is not a valid number.');
        return String(el.value).trim();
      };
      const model = val('model') === 'common' ? 'common' : 'random';
      const level = val('level') === '' ? 0.95 : Number(val('level'));
      if (!(Number.isFinite(level) && level > 0 && level < 1)) fail('Confidence level must be a number strictly between 0 and 1.');
      const tt = val('tau-preset');
      const tauPreset = tt === '' ? null : Number(tt);
      if (tauPreset !== null && !(Number.isFinite(tauPreset) && tauPreset >= 0)) fail('Preset τ must be blank or a non-negative number.');
      return { model, level, tauPreset, inactive: val('cma-inactive') };
    }
    function showCandidates() {
      try {
        const rows = M.parse($('cma-src').value, []);
        const c = candidates([...new Set(rows.flatMap((r) => [r.t1, r.t2]))], $('cma-inactive').value);
        $('cia-cands').textContent = c.length ? 'Components that occur together in the data: ' + c.join(', ') + '.' : 'No treatment in the data combines two active components, so no interaction can be estimated.';
      } catch (_) { $('cia-cands').textContent = ''; }
    }
    function run() {
      try {
        const o = options();
        const ia = parseList($('cia-src').value);
        if (!ia.length) fail('Give at least one interaction, for example drug+exercise.');
        const text = $('cma-src').value;
        const additive = M.fit(text, Object.assign({}, o, { stats: g }));
        const res = M.fit(text, Object.assign({}, o, { stats: g, interactions: ia }));
        const cmp = compare(additive, res, g);
        const more = M.moreDigits(M.parse(text, [])), fmtVar = (x) => M.fmtVariance(x, more, fmt);
        const lv = String(Number((100 * res.level).toPrecision(12))) + '%';
        const isIa = (n) => res.interactions.includes(n);
        const row = (r) => `<tr><td><code>${esc(r.name)}</code>${isIa(r.name) ? ' (interaction)' : ''}</td><td>${fmt(r.est, 3 + more)}</td><td>${fmt(r.se, 3 + more)}</td><td>[${fmt(r.lower, 3 + more)}, ${fmt(r.upper, 3 + more)}]</td><td>${fmtP(r.p)}</td></tr>`;
        $('cia-comp-body').innerHTML = res[o.model].components.map(row).join('');
        const add = new Map(additive[o.model].combinations.map((r) => [r.name, r]));
        $('cia-comb-body').innerHTML = res[o.model].combinations.map((r) => `<tr><td><code>${esc(r.name)}</code></td><td>${fmt(r.est, 3 + more)}</td><td>${fmt(r.se, 3 + more)}</td><td>[${fmt(r.lower, 3 + more)}, ${fmt(r.upper, 3 + more)}]</td><td>${fmtP(r.p)}</td><td>${add.has(r.name) ? fmt(add.get(r.name).est, 3 + more) : '—'}</td></tr>`).join('');
        for (const id of ['cia-comp-ci', 'cia-comb-ci']) $(id).textContent = lv + ' CI';
        $('cia-test').textContent = `Test of the interaction${cmp.df > 1 ? 's' : ''} (common-effect weights): Q of the additive model ${fmt(cmp.Q_additive, 3)} (df ${cmp.df_additive}) minus Q with interaction${cmp.df > 1 ? 's' : ''} ${fmt(cmp.Q_interaction, 3)} (df ${cmp.df_interaction}) = ${fmt(cmp.Q, 3)}, df = ${cmp.df}, p = ${fmtP(cmp.p)}. A small p-value means the combination does not behave as the sum of its components.`;
        const het = res.df_Q_additive > 0
          ? `Q = ${fmt(res.Q_additive, 3)}, df = ${res.df_Q_additive}, p = ${fmtP(res.pval_Q_additive)}; τ² = ${fmtVar(res.tau2)}${res.tauPreset !== null ? ' (preset)' : ''}; I² = ${fmt(100 * res.I2, 1)}%.`
          : `Q = ${fmt(res.Q_additive, 3)}, df = 0: heterogeneity is not estimable${res.tauPreset !== null ? `; τ = ${fmt(res.tau, 4 + more)} (preset)` : ''}.`;
        $('cia-summary').textContent = `${o.model === 'common' ? 'Common-effect' : 'Random-effects'} model with ${res.interactions.length} interaction term${res.interactions.length > 1 ? 's' : ''}. ${het} Each interaction is estimated only from the treatments that contain its components together; with few such studies its interval is wide.`;
        $('cia-out').hidden = false; $('cia-csv').disabled = false; $('cia-r').disabled = false;
        $('cia-status').textContent = `Fitted ${res.network.k} studies with ${res.interactions.map((x) => x).join(', ')}.` + res.warnings.map((w) => ' Warning: ' + w).join('');
        last = { res, additive, cmp, rows: M.parse(text, []), model: o.model };
      } catch (e) {
        clear('Not calculated: ' + e.message);
      }
    }
    function download(name, text, type) {
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = doc.createElement('a'); a.href = url; a.download = name;
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    $('cia-run').addEventListener('click', run);
    $('cia-csv').addEventListener('click', () => { if (last) download('cnma-interactions.csv', csv(last.res, last.cmp), 'text/csv'); });
    $('cia-r').addEventListener('click', () => { if (last) download('cnma-interactions.R', rCode(last.rows, last.res), 'text/plain'); });
    for (const id of ['cia-src', 'cma-src', 'cma-inactive', 'model', 'level', 'tau-preset']) {
      const el = $(id);
      if (el) { el.addEventListener('input', () => { clear(); showCandidates(); }); el.addEventListener('change', () => { clear(); showCandidates(); }); }
    }
    api.last = () => last;
    showCandidates();
  }
  api.mount = mount;

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    g.AlmCnmaInteractions = api;
    if (g.document) {
      if (g.document.readyState !== 'loading') mount(g.document);
      else g.document.addEventListener('DOMContentLoaded', () => mount(g.document));
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
