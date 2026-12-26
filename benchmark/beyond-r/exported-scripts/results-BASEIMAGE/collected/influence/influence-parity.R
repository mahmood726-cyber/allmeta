# Influence parity batch 1
suppressMessages(library(metafor))
dat <- data.frame(study = c("Smith", "Jones", "Khan", "Lee", "Park", "Outlier", "Chen", "Garcia", "Ahmed", "Brown"),
  yi = c(0.25, 0.18, 0.4, 0.3, 0.12, 0.85, 0.22, 0.32, 0.45, 0.28),
  sei = c(0.08, 0.1, 0.15, 0.09, 0.07, 0.09, 0.08, 0.12, 0.17, 0.1))
dat$vi <- dat$sei^2
# Select REML independently from the data, never from the embedded app values.
# The REML terms use P = diag(w) - w w'/W, w = 1/(v+t), written as sums of
# non-negative pairwise terms, so variances many decades apart keep their
# relative precision (no eigenvalues, no difference of large sums). Compare
# boundary and interior modes using adaptive score/likelihood bounds, not a
# fixed grid or one root.
reml_tau <- function(y, v) {
  k <- length(y)
  stopifnot(length(v) == k, all(is.finite(y)), all(is.finite(v)), all(v > 0))
  if (k < 2L) return(0)
  y <- y - y[which.min(v)]
  scale <- max(sqrt(max(v)), abs(y)); y <- y/scale; v <- (v/scale)/scale
  unscale <- function(t) { ans <- t*scale*scale; stopifnot(is.finite(ans)); ans }
  upper <- sum((y-mean(y))^2)
  if (upper == 0) return(0)
  if (k == 2L) return(unscale(max(0, ((y[1]-y[2])^2-sum(v))/2)))
  if (all(v == v[1])) return(unscale(max(0, upper/(k-1)-v[1])))
  dy <- outer(y, y, "-")
  others <- function(x) { s <- c(0, cumsum(x)); r <- rev(c(0, cumsum(rev(x)))); s[seq_len(k)] + r[-1L] }
  # upper = y'(I-11'/k)y: the score y'P^2y-tr(P) is negative for t >= upper.
  evaluations <- 0L; eps <- 64*.Machine$double.eps*(k+1)
  at <- function(t) {
    evaluations <<- evaluations + 1L
    if (evaluations > 100000L) stop("REML global likelihood search did not resolve")
    # P = diag(w) - w w'/W is the Laplacian of the pair weights G_ij = w_i w_j/W = q_i w_j, each at
    # most min(w_i, w_j); every term below is a sum of non-negative pair terms in G. Powers of w
    # overflowed (vi 1e-80 with 1) and powers of q = w/W underflowed (se 1e-90 with 1; round 2).
    d <- v+t; w <- 1/d; W <- sum(w); q <- w/W
    G <- outer(q, w); G <- (G+t(G))/2; diag(G) <- 0
    pd <- q*others(w)  # diag(P) = row sums of G
    u <- rowSums(G*dy); du <- outer(u, u, "-")  # u = Py
    A <- sum(u*u); B <- sum(pd)  # y'P^2y and tr(P)
    C <- sum(G*du*du)/2  # y'P^3y
    D <- sum(pd*pd) + sum(G*G)  # tr(P^2)
    Q <- sum(G*dy*dy)/2  # y'Py
    # log det of the contrast covariance = sum(log(d)) + log(W) - log(k).
    ans <- list(t=t, ll=-(sum(log(d)) + log(W) - log(k) + Q)/2, A=A, B=B, s=(A-B)/2, C=C, D=D)
    # A, C and D may overflow to Inf near t = 0 when two or more variances are tiny (se 1e-55, 1e-55, 1).
    # Inf is then the right bound: the score is positive there, and the interval is split, not skipped.
    if (anyNA(unlist(ans)) || !all(is.finite(c(t, ans$ll, B)))) stop("REML search exceeds numerical precision")
    ans
  }
  boundary <- at(0); best <- boundary
  take <- function(p) {
    if (p$ll > best$ll || (best$t == 0 && boundary$s > 0 && p$t > 0 &&
        p$ll >= best$ll-eps*max(1, abs(best$ll)))) best <<- p
  }
  polish <- function(a, b) {
    # Bisect until the bracket is two adjacent doubles: a fixed 200 steps stopped above a mode below
    # 2^-200*upper, and that unpolished point then hid the mode (round 2).
    repeat {
      mid <- a$t+(b$t-a$t)/2
      if (mid == a$t || mid == b$t) break
      m <- at(mid); if (m$s > 0) a <- m else b <- m
    }
    take(at(a$t+(b$t-a$t)/2))
  }
  stack <- list(list(boundary, at(upper)))
  while (length(stack)) {
    interval <- stack[[length(stack)]]; stack[[length(stack)]] <- NULL
    a <- interval[[1]]; b <- interval[[2]]; width <- b$t-a$t
    # A(t) and B(t) decrease, bounding the score throughout [a,b].
    # Written as A*(1 +/- eps) so that an infinite A gives Inf, never Inf - Inf.
    sLo <- (b$A*(1-eps)-a$B*(1+eps))/2
    sHi <- (a$A*(1+eps)-b$B*(1-eps))/2
    if (a$t > 0 && a$s == 0) take(a)
    if (b$s == 0) take(b)
    if (sLo > 0 || sHi < 0) next
    if (a$s > 0 && b$s < 0 && !(best$t > 0 && a$t <= best$t && best$t <= b$t)) polish(a, b)
    # ll'' = D/2-C. Strict concavity certifies the bracketed maximum.
    if (a$D*(1+eps)/2 < b$C*(1-eps)) next
    # Integrating either score bound limits every possible interior gain.
    riseA <- width*max(0, sHi); riseB <- width*max(0, -sLo)
    bound <- min(a$ll+riseA+eps*(abs(a$ll)+riseA), b$ll+riseB+eps*(abs(b$ll)+riseB))
    if (bound <= best$ll + 1e-11 + eps*max(k, abs(best$ll))) next
    floor <- min(v) # every contrast eigenvalue is at least min(v) (interlacing)
    mid <- if (b$t+floor > 4*(a$t+floor)) sqrt(a$t+floor)*sqrt(b$t+floor)-floor else a$t+width/2
    if (mid <= a$t || mid >= b$t) next
    m <- at(mid); stack <- c(stack, list(list(a, m), list(m, b)))
  }
  unscale(best$t)
}
# Fix tau2 only after selecting it for THIS subset. This prevents metafor's
# local optimizer/boundary check from replacing the selected mode.
rma_fit <- metafor::rma.uni  # the unpatched fitter (see with_code below)
refit <- function(...) {
  args <- list(...); keep <- if (is.null(args$subset)) seq_along(args$yi) else args$subset
  args$tau2 <- reml_tau(args$yi[keep], args$vi[keep])
  # Tight convergence, kept in model$control: a metafor without code2 (4.x) refits each
  # deletion itself with x$control, so its local REML search starts here and stops at 1e-12.
  if (is.null(args$control)) args$control <- list(tau2.init = args$tau2, threshold = 1e-12*max(1, args$tau2), maxiter = 10000L)
  model <- do.call(rma_fit, args)
  # tau2 was estimated above. Restore estimated-model metadata and the
  # metafor parameter penalties, retaining its likelihood and tau2 SE.
  # Diagnostic outlist results contain no fit.stats to repair.
  if (!is.null(model$fit.stats)) {
    model$tau2.fix <- FALSE; model$parms <- model$parms + 1L
    n <- c(ML=model$k, REML=model$k-model$p)
    for (est in names(n)) {
      ll <- model$fit.stats["ll", est]; q <- model$parms
      model$fit.stats["AIC", est] <- -2*ll + 2*q
      model$fit.stats["BIC", est] <- -2*ll + q*log(n[est])
      m <- max(n[est], q+2)
      model$fit.stats["AICc", est] <- -2*ll + 2*q*m/(m-q-1)
    }
  }
  model
}
fit <- function(y, v, slab) refit(yi=y, vi=v, slab=slab, method="REML", test="z")
# The existing code2 hooks bind the subset fitter locally in each diagnostic.
# They do not mutate the full model or hold its tau2 fixed across deletions.
code <- "rma.uni <- refit"
# metafor 4.x has no code2 hook. There the same substitution is made by binding rma.uni to
# refit inside the metafor namespace for the duration of the call, then restoring it, so every
# deletion refit uses the global REML search on any metafor version.
has_code2 <- "code2" %in% names(formals(metafor:::leave1out.rma.uni))
with_code <- function(f, ...) {
  if (has_code2) return(f(..., code2 = code))
  ns <- asNamespace("metafor"); unlockBinding("rma.uni", ns)
  assign("rma.uni", refit, envir = ns)
  on.exit({ assign("rma.uni", rma_fit, envir = ns); lockBinding("rma.uni", ns) })
  f(...)
}
# metafor 5.2.1 rma.uni (REML, Fisher scoring) takes the step adj <- (Y'PPY - tr(P))/tr(PP), resets only NA steps to 0, then
# halves while tau2 + adj < 0. When tr(PP) underflows to 0 (for example one sampling variance near 1e300) the step is -Inf and
# that loop never ends, so rma(), influence() and baujat() never return, even with tau2 given. The same iterations are
# repeated here first, from the globally selected tau2 that fit() gives to metafor.
fs_hangs <- function(y, v, init) {
  k <- length(y); X <- cbind(rep(1, k)); Y <- as.matrix(scale(y, center = TRUE, scale = FALSE))
  tau2 <- init; threshold <- 1e-12*max(1, init); change <- threshold + 1; iter <- 0
  while (change > threshold) {
    iter <- iter + 1; old <- tau2; wi <- 1/(v + tau2); if (any(is.infinite(wi))) return(FALSE)
    W <- diag(wi, nrow = k); P <- W - W %*% X %*% tcrossprod(qr.solve(sqrt(W) %*% X, diag(k))) %*% crossprod(X, W); PP <- P %*% P
    adj <- c(crossprod(Y, PP) %*% Y - sum(diag(P)))/sum(diag(PP)); if (is.na(adj)) adj <- 0
    if (adj == -Inf) return(TRUE)
    while (tau2 + adj < 0) adj <- adj/2
    tau2 <- tau2 + adj; change <- abs(old - tau2); if (iter > 10000) return(FALSE)
  }
  FALSE
}
hang <- c(fs_hangs(dat$yi, dat$vi, reml_tau(dat$yi, dat$vi)),
  sapply(seq_len(nrow(dat)), function(i) fs_hangs(dat$yi[-i], dat$vi[-i], reml_tau(dat$yi[-i], dat$vi[-i]))))
if (any(hang)) stop(paste0("metafor cannot fit ", paste(c("the full data", paste("the data without", dat$study))[hang], collapse = "; "),
  ": its Fisher-scoring step is -Inf and rma() would never return (see the comment above). No R check of these values is possible with metafor."), call. = FALSE)
res <- fit(dat$yi, dat$vi, dat$study)
inf <- with_code(influence, res)
print(inf, digits = 4, infonly = FALSE)
pdf("influence-parity-plots.pdf")
plot(inf, plotinf = c(1, 2, 3, 4, 5, 6, 7, 8), plotdfbs = TRUE, logcov = TRUE, slab.style = 1)
with_code(baujat, res, symbol = "ids", grid = FALSE)
invisible(dev.off())
cat(sprintf("metafor %s, %s\n", packageVersion("metafor"), R.version.string))
