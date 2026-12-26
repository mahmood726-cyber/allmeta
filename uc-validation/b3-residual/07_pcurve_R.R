# R side for p-curve bins and tests. Bins: independent R, cut(p, (0,.01],...,(.04,.05)) as percent of k.
# Tests: the published formulas written out (Simonsohn, Nelson & Simmons 2014; p-curve app 4.x) -- there is no CRAN package;
# p-uniform: puniform (van Assen et al. 2015), method P.
suppressMessages(library(puniform))
cat(R.version.string, "| puniform", as.character(packageVersion("puniform")), "\n")
sets <- jsonlite::fromJSON("pcurve_sets.json")
out <- NULL
for (n in names(sets)) {
  p <- sets[[n]]; p <- p[p > 0 & p < 0.05]; k <- length(p); half <- p[p < 0.025]; kh <- length(half)
  bins <- 100 * as.numeric(table(cut(p, c(0, .01, .02, .03, .04, .05), right = TRUE, labels = 1:5)))/k
  pb <- function(x) pmin(pmax(x, 2.2e-16), 1 - 2.2e-16); st <- function(pp) sum(qnorm(pp))/sqrt(length(pp))
  S2 <- function(x, m) pnorm(x - m, lower.tail = FALSE) + pnorm(-x - m); crit <- function(pc) qnorm(pc/2, lower.tail = FALSE)
  chisq <- -2 * sum(log(p/0.05)); sf <- st(pb(20 * p)); sh <- st(pb(40 * half))
  ncp <- uniroot(function(m) S2(crit(0.05), m) - 1/3, c(0, 40), tol = 1e-14)$root
  ff <- st(pb(1 - S2(crit(p), ncp)/S2(crit(0.05), ncp))); fh <- st(pb(1 - S2(crit(half), ncp)/S2(crit(0.025), ncp)))
  pu <- puniform(yi = qnorm(p/2, lower.tail = FALSE), vi = rep(1, k), side = "right", method = "P")
  v <- c(k = k, bin1 = bins[1], bin2 = bins[2], bin3 = bins[3], bin4 = bins[4], bin5 = bins[5],
         fisher_chisq = chisq, fisher_p = pchisq(chisq, 2 * k, lower.tail = FALSE), skew_full_z = sf, skew_full_p = pnorm(sf),
         skew_half_z = sh, skew_half_p = pnorm(sh), ncp33 = ncp, flat_full_z = ff, flat_full_p = pnorm(ff), flat_half_z = fh, flat_half_p = pnorm(fh),
         pu_est = pu$est, pu_ci_lb = pu$ci.lb, pu_ci_ub = pu$ci.ub, pu_L0 = pu$L.0, pu_pval0 = pu$pval.0)
  out <- rbind(out, data.frame(set = n, quantity = names(v), R = as.numeric(v)))
}
print(out, digits = 10); write.csv(out, "07_pcurve_R.csv", row.names = FALSE)
