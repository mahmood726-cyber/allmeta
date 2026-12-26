# pc2 R comparison, step 2: refit every replicate from pc2_dump.cjs with metafor::rma (DL / REML / tau2 fixed) and
# compute the forecast with an independent R implementation of the closed form. Usage: Rscript pc2_refit.R dump.json out.rds [cells_subset_n]
suppressMessages({library(metafor); library(jsonlite); library(parallel)})
a <- commandArgs(TRUE); D <- fromJSON(a[1], simplifyVector = FALSE)
cells <- D$cells; if (length(a) >= 3) cells <- cells[seq_len(as.integer(a[3]))]
one <- function(cl) {
  suppressMessages(library(metafor))
  ctl <- list(threshold = 1e-12, tau2.max = 100, maxiter = 1000)
  vi <- unlist(cl$vi); vN <- cl$vNew; z <- qnorm(0.975); R <- length(cl$P)
  pR <- IR <- numeric(R)
  nretry <- 0
  # tight convergence first; Fisher scoring can fail to reach 1e-12 -> retry with metafor's default stopping rule, then with step halving
  fit <- function(y, v) {
    if (cl$est == "known") return(rma(y, v, method = "DL", tau2 = cl$tau2))
    f <- tryCatch(rma(y, v, method = cl$est, control = ctl), error = function(e) NULL); if (!is.null(f)) return(f)
    nretry <<- nretry + 1
    f <- tryCatch(rma(y, v, method = cl$est, control = list(stepadj = 0.5, maxiter = 1000)), error = function(e) NULL); if (!is.null(f)) return(f)
    stop("rma failed twice")
  }
  for (r in seq_len(R)) {
    y <- unlist(cl$Y[[r]]); f <- tryCatch(fit(y, vi), error = function(e) NULL); if (is.null(f)) { pR[r] <- IR[r] <- NA; next }
    mu <- as.numeric(f$beta); se <- f$se; t2 <- f$tau2; W <- 1/se^2; w <- 1/(vN + t2); sd <- sqrt(se^2 + t2 + vN)
    ya <- (z*sqrt(W + w) - W*mu)/w; yb <- (-z*sqrt(W + w) - W*mu)/w    # m0 = 0
    pR[r] <- 1 - pnorm((ya - mu)/sd) + pnorm((yb - mu)/sd)
    u <- tryCatch(fit(c(y, cl$YN[[r]]), c(vi, vN)), error = function(e) NULL); if (is.null(u)) { pR[r] <- IR[r] <- NA; next }; IR[r] <- as.numeric(abs(as.numeric(u$beta))/u$se >= z)
  }
  pP <- unlist(cl$P); IP <- unlist(cl$I); ok <- !is.na(pR); d <- (IR - pR)[ok]; nfail <- sum(!ok)
  list(truth = cl$truth, k = cl$k, tau2 = cl$tau2, mult = cl$mult, est = cl$est, R = R,
       nused = sum(ok), nfail = nfail, nretry = nretry, maxdp = max(abs(pR - pP)[ok]), nI_disagree = sum((IR != IP)[ok]), diff = mean(d), mcse = sd(d)/sqrt(sum(ok)), diffPage = mean((IP - pP)[ok]), meanP_R = mean(pR[ok]), meanI_R = mean(IR[ok]))
}
cl <- makeCluster(4); t0 <- Sys.time()
res <- parLapply(cl, cells, one); stopCluster(cl)
tab <- do.call(rbind, lapply(res, as.data.frame)); saveRDS(tab, a[2]); cat("elapsed", format(Sys.time() - t0), "\n"); print(summary(tab$maxdp))
