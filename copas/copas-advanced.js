/* copas/copas-advanced.js -- the advanced arguments of metasens::copas() (metasens 1.5-3) that the
 * page did not offer: nlevels, levels, slope, left and rho.bound, plus an R reference analysis using the displayed inputs.
 *
 * Pure functions, no DOM; Node-testable (copas/tests/copas-advanced.test.cjs). The page reads its
 * controls into parseSettings(), forwards engineArgs() to AlmCopasCore.copas() and renders the
 * messages with textContent or after escaping. Blank = the argument is not passed (R's default).
 * Drafted by Codex (lane cx-p21b2, as copas/parity-b2.js); reviewed and rewritten by Claude.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmCopasAdvanced = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  var NUM = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  var LIMIT = 10000;
  var NAMES = { nlevels: 'Approximate number of contour levels (nlevels)', levels: 'Contour levels (levels)',
                slope: 'Orthogonal-line slope (slope)', left: 'Side of the missing studies (left)',
                rho_bound: 'Correlation bound (rho.bound)' };

  function num(s) { return NUM.test(s) ? Number(s) : NaN; }
  function fail(field, rule) { return { settings: null, error: { field: field, message: NAMES[field] + ': ' + rule } }; }

  // raw: { nlevels, levels, slope, left, rho_bound } as typed. -> { settings, error }.
  function parseSettings(raw) {
    var out = {}, s, v;
    raw = raw || {};
    s = String(raw.nlevels === undefined ? '' : raw.nlevels).trim();
    if (s !== '') {
      v = num(s);
      if (!(Number.isInteger(v) && v >= 0 && v <= LIMIT))
        return fail('nlevels', 'enter a whole number from 0 to ' + LIMIT + ' (R silently truncates a fraction such as 2.5).');
      out.nlevels = v;
    }
    s = String(raw.levels === undefined ? '' : raw.levels).trim();
    if (s !== '') {
      var vals = [], parts = s.split(','), bad = false;
      for (var i = 0; i < parts.length && !bad; i++) {
        var p = parts[i].trim();
        if (p === '') { bad = true; break; }
        var toks = p.split(/\s+/);
        for (var j = 0; j < toks.length; j++) {
          v = num(toks[j]);
          if (!Number.isFinite(v)) { bad = true; break; }
          vals.push(v);
        }
      }
      if (bad) return fail('levels', 'enter finite numbers separated by commas or spaces, with no empty entry.');
      if (vals.length > LIMIT) return fail('levels', 'at most ' + LIMIT + ' values are accepted.');
      out.levels = vals;
    }
    s = String(raw.slope === undefined ? '' : raw.slope).trim();
    if (s !== '') {
      v = num(s);
      if (!Number.isFinite(v))
        return fail('slope', 'enter a finite number (R accepts NA or Inf here and then reports only the no-selection point).');
      out.slope = v;
    }
    s = String(raw.left === undefined ? 'auto' : raw.left).trim();
    if (s === 'true') out.left = true;
    else if (s === 'false') out.left = false;
    else if (s !== 'auto' && s !== '') return fail('left', 'choose automatic, TRUE or FALSE.');
    s = String(raw.rho_bound === undefined ? '' : raw.rho_bound).trim();
    if (s !== '') {
      v = num(s);
      if (!(v > 0 && v <= 1))
        return fail('rho_bound', 'enter a number greater than 0 and at most 1 (outside that range metasens stops ' +
                    'with an internal error that does not name the argument).');
      out.rho_bound = v;
    }
    return { settings: out, error: null };
  }

  // The engine's argument names. Only set values are present, so a default fit's call is unchanged.
  function engineArgs(settings) {
    var a = {};
    if (!settings) return a;
    ['nlevels', 'levels', 'slope', 'left', 'rho_bound'].forEach(function (k) {
      if (settings[k] !== undefined) a[k] = k === 'levels' ? settings[k].slice() : settings[k];
    });
    return a;
  }

  // metasens stops ("subscript out of bounds") when no supplied level crosses the surface. Says why.
  function noContourReason(fit, settings) {
    // Only for levels or nlevels set here: a default fit is never refused on this ground (its display is unchanged).
    if (!settings || (!settings.levels && settings.nlevels === undefined) || !fit || fit.refused ||
        fit.n_contour_lines !== 0) return null;
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < fit.TE_contour.length; i++) {
      var z = fit.TE_contour[i];
      if (Number.isFinite(z)) { if (z < lo) lo = z; if (z > hi) hi = z; }
    }
    return 'no contour line at any of the levels ' + (settings.levels ? 'entered' : 'that nlevels gives') + ': the fitted surface of pooled effects runs from ' +
      lo.toFixed(4) + ' to ' + hi.toFixed(4) + ', so there is no orthogonal line to build (metasens stops here with ' +
      'an unexplained "subscript out of bounds")';
  }

  // An R string literal: quotes, backslashes and control characters escaped; NUL and lone surrogates replaced.
  function rString(value) {
    var s = String(value), out = '"';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i), ch = s.charAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var d = s.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) { out += ch + s.charAt(i + 1); i++; continue; }
      }
      if (c >= 0xD800 && c <= 0xDFFF) { out += '\\ufffd'; continue; }
      if (c === 0) { out += '\\ufffd'; continue; }
      if (ch === '"') out += '\\"';
      else if (ch === '\\') out += '\\\\';
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (c < 0x20 || c === 0x7f) out += '\\x' + (c < 16 ? '0' : '') + c.toString(16);
      else out += ch;
    }
    return out + '"';
  }
  function rNum(x) {
    if (!Number.isFinite(x)) throw new Error('R script: non-finite number ' + x);
    return String(x);   // shortest round trip: R reads back the identical double
  }
  function rVec(a) { return 'c(' + a.map(rNum).join(', ') + ')'; }

  // snap: { TE, seTE, labels, titles, method_tau, ngrid, level_ma, sign_rsb, settings } of the DISPLAYED fit.
  function rScript(snap) {
    var st = snap.settings || {}, args = ['ngrid = ' + rNum(snap.ngrid), 'level.ma = ' + rNum(snap.level_ma),
      'sign.rsb = ' + rNum(snap.sign_rsb)];
    if (st.nlevels !== undefined) args.push('nlevels = ' + rNum(st.nlevels));
    if (st.levels !== undefined) args.push('levels = ' + rVec(st.levels));
    if (st.slope !== undefined) args.push('slope = ' + rNum(st.slope));
    if (st.left !== undefined) args.push('left = ' + (st.left ? 'TRUE' : 'FALSE'));
    if (st.rho_bound !== undefined) args.push('rho.bound = ' + rNum(st.rho_bound));
    var t = snap.titles || {};
    ['title', 'complab', 'outclab'].forEach(function (k) { if (t[k]) args.push(k + ' = ' + rString(t[k])); });
    return [
      '# Copas selection model: the fit shown on the page, and what metasens::copas() itself gives.',
      '# Both use L-BFGS-B. metasens starts the search for residual selection bias once; the page starts it again',
      '# from the fit without that bias and keeps the better likelihood. This can change which point of the',
      '# orthogonal line is selected, and so the adjusted estimate, or cause it to be withheld.',
      '# This script runs unmodified metasens::copas(), then adds the page\'s extra start(s) in R.',
      'for (p in c("meta", "metasens"))',
      '  if (!requireNamespace(p, quietly = TRUE)) stop("this script needs the R package ", p)',
      'if (as.character(packageVersion("metasens")) != "1.5.3" || as.character(packageVersion("meta")) != "8.5.0")',
      '  warning("written for meta 8.5.0 and metasens 1.5.3; installed: meta ", packageVersion("meta"),',
      '          ", metasens ", packageVersion("metasens"))',
      'TE <- ' + rVec(snap.TE),
      'seTE <- ' + rVec(snap.seTE),
      'studlab <- c(' + snap.labels.map(rString).join(', ') + ')',
      'm <- meta::metagen(TE, seTE, studlab = studlab, method.tau = ' + rString(snap.method_tau) +
        ', level.ma = ' + rNum(snap.level_ma) + ')',
      'fit <- metasens::copas(m, ' + args.join(', ') + ')',
      'print(fit)',
      'print(summary(fit))',
      '',
      '# The page\'s calculation: the same points and the same estimates, with the extra start(s).',
      'g0 <- c(10, fit$x.slope * (max(fit$gamma0) - min(fit$gamma0)) + min(fit$gamma0))',
      'g1 <- c(0, fit$y.slope * (max(fit$gamma1) - min(fit$gamma1)) + min(fit$gamma1))',
      'ord <- rev(order(pnorm(g0 + g1 / max(seTE))))  # metasens reports the points in this order',
      'rho_lim <- if (fit$left) c(0, fit$rho.bound) else c(-fit$rho.bound, 0)',
      'nll <- metasens:::copas.loglik.with.beta',
      'loglik2 <- fit$loglik2[ord]',
      'keep_better <- function(i, start) {',
      '  o <- try(optim(start, nll, lower = c(-Inf, rho_lim[1], 0, -Inf), upper = c(Inf, rho_lim[2], Inf, Inf),',
      '                 gamma = c(g0[ord[i]], g1[ord[i]]), TE = TE, seTE = seTE, method = "L-BFGS-B"), silent = TRUE)',
      '  if (!inherits(o, "try-error") && o$value < loglik2[i] - 1e-8) loglik2[i] <<- o$value',
      '}',
      'for (i in seq_along(ord)) {',
      '  keep_better(i, c(fit$TE.slope[i], fit$rho.slope[i], fit$tau.slope[i], 0))']
      .concat(snap.tau0_start ? [
      '  # the start at tau = 0, switched on in the advanced settings',
      '  o0 <- try(optim(c(fit$TE.slope[i], fit$rho.slope[i], 0),',
      '                  function(q) nll(c(q[1], q[2], 0, q[3]), c(g0[ord[i]], g1[ord[i]]), TE, seTE),',
      '                  lower = c(-Inf, rho_lim[1], -Inf), upper = c(Inf, rho_lim[2], Inf), method = "L-BFGS-B"), silent = TRUE)',
      '  if (!inherits(o0, "try-error")) keep_better(i, c(o0$par[1], o0$par[2], 0, o0$par[3]))'] : [], [
      '}',
      'p_page <- 1 - pchisq(2 * (fit$loglik1[ord] - loglik2), df = 1)',
      'report <- function(title, p) {',
      '  s <- which(p > fit$sign.rsb)[1]  # the first point without residual selection bias',
      '  cat("\\n", title, "\\n", sep = "")',
      '  if (is.na(s)) return(cat("  no adjusted estimate: every point shows residual selection bias\\n"))',
      '  z <- qnorm(1 - (1 - fit$level.ma) / 2)',
      '  cat(sprintf("  adjusted estimate %.6f, SE %.6f, CI %.6f to %.6f\\n", fit$TE.slope[s], fit$seTE.slope[s],',
      '              fit$TE.slope[s] - z * fit$seTE.slope[s], fit$TE.slope[s] + z * fit$seTE.slope[s]))',
      '  cat(sprintf("  gamma0 %.4f, gamma1 %.4f, p for residual selection bias %.4f\\n", g0[ord[s]], g1[ord[s]], p[s]))',
      '}',
      'report("Result shown on the page (extra start, better likelihood kept)", p_page)',
      'report("metasens::copas() with these settings (one start)", fit$pval.rsb)',
      'if (interactive()) plot(fit)',
      'sessionInfo()',
      ''
    ]).join('\n');
  }

  return { parseSettings: parseSettings, engineArgs: engineArgs, noContourReason: noContourReason,
           rScript: rScript, rString: rString, NAMES: NAMES, LIMIT: LIMIT };
});
