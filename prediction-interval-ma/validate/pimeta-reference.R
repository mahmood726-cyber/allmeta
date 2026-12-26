# Reference values from R pimeta 1.1.4 (CRAN; source from github.com/cran/pimeta) for prediction-interval-ma.
# Run in webR/R: the real R files of pimeta are sourced (HTS, HK, SJ, KR, APX, PL, BC, tau2 estimators). The compiled
# sampler of the bootstrap (Rcpp) cannot run in webR; bootport.R is a line-by-line R port of src/*.cpp that uses R's own
# random number generator, and its Farebrother routine is cross-checked below against CompQuadForm::farebrother.
# usage: Rscript pimeta-reference.R <pimeta-source-dir> <out.json>   (webR harness: set the two variables first)
args <- commandArgs(TRUE)
pdir <- if (length(args) >= 1) args[1] else "/host/cran/pimeta/R"
out  <- if (length(args) >= 2) args[2] else "/host/rh/pimeta/pimeta-reference.json"
here <- if (length(args) >= 3) args[3] else "."
source(file.path(here, "bootport.R"))
jnum <- function(x) { if (is.na(x)) "null" else if (is.infinite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else formatC(x, digits = 17, format = "g") }
jv <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, jv, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, jv, ""), collapse = ","), "]"))
  }
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', x), '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) x <- as.numeric(x)
  if (length(x) == 1) return(jnum(x))
  paste0("[", paste(vapply(x, jnum, ""), collapse = ","), "]")
}
for (f in c("util-check.r", "i2h-.r", "tau2h-dl.r", "tau2h-reml.r", "tau2h-ml.r", "pima-hts.r", "pima-htsreml.r", "cima-pl.r", "cima-bc.r"))
  source(file.path(pdir, f))

set.seed(20261219)
mk <- function(k, tau, sescale = 1, off = 0, eqse = FALSE) {
  se <- if (eqse) rep(0.2*sescale, k) else runif(k, 0.05, 0.5)*sescale
  theta <- rnorm(1, 0.2, 0.3)
  list(y = off + theta + rnorm(k, 0, sqrt(tau^2 + se^2)), se = se)
}
sets <- list()
for (k in c(3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 40)) for (tau in c(0, 0.15, 0.5)) sets[[length(sets) + 1]] <- mk(k, tau)
sets[[length(sets) + 1]] <- mk(6, 0.3, eqse = TRUE); sets[[length(sets) + 1]] <- mk(9, 0.3, eqse = TRUE)
sets[[length(sets) + 1]] <- mk(7, 0.3, sescale = 1e-3); sets[[length(sets) + 1]] <- mk(7, 0.3, sescale = 100)
sets[[length(sets) + 1]] <- mk(7, 0.3, off = 1e4)
sets[[length(sets) + 1]] <- list(y = c(0.10, 0.12, 0.09, 0.11, 0.10), se = c(0.20, 0.25, 0.30, 0.20, 0.22))   # homogeneous
sets[[length(sets) + 1]] <- list(y = c(-2, 0, 3), se = c(0.1, 0.1, 0.1))                                        # three, very heterogeneous
res <- list()
for (i in seq_along(sets)) {
  y <- sets[[i]]$y; se <- sets[[i]]$se; r <- list(y = y, se = se, pima = list(), cima = list())
  for (alpha in c(0.05, 0.1)) {
    for (m in c("HTS", "HK", "SJ", "KR", "APX")) {
      v <- tryCatch({
        o <- if (m == "HTS") pima_hts(y, se, alpha) else pima_htsreml(y, se, alpha, c(HK = "HK", SJ = "SJBC", KR = "KR", APX = "APX")[[m]])
        c(o[c("muhat", "lpi", "upi", "lci", "uci", "tau2h", "vmuhat", "nup", "nuc")], list(i2h = i2h(se, o$tau2h)))
      }, error = function(e) list(error = conditionMessage(e)))
      r$pima[[paste0(m, "_", alpha)]] <- v
    }
    for (m in c("PL", "BC")) {
      v <- tryCatch({ o <- if (m == "PL") cima_pl(y, se, alpha) else cima_bc(y, se, alpha); o[c("muhat", "lci", "uci", "tau2h")] }, error = function(e) list(error = conditionMessage(e)))
      r$cima[[paste0(m, "_", alpha)]] <- v
    }
  }
  if (requireNamespace("metafor", quietly = TRUE)) {
    fit <- try(metafor::rma(y, sei = se, method = "REML", control = list(threshold = 1e-12)), silent = TRUE)
    if (!inherits(fit, "try-error")) r$metafor_reml_tau2 <- fit$tau2
  }
  res[[i]] <- r
}
# bootstrap: real R random numbers, port of the compiled sampler
bs <- list(); bset <- c(1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34, 36, 38)
for (j in seq_along(bset)) {
  s <- sets[[bset[j]]]; if (length(s$y) > 20) next
  t0 <- proc.time()[3]; b <- pima_boot_R(s$y, s$se, 0.05, B = 1500, seed = 100 + j)
  bs[[length(bs) + 1]] <- list(set = bset[j] - 1, seed = 100 + j, B = 1500, alpha = 0.05, sampling = "table", lpi = b$lpi, upi = b$upi, lci = b$lci, uci = b$uci, rnd = b$rnd)
}
b <- pima_boot_R(sets[[2]]$y, sets[[2]]$se, 0.1, B = 150, seed = 7, sampling = "exact")
bs[[length(bs) + 1]] <- list(set = 1, seed = 7, B = 150, alpha = 0.1, sampling = "exact", lpi = b$lpi, upi = b$upi, lci = b$lci, uci = b$uci, rnd = b$rnd)

# the three examples built into the page (same numbers, 4 decimals), every method at 95%, bootstrap B = 25000 seed 3141592
exs <- list(
  "log-odds-12" = list(y = c(-0.8832, -0.1067, -0.144, -0.2144, -0.9827, -0.9254, -0.59, -0.5215, -0.2684, -0.3659, -0.2086, -0.5264), se = c(0.1998, 0.1358, 0.3208, 0.1068, 0.2783, 0.2153, 0.1015, 0.2678, 0.0939, 0.2404, 0.1058, 0.1136)),
  "small-6" = list(y = c(0.1509, 0.1261, 0.2041, 0.2541, 0.4569, 0.3886), se = c(0.1334, 0.1236, 0.1941, 0.382, 0.1469, 0.2952)),
  "large-25" = list(y = c(-0.1188, 0.4996, -0.1697, -0.1447, -0.4335, 0.2263, 0.5294, -0.043, 0.0588, 0.0002, -0.0354, -0.4931, 0.8066, 0.0807, 0.0005, 0.2874, 0.0709, 0.0273, -0.0194, 0.1435, 0.1458, 0.1842, 0.1236, -0.0716, 0.1064), se = c(0.3317, 0.2382, 0.1962, 0.2967, 0.2477, 0.1909, 0.3739, 0.3386, 0.1703, 0.2925, 0.2743, 0.4038, 0.3499, 0.1865, 0.4427, 0.1237, 0.2347, 0.3601, 0.1362, 0.2609, 0.0945, 0.3272, 0.3629, 0.292, 0.4039)))
exres <- list()
for (nm in names(exs)) {
  y <- exs[[nm]]$y; se <- exs[[nm]]$se; r <- list(y = y, se = se, pima = list(), cima = list())
  for (m in c("HTS", "HK", "SJ", "KR", "APX")) {
    o <- if (m == "HTS") pima_hts(y, se, 0.05) else pima_htsreml(y, se, 0.05, c(HK = "HK", SJ = "SJBC", KR = "KR", APX = "APX")[[m]])
    r$pima[[m]] <- c(o[c("muhat", "lpi", "upi", "lci", "uci", "tau2h", "vmuhat", "nup", "nuc")], list(i2h = i2h(se, o$tau2h)))
  }
  for (m in c("PL", "BC")) { o <- if (m == "PL") cima_pl(y, se, 0.05) else cima_bc(y, se, 0.05); r$cima[[m]] <- o[c("muhat", "lci", "uci", "tau2h")] }
  b <- pima_boot_R(y, se, 0.05, B = 25000, seed = 3141592)
  r$boot <- list(B = 25000, seed = 3141592, lpi = b$lpi, upi = b$upi, lci = b$lci, uci = b$uci, tau2h = b$tau2h)
  exres[[nm]] <- r
}
# Farebrother: port vs CompQuadForm
pq <- list()
if (requireNamespace("CompQuadForm", quietly = TRUE)) {
  set.seed(5)
  for (i in 1:40) { n <- sample(2:25, 1); lam <- sort(runif(n, 0.05, 6), decreasing = TRUE); q <- sum(lam)*runif(1, 0.2, 2)
    pq[[i]] <- list(lambda = lam, q = q, port = pQ(q, lam)$prob, farebrother = 1 - CompQuadForm::farebrother(q, lam)$Qq) }
}
# R's random numbers
rn <- list()
for (sd in c(1, 42, 2026, 3141592, 0, 2147483647, -5, 123456789)) for (df in c(1, 2, 5, 11, 30)) {
  set.seed(sd); rn[[length(rn) + 1]] <- list(seed = sd, df = df, unif = runif(3), norm = rnorm(3), t = rt(6, df)) }
# symmetric eigenvalues
ev <- list(); set.seed(9)
for (n in c(3, 5, 8, 15, 30)) { m <- matrix(rnorm(n*n), n); m <- (m + t(m))/2; ev[[length(ev) + 1]] <- list(n = n, m = as.vector(m), values = sort(eigen(m, symmetric = TRUE, only.values = TRUE)$values)) }
cat(jv(list(pimeta = "1.1.4", sets = res, boot = bs, examples = exres, pq = pq, rng = rn, eig = ev)), file = out)
