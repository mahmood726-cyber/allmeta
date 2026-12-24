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
  th <- nma_thresh(mean.dk = d, lhood = V, post = V, nmatype = "fixed", mcid = 0.5, mcid.type = "decision")
  print(th$thresholds); cat("kstar:", th$kstar, "\n")
  optset <- function(dd, mcid = 0.5) { m <- c(0, dd); which(m >= mcid & max(m) - m <= mcid) }
  for (s in c(0, -0.3, -0.59, -0.61, -1.0, -1.59, -1.61)) cat("shift data point 2 by", s, "-> optimal set:", optset(c(2.0, 2.1 + s)), "\n")
})

chk("T3 empty optimal set", {
  d <- c(0.2, 0.3); V <- diag(0.1, 2)
  th <- nma_thresh(mean.dk = d, lhood = V, post = V, nmatype = "fixed", mcid = 0.5, mcid.type = "decision")
  print(th$thresholds); cat("kstar:", th$kstar, " length:", length(th$kstar), "\n")
  optset <- function(dd, mcid = 0.5) { m <- c(0, dd); which(m >= mcid & max(m) - m <= mcid) }
  cat("shift data point 2 by +0.2 -> optimal set:", optset(c(0.2, 0.5)), "\n")
})

chk("T4 rss.fixed counts one structural zero", {
  # chain 1-2, 2-3, 3-4: contrasts 1v3, 1v4, 2v4 have no data (3 structural zeros)
  X <- rbind(c(1,0,0), c(-1,1,0), c(0,-1,1))
  set.seed(1)
  A <- matrix(c(0.30,0.12,0.05, 0.12,0.40,0.15, 0.05,0.15,0.50), 3)  # a posterior covariance that is NOT of the chain form
  rc <- suppressMessages(recon_vcov(A, prior.prec = 0, X = X))
  D <- solve(A); s <- D[lower.tri(D, diag = TRUE)]
  cat("attributes:", paste(names(attributes(rc)), collapse = ", "), "\n")
  cat("rss.total:", attr(rc, "rss.total"), " rss.fixed:", attr(rc, "rss.fixed"), " rss.fitted:", attr(rc, "rss.fitted"), " rss.free:", format(attr(rc, "rss.free")), "\n")
  cat("fixed + fitted =", attr(rc, "rss.fixed") + attr(rc, "rss.fitted"), "\n")
  # s is ordered (1,1),(2,1),(3,1),(2,2),(3,2),(3,3) of D; with K=4 the R rows without data correspond to
  # the off-diagonal precision elements that no edge can produce. Hand value: squared s at every all-zero row of R.
  K <- 4; R <- matrix(0, 6, 6)
  for (i in 1:nrow(X)) { a <- if (any(X[i,] == -1)) which(X[i,] == -1) else 0; b <- which(X[i,] == 1)
    if (a > 0) { R[1 + 6 - (K-a+1)*(K-a)/2, 1 + 6 - (K-a)*(K-a-1)/2 + b-a-1] <- 1; R[1 + 6 - (K-b+1)*(K-b)/2, 1 + 6 - (K-a)*(K-a-1)/2 + b-a-1] <- 1; R[1 + 6 - (K-a+1)*(K-a)/2 + b-a, 1 + 6 - (K-a)*(K-a-1)/2 + b-a-1] <- -1 } else R[1 + 6 - (K-b+1)*(K-b)/2, b] <- 1 }
  z <- apply(R, 1, function(x) all(x == 0)); cat("all-zero rows of R:", which(z), "\n")
  cat("hand value of fixed RSS (sum of s^2 over ALL all-zero rows):", sum(s[z]^2), "\n")
  cat("first all-zero row only:", s[which(z)[1]]^2, "\n")
})

chk("T5 thresh_2d labels with trt.code", {
  suppressMessages(library(ggplot2))
  set.seed(2); K <- 6
  d <- c(0.3, 0.9, 0.5, 1.4, 1.2); V <- diag(c(0.05, 0.08, 0.06, 0.09, 0.07))
  codes <- c(10, 20, 30, 40, 50, 60)
  th  <- nma_thresh(mean.dk = d, lhood = V, post = V, nmatype = "fixed", trt.code = codes)
  th0 <- nma_thresh(mean.dk = d, lhood = V, post = V, nmatype = "fixed")
  lab <- function(p) { b <- ggplot_build(p); out <- character(0); for (l in b$data) if ("label" %in% names(l)) out <- c(out, as.character(l$label)); out }
  p  <- thresh_2d(th, 1, 2); p0 <- thresh_2d(th0, 1, 2)
  cat("labels with trt.code 10..60:", paste(lab(p), collapse = " | "), "\n")
  cat("labels with default codes   :", paste(lab(p0), collapse = " | "), "\n")
  cat("kstar with codes:", th$kstar, " thresholds new optimum (data point 1,2):\n"); print(th$thresholds[1:2,])
})
cat("\nDONE nmathresh\n")
