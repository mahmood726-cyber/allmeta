/* gosh/r-script.js — "Export self-checking R script".
 * Builds an R script that enumerates every non-empty subset of the studies, fits each with metafor::rma() (fixed effect or
 * DerSimonian-Laird, as the page) and compares the subset count, the median/quartile/min/max estimate and the median I2 with
 * the page values recorded in the script. Full enumeration only (k <= 15): the sampled preview (k > 15) draws subsets with
 * the page's own seeded generator, which R cannot reproduce, so no script is built for it (see reason()).
 * Pure functions: window.AlmGoshRScript.build(lastResults) / .reason(lastResults); module.exports for node tests.
 */
(function (global) {
  'use strict';
  var LIMIT = 15;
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

  // Why no script can be built for these results, or '' when one can.
  function reason(res) {
    if (!res || !res.studies || res.studies.length < 3) return 'Run the analysis on at least 3 valid studies first.';
    if (res.studies.length > LIMIT || res.sampled || res.enumeration === 'exact-streamed')
      return 'An R script is available for up to ' + LIMIT + ' studies, where the page fits every subset. With more studies the page draws a seeded random sample (or streams an exact enumeration), which R\'s gosh() cannot repeat subset for subset: it uses its own random draws. Use "Verify in R" for the full-data fit.';
    return '';
  }

  function build(res) {
    if (reason(res)) return null;
    var st = res.studies, k = st.length;
    var vec = function (f) { return 'c(' + st.map(f).join(', ') + ')'; };
    var L = [];
    L.push('# Self-checking R script exported by Ahmadmeta gosh.');
    L.push('# It fits every non-empty subset of the ' + k + ' studies (' + (Math.pow(2, k) - 1) + ' subsets, a single study included) with metafor::rma()');
    L.push('# and compares the subset count and the median, quartiles, minimum and maximum of the pooled estimate and the');
    L.push('# median I2 with the page values recorded below. Requires the metafor package (validated against 5.2-1).');
    L.push('# Tolerance 1e-9 relative to max(1, |R value|). I2 is the page\'s Higgins-Thompson form 100 (Q - df) / Q when Q > df, else 0,');
    L.push('# from the fixed-effect Q of each subset. The fits take a while for k near 15 (one rma() call per subset).');
    L.push('if (!requireNamespace("metafor", quietly = TRUE)) stop("Please install the metafor package: install.packages(\\"metafor\\")")');
    L.push('library(metafor)');
    L.push('dat <- data.frame(');
    L.push('  study = ' + vec(function (r) { return rString(String(r.label)); }) + ',');
    L.push('  yi = ' + vec(function (r) { return rNum(r.te); }) + ',');
    L.push('  sei = ' + vec(function (r) { return rNum(r.se); }) + ',');
    L.push('  stringsAsFactors = FALSE)');
    L.push('model <- ' + rString(res.model) + '   # FE = fixed effect, DL = DerSimonian-Laird random effects');
    L.push('k <- nrow(dat)');
    L.push('nsub <- 2^k - 1');
    L.push('est <- numeric(nsub); i2 <- numeric(nsub)');
    L.push('for (m in seq_len(nsub)) {');
    L.push('  keep <- bitwAnd(m, 2^(seq_len(k) - 1)) > 0');
    L.push('  f <- rma(yi = dat$yi[keep], sei = dat$sei[keep], method = model, test = "z")');
    L.push('  est[m] <- as.numeric(f$beta)');
    L.push('  df <- sum(keep) - 1');
    L.push('  i2[m] <- if (df > 0 && f$QE > df) 100 * (f$QE - df) / f$QE else 0');
    L.push('}');
    L.push('rvals <- c(n_subsets = nsub, median_est = median(est), median_i2 = median(i2), min_est = min(est), max_est = max(est),');
    L.push('           q25_est = unname(quantile(est, 0.25, type = 7)), q75_est = unname(quantile(est, 0.75, type = 7)))');
    L.push('page <- c(n_subsets = ' + res.n_subsets + ', median_est = ' + rNum(res.median_est) + ', median_i2 = ' + rNum(res.median_i2) +
      ', min_est = ' + rNum(res.min_est) + ', max_est = ' + rNum(res.max_est) + ', q25_est = ' + rNum(res.q25_est) + ', q75_est = ' + rNum(res.q75_est) + ')');
    L.push('diff <- abs(page - rvals) / pmax(1, abs(rvals))');
    L.push('cmp <- data.frame(quantity = names(page), page = format(page, digits = 15), R = format(rvals, digits = 15),');
    L.push('                  difference = signif(diff, 3), result = ifelse(diff <= 1e-9, "PASS", "FAIL"), row.names = NULL)');
    L.push('print(cmp, right = FALSE)');
    L.push('cat("metafor", as.character(packageVersion("metafor")), "|", R.version.string, "\\n")');
    L.push('cat(sprintf("ALLMETA-CHECK %s: %d/%d quantities agree with the page at 1e-9\\n", if (all(cmp$result == "PASS")) "PASS" else "FAIL", sum(cmp$result == "PASS"), nrow(cmp)))');
    return L.join('\n') + '\n';
  }
  var api = { build: build, reason: reason, rString: rString, rNum: rNum, LIMIT: LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmGoshRScript = api;
})(typeof window !== 'undefined' ? window : globalThis);
