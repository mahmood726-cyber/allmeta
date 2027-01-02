# B11 #1: living-rob-pool (default 8-trial example, 16 quarterly snapshots + 4 custom dates + bias-factor table) vs metafor.
# Page values: b11_robpool_page_series.csv / b11_robpool_page_sens.csv (page run, headless Chromium; shown to 4 dp / 3 dp).
# R reference: tau2 = PM with tight control on the studies in force; pool = rma(yi, vi, weights=(1-b)/(vi+tau2), tau2=tau2);
# bias map low 0, some 0.25, high 0.5 (the page's documented map); PI with t_{k-1} (hand computed: mu +/- qt(.975,k-1)*sqrt(tau2+se^2)).
suppressMessages(library(metafor))
cat("R", as.character(getRversion()), "| metafor", as.character(packageVersion("metafor")), "\n")
d <- data.frame(yi=c(-.30,-.25,-.40,-.20,-.50,-.35,-.60,-.45), vi=c(.010,.014,.018,.012,.015,.012,.020,.011),
  pub=as.Date(c("2021-01-15","2021-06-01","2022-02-20","2022-09-12","2023-03-05","2023-09-20","2024-02-14","2024-09-01")))
hist <- list(list(c("2021-01-15","low")), list(c("2021-06-01","low"), c("2024-03-10","some")), list(c("2022-02-20","low")), list(c("2022-09-12","some")),
  list(c("2023-03-05","low")), list(c("2023-09-20","low"), c("2024-08-15","high")), list(c("2024-02-14","low")), list(c("2024-09-01","low")))
bmap <- c(low=0, some=0.25, high=0.5)
rating_at <- function(h, dt) { r <- NA; for (e in h) if (as.Date(e[1]) <= dt) r <- e[2]; r }
pool <- function(dt, f=1) {
  inc <- which(d$pub <= dt); if (!length(inc)) return(NULL)
  b <- vapply(inc, function(i) f * bmap[[rating_at(hist[[i]], dt)]], 0)
  keep <- b < 1; inc <- inc[keep]; b <- b[keep]; k <- length(inc)
  if (k < 2) return(list(k=k))
  y <- d$yi[inc]; v <- d$vi[inc]
  tau2 <- rma(y, v, method="PM", control=list(tol=1e-14, maxiter=10000))$tau2
  fit <- rma(y, v, weights=(1-b)/(v+tau2), tau2=tau2)
  mu <- as.numeric(fit$beta); se <- fit$se; h <- qt(.975, k-1) * sqrt(tau2 + se^2)
  list(k=k, mu=mu, se=se, ci_lo=fit$ci.lb, ci_hi=fit$ci.ub, pi_lo=mu-h, pi_hi=mu+h, tau2=tau2)
}
S <- read.csv("b11_robpool_page_series.csv"); out <- list()
for (i in seq_len(nrow(S))) {
  r <- pool(as.Date(S$date[i])); s <- S[i,]
  if (is.na(s$mu)) { out[[i]] <- data.frame(run=s$run, date=s$date, k_page=s$k, k_R=r$k, mu_page=NA, mu_R=NA, max_absdiff=NA, note="k<2: no estimate"); next }
  dd <- c(abs(s$mu-r$mu), abs(s$se-r$se), abs(s$ci_lo-r$ci_lo), abs(s$ci_hi-r$ci_hi), abs(s$pi_lo-r$pi_lo), abs(s$pi_hi-r$pi_hi), abs(s$tau2-r$tau2))
  out[[i]] <- data.frame(run=s$run, date=s$date, k_page=s$k, k_R=r$k, mu_page=s$mu, mu_R=r$mu, max_absdiff=max(dd), note="")
}
O <- do.call(rbind, out); print(O, digits=6, row.names=FALSE)
est <- O[!is.na(O$max_absdiff), ]
cat("\nsnapshots with an estimate:", nrow(est), "| k equal on all rows:", all(O$k_page==O$k_R), "| max |diff| over mu, SE, CI, PI, tau2 (page shows 3-4 dp; rounding bound 5e-4):", format(max(est$max_absdiff), digits=3), "\n")
cat("mu at first/last default snapshot (R):", sprintf("%.4f", est$mu_R[1]), sprintf("%.4f", est$mu_R[est$run=="default"][sum(est$run=="default")]), "\n")
cat("custom dates (R) mu:", paste(sprintf("%.4f", est$mu_R[est$run=="custom"]), collapse=", "), "\n")
# bias-factor table
SS <- read.csv("b11_robpool_page_sens.csv"); cat("\nbias-factor sensitivity (latest snapshot):\n")
for (i in seq_len(nrow(SS))) { r <- pool(as.Date("2024-09-01"), SS$factor[i]); cat(sprintf("factor %-4s k page %d R %d | mu page %.4f R %.4f | CI page %.3f,%.3f R %.3f,%.3f | maxdiff %.1e\n", SS$factor[i], SS$k[i], r$k, SS$mu[i], r$mu, SS$ci_lo[i], SS$ci_hi[i], r$ci_lo, r$ci_hi, max(abs(c(SS$mu[i]-r$mu, SS$ci_lo[i]-r$ci_lo, SS$ci_hi[i]-r$ci_hi))))) }
# alpha-spending boundaries (page table) vs gsDesign, same information fractions
if (requireNamespace("gsDesign", quietly=TRUE)) { suppressMessages(library(gsDesign))
  fr <- c(0.362, 0.480, 0.647, 0.765, 0.963, 1)
  g <- gsDesign(k=6, test.type=1, alpha=0.025, sfu=sfLDOF, timing=fr)
  cat("\ngsDesign", as.character(packageVersion("gsDesign")), "Lan-DeMets O'Brien-Fleming upper bounds at the page's information fractions:", paste(sprintf("%.3f", g$upper$bound), collapse=" "), "\n")
  cat("page boundaries: 3.256 2.859 2.482 2.334 2.098 2.139\n") }
