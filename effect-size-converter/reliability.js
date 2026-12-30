/* effect-size-converter/reliability.js — reliability coefficients (Cronbach's alpha) and their meta-analysis.
 *
 * metafor::escalc(measure = "ARAW" | "AHW" | "ABT", ai, mi, ni) for alpha a_i from m_i items in n_i participants:
 *   ARAW  y = a                 v = 2 m (1 - a)^2 / ((m - 1)(n - 2))
 *   AHW   y = 1 - (1 - a)^(1/3) v = 18 m (n - 1)(1 - a)^(2/3) / ((m - 1)(9 n - 11)^2)     (Hakstian & Whalen 1976)
 *   ABT   y = -log(1 - a)       v = 2 m / ((m - 1)(n - 2))                                (Bonett 2002)
 * and the pooled coefficient as metafor::rma(yi, vi) with predict(transf = transf.iahw | transf.iabt):
 *   back-transform  AHW: 1 - (1 - y)^3,   ABT: 1 - exp(-y).
 * Pooling is shared/ma-core.js (AlmMaCore.pool); the Q-test p-value is shared/upper-tail.js.
 * The page refuses what has no valid variance (n below 3, alpha of exactly 1, a fractional number of items or
 * participants); escalc returns NA, 0 or a number from a formula that does not apply there (see the unit test).
 * Self-mounting panel in <section id="alm-reliability">; nothing else on the page is read or changed.
 */
(function (g) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const Core = node ? require('../shared/ma-core.js') : g.AlmMaCore;
  const Tail = node ? require('../shared/upper-tail.js') : g.AlmTail;
  const MEASURES = {
    ABT: 'Bonett transformation, -log(1 - alpha)',
    AHW: 'Hakstian-Whalen transformation, 1 - (1 - alpha)^(1/3)',
    ARAW: 'Raw alpha',
  };
  const METHODS = { REML: 'Restricted maximum likelihood (REML)', DL: 'DerSimonian-Laird', PM: 'Paule-Mandel', ML: 'Maximum likelihood', EE: 'Equal effects' };
  const EXAMPLE = [
    ['Atienza & Parris Stephens (2000)', 0.93, 20, 103], ['Hooker et al. (2002)', 0.91, 20, 64], ['Martire et al. (1997)', 0.94, 20, 118],
    ['Bass et al. (1996)', 0.89, 20, 401], ['Miller et al. (1995)', 0.9, 20, 215], ['Hooker et al. (1992)', 0.89, 20, 51],
    ['Hooker et al. (2000)', 0.86, 20, 175], ['Brody et al. (1990)', 0.91, 20, 311], ['Brody et al. (1995)', 0.9, 20, 492],
  ];   // metadat::dat.bonett2010 (Bonett 2010), Center for Epidemiologic Studies Depression Scale in caregivers

  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  function escalc(measure, ai, mi, ni, who) {
    const w = who ? who + ': ' : '';
    if (!Object.prototype.hasOwnProperty.call(MEASURES, measure)) fail('Unknown measure "' + measure + '". Choose ARAW, AHW or ABT.');
    if (!(typeof ai === 'number' && Number.isFinite(ai))) fail(w + 'alpha must be a number.');
    if (ai > 1) fail(w + 'alpha is ' + ai + ', above 1. Cronbach\'s alpha cannot exceed 1.');
    if (ai === 1) fail(w + 'alpha is exactly 1, which leaves no sampling variance (and is infinite on the Bonett scale). Enter the coefficient with more decimals.');
    if (!(Number.isInteger(mi) && mi >= 2)) fail(w + 'the number of items must be a whole number of at least 2.');
    if (!(Number.isInteger(ni) && ni >= 3)) fail(w + 'the number of participants must be a whole number of at least 3 (the variance of alpha divides by n - 2).');
    let yi, vi;
    if (measure === 'ARAW') { yi = ai; vi = 2 * mi * (1 - ai) * (1 - ai) / ((mi - 1) * (ni - 2)); }
    else if (measure === 'AHW') { yi = 1 - Math.cbrt(1 - ai); vi = 18 * mi * (ni - 1) * Math.pow(1 - ai, 2 / 3) / ((mi - 1) * (9 * ni - 11) * (9 * ni - 11)); }
    else { yi = -Math.log(1 - ai); vi = 2 * mi / ((mi - 1) * (ni - 2)); }
    return { yi, vi };
  }
  function back(measure, y) { return measure === 'AHW' ? 1 - Math.pow(1 - y, 3) : measure === 'ABT' ? -Math.expm1(-y) : y; }

  /**
   * studies: [{study, alpha, items, n}]. opts: measure (ABT), method (REML | DL | PM | ML | EE), knha (false), level (0.95).
   * Returns per-study values and, for 2 or more studies, the pooled coefficient on both scales.
   */
  function analyse(studies, opts) {
    opts = opts || {};
    const measure = opts.measure || 'ABT', method = opts.method || 'REML', knha = !!opts.knha, level = opts.level === undefined ? 0.95 : opts.level;
    if (!Object.prototype.hasOwnProperty.call(METHODS, method)) fail('Unknown method "' + method + '".');
    if (!(typeof level === 'number' && level >= 0.5 && level < 1)) fail('The confidence level must be from 0.5 to below 1, for example 0.95.');
    if (!Array.isArray(studies) || !studies.length) fail('Enter at least one study: name, alpha, number of items, number of participants.');
    const crit = Core._qnorm(1 - (1 - level) / 2);
    const rows = studies.map((s, i) => {
      const name = s.study || 'Study ' + (i + 1), e = escalc(measure, s.alpha, s.items, s.n, name);
      const se = Math.sqrt(e.vi), lo = e.yi - crit * se, hi = e.yi + crit * se;
      return { study: name, alpha: s.alpha, items: s.items, n: s.n, yi: e.yi, vi: e.vi, se, lower: lo, upper: hi, alphaLower: back(measure, lo), alphaUpper: Math.min(1, back(measure, hi)) };
    });
    const out = { measure, method, knha, level, k: rows.length, rows, pooled: null, notes: [] };
    if (measure === 'ARAW') { const over = rows.filter((r) => r.upper > 1).length; if (over) out.notes.push('On the raw scale the interval of ' + over + ' stud' + (over === 1 ? 'y' : 'ies') + ' passes 1, which alpha cannot exceed; it is cut at 1 here. A transformed scale avoids this.'); }
    if (rows.length < 2) { out.notes.push('One study: its coefficient and interval are shown; pooling needs at least 2 studies.'); return out; }
    const yi = rows.map((r) => r.yi), vi = rows.map((r) => r.vi);
    const fit = Core.pool(yi, vi, { method: method === 'EE' ? 'FE' : method, knha: knha && method !== 'EE', level, pi: true });
    const sw = vi.reduce((a, v) => a + 1 / (v + fit.tau2), 0);
    rows.forEach((r) => { r.weight = 100 / (r.vi + fit.tau2) / sw; });
    const k = rows.length;
    const p = { mu: fit.mu, se: fit.se, lower: fit.ciLo, upper: fit.ciHi, tau2: fit.tau2, Q: fit.Q, Qdf: k - 1, Qp: Tail.pchisqUpper(fit.Q, k - 1), I2: fit.I2,
      alpha: back(measure, fit.mu), alphaLower: back(measure, fit.ciLo), alphaUpper: Math.min(1, back(measure, fit.ciHi)), knha: fit.knha,
      piLower: NaN, piUpper: NaN, alphaPiLower: NaN, alphaPiUpper: NaN };
    if (measure === 'ARAW') {
      const cut = [fit.ciHi > 1 && 'the pooled interval', Number.isFinite(fit.piHi) && fit.piHi > 1 && 'the prediction interval'].filter(Boolean);
      if (cut.length) out.notes.push('On the raw scale ' + cut.join(' and ') + ' passes 1, which alpha cannot exceed; the upper limit is cut at 1 here (R prints it uncut). A transformed scale avoids this.');
    }
    if (Number.isFinite(fit.piLo)) { p.piLower = fit.piLo; p.piUpper = fit.piHi; p.alphaPiLower = back(measure, fit.piLo); p.alphaPiUpper = Math.min(1, back(measure, fit.piHi)); }
    out.pooled = p;
    if (knha && method === 'EE') out.notes.push('The Knapp-Hartung adjustment belongs to random-effects models, so it is not applied to the equal-effects model.');
    if (k < 5 && method !== 'EE') out.notes.push('With ' + k + ' studies the between-study variance is poorly estimated; the prediction interval in particular is uncertain.');
    const ratio = Math.max(...vi) / Math.min(...vi);
    if (ratio >= 1e7) out.notes.push('The largest sampling variance is ' + ratio.toExponential(1) + ' times the smallest; R warns that results may be unstable for such data.');
    out.notes.push('The prediction interval uses the t distribution with k - 1 degrees of freedom (Higgins, Thompson and Spiegelhalter 2009). metafor\'s predict() uses the normal distribution unless the Knapp-Hartung test is chosen, which gives a narrower interval; the R code downloaded from this page therefore computes the t-based interval explicitly.');
    return out;
  }

  function parse(text) {
    const lines = String(text).split(/\r?\n/), studies = [];
    const num = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, missing = /^(na|nan|n\/a|null|\.|-)?$/i;   // a missing-value token marks a data row, never a header
    lines.forEach((line, ix) => {
      const t = line.trim();
      if (!t || t.startsWith('#')) return;
      const qm = t.match(/^"((?:[^"]|"")*)"\s*[,;\t]\s*(.*)$/);   // a quoted name may contain commas
      const parts = qm ? [qm[1].replace(/""/g, '"')].concat(qm[2].split(/\s*[,;\t]\s*/)) : t.split(/\s*[,;\t]\s*/);
      if (!qm && parts.length > 4) fail('Line ' + (ix + 1) + ' has ' + parts.length + ' fields, not four. Use a decimal point (0.8, not 0,8), or put a study name that contains a comma in "double quotes".');
      if (parts.length < 4) {
        if (!studies.length && ix === lines.findIndex((l) => l.trim()) && !num.test(parts[parts.length - 1]) && !parts.some((x) => missing.test(x)) && !/\d/.test(t)) return;   // a header line (no digit anywhere: "Smith, 0.8, ten" is a data row and is refused)
        fail('Line ' + (ix + 1) + ' needs four fields: study name, alpha, number of items, number of participants.');
      }
      const [a, m, n] = parts.slice(-3), name = parts.slice(0, -3).join(', ');
      if (!num.test(a) && !studies.length && !num.test(m) && !num.test(n) && ![a, m, n].some((x) => missing.test(x)) && !/\d/.test(t)) return;   // header line such as "study, alpha, items, n"
      for (const [v, what] of [[a, 'alpha'], [m, 'the number of items'], [n, 'the number of participants']]) if (!num.test(v)) fail('Line ' + (ix + 1) + ': ' + what + ' ("' + v + '") is not a number (use a decimal point).');
      studies.push({ study: name || 'Study ' + (studies.length + 1), alpha: Number(a), items: Number(m), n: Number(n) });
    });
    if (!studies.length) fail('Enter at least one study: name, alpha, number of items, number of participants.');
    return studies;
  }

  function rScript(A) {
    const v = (f) => 'c(' + A.rows.map(f).join(', ') + ')';
    const tr = A.measure === 'AHW' ? ', transf = transf.iahw' : A.measure === 'ABT' ? ', transf = transf.iabt' : '';
    const L = ['library(metafor)', 'dat <- data.frame(ai = ' + v((r) => r.alpha) + ',\n  mi = ' + v((r) => r.items) + ',\n  ni = ' + v((r) => r.n) + ')',
      'dat <- escalc(measure = "' + A.measure + '", ai = ai, mi = mi, ni = ni, data = dat)', 'dat'];
    if (A.pooled) L.push('res <- rma(yi, vi, data = dat, method = "' + A.method + '"' + (A.pooled.knha ? ', test = "knha"' : '') + (A.level !== 0.95 ? ', level = ' + Number((100 * A.level).toPrecision(12)) : '') + ')', 'res',
      'predict(res' + tr + ')   # pooled alpha with its confidence interval (its prediction interval uses normal quantiles, so it is narrower than the page\'s)',
      '# Prediction interval as on the page: t distribution with k - 1 degrees of freedom (Higgins, Thompson and Spiegelhalter 2009)',
      'crit <- qt(1 - (1 - ' + Number(A.level.toPrecision(12)) + ') / 2, df = res$k - 1)',
      'pi <- c(res$beta) + c(-1, 1) * crit * sqrt(res$tau2 + res$se^2)',
      (A.measure === 'AHW' ? '1 - (1 - pi)^3' : A.measure === 'ABT' ? '1 - exp(-pi)' : 'pi') + '   # prediction interval for alpha' + (A.measure === 'ARAW' ? ' (the page cuts an upper limit above 1 at 1)' : ' (back-transformed as on the page; metafor\'s transf.' + (A.measure === 'AHW' ? 'iahw' : 'iabt') + '() would turn a negative limit into 0)'));
    return L.join('\n');
  }
  function toCSV(A) {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"', n = (x) => (Number.isFinite(x) ? String(x) : '');
    const L = ['row,study,alpha,items,n,measure,yi,vi,ci_lower_alpha,ci_upper_alpha,weight_percent,method,tau2,Q,Q_p,I2,pi_lower_alpha,pi_upper_alpha'];
    for (const r of A.rows) L.push(['study', q(r.study), r.alpha, r.items, r.n, A.measure, n(r.yi), n(r.vi), n(r.alphaLower), n(r.alphaUpper), n(r.weight), '', '', '', '', '', '', ''].join(','));
    if (A.pooled) { const p = A.pooled; L.push(['pooled', q('Pooled (' + A.method + (p.knha ? ' with Knapp-Hartung' : '') + ')'), n(p.alpha), '', '', A.measure, n(p.mu), n(p.se * p.se), n(p.alphaLower), n(p.alphaUpper), '', A.method, n(p.tau2), n(p.Q), n(p.Qp), n(p.I2), n(p.alphaPiLower), n(p.alphaPiUpper)].join(',')); }
    return L.join('\r\n') + '\r\n';
  }

  const api = { escalc, back, analyse, parse, rScript, toCSV, MEASURES, METHODS, EXAMPLE, last: () => last };
  let last = null;

  // ---------- panel ----------
  function mount() {
    const root = document.getElementById('alm-reliability');
    if (!root) return;
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const f = (x, d) => (Number.isFinite(x) ? x.toFixed(d === undefined ? 4 : d) : '—');
    const opt = (o) => Object.entries(o).map(([v, l]) => '<option value="' + v + '">' + esc(l) + '</option>').join('');
    root.innerHTML = '<h2 id="rel-title">Reliability coefficients (Cronbach\'s alpha)</h2>' +
      '<p class="hint" id="rel-hint">Optional, separate from the converter above. For a reliability generalisation: each study\'s alpha is put on the chosen scale with its sampling variance (metafor <code>escalc</code>, measures ARAW, AHW, ABT), pooled, and brought back to the alpha scale. One study per line: name, alpha, number of items, number of participants.</p>' +
      '<label for="rel-data"><span class="lbl">Studies</span><textarea id="rel-data" rows="9" spellcheck="false" aria-describedby="rel-hint" style="width:100%;font-family:ui-monospace,monospace"></textarea></label>' +
      '<div class="grid-2"><label for="rel-measure"><span class="lbl">Scale</span><select id="rel-measure">' + opt(MEASURES) + '</select></label>' +
      '<label for="rel-method"><span class="lbl">Between-study variance</span><select id="rel-method">' + opt(METHODS) + '</select></label>' +
      '<label for="rel-level"><span class="lbl">Confidence level</span><input id="rel-level" type="text" value="0.95" inputmode="decimal" autocomplete="off"></label>' +
      '<label for="rel-knha" style="align-self:end"><input id="rel-knha" type="checkbox"> Knapp-Hartung adjustment (t distribution)</label></div>' +
      '<p style="margin:0.6rem 0"><button type="button" id="rel-run" class="primary">Pool reliability coefficients</button> <button type="button" id="rel-example">Load example (Bonett 2010)</button> <button type="button" id="rel-csv" disabled>Download reliability results (CSV)</button></p>' +
      '<p id="rel-status" role="status" aria-live="polite">Not calculated.</p><div id="rel-out"></div>' +
      '<p style="margin:0.5rem 0 0.2rem">R code for the same analysis:</p><pre id="rel-r" role="region" tabindex="0" aria-label="R code for the reliability analysis" style="overflow-x:auto"></pre>';
    const el = (id) => document.getElementById(id);
    const exampleText = () => 'study, alpha, items, n\n' + EXAMPLE.map((r) => r.join(', ')).join('\n');
    el('rel-data').value = exampleText();
    function clear(msg, bad) {
      last = null; el('rel-out').innerHTML = ''; el('rel-r').textContent = ''; el('rel-csv').disabled = true;
      const s = el('rel-status'); s.textContent = msg || 'Not calculated for the current input.'; s.className = bad ? 'note err' : '';
    }
    function forest(A) {
      const rows = A.rows, n = rows.length + (A.pooled ? 1 : 0), W = 640, L = 210, R = 16, rowH = 20, T = 8, H = T + n * rowH + 34;
      const all = rows.flatMap((r) => [r.alphaLower, r.alphaUpper]).concat(A.pooled ? [A.pooled.alphaLower, A.pooled.alphaUpper] : []);
      let lo = Math.min(...all), hi = Math.max(...all); const pad = 0.05 * (hi - lo || 0.1); lo -= pad; hi = Math.min(1, hi + pad);
      const x = (v) => L + (v - lo) / (hi - lo) * (W - L - R);
      let s = '<svg id="rel-forest" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-labelledby="rel-forest-t" style="max-width:100%;height:auto"><title id="rel-forest-t">Forest plot of Cronbach\'s alpha by study with ' + Number((100 * A.level).toPrecision(6)) + '% intervals' + (A.pooled ? ' and the pooled coefficient' : '') + '</title>';
      rows.forEach((r, i) => { const y = T + i * rowH + rowH / 2;
        s += '<text x="4" y="' + (y + 4) + '" font-size="11" fill="currentColor">' + esc(r.study.length > 32 ? r.study.slice(0, 31) + '…' : r.study) + '</text><line x1="' + x(r.alphaLower).toFixed(1) + '" x2="' + x(r.alphaUpper).toFixed(1) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor"/>' +
          '<rect class="rel-pt" data-value="' + r.alpha + '" x="' + (x(r.alpha) - 3).toFixed(1) + '" y="' + (y - 3) + '" width="6" height="6" fill="currentColor"/>'; });
      if (A.pooled) { const p = A.pooled, y = T + rows.length * rowH + rowH / 2;
        s += '<text x="4" y="' + (y + 4) + '" font-size="11" font-weight="700" fill="currentColor">Pooled</text><polygon class="rel-diamond" points="' + x(p.alphaLower).toFixed(1) + ',' + y + ' ' + x(p.alpha).toFixed(1) + ',' + (y - 5) + ' ' + x(p.alphaUpper).toFixed(1) + ',' + y + ' ' + x(p.alpha).toFixed(1) + ',' + (y + 5) + '" fill="currentColor"/>'; }
      const ay = T + n * rowH + 4;
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + ay + '" y2="' + ay + '" stroke="currentColor"/>';
      for (let q = 0; q <= 4; q++) { const v = lo + q * (hi - lo) / 4; s += '<line x1="' + x(v) + '" x2="' + x(v) + '" y1="' + ay + '" y2="' + (ay + 4) + '" stroke="currentColor"/><text x="' + x(v) + '" y="' + (ay + 16) + '" text-anchor="middle" font-size="11" fill="currentColor">' + v.toFixed(3) + '</text>'; }
      return s + '<text x="' + (L + (W - L - R) / 2) + '" y="' + (H - 2) + '" text-anchor="middle" font-size="11" fill="currentColor">Cronbach\'s alpha</text></svg>';
    }
    function run() {
      let A;
      try {
        const lv = el('rel-level').value.trim();
        if (!/^(\d+\.?\d*|\.\d+)$/.test(lv)) fail('The confidence level must be from 0.5 to below 1, for example 0.95.');
        A = analyse(parse(el('rel-data').value), { measure: el('rel-measure').value, method: el('rel-method').value, knha: el('rel-knha').checked, level: Number(lv) });
      } catch (e) { if (!e.refusal && !(e instanceof RangeError)) throw e; clear('Not calculated: ' + e.message, true); return; }
      const pct = Number((100 * A.level).toPrecision(6)) + '%', p = A.pooled, cell = (k, v, t) => '<td data-key="' + k + '"' + (Number.isFinite(v) ? ' data-value="' + v + '"' : '') + '>' + t + '</td>';
      let h = '';
      if (p) h += '<div style="overflow-x:auto"><table id="rel-pooled"><caption>Pooled coefficient: ' + A.k + ' studies, ' + esc(METHODS[A.method]) + (p.knha ? ' with Knapp-Hartung adjustment' : '') + '</caption><thead><tr><th scope="col">Quantity</th><th scope="col">Estimate</th><th scope="col">' + pct + ' lower</th><th scope="col">' + pct + ' upper</th></tr></thead><tbody>' +
        '<tr data-row="alpha"><th scope="row">Pooled alpha</th>' + cell('est', p.alpha, f(p.alpha)) + cell('lower', p.alphaLower, f(p.alphaLower)) + cell('upper', p.alphaUpper, f(p.alphaUpper)) + '</tr>' +
        (A.method !== 'EE' ? '<tr data-row="pi"><th scope="row">Prediction interval for alpha in a new study</th><td>—</td>' + cell('lower', p.alphaPiLower, f(p.alphaPiLower)) + cell('upper', p.alphaPiUpper, f(p.alphaPiUpper)) + '</tr>' : '') +
        (A.measure !== 'ARAW' ? '<tr data-row="mu"><th scope="row">On the analysis scale (' + A.measure + ')</th>' + cell('est', p.mu, f(p.mu)) + cell('lower', p.lower, f(p.lower)) + cell('upper', p.upper, f(p.upper)) + '</tr>' : '') +
        '</tbody></table></div><p id="rel-het">Heterogeneity: Q = ' + f(p.Q, 3) + ' on ' + p.Qdf + ' degrees of freedom, p = ' + (p.Qp < 1e-4 ? p.Qp.toExponential(2) : p.Qp.toFixed(4)) +
        (A.method !== 'EE' ? '; &tau;&sup2; = ' + (p.tau2 !== 0 && p.tau2 < 1e-4 ? p.tau2.toExponential(3) : f(p.tau2, 5)) + ' on the analysis scale; I&sup2; = ' + f(p.I2, 1) + '%' : '') + '.</p>';
      h += '<div style="overflow-x:auto"><table id="rel-studies"><caption>Each study on the ' + A.measure + ' scale</caption><thead><tr><th scope="col">Study</th><th scope="col">Alpha</th><th scope="col">Items</th><th scope="col">n</th><th scope="col">y<sub>i</sub></th><th scope="col">v<sub>i</sub></th><th scope="col">' + pct + ' lower (alpha)</th><th scope="col">' + pct + ' upper (alpha)</th>' + (p ? '<th scope="col">Weight</th>' : '') + '</tr></thead><tbody>' +
        A.rows.map((r) => '<tr><th scope="row">' + esc(r.study) + '</th><td>' + r.alpha + '</td><td>' + r.items + '</td><td>' + r.n + '</td>' + cell('yi', r.yi, f(r.yi)) + cell('vi', r.vi, r.vi < 1e-4 ? r.vi.toExponential(3) : f(r.vi, 6)) + cell('lower', r.alphaLower, f(r.alphaLower)) + cell('upper', r.alphaUpper, f(r.alphaUpper)) + (p ? cell('weight', r.weight, f(r.weight, 1) + '%') : '') + '</tr>').join('') + '</tbody></table></div>';
      h += forest(A);
      h += '<ul id="rel-notes">' + A.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>';
      el('rel-out').innerHTML = h; el('rel-r').textContent = rScript(A); last = A; el('rel-csv').disabled = false;
      const s = el('rel-status'); s.className = '';
      s.textContent = p ? 'Pooled alpha from ' + A.k + ' studies: ' + f(p.alpha) + ' (' + pct + ' interval ' + f(p.alphaLower) + ' to ' + f(p.alphaUpper) + ').' : 'One study: alpha ' + f(A.rows[0].alpha) + ' (' + pct + ' interval ' + f(A.rows[0].alphaLower) + ' to ' + f(A.rows[0].alphaUpper) + ').';
    }
    el('rel-run').addEventListener('click', run);
    el('rel-example').addEventListener('click', () => { el('rel-data').value = exampleText(); clear(); });
    el('rel-csv').addEventListener('click', () => { if (!last) return; const blob = new Blob([toCSV(last)], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'reliability-coefficients.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); });
    for (const id of ['rel-data', 'rel-level']) el(id).addEventListener('input', () => clear());
    for (const id of ['rel-measure', 'rel-method', 'rel-knha']) el(id).addEventListener('change', () => clear());
    api.run = run;
  }

  g.AlmReliability = api;
  if (node) module.exports = api;
  else if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount(); }
})(typeof window !== 'undefined' ? window : globalThis);
