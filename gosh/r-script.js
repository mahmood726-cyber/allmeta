/* GOSH: build a standalone metafor script that reproduces the page's current analysis (the studies and pooling model
 * of the last run) and checks the subset summary the page shows (number of subsets, median estimate, median I2,
 * minimum, maximum and quartiles of the pooled estimate) against metafor::gosh().
 *   model     FE -> rma(method = "FE"), DL -> rma(method = "DL")
 *   subsets   every non-empty subset (2^k - 1, single studies included, as the page and gosh() do) when the page
 *             enumerated them all; I2 is the page's Q-based form 100 (Q - df) / Q (0 for one study).
 *   A sampled preview (k > 15, not yet enumerated) uses the page's own random draws, which R cannot repeat: the script
 *   then prints R's exact summary beside the page's and says they are expected to differ by sampling error only.
 * The script ends with "ALL n/n app values reproduced" or stops with "FAIL m/n app values differ".
 */
(function (global) {
  'use strict';
  function num(x) {
    if (x === null || x === undefined) return 'NA';
    if (!Number.isFinite(x)) throw new Error('Non-finite app value cannot be exported to R');
    return String(x);
  }
  function rstr(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t]/g, ' ') + '"'; }
  function vec(a, f) { return 'c(' + a.map(f || num).join(', ') + ')'; }

  // state: { results: the page's last results (gosh-results-v1), version }
  function build(state) {
    var r = state && state.results;
    if (!r || !r.studies || !r.studies.length) throw new Error('Run the analysis first');
    if (r.model !== 'FE' && r.model !== 'DL') throw new Error('Unknown pooling model: ' + r.model);
    var S = r.studies, exact = !r.sampled, k = S.length, L = [], p = function (s) { L.push(s); };
    p('# GOSH plot (allmeta) - R script reproducing the analysis on screen' + (state.version ? ' (allmeta ' + state.version + ')' : '') + '.');
    p('# Needs the metafor package. It refits the studies and pooling model of the last run, enumerates the subsets with');
    p('# metafor::gosh() and compares the subset summary of the app (embedded below) with R.');
    p('library(metafor)');
    p('');
    p('dat <- data.frame(');
    p('  study = ' + vec(S, function (s) { return rstr(s.label); }) + ',');
    p('  yi = ' + vec(S, function (s) { return num(s.te); }) + ',');
    p('  sei = ' + vec(S, function (s) { return num(s.se); }) + ',');
    p('  stringsAsFactors = FALSE)');
    p('model <- ' + rstr(r.model) + '   # "FE" fixed effect, "DL" random effects (DerSimonian-Laird)');
    p('res <- rma(yi, sei = sei, data = dat, method = model)');
    p('print(res)');
    p('k <- res$k');
    p('');
    p('# every non-empty subset (single studies included) when 2^k - 1 <= 1,000,000, as the page for k <= 15 and its exact mode');
    p('nsub <- 2^k - 1');
    p('if (nsub <= 1e6) {');
    p('  g <- gosh(res, subsets = nsub, progbar = FALSE)');
    p('} else {');
    p('  set.seed(1); g <- gosh(res, subsets = ' + (exact ? '1e5' : String(r.n_subsets)) + ', progbar = FALSE)   # k is too large to enumerate in R: random subsets');
    p('}');
    p('sub <- g$res');
    p('# the page reports the Q-based I2, 100 (Q - df) / Q, and 0 for a single study');
    p('sub$I2q <- ifelse(sub$QE > sub$k - 1, 100 * (sub$QE - (sub$k - 1)) / sub$QE, 0)');
    p('q7 <- function(x, p) as.numeric(quantile(x, p, type = 7))   # R default, as the page');
    p('rr <- c(n = nrow(sub), median_est = q7(sub$estimate, 0.5), median_i2 = q7(sub$I2q, 0.5), min_est = min(sub$estimate),');
    p('        max_est = max(sub$estimate), q25_est = q7(sub$estimate, 0.25), q75_est = q7(sub$estimate, 0.75))');
    p('app <- c(n = ' + num(r.n_subsets) + ', median_est = ' + num(r.median_est) + ', median_i2 = ' + num(r.median_i2) + ', min_est = ' + num(r.min_est) + ',');
    p('         max_est = ' + num(r.max_est) + ', q25_est = ' + num(r.q25_est) + ', q75_est = ' + num(r.q75_est) + ')');
    p('chk <- data.frame(name = names(app), app = as.numeric(app), R = as.numeric(rr[names(app)]), stringsAsFactors = FALSE)');
    p('chk$diff <- abs(chk$app - chk$R) / pmax(1, abs(chk$R))');
    if (exact) {
      p('# the page enumerated all 2^k - 1 subsets: only a complete enumeration in R is comparable');
      p('comparable <- nsub <= 1e6');
      p('chk$tol <- ifelse(chk$name == "n", 0, 1e-9)');
      p('chk$ok <- chk$diff <= chk$tol');
      p('print(chk, digits = 10, row.names = FALSE)');
      p('if (!comparable) {');
      p('  cat("k is too large for R to enumerate every subset here; the line above compares random subsets and is not checked.\\n")');
      p('} else if (all(chk$ok)) {');
      p('  cat(sprintf("ALL %d/%d app values reproduced\\n", nrow(chk), nrow(chk)))');
      p('} else {');
      p('  stop(sprintf("FAIL %d/%d app values differ from R", sum(!chk$ok), nrow(chk)))');
      p('}');
    } else {
      p('print(chk, digits = 10, row.names = FALSE)');
      p('cat("The page showed a random preview (' + r.n_subsets + ' draws) whose subsets R cannot repeat; the differences above are sampling error,\\n",');
      p('    "not a failed check. Use the page\'s exact mode (all 2^k - 1 subsets) for a value-by-value comparison.\\n")');
    }
    return L.join('\n') + '\n';
  }
  var api = { build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmGoshR = api;
})(typeof window !== 'undefined' ? window : globalThis);
