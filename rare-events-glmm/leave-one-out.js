/* Leave-one-out influence for the rare-event GLMMs of this page (UM.FS, CM.AL, CM.EL): the model is refitted without each study.
 * metafor has leave1out() and influence() for rma.uni (and leave1out() for rma.mh, rma.peto) but no method for rma.glmm (5.2.1).
 * Measures, as in influence.rma.uni but from full refits:
 *   change   theta - theta(-i), on the log odds-ratio scale
 *   DFBETAS  change / SE(-i)
 *   Cook     (change / SE)^2
 * Whole-number counts and at least 3 studies only. Node: module.exports. Browser: window.AlmRareLeaveOneOut and an opt-in panel. */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, G = node ? require('../shared/rare-events-glmm.js') : root.AlmRareEventsGLMM;
  const MODELS = ['UM.FS', 'CM.AL', 'CM.EL'], Z = 1.959963984540054, P = { MODELS };

  P.full = function (model, rows) {
    if (!MODELS.includes(model)) throw Error('Leave-one-out is offered for ' + MODELS.join(', ') + ' only');
    if (rows.length < 3) throw Error('At least 3 studies are needed');
    const f = G.fitModel(model, rows); if (!f.ok) throw Error('The model with all studies could not be fitted: ' + f.error);
    return f;
  };
  // One row of the table. A study that carries no information (no events, or only events, in both arms) changes nothing.
  P.without = function (model, rows, i, full) {
    const s = rows[i], out = { label: s.label, index: i }, none = s.events_T + s.events_C === 0, all = s.events_T === s.n_T && s.events_C === s.n_C;
    const f = G.fitModel(model, rows.filter((_, j) => j !== i));
    if (!f.ok) return Object.assign(out, { ok: false, error: f.error });
    const change = full.theta - f.theta, sig = r => (r.ci_lb > 0 ? 1 : r.ci_ub < 0 ? -1 : 0);
    return Object.assign(out, { ok: true, theta: f.theta, se: f.se_theta, ci_lb: f.ci_lb, ci_ub: f.ci_ub, tau2: f.tau2, change, dfbetas: change / f.se_theta,
      cook: (change / full.se_theta) ** 2, uninformative: none || all, flips: sig(f) !== sig(full), crosses: Math.sign(f.theta) !== Math.sign(full.theta) });
  };
  P.run = function (model, rows) { const full = P.full(model, rows); return { model, full, rows: rows.map((_, i) => P.without(model, rows, i, full)) }; };

  P.rScript = function (rows, r) {
    const vec = k => 'c(' + rows.map(x => x[k]).join(', ') + ')', q = s => JSON.stringify(String(s)).replace(/[^\x20-\x7e]/g, c => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4));
    return [
      '# Leave-one-out for rma.glmm. metafor has no leave1out() for this class, so the model is refitted without each study.',
    ].concat(r.model === 'CM.EL' ? ['# Base R only: the exact conditional likelihood by numerical integration. rma.glmm(model = "CM.EL") maximises the same likelihood, but it',
      '# takes minutes per fit and stopped with an error on 4 of 7 fits of dat.hine1989 (metafor 5.2.1).'] : ['# Needs metafor and lme4. The tight optimizer settings matter: with the defaults the third decimal can differ.', 'library(metafor)']).concat([
      'd <- data.frame(study = c(' + rows.map(x => q(x.label)).join(', ') + '),',
      '  ai = ' + vec('events_T') + ', n1i = ' + vec('n_T') + ',',
      '  ci = ' + vec('events_C') + ', n2i = ' + vec('n_C') + ')',
      'page <- data.frame(b = c(' + [r.full.theta].concat(r.rows.map(x => (x.ok ? x.theta : 'NA'))).join(', ') + '),',
      '  se = c(' + [r.full.se_theta].concat(r.rows.map(x => (x.ok ? x.se : 'NA'))).join(', ') + '))',
    ]).concat(r.model === 'CM.EL' ? [
      'nll <- function(p, x) -sum(vapply(seq_len(nrow(x)), function(j) {',
      '  t <- x$ai[j] + x$ci[j]; v <- max(0, t - x$n2i[j]):min(t, x$n1i[j]); at <- match(x$ai[j], v)',
      '  lb <- lchoose(x$n1i[j], v) + lchoose(x$n2i[j], t - v)',
      '  pr <- function(b) { l <- lb + outer(v, b); m <- apply(l, 2, max); exp(l[at, ] - m) / colSums(exp(sweep(l, 2, m))) }',
      '  if (p[2] < 1e-6) return(log(pr(p[1])))',
      '  log(integrate(function(z) dnorm(z) * pr(p[1] + p[2] * z), -9, 9, rel.tol = 1e-9, subdivisions = 500)$value)',
      '}, 0))',
      'fit <- function(x) tryCatch({',
      '  g <- expand.grid(seq(-3, 3, .5), c(0, .3, .8, 1.6)); s <- as.numeric(g[which.min(apply(g, 1, nll, x = x)), ])   # best starting point',
      '  p <- optim(s, nll, x = x, method = "L-BFGS-B", lower = c(-10, 0), upper = c(10, 10), control = list(factr = 1e3))$par',
      '  zero <- p[2] < 1e-3 || nll(c(p[1], 0), x) <= nll(p, x); if (zero) p <- c(optimize(function(b) nll(c(b, 0), x), p[1] + c(-1, 1), tol = 1e-9)$minimum, 0)',
      '  H <- if (zero) optimHess(p[1], function(b) nll(c(b, 0), x)) else optimHess(p, nll, x = x)',
      '  c(p[1], sqrt(solve(H)[1, 1]), p[2]^2) }, error = function(e) c(NA, NA, NA))'
    ] : [
      'tight <- list(glmerCtrl = list(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-10, maxfun = 1e6)))',
      'fit <- function(x) tryCatch({ f <- suppressWarnings(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = x, model = "' + r.model + '", control = tight)); c(f$beta, f$se, f$tau2) }, error = function(e) c(NA, NA, NA))'
    ]).concat([
      'R <- t(vapply(0:nrow(d), function(i) fit(if (i == 0) d else d[-i, ]), numeric(3)))',
      'z <- (R[1, 1] - R[, 1])',
      'print(data.frame(without = c("(none)", d$study), OR = exp(R[, 1]), lower = exp(R[, 1] - qnorm(.975) * R[, 2]), upper = exp(R[, 1] + qnorm(.975) * R[, 2]), tau2 = R[, 3], change = z, dfbetas = z / R[, 2], cook = (z / R[1, 2])^2), digits = 4)',
      'both <- !is.na(R[, 1]) & !is.na(page$b); ok <- abs(R[both, 1] - page$b[both]) < 1e-3 & abs(R[both, 2] - page$se[both]) < 1e-3',
      'cat(if (all(ok) && all(both)) "MATCH" else if (all(ok)) "MATCH where both fit" else "MISMATCH", paste0(sum(ok), "/", length(both)), "\\n")'
    ]).join('\n') + '\n';
  };
  P.parse = function (text) {
    const rows = []; let seen = false;
    String(text).split(/\r\n|\r|\n/).forEach((line, i) => {
      const t = line.trim(); if (!t || t.startsWith('#')) return;
      const p = t.split(/\s*,\s*/), v = p.slice(1).map(Number);
      if (!seen && p.length === 5 && p.slice(1).every(s => !/\d/.test(s))) { seen = true; return; }
      seen = true;
      if (p.length !== 5 || !p.slice(1).every(s => /^\d+$/.test(s)) || !v.every(Number.isSafeInteger)) throw Error('Line ' + (i + 1) + ': expected label and four whole counts (events_T, n_T, events_C, n_C)');
      if (v[1] < 1 || v[3] < 1 || v[0] > v[1] || v[2] > v[3]) throw Error('Line ' + (i + 1) + ': each arm needs a total above 0 and no more events than its total');
      rows.push({ label: p[0], events_T: v[0], n_T: v[1], events_C: v[2], n_C: v[3] });
    });
    return rows;
  };

  function mount() {
    const doc = root.document, src = doc.getElementById('src'), model = doc.getElementById('f-model');
    const section = doc.createElement('section'); section.className = 'panel'; section.id = 'loo-panel'; section.setAttribute('data-alm-noautosave', ''); section.setAttribute('aria-label', 'Leave-one-out');
    const details = doc.createElement('details'); section.appendChild(details);
    const el = (tag, text, parent) => { const e = doc.createElement(tag); if (text) e.textContent = text; (parent || details).appendChild(e); return e; };
    el('summary', 'Leave-one-out: does one study drive the result?');
    el('p', 'Refits the model chosen above without each study in turn. R (metafor 5.2.1) offers this for its other models but not for rma.glmm.');
    const run = el('button', 'Run leave-one-out'); run.type = 'button'; run.id = 'loo-run';
    const out = el('div'); out.id = 'loo-out'; out.setAttribute('role', 'status');
    let job = 0, last = null; root.__almLastRareLOO = () => last;
    const clear = () => { job++; run.disabled = false; if (!out.firstChild) return; last = null; out.replaceChildren(); el('p', 'Inputs changed: press Run leave-one-out.', out); };
    if (src) src.addEventListener('input', clear); model.addEventListener('change', clear);
    const num = (v, d) => (Math.abs(v) >= 1e5 ? v.toExponential(2) : v.toFixed(d)), or = v => num(Math.exp(v), 3);
    run.addEventListener('click', () => {
      const mine = ++job; last = null; out.replaceChildren(); let rows, r; const m = model.value;
      const fail = e => { out.replaceChildren(); const p = el('p', 'Not computed: ' + e.message + '.', out); p.id = 'loo-error'; run.disabled = false; };
      try { rows = P.parse(src.value); r = { model: m, full: P.full(m, rows), rows: [] }; } catch (e) { fail(e); return; }
      run.disabled = true; const note = el('p', '', out);
      const step = () => {
        if (mine !== job) return;
        if (r.rows.length < rows.length) {
          note.textContent = 'Refitting: ' + (r.rows.length + 1) + ' of ' + rows.length;
          try { r.rows.push(P.without(m, rows, r.rows.length, r.full)); } catch (e) { fail(e); return; }
          setTimeout(step, 0); return;
        }
        run.disabled = false; out.replaceChildren(); show(r, rows); last = r;
      };
      setTimeout(step, 0);
    });
    function show(r, rows) {
      const good = r.rows.filter(x => x.ok), flips = good.filter(x => x.flips), names = a => a.map(x => x.label).join(', ');
      const big = good.reduce((a, b) => (!a || Math.abs(b.change) > Math.abs(a.change) ? b : a), null);
      el('p', r.model + ', all ' + rows.length + ' studies: odds ratio ' + or(r.full.theta) + ' (95% CI ' + or(r.full.ci_lb) + ' to ' + or(r.full.ci_ub) + ').', out);
      el('p', flips.length ? 'Leaving out one study changes whether the 95% interval excludes 1: ' + names(flips) + '.' : 'No single study changes whether the 95% interval excludes 1.', out).id = 'loo-verdict';
      if (big) el('p', 'Largest change: without ' + big.label + ' the odds ratio is ' + or(big.theta) + '.', out);
      const wrap = el('div', '', out); wrap.style.overflowX = 'auto'; const t = el('table', '', wrap), hr = el('tr', '', el('thead', '', t)), body = el('tbody', '', t);
      ['Without', 'OR', '95% CI', 'tau²', 'Change in log OR', 'DFBETAS', "Cook's distance"].forEach(h => { const th = el('th', h, hr); th.scope = 'col'; th.style.cssText = 'text-align:left;padding:.3rem .5rem'; });
      r.rows.forEach(x => {
        const tr = el('tr', '', body), th = el('th', x.label + (x.ok && x.flips ? ' *' : ''), tr); th.scope = 'row'; th.style.cssText = 'text-align:left;font-weight:normal;padding:.3rem .5rem';
        if (!x.ok) { const td = el('td', 'No fit: ' + x.error, tr); td.colSpan = 6; td.style.padding = '.3rem .5rem'; return; }
        [or(x.theta), or(x.ci_lb) + ' to ' + or(x.ci_ub), num(x.tau2, 4), num(x.change, 4), num(x.dfbetas, 3), num(x.cook, 3)].forEach(v => { el('td', v, tr).style.padding = '.3rem .5rem'; });
      });
      if (flips.length) el('p', '* changes whether the 95% interval excludes 1.', out);
      el('p', 'Change is the estimate with all studies minus the estimate without this one; DFBETAS divides it by the standard error without the study, Cook\'s distance is the squared change over the squared standard error with all studies. With many studies some change by chance; this is a sensitivity check, not a reason to drop a trial.', out);
      const dl = el('button', 'Download R script', out); dl.type = 'button'; dl.id = 'loo-r';
      dl.addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([P.rScript(rows, r)], { type: 'text/plain' })), a = doc.createElement('a'); a.href = url; a.download = 'rare-events-leave-one-out.R';
        doc.body.appendChild(a); a.click(); setTimeout(() => { doc.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
      });
    }
    doc.body.appendChild(section);
  }
  if (node) module.exports = P;
  else { root.AlmRareLeaveOneOut = P; if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', mount); else mount(); }
})(typeof window !== 'undefined' ? window : globalThis);
