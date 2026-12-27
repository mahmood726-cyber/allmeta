long <- function(rows) {
  m <- do.call(rbind, lapply(rows, unlist))
  data.frame(y = c(m[, 1], m[, 3]), n = c(m[, 2], m[, 4]), trt = rep(c(1, 0), each = nrow(m)))
}

# ---- IND: independent likelihood (lbeta form; rho = 0 is the binomial) ----
ll_ind <- function(D, b0, b1, rho) {
  mu <- plogis(b0 + b1 * D$trt)
  if (rho <= 0) return(sum(dbinom(D$y, D$n, mu, log = TRUE)))
  t <- (1 - rho) / rho; a <- mu * t; b <- (1 - mu) * t
  sum(lchoose(D$n, D$y) + lbeta(D$y + a, D$n - D$y + b) - lbeta(a, b))
}
gr_ind <- function(D, b0, b1, rho) {   # d ll / d(b0, b1)
  mu <- plogis(b0 + b1 * D$trt)
  if (rho <= 0) s <- D$y - D$n * mu else {
    t <- (1 - rho) / rho; a <- mu * t; b <- (1 - mu) * t
    da <- digamma(D$y + a) - digamma(D$n + t) - digamma(a) + digamma(t)
    db <- digamma(D$n - D$y + b) - digamma(D$n + t) - digamma(b) + digamma(t)
    s <- t * (da - db) * mu * (1 - mu)
  }
  c(sum(s), sum(s * D$trt))
}
inner <- function(D, rho, start, fix_b1 = NULL) {
  if (is.null(fix_b1)) {
    o <- optim(start, function(p) -ll_ind(D, p[1], p[2], rho), function(p) -gr_ind(D, p[1], p[2], rho),
               method = "BFGS", control = list(reltol = 1e-14, maxit = 5000))
    o <- optim(o$par, function(p) -ll_ind(D, p[1], p[2], rho), function(p) -gr_ind(D, p[1], p[2], rho),
               method = "BFGS", control = list(reltol = 1e-15, maxit = 5000))
    list(par = o$par, ll = -o$value)
  } else {
    o <- optimize(function(b0) -ll_ind(D, b0, fix_b1, rho), start[1] + c(-15, 15), tol = 1e-12)
    list(par = c(o$minimum, fix_b1), ll = -o$objective)
  }
}
rho_grid <- c(0, exp(seq(log(1e-6), log(0.95), length.out = 400)))
ind_max <- function(D, start, fix_b1 = NULL, grid = rho_grid) {
  vals <- numeric(length(grid)); par <- start
  for (i in seq_along(grid)) { r <- inner(D, grid[i], par, fix_b1); vals[i] <- r$ll; par <- r$par }
  j <- which.max(vals)
  lo <- max(grid[max(1, j - 1)], 1e-6); hi <- grid[min(length(grid), j + 1)]  # amendment A1: optimize never enters (0, 1e-6)
  st <- inner(D, grid[j], start, fix_b1)$par
  o <- optimize(function(r) -inner(D, r, st, fix_b1)$ll, c(lo, hi), tol = 1e-12)
  cand <- list(list(rho = grid[j], fit = inner(D, grid[j], st, fix_b1)), list(rho = o$minimum, fit = inner(D, o$minimum, st, fix_b1)))
  if (j <= 2) cand[[3]] <- list(rho = 0, fit = inner(D, 0, st, fix_b1))
  best <- cand[[which.max(sapply(cand, function(cc) cc$fit$ll))]]
  list(b0 = best$fit$par[1], b1 = best$fit$par[2], rho = best$rho, ll = best$fit$ll)
}
