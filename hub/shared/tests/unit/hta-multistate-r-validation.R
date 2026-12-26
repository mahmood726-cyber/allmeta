# Independent R reference for HTA multiStateModel.js (continuous-time Markov cohort model).
# expm / msm / mstate are not available in webR. Transition probabilities P(t) = exp(Q t) are computed in base R
# two ways: scaling-and-squaring with a 25-term Taylor series, and (as a cross-check) the eigen-decomposition.
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, arr), collapse = ","), "]")
expm_ref <- function(A) { n <- nrow(A); s <- max(0, ceiling(log2(max(norm(A, "I"), 1e-300))) + 8); B <- A / 2^s
  E <- diag(n); term <- diag(n); for (k in 1:25) { term <- term %*% B / k; E <- E + term }
  for (i in seq_len(s)) E <- E %*% E; E }
expm_eig <- function(A) { e <- eigen(A); Re(e$vectors %*% diag(exp(e$values), nrow(A)) %*% solve(e$vectors)) }
set.seed(20261217); out <- character(0); worst <- 0
for (i in 1:40) {
  n <- sample(2:6, 1); absorbing <- if (i %% 4 == 0) integer(0) else n
  scale <- c(0.01, 0.2, 1, 8, 60)[1 + i %% 5]
  Q <- matrix(0, n, n)
  for (a in 1:n) for (b in 1:n) if (a != b && !(a %in% absorbing) && (b > a || runif(1) < 0.4)) Q[a, b] <- signif(rexp(1, 1 / scale), 4)
  if (length(absorbing) == 0) for (a in 1:n) { b <- if (a == n) 1 else a + 1; if (Q[a, b] == 0) Q[a, b] <- signif(rexp(1, 1 / scale), 4) }
  diag(Q) <- -rowSums(Q)
  dt <- c(0.25, 1, 1 / 12, 2)[1 + i %% 4]; horizon <- c(10, 20, 5, 40)[1 + i %% 4]; hcc <- i %% 2 == 0
  rc <- c(0, 0.035, 0.06)[1 + i %% 3]; ro <- c(0.035, 0, 0.015)[1 + i %% 3]
  init <- rep(0, n); init[1] <- if (i %% 3 == 0) 0.7 else 1; if (i %% 3 == 0) init[2] <- 0.3
  cost <- signif(runif(n, 0, 5000), 4); qaly <- signif(runif(n, 0, 1), 3); if (length(absorbing)) { cost[n] <- 0; qaly[n] <- 0 }
  P <- expm_ref(Q * dt); Pe <- try(expm_eig(Q * dt), silent = TRUE)
  if (!inherits(Pe, "try-error") && all(is.finite(Pe)) && kappa(eigen(Q)$vectors) < 1e6) worst <- max(worst, max(abs(P - Pe)))
  nc <- ceiling(horizon / dt); occ <- init; tc <- 0; tq <- 0; tr <- matrix(0, nc + 1, n); tr[1, ] <- init
  for (c in 1:nc) { prev <- occ; occ <- drop(init %*% expm_ref(Q * dt * c)); tr[c + 1, ] <- occ
    use <- if (hcc) (prev + occ) / 2 else occ; time <- c * dt
    tc <- tc + sum(use * cost) * dt / (1 + rc)^time; tq <- tq + sum(use * qaly) * dt / (1 + ro)^time }
  stat <- if (length(absorbing) == 0) { A <- rbind(t(Q), rep(1, n)); drop(qr.solve(A, c(rep(0, n), 1))) } else rep(NA, n)
  keep <- unique(c(1, 2, 3, round(nc / 2), nc, nc + 1))
  out <- c(out, sprintf('{"id":"M%d","n":%d,"absorbing":%s,"Q":%s,"dt":%s,"horizon":%s,"hcc":%s,"rc":%s,"ro":%s,"init":%s,"cost":%s,"qaly":%s,"P":%s,"rows":%s,"trace":%s,"totalCosts":%s,"totalQalys":%s,"stationary":%s,"sojourn":%s}',
    i, n, if (length(absorbing)) n - 1 else -1, mat(Q), num(dt), num(horizon), tolower(hcc), num(rc), num(ro), arr(init), arr(cost), arr(qaly), mat(P), arr(keep - 1), mat(tr[keep, , drop = FALSE]), num(tc), num(tq), arr(stat), arr(ifelse(diag(Q) < 0, -1 / diag(Q), NA))))
}
writeLines(paste0('{"source":"base R 4.5.1 (webR): exp(Q t) by scaling and squaring with a 25-term Taylor series; eigen-decomposition cross-check max difference ', num(worst), '","cases":[', paste(out, collapse = ",\n"), "]}"), "hta-multistate-r-validation.json")
cat("done", length(out), "eigen cross-check", worst, "\n")
