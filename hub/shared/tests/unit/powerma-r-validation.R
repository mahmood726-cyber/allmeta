# powerma-r-validation.R
#
# R reference for the powerma page (required information size).
#
#   * RTSA 0.2.2  ris()               - fixed-effect size NF (binary: the pooled-variance formula;
#                                       continuous), and the I2 / D2 adjusted sizes NR_I2 / NR_D2
#   * pwr 1.3-0   pwr.2p.test()       - arcsine (Cohen h) size, equal arms (exact two-sided power)
#                 pwr.2p2n.test()     - arcsine size, unequal arms
#                 pwr.norm.test()     - continuous, known variance
#
# Neither package is in the repository's WebR, so their R source is read from a CRAN source
# checkout (both functions used here are pure R):
#   git clone --depth 1 https://github.com/cran/RTSA  <dir>/rtsa
#   git clone --depth 1 https://github.com/cran/pwr   <dir>/pwr
#   RTSA_SRC=<dir>/rtsa PWR_SRC=<dir>/pwr Rscript powerma-r-validation.R > powerma-r-validation.json
# (in WebR, where there are no environment variables, define RTSA_SRC and PWR_SRC as R variables first).
rtsa_src <- if (exists("RTSA_SRC")) RTSA_SRC else Sys.getenv("RTSA_SRC")
pwr_src  <- if (exists("PWR_SRC")) PWR_SRC else Sys.getenv("PWR_SRC")
stopifnot(nzchar(rtsa_src), nzchar(pwr_src))
source(file.path(rtsa_src, "R", "ris.R"))
for (f in c("ES.h.R", "pwr.2p.test.R", "pwr.2p2n.test.R", "pwr.norm.test.R")) source(file.path(pwr_src, "R", f))
ver <- function(d) sub("^Version: *", "", grep("^Version:", readLines(file.path(d, "DESCRIPTION")), value = TRUE))
num1 <- function(x) if (is.null(x) || is.na(x)) "null" else formatC(x, digits = 17, format = "g")
quiet <- function(e) suppressWarnings(e)

alphas <- c(0.05, 0.01, 0.1, 0.001, 0.2)
powers <- c(0.5, 0.8, 0.9, 0.95, 0.99)
ratios <- c(1, 2, 0.5, 3, 1.5)
het    <- list(c(0, 0), c(0.25, 0.4), c(0.5, 0.6), c(0.9, 0.95), c(0.1, 0))
bin    <- list(c(0.2, 0.25), c(0.05, 0.5), c(0.5, 0.1), c(0.8, 0.3), c(0.01, 0.2), c(0.3, -0.5), c(0.6, 0.05), c(0.95, 0.02))
cont   <- list(c(0.5, 1), c(5, 10), c(0.1, 1), c(2, 1.5), c(-3, 12), c(0.02, 0.5), c(40, 25))
rows <- character(0); i <- 0
for (a in alphas) for (pw in powers) {
  za <- qnorm(1 - a / 2); zb <- qnorm(pw)
  for (b in bin) for (ratio in ratios) {
    i <- i + 1; h2 <- het[[1 + i %% length(het)]]
    p0 <- b[1]; rrr <- b[2]; p1 <- p0 * (1 - rrr)
    h <- ES.h(p1, p0)
    # arcsine: pwr solves the exact two-sided power equation
    n_arc <- if (ratio == 1) pwr.2p.test(h = h, sig.level = a, power = pw)$n else NA
    # unequal arms: closed form for the control arm, then pwr's power at (n, ratio * n)
    n_cf <- (za + zb)^2 / h^2 * (1 + 1 / ratio)
    pw_at <- pwr.2p2n.test(h = h, n1 = n_cf, n2 = ratio * n_cf, sig.level = a)$power
    # pooled: RTSA ris (equal arms only)
    r <- if (ratio == 1) quiet(ris(outcome = "RR", mc = 1 - rrr, pC = p0, alpha = a, beta = 1 - pw, side = 2, fixed = FALSE,
                                   I2 = h2[1], D2 = h2[2])) else NULL
    rows <- c(rows, sprintf(paste0("{\"outcome\":\"binary\",\"alpha\":%s,\"power\":%s,\"ratio\":%s,\"p0\":%s,\"rrr\":%s,\"i2\":%s,\"d2\":%s,",
      "\"pwr_n\":%s,\"closed_n\":%s,\"pwr_power_at_closed_n\":%s,\"rtsa_NF\":%s,\"rtsa_NR_I2\":%s,\"rtsa_NR_D2\":%s}"),
      num1(a), num1(pw), num1(ratio), num1(p0), num1(rrr), num1(h2[1]), num1(h2[2]),
      num1(n_arc), num1(n_cf), num1(pw_at), num1(r$NF), num1(r$NR_I2), num1(r$NR_D2)))
  }
  for (cc in cont) {
    i <- i + 1; h2 <- het[[1 + i %% length(het)]]
    md <- cc[1]; sd <- cc[2]
    r <- quiet(ris(outcome = "MD", mc = md, sd_mc = sd, alpha = a, beta = 1 - pw, side = 2, fixed = FALSE, I2 = h2[1], D2 = h2[2]))
    # known-variance two-sample z test, n per arm: one-sample form with d = (md / sd) / sqrt(2)
    n_norm <- pwr.norm.test(d = abs(md / sd) / sqrt(2), sig.level = a, power = pw)$n
    rows <- c(rows, sprintf(paste0("{\"outcome\":\"continuous\",\"alpha\":%s,\"power\":%s,\"ratio\":1,\"md\":%s,\"sd\":%s,\"i2\":%s,\"d2\":%s,",
      "\"pwr_n\":%s,\"rtsa_NF\":%s,\"rtsa_NR_I2\":%s,\"rtsa_NR_D2\":%s}"),
      num1(a), num1(pw), num1(md), num1(sd), num1(h2[1]), num1(h2[2]), num1(n_norm), num1(r$NF), num1(r$NR_I2), num1(r$NR_D2)))
  }
}
cat(sprintf("{\n\"R\":\"%s\",\"RTSA\":\"%s\",\"pwr\":\"%s\",\n\"cases\":[\n%s\n]\n}\n", R.version.string, ver(rtsa_src), ver(pwr_src),
  paste(rows, collapse = ",\n")))
