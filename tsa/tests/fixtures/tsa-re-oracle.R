## tsa-re-oracle.R -- R reference for the tsa page's random-effects (DerSimonian-Laird) option.
## Writes tsa-re-oracle.json. Run from the repository root:  Rscript tsa/tests/fixtures/tsa-re-oracle.R
## Needs base R, metafor (>= 4.0) and jsonlite.
##
## Data: magnesium in acute myocardial infarction, metafor::dat.egger2001, the 14 trials up to LIMIT-2 (1992), in
## order; log odds ratios by escalc() (0.5 added to the cells of the trial with a zero count).
## Cumulative random-effects Z: metafor cumul(rma(yi, vi, method = "DL")) -- estimate, SE, Z, tau^2 at each look;
## the fixed-effect cumul(rma(yi, vi, method = "FE")) for comparison.
## Diversity-adjusted RIS (Wetterslev, Thorlund, Brok, Gluud. BMC Med Res Methodol 2009;9:86; TSA manual 2017):
##   D^2 = (V_DL - V_FE) / V_DL from the meta-analysis of all trials so far (V = variance of the pooled estimate),
##   RIS = (z_{1-a/2} + z_{1-b})^2 / delta^2  (inverse-variance units, as the page),  DARIS = RIS / (1 - D^2);
##   information fraction t_k = (sum of 1/v_i over the first k trials) / DARIS (the information axis stays the
##   fixed-effect information, i.e. the patients, as in the TSA program).
## Target: odds ratio 0.75 (delta = |log 0.75|), alpha 0.05 two-sided, power 0.80.
## Boundary: Lan-DeMets O'Brien-Fleming-type alpha spending with TOTAL two-sided spending a(t) = 2 - 2 Phi(z_{1-a/2}/sqrt t)
## (the page's convention), exact at every look by recursive numerical integration in base R (uniform Simpson grid,
## step 0.002; uniroot tol 1e-12); "now" = the boundary at the last look; TSA-adjusted CI = mu +/- boundary x SE.
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })

d <- escalc("OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001[1:14, ])
lab <- paste(d$study, d$year)
alpha <- 0.05; power <- 0.80; delta <- abs(log(0.75))
re <- cumul(rma(yi, vi, data = d, method = "DL"))
fe <- cumul(rma(yi, vi, data = d, method = "FE"))
fit_re <- rma(yi, vi, data = d, method = "DL"); fit_fe <- rma(yi, vi, data = d, method = "FE")
D2 <- (fit_re$se^2 - fit_fe$se^2) / fit_re$se^2
ris <- (qnorm(1 - alpha / 2) + qnorm(power))^2 / delta^2
daris <- ris / (1 - D2)
info <- cumsum(1 / d$vi)
t <- info / daris

grid <- function(lo, hi, h = 0.002) {
  lo <- max(lo, -12); hi <- min(hi, 12); n <- 2 * ceiling((hi - lo) / h / 2)
  z <- seq(lo, hi, length.out = n + 1); w <- rep(c(2, 4), length.out = n + 1); w[1] <- 1; w[n + 1] <- 1
  list(z = z, w = w * (hi - lo) / n / 3)
}
obf <- function(t) {
  a <- ifelse(t >= 1, alpha, 2 * pnorm(qnorm(1 - alpha / 2) / sqrt(pmin(t, 1)), lower.tail = FALSE))
  inc <- diff(c(0, a)) / 2; K <- length(t); b <- rep(Inf, K); s <- NULL
  for (k in 1:K) {
    if (inc[k] > 0) {
      if (k == 1) b[1] <- qnorm(inc[1], lower.tail = FALSE)
      else {
        dd <- t[k] - s$I
        cross <- function(cc) sum(s$w * s$f * pnorm((cc * sqrt(t[k]) - s$z * sqrt(s$I)) / sqrt(dd), lower.tail = FALSE))
        b[k] <- uniroot(function(cc) cross(cc) - inc[k], c(0, 40), tol = 1e-12)$root
      }
    }
    if (k < K) {
      g <- grid(-b[k], b[k])
      f <- if (k == 1) dnorm(g$z) else {
        dd <- t[k] - s$I
        as.vector(dnorm(outer(g$z * sqrt(t[k]), s$z * sqrt(s$I), "-") / sqrt(dd)) %*% (s$w * s$f)) * sqrt(t[k]) / sqrt(dd)
      }
      s <- list(z = g$z, w = g$w, f = f, I = t[k])
    }
  }
  b
}
b <- obf(t)
K <- length(t); bnow <- b[K]
mu <- re$estimate[K]; se <- re$se[K]

out <- list(
  dataset = "metafor::dat.egger2001[1:14, ]", alpha = alpha, power = power, delta = delta,
  studies = lapply(seq_len(K), function(i) list(label = lab[i], est = d$yi[i], se = sqrt(d$vi[i]))),
  dl = list(estimate = re$estimate, se = re$se, z = re$zval, tau2 = re$tau2, ci_lb = re$ci.lb, ci_ub = re$ci.ub),
  fe = list(estimate = fe$estimate, se = fe$se, z = fe$zval),
  D2 = D2, ris = ris, daris = daris, info = info, t = t, boundary = b,
  now = list(boundary = bnow, crossed = abs(re$zval[K]) > bnow, tsa_lo = mu - bnow * se, tsa_hi = mu + bnow * se,
             pct = 100 * info[K] / daris),
  versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor"))))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), "tsa/tests/fixtures/tsa-re-oracle.json")
cat("D2 =", D2, " RIS =", ris, " DARIS =", daris, "\n")
print(round(data.frame(t, z_fe = fe$zval, z_dl = re$zval, tau2 = re$tau2, b), 5))
