/* p-curve/rcheck.js — "Download R script" and "Verify in R (WebR)" for p-curve.
 *
 * Both controls use ONE script, generated from the inputs of the LAST analysis
 * shown on the page (window._almLastPcurve()), so R recomputes exactly what the
 * page displays. The script prints every displayed quantity next to the page's
 * value and |difference|, then an honest `MATCH n/n` or `MISMATCH m/n` line.
 * Tolerance per quantity = half a unit of the page's displayed precision
 * (fmt(x, 2) -> 0.005, fmt(x, 3) -> 0.0005; counts are compared exactly).
 *
 * R reference (as in the P25 validation): base-R p-curve formulas (Simonsohn et
 * al. 2014; p-curve app 4.x) and puniform 0.2.8 for p-uniform. puniform is not in
 * the pinned same-origin WebR repository, so in the browser the five p-uniform
 * quantities are reported as NOT CHECKED (never as a pass); the downloaded
 * script checks them in desktop R with puniform installed.
 * WebR is the unchanged shared/webr-runner.js (window.AlmWebR.runR).
 */
(function (global) {
  "use strict";
  function rnum(x) { return (typeof x === "number" && Number.isFinite(x)) ? String(x) : "NA"; }

  // Which test family the LAST analysis used: run() stores it in flat_family.
  function familyOf(A) {
    var m = /^non-central t, df=(\d+)$/.exec(String(A.flat_family || ""));
    return m ? { t: true, df: parseInt(m[1], 10) } : { t: false, df: null };
  }

  // Binomial tests and power (displayed in both modes), and - only when displayed - the half-curve allmeta extension.
  function newRows(A) {
    if (!A || A.binom_k25 === undefined) return [];
    var rows = [["binom_k25", A.binom_k25, 0], ["binom_share", A.binom_share, 0.0005], ["binom_exp33", A.binom_exp33, 0.0005],
      ["binom_skew_p", A.binom_skew_p, 0.0005], ["binom_flat_p", A.binom_flat_p, 0.0005],
      ["power_hat", A.power_hat, 0.005], ["power_lb", A.power_lb, 0.0005], ["power_ub", A.power_ub, 0.0005]];
    if (A.ext_binom_kh !== undefined) rows.push(["ext_binom_kh", A.ext_binom_kh, 0], ["ext_binom_kq", A.ext_binom_kq, 0],
      ["ext_binom_half_skew_p", A.ext_binom_half_skew_p, 0.0005], ["ext_binom_half_flat_p", A.ext_binom_half_flat_p, 0.0005]);
    return rows;
  }
  // R: noncentral upper tails as Poisson mixtures of central tails (base R), per distinct result.
  function distR(L) {
    L.push("# Non-central upper tails S(x; l): F(d1, d2), or chi-squared(d1) where d2 is NA. Mixture of central tails,");
    L.push("#   so that a small S keeps its relative accuracy (pf/pt with ncp compute it as 1 - lower).");
    L.push("S <- function(x, d1, d2, l) {");
    L.push("  if (is.na(d2) && d1 == 1) return(pnorm(sqrt(x) - sqrt(l), lower.tail = FALSE) + pnorm(-sqrt(x) - sqrt(l)))");
    L.push("  j <- if (l > 0) qpois(1e-30, l / 2):max(50, qpois(1e-30, l / 2, lower.tail = FALSE)) else 0");
    L.push("  w <- dpois(j, l / 2)");
    L.push("  if (is.na(d2)) sum(w * pchisq(x, d1 + 2 * j, lower.tail = FALSE)) else sum(w * pbeta(d2 / (d2 + d1 * x), d2 / 2, d1 / 2 + j))");
    L.push("}");
    L.push("critx <- function(a, d1, d2) if (is.na(d2)) qchisq(a, d1, lower.tail = FALSE) else qf(a, d1, d2, lower.tail = FALSE)");
    L.push("lam <- function(w, d1, d2) {   # non-centrality giving power w at alpha = .05; NA above 1e9, as the page");
    L.push("  cc <- critx(0.05, d1, d2); hi <- 8");
    L.push("  while (hi < 1e9 && S(cc, d1, d2, hi) < w) hi <- min(1e9, 2 * hi)");
    L.push("  if (S(cc, d1, d2, hi) < w) return(NA)");
    L.push("  uniroot(function(l) S(cc, d1, d2, l) - w, c(0, hi), tol = 1e-13 * hi)$root");
    L.push("}");
    L.push("zq <- function(q) ifelse(q <= 0.5, qnorm(pmax(q, 2.220446049250313e-16), lower.tail = FALSE), qnorm(pmax(1 - q, 2.2e-16)))   # from the smaller tail");
    L.push("key <- paste(d1, d2, x); first <- which(!duplicated(key)); of <- match(key, key[first])");
    L.push("ckey <- paste(d1, d2)[first]; cfirst <- which(!duplicated(ckey)); cof <- match(ckey, ckey[cfirst])");
    L.push("lams <- function(w) vapply(first[cfirst], function(i) as.numeric(lam(w, d1[i], d2[i])), 0)[cof]   # per distinct result");
    L.push("tails <- function(f, l) vapply(seq_along(first), function(i) if (is.na(l[i])) NA_real_ else f(first[i], l[i]), 0)[of]");
    L.push("Scrit <- function(a, l) tails(function(i, li) S(critx(a, d1[i], d2[i]), d1[i], d2[i], li), l)");
  }
  function binpowR(L, A) {
    L.push("# Binomial tests and power, as the dmetar port of p-curve app 4.052 (p-curve's 90% interval: percentiles .05 and .95)");
    L.push("l33 <- lams(1/3); s25 <- Scrit(0.025, l33); k25 <- sum(p < 0.025); prob <- 3 * s25");
    L.push("ppb <- function(m, pr) { if (anyNA(pr)) return(NA); d <- 1; for (q in pr) d <- c(d * (1 - q), 0) + c(0, d * q); sum(d[seq_len(m + 1)]) }   # Poisson-binomial");
    L.push("pflat <- function(m, pr) if (!anyNA(pr) && length(unique(pr)) == 1) pbinom(m, length(pr), pr[1]) else ppb(m, pr)");
    L.push("r[\"binom_k25\"] <- k25; r[\"binom_share\"] <- k25 / k; r[\"binom_exp33\"] <- mean(prob)");
    L.push("r[\"binom_skew_p\"] <- pbinom(k25 - 1, k, 0.5, lower.tail = FALSE); r[\"binom_flat_p\"] <- pflat(k25, prob)");
    if (A.ext_binom_kh !== undefined) {
      L.push("# Half-curve binomial tests: an allmeta extension, not part of the p-curve app");
      L.push("kq <- sum(p < 0.0125); r[\"ext_binom_kh\"] <- kh; r[\"ext_binom_kq\"] <- kq");
      L.push("r[\"ext_binom_half_skew_p\"] <- if (kh) pbinom(kq - 1, kh, 0.5, lower.tail = FALSE) else NA");
      L.push("r[\"ext_binom_half_flat_p\"] <- if (kh) pflat(kq, (Scrit(0.0125, l33) / s25)[p < 0.025]) else NA");
    }
    L.push("gw <- function(w) { l <- lams(w); sum(zq(tails(function(i, li) S(x[i], d1[i], d2[i], li), l) / w)) / sqrt(k) }");
    L.push("r[c(\"power_hat\", \"power_lb\", \"power_ub\")] <- NA");
    L.push("if (!anyNA(lams(0.99))) {");
    L.push("  grid <- c(0.051, (6:99) / 100); gg <- vapply(grid, gw, 0); best <- which.min(abs(gg))");
    L.push("  r[\"power_hat\"] <- if (best == 1) 0.05 else grid[best]");
    L.push("  bnd <- function(pc) { v <- NA");
    L.push("    if (pnorm(gg[1]) <= pc) v <- 0.05");
    L.push("    if (pnorm(gg[95]) >= pc) v <- 0.99");
    L.push("    if (pnorm(gg[1]) > pc && pnorm(gg[95]) < pc) v <- tryCatch(uniroot(function(w) gw(w) - qnorm(pc), c(0.0501, 0.99), tol = 1e-10)$root, error = function(e) NA)");
    L.push("    v }");
    L.push("  r[\"power_lb\"] <- bnd(0.95); r[\"power_ub\"] <- bnd(0.05)");
    L.push("}");
  }
  function reportR(L) {
    L.push("");
    L.push("check <- names(page); if (!have_pu) check <- setdiff(check, pu_names)");
    L.push("ok <- logical(0)");
    L.push("cat(sprintf(\"%-13s %20s %20s %10s  %s\\n\", \"quantity\", \"page\", \"R\", \"|diff|\", \"\"))");
    L.push("for (q in check) {");
    L.push("  a <- page[[q]]; b <- r[[q]]");
    L.push("  good <- if (is.na(a) || is.na(b)) (is.na(a) && is.na(b)) else abs(a - b) <= tol[[q]]");
    L.push("  ok[q] <- good");
    L.push("  cat(sprintf(\"%-13s %20.12g %20.12g %10.3g  %s\\n\", q, a, b, if (is.na(a) || is.na(b)) NA else abs(a - b), if (good) \"ok\" else \"DIFFERS\"))");
    L.push("}");
    L.push("if (!have_pu) cat(\"NOT CHECKED: \", paste(pu_names, collapse = \", \"), \" -- package puniform is not installed in this R\\n\", sep = \"\")");
    L.push("cat(R.version.string, if (have_pu) paste0(\"; puniform \", packageVersion(\"puniform\")) else \"; puniform not installed\", \"\\n\", sep = \"\")");
    L.push("n <- length(ok); m <- sum(ok)");
    L.push("cat(if (m == n && n > 0) sprintf(\"MATCH %d/%d\", m, n) else sprintf(\"MISMATCH %d/%d\", m, n),");
    L.push("    if (!have_pu) sprintf(\" (%d p-uniform quantities NOT CHECKED: package puniform not available)\", length(pu_names)) else \"\", \"\\n\", sep = \"\")");
  }
  function pageVectors(L, page) {
    L.push("# Values the page displayed (full precision), and display tolerances");
    L.push("page <- c(" + page.map(function (r) { return r[0] + " = " + rnum(r[1]); }).join(",\n          ") + ")");
    L.push("tol  <- c(" + page.map(function (r) { return r[0] + " = " + String(r[2]); }).join(", ") + ")");
    L.push("");
  }

  // Statistics mode: the script carries every entered result and recomputes p, the p-curve block and (signed) p-uniform.
  function buildStat(A) {
    if (!A.pcurve_status || !A.pcurve_status.ok) throw new Error("Run the analysis first (at least 3 significant results).");
    var D = 0.0005, Z = 0.005, puOk = !!(A.pu_status && A.pu_status.ok);
    var page = [["k", A.k, 0], ["fisher_chisq", A.fisher_chisq, Z], ["fisher_p", A.fisher_p, D], ["skew_full_z", A.skew_full_z, Z], ["skew_full_p", A.skew_full_p, D],
      ["skew_half_z", A.skew_half_z, Z], ["skew_half_p", A.skew_half_p, D], ["flat_full_z", A.flat_full_z, Z], ["flat_full_p", A.flat_full_p, D],
      ["flat_half_z", A.flat_half_z, Z], ["flat_half_p", A.flat_half_p, D]].concat(newRows(A));
    if (puOk) page.push(["pu_ksig", A.pu_ksig, 0], ["pu_est", A.pu_est, D], ["pu_ci_lb", A.pu_ci_lb, D], ["pu_ci_ub", A.pu_ci_ub, D], ["pu_L0", A.pu_L0, D], ["pu_pval0", A.pu_pval0, D]);
    // fixed effect and publication-bias test (pcurve-signed.js): puniform's own output of the same call
    var pbOk = !!(A.pb_status && A.pb_status.ok), PBQ = ["fe_est", "fe_se", "fe_z", "fe_pval1", "fe_ci_lb", "fe_ci_ub", "fe_Q", "fe_Qp", "pb_K", "pb_ksig", "pb_L", "pb_p"];
    if (pbOk) PBQ.forEach(function (q) { page.push([q, A[q], q === "pb_K" || q === "pb_ksig" ? 0 : D]); });
    var starOk = !!(A.star_status && A.star_status.ok);
    var vec = function (f) { return "c(" + A.entries.map(f).join(", ") + ")"; };
    var L = ["# p-curve & p-uniform: R check of the allmeta p-curve page (statistics mode)",
      "# Generated by allmeta p-curve from the results entered in the analysis shown on the page.",
      "# p-curve: base-R formulas written out below (as the dmetar port of p-curve app 4.052). p-uniform: puniform 0.2.8.",
      "# Tolerance: half a unit of the page's displayed precision. Run: Rscript pcurve-check.R", "",
      "kind <- " + vec(function (e) { return '"' + e.kind + '"'; }),
      "df1 <- " + vec(function (e) { return rnum(e.df1); }), "df2 <- " + vec(function (e) { return rnum(e.df2); }),
      "stat <- " + vec(function (e) { return rnum(e.stat); }),
      "sgn <- " + vec(function (e) { return rnum(e.sign); }) + "   # 1 = predicted direction, -1 = opposite, NA = none", ""];
    pageVectors(L, page);
    L.push("a <- abs(stat); tt <- suppressWarnings(ifelse(kind == \"r\", a * sqrt(df2 / ((1 - a) * (1 + a))), a))");
    L.push("pall <- mapply(function(kd, u, f1, f2) switch(kd, z = 2 * pnorm(u, lower.tail = FALSE), t = , r = 2 * pt(u, f2, lower.tail = FALSE),");
    L.push("  F = pf(u, f1, f2, lower.tail = FALSE), chi2 = pchisq(u, f1, lower.tail = FALSE), p = u), kind, tt, df1, df2, USE.NAMES = FALSE)");
    L.push("sig <- pall < 0.05; p <- pall[sig]; k <- length(p); half <- p[p < 0.025]; kh <- length(half)");
    L.push("# each significant result as F(d1, d2) or chi-squared(d1); z and p as chi-squared(1), t and r as F(1, df)");
    L.push("d1 <- ifelse(kind %in% c(\"z\", \"p\"), 1, df1)[sig]; d2 <- df2[sig]");
    L.push("x <- ifelse(kind == \"p\", suppressWarnings(qnorm(stat / 2, lower.tail = FALSE))^2, ifelse(kind %in% c(\"z\", \"t\", \"r\"), tt^2, stat))[sig]");
    L.push("pbound <- function(x) pmin(pmax(x, 2.2e-16), 1 - 2.2e-16)");
    L.push("stouffer <- function(pp) sum(qnorm(pp)) / sqrt(length(pp))");
    distR(L);
    L.push("r <- c()");
    L.push("r[\"k\"] <- k; r[\"fisher_chisq\"] <- -2 * sum(log(p / 0.05)); r[\"fisher_p\"] <- pchisq(r[[\"fisher_chisq\"]], 2 * k, lower.tail = FALSE)");
    L.push("r[\"skew_full_z\"] <- stouffer(pbound(20 * p)); r[\"skew_full_p\"] <- pnorm(r[[\"skew_full_z\"]])");
    L.push("r[\"skew_half_z\"] <- if (kh) stouffer(pbound(40 * half)) else NA; r[\"skew_half_p\"] <- if (kh) pnorm(r[[\"skew_half_z\"]]) else NA");
    binpowR(L, A);
    L.push("# 33%-power flatness");
    L.push("so <- tails(function(i, li) S(x[i], d1[i], d2[i], li), l33)");
    L.push("r[\"flat_full_z\"] <- sum(zq(so / Scrit(0.05, l33))) / sqrt(k); r[\"flat_full_p\"] <- pnorm(r[[\"flat_full_z\"]])");
    L.push("r[\"flat_half_z\"] <- if (kh) sum(zq((so / s25)[p < 0.025])) / sqrt(kh) else NA; r[\"flat_half_p\"] <- if (kh) pnorm(r[[\"flat_half_z\"]]) else NA");
    if (puOk || pbOk) {
      L.push("# p-uniform: puniform(yi = signed z, vi = 1, side = \"right\", method = \"P\"); fixed effect and publication-bias test from the same call");
      L.push("pu_names <- c(" + (puOk ? "\"pu_ksig\", \"pu_est\", \"pu_ci_lb\", \"pu_ci_ub\", \"pu_L0\", \"pu_pval0\"" : "") + (puOk && pbOk ? ", " : "") + (pbOk ? PBQ.map(function (q) { return '"' + q + '"'; }).join(", ") : "") + ")");
      L.push("have_pu <- suppressWarnings(requireNamespace(\"puniform\", quietly = TRUE))");
      L.push("if (have_pu) {");
      L.push("  yi <- sgn * qnorm(pall / 2, lower.tail = FALSE)");
      L.push("  pu <- puniform::puniform(yi = yi, vi = rep(1, length(yi)), side = \"right\", method = \"P\")");
      L.push("  num1 <- function(x) if (length(x) == 1 && is.numeric(x)) as.numeric(x) else NA");
      if (puOk) L.push("  r[c(\"pu_ksig\", \"pu_est\", \"pu_ci_lb\", \"pu_ci_ub\", \"pu_L0\", \"pu_pval0\")] <- c(num1(pu$ksig), num1(pu$est), num1(pu$ci.lb), num1(pu$ci.ub), num1(pu$L.0), num1(pu$pval.0))");
      if (pbOk) L.push("  r[c(" + PBQ.map(function (q) { return '"' + q + '"'; }).join(", ") + ")] <- c(num1(pu$est.fe), num1(pu$se.fe), num1(pu$zval.fe), num1(pu$pval.fe), num1(pu$ci.lb.fe), num1(pu$ci.ub.fe), num1(pu$Qstat), num1(pu$Qpval), length(yi), num1(pu$ksig), num1(pu$L.pb), num1(pu$pval.pb))");
      L.push("}");
    } else {
      L.push("# p-uniform was not computed on the page (" + String(A.pu_status && A.pu_status.code) + "), so there is nothing to check");
      L.push("have_pu <- TRUE; pu_names <- character(0); packageVersion <- function(...) \"not used\"");
    }
    if (starOk) L.push("cat(\"NOT CHECKED: the 13 p-uniform* quantities -- the page maximises in a wider search box, with tighter optimisers, than puniform::puni_star's defaults\\n\")");
    reportR(L);
    return L.join("\n") + "\n";
  }

  function buildScript(A) {
    if (A && A.mode === "stat") return buildStat(A);
    if (!A || !Array.isArray(A.p_values_used) || A.p_values_used.length < 3) {
      throw new Error("Run the analysis first (at least 3 significant p-values).");
    }
    var fam = familyOf(A);
    var page = [
      ["k", A.k, 0], ["fisher_chisq", A.fisher_chisq, 0.005], ["fisher_p", A.fisher_p, 0.0005],
      ["skew_full_z", A.skew_full_z, 0.005], ["skew_full_p", A.skew_full_p, 0.0005],
      ["skew_half_z", A.skew_half_z, 0.005], ["skew_half_p", A.skew_half_p, 0.0005],
      ["ncp33", A.ncp33, 0.005],
      ["flat_full_z", A.flat_full_z, 0.005], ["flat_full_p", A.flat_full_p, 0.0005],
      ["flat_half_z", A.flat_half_z, 0.005], ["flat_half_p", A.flat_half_p, 0.0005],
      ["pu_est", A.pu_est, 0.0005], ["pu_ci_lb", A.pu_ci_lb, 0.0005], ["pu_ci_ub", A.pu_ci_ub, 0.0005],
      ["pu_L0", A.pu_L0, 0.0005], ["pu_pval0", A.pu_pval0, 0.0005]
    ].concat(newRows(A));
    var L = [];
    L.push("# p-curve & p-uniform: R check of the allmeta p-curve page");
    L.push("# Generated by allmeta p-curve from the inputs of the analysis shown on the page.");
    L.push("# p-curve tests: base-R formulas (Simonsohn, Nelson & Simmons 2014; p-curve app 4.x),");
    L.push("#   written out below. p-uniform: puniform 0.2.8 (van Assen, van Aert & Wicherts 2015).");
    L.push("# Tolerance: half a unit of the page's displayed precision. Run: Rscript pcurve-check.R");
    L.push("");
    L.push("p <- c(" + A.p_values_used.map(rnum).join(", ") + ")   # two-sided p-values with 0 < p < .05 (as used by the page)");
    L.push("test_family <- " + (fam.t ? '"t"' : '"z"') + "   # family for the 33%-power flatness test");
    L.push("df <- " + (fam.t ? String(fam.df) : "NA") + "   # common df (t family only)");
    L.push("");
    pageVectors(L, page);
    L.push("k <- length(p); half <- p[p < 0.025]; kh <- length(half)");
    L.push("pbound <- function(x) pmin(pmax(x, 2.2e-16), 1 - 2.2e-16)   # as the p-curve app 4.x");
    L.push("stouffer <- function(pp) sum(qnorm(pp)) / sqrt(length(pp))");
    L.push("if (test_family == \"t\") {");
    L.push("  S2 <- function(x, m) pt(x, df, ncp = m, lower.tail = FALSE) + pt(-x, df, ncp = m)");
    L.push("  crit <- function(pc) qt(pc / 2, df, lower.tail = FALSE)");
    L.push("} else {");
    L.push("  S2 <- function(x, m) pnorm(x - m, lower.tail = FALSE) + pnorm(-x - m)");
    L.push("  crit <- function(pc) qnorm(pc / 2, lower.tail = FALSE)");
    L.push("}");
    L.push("r <- c()");
    L.push("r[\"k\"] <- k");
    L.push("# Right skew, Fisher (2014): chi2 = -2 sum ln(p/.05) on 2k df");
    L.push("r[\"fisher_chisq\"] <- -2 * sum(log(p / 0.05))");
    L.push("r[\"fisher_p\"] <- pchisq(r[[\"fisher_chisq\"]], 2 * k, lower.tail = FALSE)");
    L.push("# Right skew, Stouffer (app 4.x): pp = 20p (full), 40p (half, p < .025)");
    L.push("r[\"skew_full_z\"] <- stouffer(pbound(20 * p)); r[\"skew_full_p\"] <- pnorm(r[[\"skew_full_z\"]])");
    L.push("r[\"skew_half_z\"] <- if (kh) stouffer(pbound(40 * half)) else NA");
    L.push("r[\"skew_half_p\"] <- if (kh) pnorm(r[[\"skew_half_z\"]]) else NA");
    L.push("# 33%-power flatness: ncp giving two-sided power 1/3 at alpha = .05");
    L.push("ncp <- uniroot(function(m) S2(crit(0.05), m) - 1/3, c(0, 40), tol = 1e-14)$root");
    L.push("r[\"ncp33\"] <- ncp");
    L.push("r[\"flat_full_z\"] <- stouffer(pbound(1 - S2(crit(p), ncp) / S2(crit(0.05), ncp)))");
    L.push("r[\"flat_full_p\"] <- pnorm(r[[\"flat_full_z\"]])");
    L.push("r[\"flat_half_z\"] <- if (kh) stouffer(pbound(1 - S2(crit(half), ncp) / S2(crit(0.025), ncp))) else NA");
    L.push("r[\"flat_half_p\"] <- if (kh) pnorm(r[[\"flat_half_z\"]]) else NA");
    L.push("# p-uniform: puniform(yi = z, vi = 1, side = \"right\", method = \"P\"), z = qnorm(p/2, lower.tail = FALSE)");
    L.push("#   (upper-tail form: qnorm(1 - p/2) is Inf for p < ~1e-16, which made puniform return NA)");
    L.push("pu_names <- c(\"pu_est\", \"pu_ci_lb\", \"pu_ci_ub\", \"pu_L0\", \"pu_pval0\")");
    L.push("have_pu <- suppressWarnings(requireNamespace(\"puniform\", quietly = TRUE))");
    L.push("if (have_pu) {");
    L.push("  pu <- puniform::puniform(yi = qnorm(p / 2, lower.tail = FALSE), vi = rep(1, k), side = \"right\", method = \"P\")");
    L.push("  num1 <- function(x) if (length(x) == 1 && is.numeric(x)) as.numeric(x) else NA");
    L.push("  r[pu_names] <- c(num1(pu$est), num1(pu$ci.lb), num1(pu$ci.ub), num1(pu$L.0), num1(pu$pval.0))");
    L.push("}");
    if (newRows(A).length) {
      L.push("# The same results as chi-squared(1) (z) or F(1, df) (t) for the binomial tests and power");
      L.push("d1 <- rep(1, k); d2 <- rep(" + (fam.t ? "df" : "NA_real_") + ", k)");
      L.push("x <- " + (fam.t ? "qt(p / 2, df, lower.tail = FALSE)^2" : "qnorm(p / 2, lower.tail = FALSE)^2"));
      distR(L);
      binpowR(L, A);
    }
    reportR(L);
    return L.join("\n") + "\n";
  }

  function current() { return typeof global._almLastPcurve === "function" ? global._almLastPcurve() : null; }

  function download() {
    var txt = buildScript(current());
    var blob = new Blob([txt], { type: "text/x-r;charset=utf-8" });
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "pcurve-check.R";
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
    return txt;
  }

  var verifyGen = 0, inFlight = 0;
  var STALE = "R result discarded: the analysis on the page changed while R was running, so the verdict R returned (for the earlier analysis) is not shown. Press Verify in R again.";
  async function verify() {
    var out = document.getElementById("rcheck-out"), st = document.getElementById("rcheck-status");
    var btn = document.getElementById("btn-rverify");
    var set = function (t) { if (st) st.textContent = t; };
    var script, snap = current();
    try { script = buildScript(snap); } catch (e) { set(e.message); return; }
    var my = ++verifyGen;   // a later Verify, or a re-run of the analysis, makes this run's answer stale
    if (!global.AlmWebR || typeof global.AlmWebR.runR !== "function") { set("WebR runner (../shared/webr-runner.js) did not load; use Download R script."); return; }
    if (btn) btn.disabled = true;
    out.textContent = "";
    set("Starting WebR (first run downloads R, about a minute)... Note: package puniform is not in the pinned WebR repository, so the 5 p-uniform quantities are NOT CHECKED here; the downloaded script checks them in desktop R.");
    var res;
    inFlight++;
    try { res = await global.AlmWebR.runR({ script: script, packages: [], onStatus: function (t) { set(t); } }); }
    finally { inFlight--; }
    if (btn) btn.disabled = false;
    // R answered for the analysis it was given; if the page has moved on, never show that answer beside the new one.
    if (my !== verifyGen || current() !== snap) { out.textContent = ""; set(STALE); return; }
    if (!res.ok) { set("WebR failed: " + res.error); return; }
    out.textContent = res.stdout;
    var last = (res.stdout.match(/^(MATCH|MISMATCH).*$/m) || ["(no MATCH line in R output)"])[0];
    set("R finished (" + res.versions.R + ", webR " + res.versions.webR + "): " + last);
  }

  // Called by the page's run() on every new analysis (or refusal): output R already returned is for the
  // previous analysis, so it is removed, never left beside the new result. A run still in progress is
  // handled by the generation/snapshot check in verify() when its answer arrives.
  var CHANGED = "The analysis changed since the last R check, so that R verdict was removed (it described the earlier analysis). Press Verify in R again.";
  function invalidate() {
    if (inFlight) return;
    var out = document.getElementById("rcheck-out"), st = document.getElementById("rcheck-status");
    if (!out || !out.textContent) return;
    out.textContent = "";
    if (st) st.textContent = CHANGED;
  }

  global.PCurveRCheck = { buildScript: buildScript, download: download, verify: verify, invalidate: invalidate };
  // Loaded at the end of <body>, so the controls already exist: bind directly.
  if (typeof document !== "undefined" && typeof document.getElementById === "function") {
    var d = document.getElementById("btn-rscript"), v = document.getElementById("btn-rverify");
    if (d) d.addEventListener("click", function () {
      try { download(); } catch (e) { var st = document.getElementById("rcheck-status"); if (st) st.textContent = e.message; }
    });
    if (v) v.addEventListener("click", verify);
  }
})(typeof window !== "undefined" ? window : globalThis);
