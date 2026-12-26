/* proportion-ma/r-script.js — "Export self-checking R script".
 * Builds an R script that refits the analysis shown on the page with metafor (escalc + rma) and compares every
 * displayed number with the page values recorded in the script. Pure function: window.AlmPropMaRScript.build(details)
 * (also module.exports for node tests). `details` is the page's own validation snapshot (index.html _validationDetails):
 * { values, yi, vi, studies:[{label,x,n,lo,hi}] } — the numbers of the last successful run, never re-derived here.
 */
(function (global) {
  'use strict';
  function rString(s) {
    var out = '"';
    for (var i = 0; i < s.length; i++) {
      var cp = s.codePointAt(i);
      if (cp > 0xFFFF) i++;
      var ch = String.fromCodePoint(cp);
      if (ch === '\\') out += '\\\\';
      else if (ch === '"') out += '\\"';
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (cp < 0x20 || cp === 0x7F) out += '\\x' + ('0' + cp.toString(16)).slice(-2);
      else if (cp > 0x7E) out += cp > 0xFFFF ? '\\U{' + cp.toString(16) + '}' : '\\u{' + cp.toString(16) + '}';
      else out += ch;
    }
    return out + '"';
  }
  function rNum(x) { return (typeof x === 'number' && Number.isFinite(x)) ? x.toPrecision(17) : 'NA'; }
  var MEASURE = { ft: 'PFT', logit: 'PLO', raw: 'PR' };

  function build(d) {
    if (!d || !d.values || !d.studies || d.studies.length < 2) return null;
    var v = d.values, st = d.studies;
    var vec = function (f) { return 'c(' + st.map(f).join(', ') + ')'; };
    var pageNum = function (pairs) {
      return 'c(' + pairs.map(function (p) { return '`' + p[0] + '` = ' + rNum(p[1]); }).join(', ') + ')';
    };
    var L = [];
    L.push('# Self-checking R script exported by allmeta proportion-ma.');
    L.push('# It refits the analysis shown on the page with metafor (escalc + rma) and compares every number with the');
    L.push('# page values recorded below. Requires the metafor package (validated against 5.2-1).');
    L.push('# Tolerance 1e-6 relative to max(1, |R value|) (the tau2 estimators are iterative; the closed-form quantities agree far closer).');
    L.push('# Conventions that are the page\'s own, written out here so the check is exact:');
    L.push('#  * I2 = 100 (Q - df) / Q when Q > df, else 0 (Higgins-Thompson, from the fixed-effect Q); metafor\'s rma() I2 is tau2-based and differs for PM/REML/ML.');
    L.push('#  * The 95% prediction interval uses t with k - 1 df on the transformed scale (Cochrane Handbook v6.5), only for k >= 3; metafor\'s predict() uses z.');
    L.push('#  * Freeman-Tukey back-transformation uses the harmonic mean of the study sizes; the raw scale is clipped to [0, 1].');
    L.push('if (!requireNamespace("metafor", quietly = TRUE)) stop("Please install the metafor package: install.packages(\\"metafor\\")")');
    L.push('library(metafor)');
    L.push('dat <- data.frame(');
    L.push('  study = ' + vec(function (r) { return rString(String(r.label)); }) + ',');
    L.push('  xi = ' + vec(function (r) { return r.x; }) + ',');
    L.push('  ni = ' + vec(function (r) { return r.n; }) + ',');
    L.push('  stringsAsFactors = FALSE)');
    L.push('trans <- ' + rString(v.transform) + '   # ft = PFT, logit = PLO, raw = PR');
    L.push('tau_method <- ' + rString(v.tauEstimator) + '   # FE = fixed effect');
    L.push('measure <- c(ft = "PFT", logit = "PLO", raw = "PR")[[trans]]');
    L.push('# Logit and raw: 0.5 continuity correction only for studies with 0 events or all events (add = 1/2, to = "only0").');
    L.push('# Freeman-Tukey: no correction (the transformation is defined at 0 and n).');
    L.push('es <- escalc(measure = measure, xi = xi, ni = ni, data = dat, add = if (trans == "ft") 0 else 1/2, to = "only0")');
    L.push('# Tightened convergence settings so the iterative tau2 estimators (PM, REML, ML) are compared at their exact solution.');
    L.push('fit <- rma(yi, vi, data = es, method = tau_method, test = "z", slab = study,');
    L.push('           control = list(threshold = 1e-12, tol = 1e-12, maxiter = 1000))');
    L.push('print(fit)');
    L.push('k <- fit$k; df <- k - 1');
    L.push('mu <- as.numeric(fit$beta); se <- fit$se');
    L.push('tau2 <- if (tau_method == "FE") 0 else fit$tau2');
    L.push('Q <- fit$QE');
    L.push('i2 <- if (Q > df) 100 * (Q - df) / Q else 0');
    L.push('zc <- qnorm(0.975)');
    L.push('lo <- mu - zc * se; hi <- mu + zc * se');
    L.push('tc <- qt(0.975, df); sepred <- sqrt(tau2 + se^2)');
    L.push('pilo <- if (k >= 3) mu - tc * sepred else NA_real_; pihi <- if (k >= 3) mu + tc * sepred else NA_real_');
    L.push('nH <- k / sum(1 / dat$ni)');
    L.push('back <- switch(trans,');
    L.push('  ft = function(x) transf.ipft.hm(x, targs = list(ni = dat$ni)),');
    L.push('  logit = function(x) transf.ilogit(x),');
    L.push('  raw = function(x) pmin(1, pmax(0, x)))');
    L.push('rvals <- c(mu_re = mu, seRE = se, tau2 = tau2, Q = Q, df = df, i2 = i2,');
    L.push('  poolP = if (trans == "raw") mu else back(mu), poolLo = back(lo), poolHi = back(hi),');
    L.push('  poolPiLo = if (k >= 3) back(pilo) else NA_real_, poolPiHi = if (k >= 3) back(pihi) else NA_real_)');
    L.push('# Per-study Clopper-Pearson 95% limits (exact binomial).');
    L.push('cp <- t(mapply(function(x, n) binom.test(x, n)$conf.int[1:2], dat$xi, dat$ni))');
    L.push('app <- ' + pageNum([['mu_re', v.mu_re], ['seRE', v.seRE], ['tau2', v.tau2], ['Q', v.Q], ['df', v.df], ['i2', v.i2],
      ['poolP', v.poolP], ['poolLo', v.poolLo], ['poolHi', v.poolHi], ['poolPiLo', v.poolPiLo], ['poolPiHi', v.poolPiHi]]));
    L.push('app_yi <- ' + vec(function (r, i) { return rNum(d.yi[i]); }));
    L.push('app_vi <- ' + vec(function (r, i) { return rNum(d.vi[i]); }));
    L.push('app_cplo <- ' + vec(function (r) { return rNum(r.lo); }));
    L.push('app_cphi <- ' + vec(function (r) { return rNum(r.hi); }));
    L.push('page <- c(app, setNames(app_yi, paste0("yi[", seq_len(k), "]")), setNames(app_vi, paste0("vi[", seq_len(k), "]")),');
    L.push('          setNames(app_cplo, paste0("CP.lo[", seq_len(k), "]")), setNames(app_cphi, paste0("CP.hi[", seq_len(k), "]")))');
    L.push('r <- c(rvals, setNames(es$yi, paste0("yi[", seq_len(k), "]")), setNames(es$vi, paste0("vi[", seq_len(k), "]")),');
    L.push('        setNames(cp[, 1], paste0("CP.lo[", seq_len(k), "]")), setNames(cp[, 2], paste0("CP.hi[", seq_len(k), "]")))');
    L.push('diff <- ifelse(is.na(page) & is.na(r), 0, ifelse(is.na(page) | is.na(r), Inf, abs(page - r) / pmax(1, abs(r))))');
    L.push('cmp <- data.frame(quantity = names(page), page = format(page, digits = 15), R = format(r, digits = 15),');
    L.push('                  difference = signif(diff, 3), result = ifelse(diff <= 1e-6, "PASS", "FAIL"), row.names = NULL)');
    L.push('print(cmp, right = FALSE)');
    L.push('cat("metafor", as.character(packageVersion("metafor")), "|", R.version.string, "\\n")');
    L.push('cat(sprintf("ALLMETA-CHECK %s: %d/%d quantities agree with the page at 1e-6\\n", if (all(cmp$result == "PASS")) "PASS" else "FAIL", sum(cmp$result == "PASS"), nrow(cmp)))');
    return L.join('\n') + '\n';
  }
  var api = { build: build, rString: rString, rNum: rNum, MEASURE: MEASURE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmPropMaRScript = api;
})(typeof window !== 'undefined' ? window : globalThis);
