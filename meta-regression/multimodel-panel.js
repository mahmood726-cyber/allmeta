/* meta-regression/multimodel-panel.js -- the "Multimodel inference" panel (engine: multimodel.js, window.AlmMultimodel).
 * Self-mounting: builds its own section after the other extras, with its own data box, so the analyses
 * above it and their saved state are not touched.
 */
(function (root) {
  'use strict';
  const M = root.AlmMultimodel, doc = root.document;
  if (!M || !doc || doc.getElementById('alm-mmi')) return;
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const sig = (v, d) => (v === null || v === undefined ? '' : !Number.isFinite(v) ? 'NA' : String(Number(v.toPrecision(d || 4))));
  const fix = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : 'NA');
  // The level as typed, as a percentage: 0.9999 is 99.99%, not 100% (rounding to one decimal said 100%).
  const pcLabel = (level) => String(Number((level * 100).toPrecision(15)));
  const pfmt = (p) => (!Number.isFinite(p) ? 'NA' : p < 0.0001 ? '<0.0001' : p.toFixed(4));
  // metadat::dat.bangertdrowns2004 (Bangert-Drowns et al. 2004, school-based writing-to-learn), the 41 studies with all
  // seven moderators recorded: the example of the metafor write-up on model selection.
  const EXAMPLE = ['study,yi,vi,length,wic,feedback,info,pers,imag,meta',
    'Ashworth 1992,0.65,0.07,15,1,1,1,1,0,1',
    'Baisch 1990,-0.21,0.042,2,1,0,1,1,0,1',
    'Baker 1994,-0.04,0.019,9,1,1,1,0,0,0',
    'Bauman 1992,0.23,0.022,14,1,1,1,1,0,1',
    'Becker 1996,0.03,0.009,1,1,0,0,1,0,0',
    'Bell & Bell 1985,0.26,0.106,4,1,1,1,1,0,1',
    'Brodney 1994,0.06,0.007,15,1,1,1,1,0,1',
    'Burton 1986,0.06,0.04,4,0,1,1,0,0,0',
    'Davis BH 1990,0.12,0.052,9,1,0,1,1,0,0',
    'Davis JJ 1996,0.77,0.107,15,0,1,1,0,0,0',
    'Day 1994,0,0.021,15,0,1,1,1,0,1',
    'Dipillo 1994,0.52,0.037,8,1,1,1,1,0,1',
    'Ganguli 1989,0.54,0.083,4,1,0,1,0,0,0',
    'Giovinazzo 1996,0.2,0.086,14,0,1,1,0,0,0',
    'Goss 1998,0.2,0.091,15,1,1,1,0,0,0',
    'Greene et al. 1991,-0.16,0.167,4,1,1,1,1,0,0',
    'Horton et al. 1985,0.51,0.065,3,0,1,1,0,0,0',
    'Hyser 1992,0.58,0.073,24,1,0,1,1,1,0',
    'Johnson LA 1991,0.54,0.061,19,0,1,1,0,0,0',
    'Johnson VM 1998,0.09,0.1,4,1,0,1,0,0,0',
    'Kasparek 1993,0.37,0.06,12,1,1,1,1,0,1',
    'Konopack et al. 1990,-0.01,0.083,1,1,0,1,0,0,0',
    'Langer & Applebee 1987 A,-0.13,0.037,1,1,0,1,0,0,0',
    'Langer & Applebee 1987 B,0.18,0.069,1,1,0,1,0,0,0',
    'Licata 1993,0.27,0.018,1,1,1,1,0,0,0',
    'Lodholz 1980,-0.02,0.009,14,1,1,1,0,0,0',
    'Madden 1993,0.33,0.053,20,1,0,1,1,0,1',
    'Millican 1994,0.59,0.017,10,1,1,1,1,1,1',
    'Moynihan 1994,0.84,0.112,7,1,1,1,1,0,1',
    'Mulvaney 1991,-0.32,0.06,11,1,1,1,0,0,0',
    'Reaves 1991,-0.12,0.023,1,1,0,1,0,0,0',
    'Rivard 1996,-0.44,0.205,6,1,0,1,0,0,0',
    'Rodgers 1996,-0.07,0.033,15,0,1,1,0,0,0',
    'Ross & Faucette 1994,0.7,0.265,15,0,1,1,0,0,0',
    'Sharp 1987,0.49,0.039,2,1,0,0,1,0,1',
    'Shepard 1992,0.2,0.021,4,0,1,1,0,0,0',
    'Stewart 1992,0.58,0.067,24,1,1,1,1,0,1',
    'Ullrich 1926,0.15,0.014,11,0,1,1,0,0,0',
    'Weiss & Walters 1980,0.63,0.168,15,1,0,1,0,0,0',
    'Wells 1986,0.04,0.016,8,1,0,1,1,0,1',
    'Youngberg 1989,0.25,0.072,15,1,1,1,0,0,0'].join('\n');

  // Keep the panel's inputs out of the page's autosave (its keys must stay exactly those of the original page).
  // The page installs the autosave on DOMContentLoaded with a selector list; this script runs before that, so the
  // list is extended here instead of editing the line in index.html that other open changes also edit.
  const AS = root.AlmAutosave;
  if (AS && typeof AS.install === 'function' && !AS.__mmiWrapped) {
    const orig = AS.install;
    AS.install = function (opts) {
      if (opts && opts.appKey === 'meta-regression' && Array.isArray(opts.selectors)) opts = Object.assign({}, opts, { selectors: opts.selectors.map((q) => q + ':not(#alm-mmi *)') });
      return orig.call(this, opts);
    };
    AS.__mmiWrapped = true;
  }
  const sec = doc.createElement('section'); sec.id = 'alm-mmi'; sec.setAttribute('aria-labelledby', 'mmi-title');
  sec.innerHTML = '<h2 id="mmi-title">Multimodel inference: all subsets of the moderators</h2>' +
    '<p>Fits a meta-regression for every subset of up to ' + M.MAX_MODS + ' numeric moderators, ranks the models by an information criterion and reports Akaike weights, the sum of weights of each moderator and model-averaged coefficients. This is what R gives with <code>MuMIn::dredge()</code>, <code>sw()</code> and <code>model.avg()</code> on a metafor <code>rma()</code> fit, and what glmulti reports for the same models.</p>' +
    '<p class="mmi-hint">Use it to explore which moderators matter when several are plausible; it does not replace a prespecified model. Categorical moderators must be entered as 0/1 columns, and each column is then switched on and off on its own.</p>' +
    '<label for="mmi-data">CSV with a header line: <code>yi</code>, <code>vi</code> (or <code>sei</code>), optional <code>study</code>, then one column per moderator</label>' +
    '<p id="mmi-data-hint" class="mmi-hint">One study per line. With semicolons or tabs between the values, decimal commas are read. Lines starting with <code>#</code> are ignored.</p>' +
    '<textarea id="mmi-data" rows="9" spellcheck="false" aria-describedby="mmi-data-hint"></textarea>' +
    '<div class="mmi-row">' +
    '<label for="mmi-method">Estimator</label><select id="mmi-method"><option value="ML">Maximum likelihood (recommended)</option><option value="REML">REML (see warning)</option></select>' +
    '<label for="mmi-crit">Criterion</label><select id="mmi-crit"><option value="AICc">AICc</option><option value="AIC">AIC</option><option value="BIC">BIC</option></select>' +
    '<label for="mmi-var">Standard error</label><select id="mmi-var"><option value="revised">Revised formula (MuMIn default)</option><option value="buckland">Buckland formula (glmulti default)</option></select>' +
    '<label for="mmi-level">Confidence level</label><input id="mmi-level" type="text" inputmode="decimal" value="0.95" size="5">' +
    '</div>' +
    '<button id="mmi-run" type="button">Fit all models</button><button id="mmi-example" type="button">Load example and fit</button>' +
    '<button id="mmi-csv" type="button" disabled>Download CSV</button><button id="mmi-rbtn" type="button" disabled>Show R code</button>' +
    '<p id="mmi-status" role="status" aria-live="polite"></p><div id="mmi-out"></div><pre id="mmi-rcode" hidden tabindex="0" role="region" aria-label="R code"></pre>';
  const anchor = doc.getElementById('alm-estpanel') || doc.getElementById('alm-plus');
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor.nextSibling); else doc.body.appendChild(sec);
  const $ = (id) => doc.getElementById(id);
  $('mmi-data').value = EXAMPLE;
  let last = null, showAll = false;

  function table(caption, head, rows, cls) {
    return '<div class="mmi-scroll" role="region" tabindex="0" aria-label="' + esc(caption) + ' (scrollable table)"><table class="' + (cls || '') + '"><caption>' + caption + '</caption><thead><tr>' + head.map((h) => '<th scope="col">' + h + '</th>').join('') +
      '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c, i) => (i === 0 ? '<th scope="row">' + c + '</th>' : '<td>' + c + '</td>')).join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  function render() {
    const r = last.res, o = r.options, n = showAll ? Math.min(r.nModels, 256) : Math.min(r.nModels, 10);
    let h = '';
    if (o.method === 'REML') h += '<p class="mmi-warn">REML: restricted likelihoods of models with different moderators are not comparable, so these weights have no sound basis; they are shown because R allows it. Use maximum likelihood for model comparison. AICc here uses studies minus coefficients as the sample size, as metafor does; MuMIn uses the number of studies, so its AICc ranking differs under REML.</p>';
    const best = r.models[0];
    h += '<p id="mmi-summary">' + r.nModels + ' models fitted to ' + r.k + ' studies. Best model by ' + o.crit + ': <strong>' + esc(best.terms.length ? best.terms.join(' + ') : 'intercept only') + '</strong> (weight ' + fix(best.weight, 3) +
      '). The ' + r.confidenceSet95 + ' best models hold 95% of the weight.</p>';
    h += table('Models ranked by ' + o.crit + (r.nModels > n ? ' (best ' + n + ' of ' + r.nModels + ')' : ''), ['Rank', 'Moderators', 'df', 'logLik', 'τ²', o.crit, 'Δ', 'Weight', 'Cumulative'],
      r.models.slice(0, n).map((m) => [m.rank, esc(m.terms.length ? m.terms.join(' + ') : '(intercept only)'), m.df, fix(m.ll, 3), sig(m.tau2, 4), fix(m.ic, 2), fix(m.delta, 2), fix(m.weight, 4), fix(m.cumWeight, 4)]), 'mmi-models');
    if (r.nModels > 10) h += '<button id="mmi-more" type="button">' + (showAll ? 'Show the best 10 only' : 'Show ' + Math.min(r.nModels, 256) + ' models') + '</button>' + (r.nModels > 256 ? '<span class="mmi-hint"> The CSV has all ' + r.nModels + '.</span>' : '');
    const imp = r.importance.slice().sort((a, b) => b.importance - a.importance);
    h += table('Sum of weights of each moderator (relative importance)', ['Moderator', 'Sum of weights', 'Bar', 'Models containing it'],
      imp.map((q) => [esc(q.name), fix(q.importance, 4), '<span class="mmi-bar" aria-hidden="true"><span style="width:' + (100 * q.importance).toFixed(1) + '%"></span></span>', q.nModels]), 'mmi-imp');
    h += '<p class="mmi-hint">A moderator that is in half of the models has a sum of weights near 0.5 when it carries no information; values above about 0.8 are usually read as support.</p>';
    const pc = pcLabel(o.level), head = ['Coefficient', 'Estimate', 'SE', 'z', 'p', pc + '% CI lower', pc + '% CI upper'];
    const rows = (t) => t.map((q) => [esc(q.name), sig(q.est, 5), sig(q.se, 5), fix(q.z, 3), pfmt(q.p), sig(q.lower, 5), sig(q.upper, 5)]);
    h += table('Model-averaged coefficients, full average (a moderator counts as 0 in models without it)', head, rows(r.full), 'mmi-full');
    h += table('Model-averaged coefficients, conditional average (only models that contain the moderator)', head, rows(r.subset), 'mmi-cond');
    h += '<p class="mmi-hint">Standard errors are unconditional (they include the spread of the estimates between models), ' + (o.variance === 'revised' ? 'by the revised formula of Burnham and Anderson (2004)' : 'by the formula of Buckland et al. (1997)') +
      '; intervals use the normal distribution. The full average shrinks weakly supported moderators towards 0 and is the one to prefer for prediction.</p>';
    $('mmi-out').innerHTML = h;
    const more = $('mmi-more'); if (more) more.addEventListener('click', () => { showAll = !showAll; render(); const b = $('mmi-more'); if (b) b.focus(); });
  }
  function run() {
    const st = $('mmi-status'); st.className = ''; $('mmi-rcode').hidden = true; $('mmi-rbtn').textContent = 'Show R code';
    try {
      const data = M.parse($('mmi-data').value), lv = $('mmi-level').value.trim().replace(',', '.');
      if (!/^0?\.\d+$/.test(lv)) { const e = new Error('The confidence level must be a number between 0 and 1, for example 0.95.'); e.refusal = true; throw e; }
      const opts = { method: $('mmi-method').value, crit: $('mmi-crit').value, variance: $('mmi-var').value, level: Number(lv) };
      const res = M.allSubsets(data, opts);
      last = { data, opts, res }; showAll = false; render();
      $('mmi-csv').disabled = false; $('mmi-rbtn').disabled = false;
      st.textContent = 'Fitted ' + res.nModels + ' models (' + opts.method + ', ' + opts.crit + ').';
    } catch (e) {
      last = null; $('mmi-out').innerHTML = ''; $('mmi-csv').disabled = true; $('mmi-rbtn').disabled = true;
      st.className = 'mmi-refused'; st.textContent = (e && e.refusal ? '' : 'Could not fit: ') + (e && e.message ? e.message : String(e));
    }
  }
  function stale() { if (!last) return; last = null; $('mmi-out').innerHTML = ''; $('mmi-csv').disabled = true; $('mmi-rbtn').disabled = true; $('mmi-rcode').hidden = true;
    $('mmi-status').className = ''; $('mmi-status').textContent = 'Input changed. Press "Fit all models" to update the results.'; }
  $('mmi-run').addEventListener('click', run);
  $('mmi-example').addEventListener('click', () => { $('mmi-data').value = EXAMPLE; $('mmi-method').value = 'ML'; $('mmi-crit').value = 'AICc'; $('mmi-var').value = 'revised'; $('mmi-level').value = '0.95'; run(); });
  ['mmi-data', 'mmi-level'].forEach((id) => $(id).addEventListener('input', stale));
  ['mmi-method', 'mmi-crit', 'mmi-var'].forEach((id) => $(id).addEventListener('change', stale));
  $('mmi-data').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); run(); } });
  $('mmi-rbtn').addEventListener('click', () => { if (!last) return; const pre = $('mmi-rcode');
    if (pre.hidden) { pre.textContent = M.rCode(last.data, last.opts); pre.hidden = false; $('mmi-rbtn').textContent = 'Hide R code'; } else { pre.hidden = true; $('mmi-rbtn').textContent = 'Show R code'; } });
  $('mmi-csv').addEventListener('click', () => { if (!last) return;
    const blob = new Blob([M.toCSV(last.res)], { type: 'text/csv;charset=utf-8' }), a = doc.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = 'meta-regression-multimodel.csv'; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
  root.AlmMultimodelPanel = { run, example: EXAMPLE, state: () => last };
})(typeof window !== 'undefined' ? window : null);
