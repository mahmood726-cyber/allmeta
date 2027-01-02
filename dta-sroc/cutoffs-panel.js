/* dta-sroc/cutoffs-panel.js -- the "Several cutoffs per study" panel (engine: cutoffs.js, window.AlmCutoffs).
 * It has its own data box (one row per study and cutoff), so the analyses above it are not touched.
 */
(function (root) {
  'use strict';
  const C = root.AlmCutoffs;
  if (!C) return;
  const MODEL_TEXT = { CI: 'CI: common random intercept', DI: 'DI: different random intercepts', CS: 'CS: common random slope', DS: 'DS: different random slopes',
    CICS: 'CICS: common random intercept and common slope (diagmeta default)', DICS: 'DICS: different random intercepts, common slope',
    CIDS: 'CIDS: common random intercept, different slopes', DIDS: 'DIDS: different random intercepts and different slopes' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const sig = (v, d) => (v === null || v === undefined || Number.isNaN(v) ? 'NA' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : String(Number(v.toPrecision(d || 4))));
  const pct = (v) => (Number.isFinite(v) ? (100 * v).toFixed(1) + '%' : 'NA');
  const r17 = (v) => (Number.isFinite(v) ? String(v) : 'NA');
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // ---- R code and CSV (also used by the tests) ------------------------------------------------------------------
  function rCode(rows, o, q) {
    const vec = (f) => 'c(' + rows.map(f).join(', ') + ')', qs = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    const L = ['library(diagmeta)   # Steinhauser, Schumacher & Ruecker (2016); needs meta and lme4',
      'dat <- data.frame(', '  study = ' + vec((r) => qs(r.study)) + ',', '  cutoff = ' + vec((r) => r17(r.cutoff)) + ',',
      '  TP = ' + vec((r) => r.TP) + ', FP = ' + vec((r) => r.FP) + ',', '  FN = ' + vec((r) => r.FN) + ', TN = ' + vec((r) => r.TN) + ')',
      'fit <- diagmeta(TP, FP, TN, FN, cutoff, studlab = study, data = dat,', '                distr = ' + qs(o.distr) + ', model = ' + qs(o.model) + ', equalvar = ' + (o.equalvar ? 'TRUE' : 'FALSE') + ', lambda = ' + r17(o.lambda) + ',',
      '                log.cutoff = ' + (o.logCutoff ? 'TRUE' : 'FALSE') + ', method.weights = ' + qs(o.weights) + ', level = ' + r17(o.level) + ', incr = ' + r17(o.incr) + ')',
      'summary(fit)                                  # coefficients, optimal cutoff, sensitivity and specificity there, AUC',
      'fit$regr; fit$dist; lme4::VarCorr(fit$result.lmer)', 'diagstats(fit' + (o.level !== 0.95 ? ', level = ' + r17(o.level) : '') + ')   # at the optimal cutoff'];
    const pv = (q && Number.isFinite(q.prevalence) ? ', prevalence = ' + r17(q.prevalence) : '') + (o.level !== 0.95 ? ', level = ' + r17(o.level) : '');   // diagstats() does not take the level of the fit
    if (q && q.cutoffs && q.cutoffs.length) L.push('diagstats(fit, c(' + q.cutoffs.map(r17).join(', ') + ')' + pv + ')');
    if (q && (q.sens != null || q.spec != null)) L.push('diagstats(fit' + (q.sens != null ? ', sens = ' + r17(q.sens) : '') + (q.spec != null ? ', spec = ' + r17(q.spec) : '') + pv + ')');
    L.push('plot(fit, which = c("cdf", "sroc", "youden"), ci = TRUE)',
      '# lmer stops at its default tolerances and from one start, so R can differ from the page in the later digits',
      '# (more with many random effects and few studies). The page minimises the same REML criterion to convergence',
      '# from several starts; compare lme4::REMLcrit(fit$result.lmer) with the value shown on the page.');
    if (o.distr === 'logistic') L.push('# diagmeta gives no confidence interval for the optimal cutoff with the logistic distribution; the page does.');
    return L.join('\n');
  }
  function toCSV(c) {
    const F = c.res.fit, r = c.res.regr, L = [], q = (s) => '"' + String(s).replace(/"/g, '""') + '"', v = (x) => (Number.isFinite(x) ? String(x) : x === Infinity ? 'Inf' : x === -Infinity ? '-Inf' : 'NA');
    L.push('section,quantity,value,lower,upper');
    const row = (sec, nm, a, lo, up) => L.push([sec, q(nm), v(a), lo === undefined ? '' : v(lo), up === undefined ? '' : v(up)].join(','));
    for (const nm of ['distr', 'model', 'weights']) L.push(['settings', nm, q(F[nm]), '', ''].join(','));
    L.push(['settings', 'equalvar', F.equalvar ? 'TRUE' : 'FALSE', '', ''].join(',')); L.push(['settings', 'log.cutoff', F.logCutoff ? 'TRUE' : 'FALSE', '', ''].join(','));
    row('settings', 'lambda', F.lambda); row('settings', 'level', F.level); row('settings', 'incr', F.incr); row('settings', 'studies', F.k); row('settings', 'rows', F.rows.length);
    for (const nm of ['alpha0', 'alpha1', 'beta0', 'beta1', 'varAlpha0', 'varAlpha1', 'varBeta0', 'varBeta1', 'covAlpha0Beta0', 'covAlpha1Beta1', 'covAlpha0Alpha1', 'covAlpha0Beta1', 'covAlpha1Beta0', 'covBeta0Beta1']) row('regression', nm, r[nm]);
    row('model', 'REML criterion', F.remlCrit); row('model', 'AIC', F.AIC); row('model', 'BIC', F.BIC); row('model', 'residual SD', F.sigma);
    F.reNames.forEach((nm, i) => { row('study effects', 'SD ' + nm, F.reSD[i]); for (let j = 0; j < i; j++) row('study effects', 'correlation ' + F.reNames[j] + ' ~ ' + nm, F.reCorr[i][j]); });
    if (c.res.dist) for (const nm of ['mean0', 'sd0', 'mean1', 'sd1']) row('distributions', nm, c.res.dist[nm]);
    if (c.res.optcut) {
      row('optimal cutoff', 'cutoff', c.res.optcut.value, c.res.optcut.lower, c.res.optcut.upper); row('optimal cutoff', 'weighted Youden index', c.res.optcut.youden);
      if (c.res.atOptcut) { row('optimal cutoff', 'sensitivity', c.res.atOptcut.Sens, c.res.atOptcut.lowerSens, c.res.atOptcut.upperSens); row('optimal cutoff', 'specificity', c.res.atOptcut.Spec, c.res.atOptcut.lowerSpec, c.res.atOptcut.upperSpec); }
      row('optimal cutoff', 'cutoff by R iteration or formula', c.res.optcutR.optcut, c.res.optcutR.lower, c.res.optcutR.upper);
      row('AUC', 'AUC (R, trapezoidal, along specificity)', c.res.auc.AUCSens, c.res.auc.AUCSensLower, c.res.auc.AUCSensUpper); row('AUC', 'AUC (R, trapezoidal, along sensitivity)', c.res.auc.AUCSpec, c.res.auc.AUCSpecLower, c.res.auc.AUCSpecUpper);
      row('AUC', 'AUC (exact area)', c.res.aucExact, c.res.aucExactCI ? c.res.aucExactCI.lower : NaN, c.res.aucExactCI ? c.res.aucExactCI.upper : NaN);
    }
    (c.stats || []).forEach((s) => { const t = 'cutoff ' + v(s.cutoff); row(t, 'sensitivity', s.Sens, s.lowerSens, s.upperSens); row(t, 'specificity', s.Spec, s.lowerSpec, s.upperSpec); row(t, 'weighted Youden index', s.youden, s.lowerYouden, s.upperYouden);
      if (Number.isFinite(s.prevalence)) { row(t, 'prevalence', s.prevalence); row(t, 'PPV', s.PPV); row(t, 'NPV', s.NPV); row(t, 'probability of disease at the cutoff', s.PD); } });
    return L.join('\n') + '\n';
  }

  // What the intervals of the panel are (they are computed as diagmeta computes them): shown under the results.
  function intervalNotes(R) {
    const F = R.fit, out = []; if (!F || R.refused) return out;
    const P = R.intervalParts, f4 = (v) => (Number.isFinite(v) ? v.toFixed(4) : 'NA');
    let t = 'Intervals of sensitivity and specificity (tables and bands in the plots) are computed as R (diagmeta) computes them: from the standard error of the fitted average line plus a within-study term, ' +
      F.k + ' studies divided by the summed weights of all ' + F.rows.length + ' rows (' + f4(F.varNondiseased) + ' non-diseased, ' + f4(F.varDiseased) + ' diseased; with the number of rows in place of the number of studies it would be ' +
      f4(F.varNondiseasedByRows) + ' and ' + f4(F.varDiseasedByRows) + '). They describe the average curve: they contain no between-study variation and are not prediction intervals for a new study.';
    if (P && Number.isFinite(P.sens.varBetween) && Number.isFinite(P.spec.varBetween)) t += ' At the optimal cutoff, adding the between-study variance of the model in place of the within-study term gives, for a new study, sensitivity ' +
      pct(P.sens.newStudy[0]) + ' to ' + pct(P.sens.newStudy[1]) + ' and specificity ' + pct(P.spec.newStudy[0]) + ' to ' + pct(P.spec.newStudy[1]) + '.';
    out.push(t);
    if (R.auc && Number.isFinite(R.auc.AUCSensLower)) out.push('The two numbers beside "AUC (as R)" are the areas under the lower and upper band of the curve, which is what R prints. They are not a confidence interval for the AUC. ' +
      'The interval beside the exact area is one: delta method on the logit scale from the covariance of the four coefficients' + (R.aucExactCI && Number.isFinite(R.aucExactCI.se) ? ' (standard error ' + sig(R.aucExactCI.se, 3) + ')' : '') + '. Like the other intervals it is for the average curve.');
    if (F.incr > 0) out.push('As in R, the increment ' + sig(F.incr, 3) + ' was added to every count in all ' + F.rows.length + ' rows, including the ' + F.rowsWithoutZero + ' rows without a zero cell. With large studies this changes little; with small ones it pulls proportions towards 0.5.');
    return out;
  }

  C.rCode = rCode; C.toCSV = toCSV; C.intervalNotes = intervalNotes;
  if (typeof document === 'undefined') return;

  function init() {
    const mount = document.getElementById('alm-cutpanel');
    if (!mount || typeof mount.getAttribute !== 'function' || mount.dataset.ready) return;
    mount.dataset.ready = '1';
    const EX = C.EXAMPLES || {};
    mount.innerHTML =
      '<h2 id="dtacut-title">Several cutoffs per study (diagmeta)</h2>' +
      '<p>For studies of a continuous marker that report sensitivity and specificity at more than one cutoff. The model of Steinhauser, Schumacher and Rücker (2016) uses every reported cutoff: it estimates the distribution of the marker in the diseased and in the non-diseased, ' +
      'and from these the sensitivity and specificity at any cutoff, the summary ROC curve and the best cutoff. This panel has its own data and does not change the results above.</p>' +
      '<div class="dtacut-row"><label for="dtacut-data">Data, one row per study and cutoff: study, cutoff, TP, FP, FN, TN (a heading line may give another order)</label><br>' +
      '<textarea id="dtacut-data" rows="8" spellcheck="false" placeholder="study, cutoff, TP, FP, FN, TN"></textarea></div>' +
      '<div class="dtacut-row"><label for="dtacut-exsel">Example</label> <select id="dtacut-exsel">' + Object.keys(EX).map((k) => '<option value="' + esc(k) + '">' + esc(EX[k].label) + '</option>').join('') + '</select> ' +
      '<button type="button" id="dtacut-example">Load example</button></div>' +
      '<div class="dtacut-row"><label for="dtacut-distr">Distribution of the marker</label> <select id="dtacut-distr"><option value="logistic">logistic (diagmeta default)</option><option value="normal">normal</option></select> ' +
      '<label for="dtacut-log"><input type="checkbox" id="dtacut-log"> use the logarithm of the cutoff</label> ' +
      '<label for="dtacut-equalvar"><input type="checkbox" id="dtacut-equalvar"> equal spread in both groups</label></div>' +
      '<div class="dtacut-row"><label for="dtacut-model">Study effects</label> <select id="dtacut-model">' + C.MODELS.map((m) => '<option value="' + m + '"' + (m === 'CICS' ? ' selected' : '') + '>' + MODEL_TEXT[m] + '</option>').join('') + '</select> ' +
      '<label for="dtacut-weights">Weights</label> <select id="dtacut-weights"><option value="invvar">inverse variance (default)</option><option value="size">sample size</option><option value="equal">equal</option></select></div>' +
      '<div class="dtacut-row"><label for="dtacut-lambda">Weight of sensitivity in the Youden index (λ)</label> <input type="number" id="dtacut-lambda" min="0.01" max="0.99" step="0.05" value="0.5"> ' +
      '<label for="dtacut-level">Confidence level</label> <input type="number" id="dtacut-level" min="0.5" max="0.999" step="0.01" value="0.95"> ' +
      '<label for="dtacut-incr">Continuity increment</label> <input type="number" id="dtacut-incr" min="0" step="0.1" value="0.5"></div>' +
      '<div class="dtacut-row"><label for="dtacut-cuts">Also report at these cutoffs (comma separated)</label> <input type="text" id="dtacut-cuts" inputmode="decimal"> ' +
      '<label for="dtacut-sens">cutoff for sensitivity</label> <input type="number" id="dtacut-sens" min="0.01" max="0.99" step="0.01"> ' +
      '<label for="dtacut-spec">cutoff for specificity</label> <input type="number" id="dtacut-spec" min="0.01" max="0.99" step="0.01"> ' +
      '<label for="dtacut-prev">Prevalence (for predictive values)</label> <input type="number" id="dtacut-prev" min="0.001" max="0.999" step="0.01"></div>' +
      '<div><button type="button" id="dtacut-run">Fit the model</button> <button type="button" id="dtacut-csv" disabled>Download CSV</button> <button type="button" id="dtacut-rdl" disabled>Download R script</button></div>' +
      '<p id="dtacut-status" role="status" aria-live="polite">Not fitted for the current input.</p>' +
      '<div id="dtacut-out"></div>';
    const $ = (id) => document.getElementById(id);
    let current = null;
    function clear(msg) {
      current = null; $('dtacut-out').innerHTML = ''; $('dtacut-csv').disabled = true; $('dtacut-rdl').disabled = true;
      $('dtacut-status').textContent = msg || 'Not fitted for the current input.'; $('dtacut-status').classList.remove('dtacut-refused');
    }
    const numOrNull = (id, nm) => { const t = $(id).value.trim(); if (t === '') return null; const v = Number(t.replace(',', '.')); if (!Number.isFinite(v)) fail(nm + ' must be a number.'); return v; };
    function readOptions() {
      const need = (id, nm) => { const v = numOrNull(id, nm); if (v === null) fail(nm + ' is empty.'); return v; };
      return { distr: $('dtacut-distr').value, model: $('dtacut-model').value, equalvar: $('dtacut-equalvar').checked, logCutoff: $('dtacut-log').checked, weights: $('dtacut-weights').value,
        lambda: need('dtacut-lambda', 'The weight of sensitivity (λ)'), level: need('dtacut-level', 'The confidence level'), incr: need('dtacut-incr', 'The continuity increment') };
    }
    function readQuery() {
      const t = $('dtacut-cuts').value.trim(), semi = t.indexOf(';') >= 0;
      const cut = t === '' ? [] : t.split(semi ? ';' : /[,\s]+/).map((s) => s.trim()).filter(Boolean).map((s) => { const v = Number(semi ? s.replace(',', '.') : s); if (!Number.isFinite(v)) fail('"' + s + '" in the list of cutoffs is not a number.'); return v; });
      const q = { cutoffs: cut, sens: numOrNull('dtacut-sens', 'The sensitivity asked for'), spec: numOrNull('dtacut-spec', 'The specificity asked for'), prevalence: numOrNull('dtacut-prev', 'The prevalence') };
      if (q.prevalence === null) delete q.prevalence;
      return q;
    }
    const cell = (key, value, text) => '<td data-key="' + key + '" data-value="' + (Number.isFinite(value) ? value : String(value)) + '">' + text + '</td>';
    const ci = (lo, up, f) => '(' + f(lo) + ' to ' + f(up) + ')';

    // ---- plots ----------------------------------------------------------------------------------------------------
    const SVG = 'http://www.w3.org/2000/svg';
    function el(parent, name, attrs, text) { const n = document.createElementNS(SVG, name); for (const a in attrs) n.setAttribute(a, attrs[a]); if (text !== undefined) n.textContent = text; parent.appendChild(n); return n; }
    function frame(id, title, desc, xlab, ylab, xr, yr, xfmt) {
      const W = 520, H = 360, m = { l: 56, r: 14, t: 14, b: 46 }, svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img'); svg.setAttribute('id', id); svg.setAttribute('aria-labelledby', id + '-t ' + id + '-d');
      el(svg, 'title', { id: id + '-t' }, title); el(svg, 'desc', { id: id + '-d' }, desc);
      const X = (v) => m.l + (v - xr[0]) / (xr[1] - xr[0]) * (W - m.l - m.r), Y = (v) => H - m.b - (v - yr[0]) / (yr[1] - yr[0]) * (H - m.t - m.b);
      el(svg, 'rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'none', stroke: 'currentColor', 'stroke-width': 1 });
      for (let i = 0; i <= 5; i++) {
        const xv = xr[0] + (xr[1] - xr[0]) * i / 5, yv = yr[0] + (yr[1] - yr[0]) * i / 5;
        el(svg, 'line', { x1: X(xv), x2: X(xv), y1: H - m.b, y2: H - m.b + 5, stroke: 'currentColor' }); el(svg, 'text', { x: X(xv), y: H - m.b + 18, 'text-anchor': 'middle' }, xfmt(xv));
        el(svg, 'line', { x1: m.l - 5, x2: m.l, y1: Y(yv), y2: Y(yv), stroke: 'currentColor' }); el(svg, 'text', { x: m.l - 8, y: Y(yv) + 4, 'text-anchor': 'end' }, sig(yv, 2));
      }
      el(svg, 'text', { x: (m.l + W - m.r) / 2, y: H - 8, 'text-anchor': 'middle' }, xlab);
      el(svg, 'text', { x: 14, y: (m.t + H - m.b) / 2, 'text-anchor': 'middle', transform: 'rotate(-90 14 ' + ((m.t + H - m.b) / 2) + ')' }, ylab);
      return { svg, X, Y };
    }
    const path = (pts, X, Y) => pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(2) + ' ' + Y(p[1]).toFixed(2)).join(' ');
    function figure(parent, svg, caption) { const f = document.createElement('figure'); f.appendChild(svg); const c = document.createElement('figcaption'); c.textContent = caption; f.appendChild(c); parent.appendChild(f); }
    function plots(c, parent) {
      const F = c.res.fit, cs = F.rows.map((r) => r.c), lo0 = Math.min.apply(null, cs), hi0 = Math.max.apply(null, cs), pad = 0.08 * (hi0 - lo0), lo = lo0 - pad, hi = hi0 + pad;
      const back = F.logCutoff ? Math.exp : (v) => v, xfmt = (v) => sig(back(v), 3), N = 160, grid = [];
      for (let i = 0; i <= N; i++) grid.push(lo + (hi - lo) * i / N);
      const st = C.statsAt(F, grid, NaN, true), oc = c.res.optcut && Number.isFinite(c.res.optcut.internal) ? c.res.optcut.internal : null;
      // 1. proportion with a negative test
      let p = frame('dtacut-plot-cdf', 'Proportion with a negative test by cutoff', 'Circles: non-diseased (specificity). Filled dots: diseased (1 minus sensitivity). Lines: the fitted model with its confidence band; dashed for the non-diseased.',
        'Cutoff' + (F.logCutoff ? ' (log scale)' : ''), 'Proportion with a negative test', [lo, hi], [0, 1], xfmt);
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, st[i].lowerSpec]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, 'stroke-dasharray': '2 3', opacity: 0.7 });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, st[i].upperSpec]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, 'stroke-dasharray': '2 3', opacity: 0.7 });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, 1 - st[i].lowerSens]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, opacity: 0.5 });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, 1 - st[i].upperSens]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, opacity: 0.5 });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, st[i].Spec]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-dasharray': '6 4', id: 'dtacut-curve-spec' });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, 1 - st[i].Sens]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 2, id: 'dtacut-curve-sens' });
      for (const r of F.rows) { el(p.svg, 'circle', { cx: p.X(r.c), cy: p.Y(r.spec), r: 3, fill: 'none', stroke: 'currentColor', 'stroke-width': 1, class: 'dtacut-pt0' }); el(p.svg, 'circle', { cx: p.X(r.c), cy: p.Y(1 - r.sens), r: 3, fill: 'currentColor', class: 'dtacut-pt1' }); }
      if (oc !== null && oc > lo && oc < hi) el(p.svg, 'line', { x1: p.X(oc), x2: p.X(oc), y1: p.Y(0), y2: p.Y(1), stroke: 'currentColor', 'stroke-width': 1, 'stroke-dasharray': '1 3', id: 'dtacut-optline' });
      figure(parent, p.svg, 'Proportion with a negative test at each reported cutoff (open circles: non-diseased, filled: diseased) with the fitted curves and their ' + sig(100 * F.level, 4) + '% bands. The dotted vertical line is the optimal cutoff.');
      // 2. summary ROC curve
      const wide = []; { const D = C._dist(F.distr), r = F.regr, a = (D.q(0.001) - r.alpha1) / r.beta1, b = (D.q(0.999) - r.alpha0) / r.beta0; for (let i = 0; i <= 300; i++) wide.push(a + (b - a) * i / 300); }
      const sw = C.statsAt(F, wide, NaN, true);
      p = frame('dtacut-plot-sroc', 'Summary ROC curve', 'Sensitivity against 1 minus specificity along the fitted model, with the reported points of the studies joined by thin lines.', '1 − specificity', 'Sensitivity', [0, 1], [0, 1], (v) => sig(v, 2));
      el(p.svg, 'line', { x1: p.X(0), y1: p.Y(0), x2: p.X(1), y2: p.Y(1), stroke: 'currentColor', 'stroke-width': 0.5, opacity: 0.5 });
      F.labels.forEach((_, s) => { const pts = F.rows.filter((r) => r.s === s).sort((a, b) => a.c - b.c).map((r) => [1 - r.spec, r.sens]); if (pts.length > 1) el(p.svg, 'path', { d: path(pts, p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.5, opacity: 0.6 }); });
      for (const r of F.rows) el(p.svg, 'circle', { cx: p.X(1 - r.spec), cy: p.Y(r.sens), r: 2.5, fill: 'currentColor', opacity: 0.7 });
      el(p.svg, 'path', { d: path(sw.map((s) => [1 - s.Spec, s.Sens]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, id: 'dtacut-curve-sroc' });
      if (c.res.atOptcut) el(p.svg, 'path', { d: 'M' + (p.X(1 - c.res.atOptcut.Spec) - 6) + ' ' + p.Y(c.res.atOptcut.Sens) + 'h12M' + p.X(1 - c.res.atOptcut.Spec) + ' ' + (p.Y(c.res.atOptcut.Sens) - 6) + 'v12', stroke: 'currentColor', 'stroke-width': 2, id: 'dtacut-optmark' });
      figure(parent, p.svg, 'Summary ROC curve of the model (thick line), the reported points of each study (joined by thin lines) and the optimal cutoff (cross).');
      // 3. weighted Youden index
      const ys = st.map((s) => s.youden), ylo = Math.min(0, Math.min.apply(null, st.map((s) => s.lowerYouden))), yhi = Math.max.apply(null, st.map((s) => s.upperYouden));
      p = frame('dtacut-plot-youden', 'Weighted Youden index by cutoff', 'The weighted Youden index of the fitted model with its confidence band; its maximum is the optimal cutoff.', 'Cutoff' + (F.logCutoff ? ' (log scale)' : ''), 'Weighted Youden index', [lo, hi], [ylo, Math.min(1, yhi)], xfmt);
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, Math.min(1, st[i].upperYouden)]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, opacity: 0.6 });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, st[i].lowerYouden]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, opacity: 0.6 });
      el(p.svg, 'path', { d: path(grid.map((g, i) => [g, ys[i]]), p.X, p.Y), fill: 'none', stroke: 'currentColor', 'stroke-width': 2, id: 'dtacut-curve-youden' });
      if (oc !== null && oc > lo && oc < hi) el(p.svg, 'line', { x1: p.X(oc), x2: p.X(oc), y1: p.Y(ylo), y2: p.Y(Math.min(1, yhi)), stroke: 'currentColor', 'stroke-width': 1, 'stroke-dasharray': '1 3' });
      figure(parent, p.svg, 'Weighted Youden index 2(λ·sensitivity + (1 − λ)·specificity) − 1 by cutoff, with its ' + sig(100 * F.level, 4) + '% band (as R: ciYouden).');
    }

    function render(c) {
      const R = c.res, F = R.fit, r = R.regr, lv = sig(100 * F.level, 4) + '%';
      let h = '<div class="dtacut-scroll"><table><caption>Fitted model: ' + esc(F.distr) + ' distribution, model ' + F.model + ', ' + F.k + ' studies, ' + F.rows.length + ' rows</caption><thead><tr><th scope="col">Group</th><th scope="col">Intercept (SE)</th><th scope="col">Slope (SE)</th><th scope="col">Mean of the marker</th><th scope="col">SD of the marker</th></tr></thead><tbody>';
      const back = F.logCutoff ? ' (log scale)' : '';
      h += '<tr><th scope="row">Non-diseased</th>' + cell('alpha0', r.alpha0, sig(r.alpha0, 5) + ' (' + sig(Math.sqrt(r.varAlpha0), 3) + ')') + cell('beta0', r.beta0, sig(r.beta0, 5) + ' (' + sig(Math.sqrt(r.varBeta0), 3) + ')') +
        (R.dist ? cell('mean0', R.dist.mean0, sig(R.dist.mean0, 5) + back) + cell('sd0', R.dist.sd0, sig(R.dist.sd0, 4)) : '<td>NA</td><td>NA</td>') + '</tr>';
      h += '<tr><th scope="row">Diseased</th>' + cell('alpha1', r.alpha1, sig(r.alpha1, 5) + ' (' + sig(Math.sqrt(r.varAlpha1), 3) + ')') + cell('beta1', r.beta1, sig(r.beta1, 5) + ' (' + sig(Math.sqrt(r.varBeta1), 3) + ')') +
        (R.dist ? cell('mean1', R.dist.mean1, sig(R.dist.mean1, 5) + back) + cell('sd1', R.dist.sd1, sig(R.dist.sd1, 4)) : '<td>NA</td><td>NA</td>') + '</tr></tbody></table></div>';
      h += '<p>REML criterion ' + '<span data-key="remlcrit" data-value="' + F.remlCrit + '">' + sig(F.remlCrit, 8) + '</span>, AIC <span data-key="aic" data-value="' + F.AIC + '">' + sig(F.AIC, 7) + '</span>, BIC <span data-key="bic" data-value="' + F.BIC + '">' + sig(F.BIC, 7) +
        '</span>, residual SD <span data-key="sigma" data-value="' + F.sigma + '">' + sig(F.sigma, 4) + '</span>. Study effects: ' +
        F.reNames.map((nm, i) => 'SD of ' + esc(nm) + ' <span data-key="resd-' + i + '" data-value="' + F.reSD[i] + '">' + sig(F.reSD[i], 4) + '</span>').join(', ') +
        (F.reNames.length > 1 ? '; correlations ' + F.reNames.map((nm, i) => F.reNames.slice(0, i).map((n2, j) => sig(F.reCorr[i][j], 3)).join(', ')).filter(Boolean).join(', ') : '') + '.</p>';
      const notes = (F.dataNotes || []).slice();
      if (F.singular) notes.push('The estimated covariance of the study effects is on the boundary (a variance of 0 or a correlation of ±1), a "singular fit" in lme4. The model has more study effects than these data can separate; a simpler model may serve as well.');
      if (!F.startsAgree) notes.push('The REML criterion of this model has more than one local minimum for these data. The lowest one found from ' + F.startValues.length + ' starts is reported; R (lmer) uses one start and can end in another.');
      if (R.refused) { h += '<p class="dtacut-warn" id="dtacut-refused">' + esc(R.refused) + '</p>'; }
      else {
        const o = R.optcut, a = R.atOptcut;
        h += '<div class="dtacut-scroll"><table><caption>Optimal cutoff (maximum of the weighted Youden index, λ = ' + sig(F.lambda, 3) + ') and area under the curve</caption><thead><tr><th scope="col">Quantity</th><th scope="col">Estimate</th><th scope="col">' + lv + ' interval</th></tr></thead><tbody>';
        if (Number.isFinite(o.value)) {
          h += '<tr><th scope="row">Optimal cutoff</th>' + cell('optcut', o.value, sig(o.value, 5)) + '<td data-key="optcut-ci" data-lower="' + o.lower + '" data-upper="' + o.upper + '">' + ci(o.lower, o.upper, (v) => sig(v, 5)) + '</td></tr>';
          h += '<tr><th scope="row">Sensitivity at that cutoff</th>' + cell('sens-optcut', a.Sens, pct(a.Sens)) + '<td>' + ci(a.lowerSens, a.upperSens, pct) + '</td></tr>';
          h += '<tr><th scope="row">Specificity at that cutoff</th>' + cell('spec-optcut', a.Spec, pct(a.Spec)) + '<td>' + ci(a.lowerSpec, a.upperSpec, pct) + '</td></tr>';
          h += '<tr><th scope="row">Weighted Youden index there</th>' + cell('youden-optcut', o.youden, sig(o.youden, 4)) + '<td>' + ci(a.lowerYouden, a.upperYouden, (v) => sig(v, 4)) + '</td></tr>';
        } else h += '<tr><th scope="row">Optimal cutoff</th><td data-key="optcut" data-value="NA">none</td><td></td></tr>';
        h += '<tr><th scope="row">AUC (as R: trapezoidal rule)</th>' + cell('auc', R.auc.AUC, sig(R.auc.AUC, 4)) + '<td data-key="auc-bands" data-lower="' + R.auc.AUCSensLower + '" data-upper="' + R.auc.AUCSensUpper + '">' + ci(R.auc.AUCSensLower, R.auc.AUCSensUpper, (v) => sig(v, 4)) + ' <small>areas under the bands, not an interval for the AUC</small></td></tr>';
        h += '<tr><th scope="row">AUC (exact area under the fitted curve)</th>' + cell('auc-exact', R.aucExact, sig(R.aucExact, 4)) + (R.aucExactCI && Number.isFinite(R.aucExactCI.lower) ? '<td data-key="auc-exact-ci" data-lower="' + R.aucExactCI.lower + '" data-upper="' + R.aucExactCI.upper + '">' + ci(R.aucExactCI.lower, R.aucExactCI.upper, (v) => sig(v, 4)) + '</td>' : '<td></td>') + '</tr></tbody></table></div>';
        if (!Number.isFinite(o.value) || !R.interior) notes.push(Number.isFinite(o.value) ? 'With this λ the weighted Youden index is higher when everyone is called ' + (F.lambda > 0.5 ? 'positive' : 'negative') + ' than at any cutoff, so the cutoff shown is only a local maximum.' : 'The weighted Youden index has no maximum at a finite cutoff for these distributions and this λ.');
        if (R.nMaxima > 1) notes.push('The weighted Youden index has ' + R.nMaxima + ' local maxima; the highest is reported.');
        const rr = R.optcutR;
        if (F.distr === 'logistic') notes.push(Number.isFinite(rr.optcut) ? 'R (diagmeta) finds the optimal cutoff by a fixed-point iteration: ' + sig(rr.optcut, 8) + ' after ' + (rr.steps || 0) + ' steps, and gives no confidence interval for it with the logistic distribution. The interval here comes from the delta method.'
          : 'R\'s fixed-point iteration for the optimal cutoff does not converge for these coefficients (R prints NA with a warning). The value here is the maximum of the weighted Youden index found directly.');
        else if (Number.isFinite(rr.variance) && Number.isFinite(o.se) && Math.abs(Math.sqrt(rr.variance) - o.se) > 1e-6 * o.se) notes.push('R\'s formula for the standard error of the optimal cutoff gives ' + sig(Math.sqrt(rr.variance), 5) + ' (interval ' + sig(rr.lower, 5) + ' to ' + sig(rr.upper, 5) + '); the standard error here, ' + sig(o.se, 5) + ', is the derivative of the defining equation.');
        if (c.stats.length) {
          const prev = c.stats.some((s) => Number.isFinite(s.prevalence));
          h += '<div class="dtacut-scroll"><table id="dtacut-stats"><caption>At chosen cutoffs (R: diagstats)</caption><thead><tr><th scope="col">Cutoff</th><th scope="col">Sensitivity (' + lv + ' interval)</th><th scope="col">Specificity (' + lv + ' interval)</th>' +
            (prev ? '<th scope="col">PPV</th><th scope="col">NPV</th><th scope="col">Probability of disease at the cutoff</th>' : '') + '</tr></thead><tbody>';
          c.stats.forEach((s, i) => { h += '<tr><th scope="row" data-key="st-cutoff-' + i + '" data-value="' + s.cutoff + '">' + sig(s.cutoff, 5) + '</th>' + cell('st-sens-' + i, s.Sens, pct(s.Sens) + ' ' + ci(s.lowerSens, s.upperSens, pct)) + cell('st-spec-' + i, s.Spec, pct(s.Spec) + ' ' + ci(s.lowerSpec, s.upperSpec, pct)) +
            (prev ? cell('st-ppv-' + i, s.PPV, pct(s.PPV)) + cell('st-npv-' + i, s.NPV, pct(s.NPV)) + cell('st-pd-' + i, s.PD, pct(s.PD)) : '') + '</tr>'; });
          h += '</tbody></table></div>';
        }
      }
      intervalNotes(R).forEach((n) => notes.push(n));
      if (notes.length) h += '<ul id="dtacut-notes">' + notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>';
      h += '<div id="dtacut-plots"></div><details><summary>Equivalent R code (diagmeta)</summary><pre id="dtacut-r"></pre></details>';
      $('dtacut-out').innerHTML = h; $('dtacut-r').textContent = rCode(c.rows, c.opts, c.query);
      if (!R.refused) plots(c, $('dtacut-plots'));
    }
    function run() {
      clear();
      try {
        const rows = C.parse($('dtacut-data').value), opts = readOptions(), query = readQuery();
        const res = C.analyse(rows, opts);
        current = { rows, opts, query, res, stats: res.refused ? [] : C.diagstats(res.fit, query) };
        render(current);
        $('dtacut-csv').disabled = false; $('dtacut-rdl').disabled = false;
        $('dtacut-status').textContent = res.refused ? 'Fitted, but no summary: see the note below.' :
          'Fitted to ' + res.fit.k + ' studies (' + rows.length + ' rows): optimal cutoff ' + sig(res.optcut.value, 4) + ', sensitivity ' + pct(res.atOptcut ? res.atOptcut.Sens : NaN) + ', specificity ' + pct(res.atOptcut ? res.atOptcut.Spec : NaN) + ', AUC ' + sig(res.auc.AUC, 3) + '.';
      } catch (e) {
        if (!e.refusal) throw e;
        clear('Not fitted: ' + e.message); $('dtacut-status').classList.add('dtacut-refused');
      }
    }
    function download(text, name, type) {
      const blob = new Blob([text], { type }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    $('dtacut-run').addEventListener('click', run);
    $('dtacut-csv').addEventListener('click', () => { if (current) download(toCSV(current), 'dta-several-cutoffs.csv', 'text/csv'); });
    $('dtacut-rdl').addEventListener('click', () => { if (current) download(rCode(current.rows, current.opts, current.query) + '\n', 'dta-several-cutoffs.R', 'text/plain'); });
    $('dtacut-example').addEventListener('click', () => {
      const ex = EX[$('dtacut-exsel').value]; if (!ex) return;
      $('dtacut-data').value = 'study; cutoff; TP; FP; FN; TN\n' + ex.rows.map((r) => r.join('; ')).join('\n'); $('dtacut-log').checked = !!ex.log; clear();
    });
    for (const type of ['input', 'change']) mount.addEventListener(type, (e) => {
      const t = e.target; if (!t || t.id === 'dtacut-run') return;
      if (current || $('dtacut-status').classList.contains('dtacut-refused')) clear();
    }, true);
    C.last = () => current;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
