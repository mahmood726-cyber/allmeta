## seqma-information-fraction-oracle.R -- R reference for sequential-ma's y, SE, N input format.
## Writes seqma-information-fraction-oracle.json. Run from the repository root:
##   Rscript sequential-ma/tests/fixtures/seqma-information-fraction-oracle.R
## Needs base R, metafor (>= 4.0) and jsonlite. The cross-check against ldbounds / gsDesign is in
## seqma-information-fraction-oracle_pc2.R (those packages are not installed everywhere).
##
## Example: magnesium in acute myocardial infarction, metafor::dat.egger2001 (16 trials in chronological order).
## Looks after trials 3, 8, 13 and 14 (LIMIT-2). At each look the cumulative pooled log odds ratio and its SE are
## metafor rma() on the trials so far (fixed effect, and DerSimonian-Laird random effects), N is the cumulative
## number of patients, and the information fraction is t = N / RIS (Wetterslev 2008, 2017), RIS = required
## information size for control risk 10 %, relative risk reduction 25 %, alpha 0.05 two-sided, power 80 %:
##   RIS = 4 (z_{1-a/2} + z_{1-b})^2 P (1 - P) / delta^2, P = (pc + pe) / 2, delta = pc - pe   (rounded up).
## Boundaries: Lan-DeMets alpha spending, two-sided, TOTAL spending a(t) over both sides (half per side; the page's
## default convention), O'Brien-Fleming-type a(t) = 2 - 2 Phi(z_{1-a/2} / sqrt t) and Pocock-type
## a(t) = a log(1 + (e - 1) t); alpha is spent on min(t, 1), the joint distribution of the Z's uses the actual
## information (corr(Z_i, Z_j) = sqrt(t_i / t_j)). Exact boundaries by recursive numerical integration in base R
## (Armitage, McPherson & Rowe 1969): the density of Z_k on the continuation region is carried on a uniform
## Simpson grid (step 0.002) and c_k solves P(|Z_j| < c_j, j < k; Z_k > c_k) = per-side increment (uniroot 1e-12).
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })

d <- escalc("OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001)
looks_after <- c(3, 8, 13, 14)
Ncum <- cumsum(d$n1i + d$n2i)

alpha <- 0.05; beta <- 0.20; pc <- 0.10; rrr <- 0.25
pe <- pc * (1 - rrr); P <- (pc + pe) / 2
ris <- ceiling(4 * (qnorm(1 - alpha / 2) + qnorm(1 - beta))^2 * P * (1 - P) / (pc - pe)^2)

cum <- lapply(looks_after, function(k) {
  fe <- rma(yi, vi, data = d[1:k, ], method = "FE")
  re <- rma(yi, vi, data = d[1:k, ], method = "DL")
  list(after_trial = k, study = as.character(d$study[k]), n_cum = Ncum[k],
       fe = list(y = as.numeric(coef(fe)), se = fe$se, z = fe$zval),
       dl = list(y = as.numeric(coef(re)), se = re$se, z = re$zval, tau2 = re$tau2))
})
n_cum <- sapply(cum, `[[`, "n_cum")
t_ris <- n_cum / ris                 # TSA information fraction
t_max <- n_cum / max(n_cum)          # what the page used before (N / last N): last look always t = 1

spendf <- function(fam, a, x) {
  x <- pmin(pmax(x, 0), 1)
  out <- switch(fam, OBF = 2 * pnorm(qnorm(1 - a / 2) / sqrt(x), lower.tail = FALSE),
                POCOCK = a * log(1 + (exp(1) - 1) * x))
  out[x <= 0] <- 0; out[x >= 1] <- a; out
}
grid <- function(lo, hi, h = 0.002) {
  lo <- max(lo, -12); hi <- min(hi, 12); n <- 2 * ceiling((hi - lo) / h / 2)
  z <- seq(lo, hi, length.out = n + 1); w <- rep(c(2, 4), length.out = n + 1); w[1] <- 1; w[n + 1] <- 1
  list(z = z, w = w * (hi - lo) / n / 3)
}
bounds <- function(t, fam) {
  cumA <- spendf(fam, alpha, t)
  inc <- diff(c(0, cumA)) / 2         # per-side increments
  K <- length(t); b <- rep(Inf, K); s <- NULL
  for (k in 1:K) {
    if (inc[k] > 0) {
      if (k == 1) b[1] <- qnorm(inc[1], lower.tail = FALSE)
      else {
        d <- t[k] - s$I
        cross <- function(cc) sum(s$w * s$f * pnorm((cc * sqrt(t[k]) - s$z * sqrt(s$I)) / sqrt(d), lower.tail = FALSE))
        b[k] <- uniroot(function(cc) cross(cc) - inc[k], c(0, 15), tol = 1e-12)$root
      }
    }
    if (k < K) {
      g <- grid(-b[k], b[k])
      if (k == 1) f <- dnorm(g$z)
      else {
        d <- t[k] - s$I
        f <- as.vector(dnorm(outer(g$z * sqrt(t[k]), s$z * sqrt(s$I), "-") / sqrt(d)) %*% (s$w * s$f)) * sqrt(t[k]) / sqrt(d)
      }
      s <- list(z = g$z, w = g$w, f = f, I = t[k])
    }
  }
  list(t = t, spent = diff(c(0, cumA)), bound = b)
}

out <- list(
  dataset = "metafor::dat.egger2001", looks_after = looks_after, alpha = alpha, beta = beta,
  pc = pc, rrr = rrr, ris = ris, cumulative = cum, t_ris = t_ris, t_last_n = t_max,
  obf = bounds(t_ris, "OBF"), pocock = bounds(t_ris, "POCOCK"),
  obf_first2 = bounds(t_ris[1:2], "OBF"),            # the same two looks before the later trials exist
  obf_last_n = bounds(t_max, "OBF"), obf_last_n_first2 = bounds(t_max[1:2], "OBF"),
  versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor"))))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE),
           "sequential-ma/tests/fixtures/seqma-information-fraction-oracle.json")
cat("RIS =", ris, "\n"); print(round(rbind(n_cum, t_ris, t_max), 4))
print(round(sapply(cum, function(x) c(fe_z = x$fe$z, dl_z = x$dl$z)), 6))
print(round(rbind(obf = out$obf$bound, pocock = out$pocock$bound, obf_last_n = out$obf_last_n$bound), 6))
