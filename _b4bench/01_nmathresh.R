lib <- Sys.getenv("R_LIBS_USER_BENCH", "F:/claude-temp/b4bench/lib"); .libPaths(c(lib, .libPaths()))
suppressMessages(library(nmathresh))
cat("nmathresh", as.character(packageVersion("nmathresh")), "\n")
chk <- function(id, expr) { cat("\n==== ", id, " ====\n", sep = ""); r <- tryCatch(withCallingHandlers(expr, warning = function(w) {cat("WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}), error = function(e) cat("ERROR:", conditionMessage(e), "\n")); invisible(r) }

chk("T1 recon_vcov row order", {
  # 4 treatments, basic parameters d2 d3 d4. Data rows in the order 1v4, 1v2, 2v3, 1v3
  X <- rbind(c(0,0,1), c(1,0,0), c(-1,1,0), c(0,1,0))
  v <- c(0.4, 0.1, 0.3, 0.2)
  post <- solve(t(X) %*% diag(1/v) %*% X)
  rc <- recon_vcov(post, prior.prec = 0, X = X)
  cat("true variances in row order of X:", v, "\n")
  cat("recon_vcov diagonal            :", format(diag(rc), digits = 8), "\n")
  y <- c(1.0, 0.5, 0.2, 0.8)
  d <- as.vector(post %*% t(X) %*% diag(1/v) %*% y)
  cat("mean.dk:", format(d, digits = 8), "\n")
  t_true <- nma_thresh(mean.dk = d, lhood = diag(v), post = post, nmatype = "fixed", X = X)
  t_rec  <- nma_thresh(mean.dk = d, lhood = rc, post = post, nmatype = "fixed", X = X)
  cat("thresholds with TRUE likelihood covariance:\n"); print(t_true$thresholds)
  cat("thresholds with recon_vcov output:\n"); print(t_rec$thresholds)
  # same, rows in canonical order 1v2,1v3,1v4,2v3: must agree with the true one
  o <- c(2,4,1,3); rc2 <- recon_vcov(post, prior.prec = 0, X = X[o,])
  cat("canonical row order, recon diag:", format(diag(rc2), digits = 8), " true:", v[o], "\n")
  # audit's own numbers: search the 24 permutations for the 0.0875 / 0.35 pair is not needed; brute-force check
  bf <- function(i, lo, hi) { f <- function(dl) { yy <- y; yy[i] <- yy[i] + dl; dd <- as.vector(post %*% t(X) %*% diag(1/v) %*% yy); which.max(c(0, dd)) }
    k0 <- f(0); up <- tryCatch(uniroot(function(z) (f(z) == k0) - 0.5, c(0, hi), tol = 1e-10)$root, error = function(e) Inf)
    dn <- tryCatch(uniroot(function(z) (f(z) == k0) - 0.5, c(lo, 0), tol = 1e-10)$root, error = function(e) -Inf); c(lo = dn, hi = up) }
  cat("brute-force thresholds (shift each data point until the best treatment changes):\n")
  print(t(sapply(1:4, bf, lo = -50, hi = 50)))
})

chk("T2 MCID decision rule, missed threshold", {
  d <- c(2.0, 2.1); V <- diag(0.1, 2)
  th <- nma_thresh(mean.dk = d, lhood = V, post = V, nmatype = "fixed", X = diag(2), mcid = 0.5, mcid.type = "decision")
  print(th$thresholds); cat("kstar:", th$kstar, "\n")
  optset <- function(dd, mcid = 0.5) { m <- c(0, dd); which(m >= mcid & max(m) - m <= mcid) }
  for (s in c(0, -0.3, -0.59, -0.61, -1.0, -1.59, -1.61)) cat("shift data point 2 by", s, "-> optimal set:", optset(c(2.0, 2.1 + s)), "\n")
})

chk("T3 empty optimal set", {
  d <- c(0.2, 0.3); V <- diag(0.1, 2)
  th <- nma_thresh(mean.dk = d, lhood = V, post = V, nmatype = "fixed", X = diag(2), mcid = 0.5, mcid.type = "decision")
  print(th$thresholds); cat("kstar:", th$kstar, " length:", length(th$kstar), "\n")
  optset <- function(dd, mcid = 0.5) { m <- c(0, dd); which(m >= mcid & max(m) - m <= mcid) }
  cat("shift data point 2 by +0.2 -> optimal set:", optset(c(0.2, 0.5)), "\n")
})

chk("T4 rss.fixed counts one structural zero", {
  # star network 1-2, 1-3, 1-4: contrasts 2v3, 2v4, 3v4 have no data (3 structural zeros)
  X <- diag(3)
  A <- matrix(c(0.30,0.12,0.05, 0.12,0.40,0.15, 0.05,0.15,0.50), 3)  # a posterior covariance with correlations (e.g. from a random-effects or shared-baseline model)
  rc <- suppressMessages(recon_vcov(A, prior.prec = 0, X = X))
  D <- solve(A); s <- D[lower.tri(D, diag = TRUE)]
  cat("attributes:", paste(names(attributes(rc)), collapse = ", "), "\n")
  cat("rss.total:", attr(rc, "rss.total"), " rss.fixed:", attr(rc, "rss.fixed"), " rss.fitted:", attr(rc, "rss.fitted"), " rss.free:", format(attr(rc, "rss.free")), "\n")
  cat("fixed + fitted =", attr(rc, "rss.fixed") + attr(rc, "rss.fitted"), "\n")
  # s holds elements (1,1),(2,1),(3,1),(2,2),(3,2),(3,3) of the precision; the off-diagonal ones (2,1),(3,1),(3,2) can only
  # come from edges 2v3, 2v4, 3v4, which the star network does not have: all three are structural zeros
  off <- c(2, 3, 5)
  cat("off-diagonal precision elements:", s[off], "\n")
  cat("hand value of fixed RSS (sum of squares of all three):", sum(s[off]^2), "\n")
  cat("first one only:", s[off][1]^2, "\n")
  cat("fit residual of the diagonal elements (true 'fitted' RSS):", attr(rc, "rss.total") - sum(s[off]^2), "\n")
})

chk("T5 thresh_2d labels with trt.code", {
  suppressMessages(library(ggplot2))
  K <- 6; codes <- c(10, 20, 30, 40, 50, 60)
  ed <- rbind(c(1,2), c(1,3), c(2,3), c(1,4), c(3,4), c(2,5), c(4,5), c(1,6), c(5,6), c(3,6))
  X <- matrix(0, nrow(ed), K - 1); for (i in 1:nrow(ed)) { if (ed[i,1] > 1) X[i, ed[i,1] - 1] <- -1; X[i, ed[i,2] - 1] <- 1 }
  v <- c(0.05, 0.08, 0.06, 0.09, 0.07, 0.05, 0.06, 0.08, 0.07, 0.05); y <- c(0.5, 0.9, 0.3, 0.7, -0.1, 0.6, 0.5, 1.0, -0.2, 0.2)
  post <- solve(t(X) %*% diag(1/v) %*% X); d <- as.vector(post %*% t(X) %*% diag(1/v) %*% y)
  cat("d vs treatment 1:", round(d, 4), "\n")
  th  <- suppressMessages(nma_thresh(mean.dk = d, lhood = diag(v), post = post, nmatype = "fixed", X = X, trt.code = codes))
  th0 <- suppressMessages(nma_thresh(mean.dk = d, lhood = diag(v), post = post, nmatype = "fixed", X = X))
  lab <- function(p) { b <- ggplot_build(p); out <- character(0); for (l in b$data) if ("label" %in% names(l)) out <- c(out, as.character(l$label)); out }
  for (pr in list(c(1, 2), c(3, 5), c(8, 9))) {
    p  <- suppressMessages(thresh_2d(th, pr[1], pr[2])); p0 <- suppressMessages(thresh_2d(th0, pr[1], pr[2]))
    cat("data points", pr, "\n  labels with trt.code 10..60:", paste(lab(p), collapse = " | "), "\n  labels with default codes   :", paste(lab(p0), collapse = " | "), "\n")
    cat("  new optimum named by nma_thresh for these two points, with codes: ", paste(unlist(th$thresholds[pr, c("lo.newkstar", "hi.newkstar")]), collapse = " "), " ; default: ", paste(unlist(th0$thresholds[pr, c("lo.newkstar", "hi.newkstar")]), collapse = " "), "\n")
  }
  cat("kstar with codes:", th$kstar, " ; default:", th0$kstar, "\n")
})
cat("\nDONE nmathresh\n")
