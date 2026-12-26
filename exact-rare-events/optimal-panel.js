/* optimal-panel.js: opt-in panel with the optimal conditional interval (shared/exact-optimal.js) for a common odds ratio or rate
 * ratio. Reads the page's own data box and options; the results above it are not changed. Node (tests): module.exports.rScript. */
(function (global) {
  'use strict';
  const node = typeof module === 'object' && module.exports, E = node ? require('../shared/exact-optimal.js') : global.AlmExactOptimal;
  const rNum = v => (v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : String(v));

  function rScript(S, f) {
    const vec = k => 'c(' + S.map(s => s[k]).join(', ') + ')', or = f.measure === 'OR';
    return [
      '# Optimal conditional interval for a common ' + (or ? 'odds ratio' : 'rate ratio') + '. Base R only.',
      '# Method: Cunen & Hjort 2026 (arXiv 2602.18087). Given each study\'s total events, the sum of the treatment events is sufficient;',
      '# its distribution is computed here by convolution and the interval uses the mid-p convention.',
      'x <- ' + vec('x') + '; n <- ' + vec('n') + '   # treatment: events, arm size',
      'y <- ' + vec('y') + '; m <- ' + vec('m') + '   # control: events, arm size',
      'level <- ' + f.level + '; a <- (1 - level) / 2',
      'page <- c(' + [f.median, f.ci[0], f.ci[1], f.strict.ci[0], f.strict.ci[1]].map(rNum).join(', ') + ')   # log scale: median, interval, strict interval',
      't <- x + y; ' + (or ? 'lo <- pmax(0, t - m); hi <- pmin(n, t)' : 'lo <- 0 * t; hi <- t'),
      'pS <- function(theta) {                 # distribution of sum(x) given the totals, at log ratio theta',
      '  p <- 1',
      '  for (i in which(hi > lo)) {',
      '    v <- lo[i]:hi[i]',
      or ? '    l <- lchoose(n[i], v) + lchoose(m[i], t[i] - v) + v * theta; q <- exp(l - max(l)); q <- q / sum(q)'
        : '    q <- dbinom(v, t[i], n[i] * exp(theta) / (n[i] * exp(theta) + m[i]))',
      '    p <- colSums(outer(seq_along(q), seq_len(length(p) + length(q) - 1), function(j, k) { h <- k - j + 1; q[j] * ifelse(h >= 1 & h <= length(p), p[pmin(pmax(h, 1), length(p))], 0) }))',
      '  }',
      '  p',
      '}',
      'use <- hi > lo; at <- sum(x[use] - lo[use]) + 1; top <- sum(hi[use] - lo[use]) + 1',
      'above <- function(theta, h) { p <- pS(theta); sum(p[seq_along(p) > at]) + h * p[at] }',
      'below <- function(theta, h) { p <- pS(theta); sum(p[seq_along(p) < at]) + h * p[at] }',
      'solve1 <- function(f) uniroot(f, c(-1, 1), extendInt = "yes", tol = 1e-10)$root',
      'lower <- function(h) if (at == 1) -Inf else solve1(function(b) above(b, h) - a)',
      'upper <- function(h) if (at == top) Inf else solve1(function(b) below(b, h) - a)',
      'med <- if (at == 1) -Inf else if (at == top) Inf else solve1(function(b) above(b, .5) - .5)',
      'r <- c(med, lower(.5), upper(.5), lower(1), upper(1))',
      'print(data.frame(quantity = c("median", "lower", "upper", "strict lower", "strict upper"), R = exp(r), page = exp(page)), digits = 6)',
      'ok <- r == page | abs(r - page) < 1e-6; cat(if (all(ok)) "MATCH" else "MISMATCH", paste0(sum(ok), "/", length(ok)), "\\n")'
    ].concat(or ? ['# The strict interval is the one R itself offers (uniroot tolerance about 1e-4):',
      'if (sum(use) > 1) print(exp(log(mantelhaen.test(array(rbind(x, y, n - x, m - y)[, use], c(2, 2, sum(use))), exact = TRUE, conf.level = level)$conf.int)))'] : []).join('\n') + '\n';
  }

  function mount() {
    const doc = global.document, K = global.AlmPageKit, el = (tag, text, parent) => { const e = doc.createElement(tag); if (text) e.textContent = text; if (parent) parent.appendChild(e); return e; };
    const panel = el('div', '', doc.querySelector('section[aria-label="Results"]')); panel.className = 'panel'; panel.id = 'opt-panel';
    const box = el('details', '', panel); el('summary', 'Optimal exact interval for a common ratio', box);
    el('p', 'For one common ratio, all the information about it is in the sum of the treatment events, given each study\'s total events. This interval uses the exact distribution of that sum, where the analysis above combines one exact result per study. It assumes that the ratio is the same in every study.', box);
    const row = el('div', '', box); row.className = 'field';
    const lab = el('label', 'Ratio', row); lab.htmlFor = 'opt-measure';
    const sel = el('select', '', row); sel.id = 'opt-measure';
    [['OR', 'Odds ratio'], ['RR', 'Rate ratio (events rare, Poisson counts)']].forEach(o => { el('option', o[1], sel).value = o[0]; });
    const run = el('button', 'Compute exact interval', box); run.type = 'button'; run.id = 'opt-run';
    const out = el('div', '', box); out.id = 'opt-out'; out.setAttribute('role', 'status');
    let last = null; global.__almExactOptimalLast = () => last;
    const clear = () => { if (!out.firstChild) return; last = null; out.replaceChildren(); el('p', 'Inputs changed: press Compute exact interval.', out).className = 'hint'; };
    ['f-data', 'f-level', 'opt-measure', 'f-example'].forEach(id => { ['input', 'change'].forEach(ev => doc.getElementById(id).addEventListener(ev, clear)); });
    const fmt = v => (v === -Infinity ? '0' : v === Infinity ? '∞' : K.fmt(Math.exp(v), 4));
    run.addEventListener('click', () => {
      last = null; out.replaceChildren();
      const fail = msg => { const p = el('p', 'Not computed: ' + msg, out); p.className = 'msg err'; p.id = 'opt-error'; };
      const inp = global.__almExactExports.readInputs();
      if (inp.issues.length) return fail(inp.issues[0] + (inp.issues.length > 1 ? ' (and ' + (inp.issues.length - 1) + ' more)' : '') + '.');
      if (!inp.studies.length) return fail('enter at least 1 study.');
      let f; try { f = E.fit(inp.studies, { measure: sel.value, level: inp.opts.level }); } catch (e) { return fail(e.message + '.'); }
      const name = f.measure === 'OR' ? 'odds ratio' : 'rate ratio', pct = Math.round(f.level * 100) + '%';
      const wrap = el('div', '', out);
      wrap.innerHTML = K.table('Common ' + name + ' (treatment versus control), ' + f.used + ' informative studies', ['Version', 'Median estimate', pct + ' interval', 'p-value (ratio 1)'], [
        ['Optimal (mid-p)', fmt(f.median), fmt(f.ci[0]) + ' to ' + fmt(f.ci[1]), K.fmtP(f.p)],
        ['Strict exact (wider; coverage at least ' + pct + ' if the model holds)', '', fmt(f.strict.ci[0]) + ' to ' + fmt(f.strict.ci[1]), K.fmtP(f.strict.p)]], { id: 'tbl-optimal' });
      if (f.dropped) el('p', f.dropped + (f.dropped === 1 ? ' study has' : ' studies have') + ' no information about the ratio (no events, or nothing that could have differed) and ' + (f.dropped === 1 ? 'does' : 'do') + ' not enter.', out).className = 'hint';
      if (!Number.isFinite(f.median)) el('p', 'All events are in one arm, so one limit is ' + (f.median < 0 ? '0' : 'infinite') + '.', out).className = 'hint';
      el('p', 'Method: Cunen and Hjort 2026 (arXiv 2602.18087), with the exact distribution instead of their simulation. If the effect differs between studies the interval is too narrow; use a random-effects model then.' + (f.measure === 'RR' ? ' With events in more than about 1 in 20 participants the Poisson model makes this interval wider than needed.' : ' R\'s mantelhaen.test(exact = TRUE) gives the strict interval.'), out).className = 'hint';
      const dl = el('button', 'Download R script', out); dl.type = 'button'; dl.id = 'opt-r';
      dl.addEventListener('click', () => K.download('exact-common-ratio.R', rScript(inp.studies, f), 'text/plain;charset=utf-8'));
      last = f;
    });
  }
  if (node) module.exports = { rScript };
  else if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
