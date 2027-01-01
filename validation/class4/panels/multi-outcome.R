source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
suppressPackageStartupMessages({ library(metafor); library(Matrix) })
cat("metafor", as.character(packageVersion("metafor")), "\n")
for (d in inp$datasets) {
  K <- d$K; k <- length(d$rows)
  Y <- t(sapply(d$rows, function(r) num(r$y))); S <- t(sapply(d$rows, function(r) num(r$se)))
  if (K == 1) { Y <- t(Y); S <- t(S) }
  dat <- data.frame(st = rep(seq_len(k), each = K), out = factor(rep(seq_len(K), k)), y = as.vector(t(Y)), s = as.vector(t(S)))
  Vl <- lapply(seq_len(k), function(i) { s <- S[i, ]; m <- outer(s, s) * d$rw; diag(m) <- s^2; m })
  Vb <- as.matrix(bdiag(Vl)); ok <- !is.na(dat$y)
  fit1 <- function(ctl) try_(rma.mv(y, Vb[ok, ok], mods = ~ 0 + out, random = ~ out | st, struct = "UN", data = dat[ok, ], control = ctl))
  f <- fit1(list(rel.tol = 1e-12, iter.max = 5000))
  if (is.null(f)) f <- fit1(list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-14, maxit = 10000))
  if (is.null(f)) f <- fit1(list())
  g <- paste(d$id, "mv", sep = "|")
  for (j in seq_len(K)) { put(paste(g, paste0("mu", j), sep = "|"), if (is.null(f)) NULL else f$beta[j]); put(paste(g, paste0("se", j), sep = "|"), if (is.null(f)) NULL else f$se[j]) }
  for (a in seq_len(K)) for (b in a:K) put(paste(g, paste0("Sigma", a, b), sep = "|"), if (is.null(f)) NULL else f$G[a, b])
  for (j in seq_len(K)) {
    h <- paste(d$id, paste0("uni", j), sep = "|"); yj <- Y[, j]; vj <- S[, j]^2; oj <- !is.na(yj)
    u <- try_(rma(yj[oj], vj[oj], method = "REML", control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)))
    put(paste(h, "mu", sep = "|"), if (is.null(u)) NULL else as.numeric(u$beta)); put(paste(h, "se", sep = "|"), if (is.null(u)) NULL else u$se); put(paste(h, "tau2", sep = "|"), if (is.null(u)) NULL else u$tau2)
  }
}
save()
