/* Proportion MA: build a standalone metafor script that reproduces the page's current analysis
 * (the studies, transformation and tau^2 estimator of the last run) and checks every number the page shows
 * against R: the per-study proportions, Clopper-Pearson limits and weights, and the pooled values.
 *   transformation  logit -> escalc(measure = "PLO"), freeman-tukey -> "PFT" (add = 0), raw -> "PR"; logit and raw
 *                   use add = 1/2, to = "only0" (boundary-only continuity correction, as the page)
 *   model           rma(method = <the page's estimator>, test = "z"); prediction interval mu +/- t(k-1) sqrt(tau2 + se^2)
 *                   (Cochrane Handbook v6.5, as the page; only for k >= 3)
 * The script ends with "ALL n/n app values reproduced" or stops with "FAIL m/n app values differ".
 */
(function (global) {
  'use strict';
  var MEASURE = { logit: 'PLO', ft: 'PFT', raw: 'PR' };
  function num(x) {
    if (x === null || x === undefined) return 'NA';
    if (!Number.isFinite(x)) throw new Error('Non-finite app value cannot be exported to R');
    return String(x); // shortest round-trip representation: exact double
  }
  function rstr(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t]/g, ' ') + '"'; }
  function vec(a, f) { return 'c(' + a.map(f || num).join(', ') + ')'; }

  // state: { transform, tauEstimator, studies: [{label, x, n, p, lo, hi, rel}], values: {...propma-results-v1 + piLo...}, version }
  function build(state) {
    if (!state || !state.values || !state.studies || !state.studies.length) throw new Error('Run the analysis first');
    var v = state.values, S = state.studies, measure = MEASURE[state.transform];
    if (!measure) throw new Error('Unknown transformation: ' + state.transform);
    if (['PM', 'DL', 'REML', 'ML', 'FE'].indexOf(state.tauEstimator) < 0) throw new Error('Unknown tau2 estimator: ' + state.tauEstimator);
    var L = [], p = function (s) { L.push(s); };
    p('# Proportion MA (allmeta) - R script reproducing the analysis on screen' + (state.version ? ' (allmeta ' + state.version + ')' : '') + '.');
    p('# Needs the metafor package. It refits the studies, transformation and tau^2 estimator of the last run,');
    p('# prints the R results and compares every app value embedded below with R.');
    p('library(metafor)');
    p('');
    p('dat <- data.frame(');
    p('  study = ' + vec(S, function (s) { return rstr(s.label); }) + ',');
    p('  xi = ' + vec(S, function (s) { return num(s.x); }) + ',');
    p('  ni = ' + vec(S, function (s) { return num(s.n); }) + ',');
    p('  stringsAsFactors = FALSE)');
    p('measure <- ' + rstr(measure) + '   # ' + { PLO: 'logit', PFT: 'Freeman-Tukey double arcsine', PR: 'raw proportion' }[measure]);
    p('method <- ' + rstr(state.tauEstimator) + '    # tau^2 estimator');
    p('');
    if (measure === 'PFT') {
      p('# Freeman-Tukey needs no continuity correction (the transform is finite at xi = 0 and xi = ni)');
      p('dat <- escalc(measure = measure, xi = xi, ni = ni, data = dat, add = 0)');
    } else {
      p('# 0.5 is added to xi and 1 to ni only for studies with xi = 0 or xi = ni (Cochrane Handbook 10.4.4)');
      p('dat <- escalc(measure = measure, xi = xi, ni = ni, data = dat, add = 1/2, to = "only0")');
    }
    if (state.tauEstimator === 'PM') {
      p('# Paule-Mandel: rma(method = "PM") stops its root search early (tau^2 off in the 5th digit on some data), so the');
      p('# estimating equation Q(tau^2) = k - 1 is solved to full precision and handed to rma() as a fixed tau^2.');
      p('pm_tau2 <- function(y, v) {');
      p('  k <- length(y)');
      p('  f <- function(t) { w <- 1 / (v + t); sum(w * (y - sum(w * y) / sum(w))^2) - (k - 1) }');
      p('  if (f(0) <= 0) return(0)');
      p('  hi <- max(1, 2 * sum((y - mean(y))^2)); while (f(hi) > 0) hi <- 2 * hi');
      p('  uniroot(f, c(0, hi), tol = 1e-15 * hi)$root');
      p('}');
      p('res <- rma(yi, vi, data = dat, tau2 = pm_tau2(dat$yi, dat$vi), test = "z")');
    } else {
      p('res <- rma(yi, vi, data = dat, method = method, test = "z",');
      p('            control = list(threshold = 1e-10, maxiter = 1000))');
    }
    p('print(res)');
    p('');
    p('k <- res$k; z <- qnorm(0.975)');
    p('mu <- as.numeric(res$beta); se <- res$se');
    if (measure === 'PLO') p('back <- function(y) transf.ilogit(y)');
    else if (measure === 'PFT') {
      p('nH <- k / sum(1 / dat$ni)   # harmonic mean of the study sizes: the back-transformation has no single well-defined value (Schwarzer 2019)');
      p('back <- function(y) transf.ipft.hm(y, targs = list(ni = nH))');
    } else p('back <- function(y) y   # the raw scale is clipped to [0, 1] below');
    p('lim <- function(y) ' + (measure === 'PR' ? 'pmin(1, pmax(0, y))' : 'back(y)'));
    p('est <- if (measure == "PR") mu else back(mu)');
    p('ci <- lim(c(mu - z * se, mu + z * se))');
    p('pint <- if (k >= 3) lim(mu + c(-1, 1) * qt(0.975, k - 1) * sqrt(res$tau2 + se^2)) else c(NA_real_, NA_real_)');
    p('W <- 1 / (dat$vi + res$tau2)');
    p('cp <- t(mapply(function(x, n) binom.test(x, n)$conf.int, dat$xi, dat$ni))   # Clopper-Pearson');
    p('');
    p('# ---- app values (embedded) vs R ----');
    var rows = [], PI = v.poolPiLo !== null && v.poolPiLo !== undefined;
    function add(name, app, r, tol) { rows.push({ name: name, app: app, r: r, tol: tol }); }
    var iter = state.tauEstimator === 'PM' || state.tauEstimator === 'REML' || state.tauEstimator === 'ML';
    var tt = iter ? '1e-6' : '1e-9';
    p('chk <- data.frame(name = character(), app = numeric(), R = numeric(), tol = numeric(), stringsAsFactors = FALSE)');
    p('add <- function(name, app, r, tol) chk[nrow(chk) + 1, ] <<- list(name, app, r, tol)');
    p('add("k", ' + num(v.k) + ', k, 0)');
    p('add("pooled (transformed scale)", ' + num(v.mu_re) + ', mu, ' + tt + ')');
    p('add("SE (transformed scale)", ' + num(v.seRE) + ', se, ' + tt + ')');
    p('add("tau2", ' + num(v.tau2) + ', res$tau2, ' + tt + ')');
    p('add("Q", ' + num(v.Q) + ', res$QE, 1e-9)');
    p('add("df", ' + num(v.df) + ', k - 1, 0)');
    p('add("I2 (Q-based, %)", ' + num(v.i2) + ', max(0, 100 * (res$QE - (k - 1)) / res$QE), 1e-9)');
    p('add("pooled proportion", ' + num(v.poolP) + ', est, ' + tt + ')');
    p('add("pooled lower", ' + num(v.poolLo) + ', ci[1], ' + tt + ')');
    p('add("pooled upper", ' + num(v.poolHi) + ', ci[2], ' + tt + ')');
    if (PI) {
      p('add("prediction lower", ' + num(v.poolPiLo) + ', pint[1], ' + tt + ')');
      p('add("prediction upper", ' + num(v.poolPiHi) + ', pint[2], ' + tt + ')');
    }
    p('app_p <- ' + vec(S, function (s) { return num(s.p); }));
    p('app_lo <- ' + vec(S, function (s) { return num(s.lo); }));
    p('app_hi <- ' + vec(S, function (s) { return num(s.hi); }));
    p('app_rel <- ' + vec(S, function (s) { return num(s.rel); }));
    p('for (i in seq_len(k)) {');
    p('  add(paste0("study ", i, " proportion"), app_p[i], dat$xi[i] / dat$ni[i], 1e-12)');
    p('  add(paste0("study ", i, " Clopper-Pearson lower"), app_lo[i], cp[i, 1], 1e-8)');
    p('  add(paste0("study ", i, " Clopper-Pearson upper"), app_hi[i], cp[i, 2], 1e-8)');
    p('  add(paste0("study ", i, " weight %"), app_rel[i], 100 * W[i] / sum(W), ' + tt + ')');
    p('}');
    p('chk$diff <- abs(chk$app - chk$R) / pmax(1, abs(chk$R))');
    p('chk$ok <- chk$diff <= chk$tol');
    p('print(chk, digits = 10, row.names = FALSE)');
    p('if (all(chk$ok)) {');
    p('  cat(sprintf("ALL %d/%d app values reproduced\\n", nrow(chk), nrow(chk)))');
    p('} else {');
    p('  stop(sprintf("FAIL %d/%d app values differ from R", sum(!chk$ok), nrow(chk)))');
    p('}');
    return L.join('\n') + '\n';
  }
  var api = { build: build, MEASURE: MEASURE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmPropMaR = api;
})(typeof window !== 'undefined' ? window : globalThis);
