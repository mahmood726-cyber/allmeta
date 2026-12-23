## Oracle for effect-size-converter/tests/prepost-escalc.test.cjs: metafor::escalc pre-post change measures
## (SMCC, SMCR, SMCRH, SMCRP, SMCRPH, CLESCN, AUCCN, ROMC, CVRC, VRC) over every vtype each accepts and
## correct = TRUE/FALSE, with summary.escalc Wald 95% limits. Writes prepost-escalc-oracle.json (no jsonlite needed).
## Run: Rscript prepost-escalc-oracle.R   (cloud: webR R 4.5, metafor 4.8-0)
##
## SMCR with vtype UB/H0 needs metafor:::.Fcalc = gsl::hyperg_2F1(1/2, 1/2, (n-2)/2, 1-r^2). gsl is not in webR, so
## when gsl is missing this script swaps .Fcalc for the base-R reference below (power series for x <= 0.9, else
## stats::integrate of the Euler integral) and records that in "fcalc"; escalc's own code computes everything else.
## prepost-escalc-gsl-check.R re-checks those rows against real gsl (to be run where gsl is installed, e.g. pc2).
suppressMessages(library(metafor))
F_ref <- function(a, b, g, x) {
  vapply(seq_along(x), function(i) {
    gi <- if (length(g) == 1L) g else g[i]; xi <- x[i]
    if (is.na(gi) || is.na(xi) || gi <= a + b) return(NA_real_)
    if (xi <= 0.9) {
      term <- 1; s <- 1; k <- 0
      repeat { term <- term * (a + k) * (b + k) / ((gi + k) * (k + 1)) * xi; s <- s + term; k <- k + 1
               if (abs(term) < 1e-18 * s || k > 1e5) break }
      return(s)
    }
    ## t = u^2 removes the t^(-1/2) endpoint singularity (a = b = 1/2 here): 2 int_0^1 (1-u^2)^(g-3/2) (1-x u^2)^(-1/2) du
    f <- function(u) 2 * (1 - u^2)^(gi - b - 1) * (1 - xi * u^2)^(-a)
    I <- integrate(f, 0, 1, rel.tol = 1e-13, subdivisions = 10000L)$value
    exp(lgamma(gi) - lgamma(b) - lgamma(gi - b)) * I
  }, 0)
}
fcalc <- if (requireNamespace("gsl", quietly = TRUE)) "gsl::hyperg_2F1" else {
  assignInNamespace(".Fcalc", F_ref, ns = "metafor"); "base-R reference (series / integrate), gsl not installed"
}
## Self-check of the reference where both of its branches apply (x = 0.9 by series vs integrate).
fi <- function(g, x) { f <- function(u) 2 * (1 - u^2)^(g - 3/2) * (1 - x * u^2)^(-1/2)
  exp(lgamma(g) - lgamma(1/2) - lgamma(g - 1/2)) * integrate(f, 0, 1, rel.tol = 1e-13, subdivisions = 10000L)$value }
selfcheck <- max(sapply(c(1.5, 3, 9, 49), function(g) abs(fi(g, 0.9) - F_ref(1/2, 1/2, g, 0.9)) / F_ref(1/2, 1/2, g, 0.9)))

## m1, m2, sd1, sd2, n, r. Realistic studies, then small n, r near +-1, equal SDs with r = 1, large n, zero SDs, signs.
inp <- rbind(
  c(24.3, 19.8, 6.1, 5.4, 30, 0.62),
  c(120, 128, 15, 17, 45, 0.8),
  c(3.2, 2.1, 1.1, 1.6, 12, 0.35),
  c(0.84, 0.61, 0.22, 0.19, 8, -0.3),
  c(55, 55, 10, 12, 25, 0.5),
  c(10, 7, 3, 2.5, 2, 0.5),
  c(10, 7, 3, 2.5, 3, 0.5),
  c(10, 7, 3, 2.5, 4, 0.5),
  c(10, 7, 3, 2.5, 5, 0.5),
  c(10, 7, 3, 2.5, 6, 0.4),
  c(10, 7, 3, 2.5, 20, 0.999),
  c(10, 7, 3, 2.5, 20, 0.9999999),
  c(10, 7, 3, 2.5, 20, -0.99),
  c(10, 7, 3, 2.5, 20, 1),
  c(10, 7, 3, 2.5, 20, -1),
  c(10, 7, 3, 3, 20, 1),
  c(10, 7, 3, 2.5, 20, 0),
  c(10, 7, 3, 2.5, 20, 1e-4),
  c(10, 7, 3, 2.5, 5, 0.02),
  c(10, 7, 3, 2.5, 7, -0.9),
  c(10, 7, 3, 2.5, 5000, 0.7),
  c(10, 7, 3, 2.5, 250000, 0.3),
  c(10, 7, 0, 2.5, 20, 0.5),
  c(10, 7, 3, 0, 20, 0.5),
  c(10, 7, 0, 0, 20, 0.5),
  c(-10, -7, 3, 2.5, 20, 0.5),
  c(10, -7, 3, 2.5, 20, 0.5),
  c(0, 7, 3, 2.5, 20, 0.5),
  c(10, 7, -3, 2.5, 20, 0.5),
  c(10, 7, 3, 2.5, 20, 1.2),
  c(1e-6, 2e-6, 3e-7, 4e-7, 15, 0.45),
  c(1e6, 9.9e5, 2e5, 1.8e5, 15, 0.45))
colnames(inp) <- c("m1i", "m2i", "sd1i", "sd2i", "ni", "ri")
vt <- list(SMCC = c("LS", "LS2", "UB", "H0"), SMCR = c("LS", "LS2", "UB", "H0"), SMCRH = c("LS", "LS2"),
           SMCRP = "LS", SMCRPH = c("LS", "LS2"), CLESCN = "LS", AUCCN = "LS", ROMC = "LS", CVRC = "LS", VRC = "LS")
hascorr <- c("SMCC", "SMCR", "SMCRH", "SMCRP", "SMCRPH")
uses <- list(SMCR = c("m1i", "m2i", "sd1i", "ni", "ri"), VRC = c("sd1i", "sd2i", "ni", "ri"))
num <- function(x) if (length(x) != 1L || is.na(x) || !is.finite(x)) "null" else format(x, digits = 17)
str <- function(s) paste0('"', gsub('"', "'", gsub("\\\\", "/", s)), '"')
rows <- character(0)
for (m in names(vt)) for (v in vt[[m]]) for (cr in if (m %in% hascorr) c(TRUE, FALSE) else TRUE) for (i in seq_len(nrow(inp))) {
  x <- as.list(inp[i, ]); if (!is.null(uses[[m]])) x <- x[uses[[m]]]
  args <- c(list(measure = m), x, list(vtype = v)); if (m %in% hascorr) args$correct <- cr
  r <- tryCatch(suppressWarnings(do.call(escalc, args)), error = function(e) e)
  inj <- paste0("{", paste(sprintf('"%s": %s', names(x), sapply(x, num)), collapse = ", "), "}")
  if (inherits(r, "error")) {
    rows <- c(rows, sprintf('{"measure": "%s", "vtype": "%s", "correct": %s, "inputs": %s, "error": %s}', m, v,
      tolower(cr), inj, str(conditionMessage(r)))); next
  }
  s <- summary(r)
  rows <- c(rows, sprintf('{"measure": "%s", "vtype": "%s", "correct": %s, "inputs": %s, "yi": %s, "vi": %s, "sei": %s, "ci_lb": %s, "ci_ub": %s}',
    m, v, tolower(cr), inj, num(as.numeric(r$yi)), num(as.numeric(r$vi)), num(as.numeric(s$sei)), num(as.numeric(s$ci.lb)), num(as.numeric(s$ci.ub))))
}
out <- sprintf('{"source": "R %s, metafor %s, escalc; summary.escalc 95%% Wald CI", "fcalc": "%s", "fref_selfcheck_maxrel": %s,\n "cases": [\n%s\n]}\n',
  getRversion(), packageVersion("metafor"), fcalc, num(selfcheck), paste(rows, collapse = ",\n"))
writeLines(out, "prepost-escalc-oracle.json", sep = "")
cat("rows:", length(rows), " fcalc:", fcalc, " selfcheck:", selfcheck, "\n")
