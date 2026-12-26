# Independent base R check of shared/bias-bounds.js. Usage: Rscript bias-bounds-r-validation.R out.json
# Weights are found by a general optimiser over all study weights (not the two-pool share the page uses), so this also
# checks that inverse-variance weights inside each design are optimal.
cases <- list(
  list(yi = c(-0.35, -0.28, -0.41, -0.55, -0.60), vi = c(0.020, 0.025, 0.018, 0.014, 0.010), obs = c(0, 0, 0, 1, 1), br = 0, bo = 0.05, tau = 0),
  list(yi = c(-0.35, -0.28, -0.41, -0.55, -0.60), vi = c(0.020, 0.025, 0.018, 0.014, 0.010), obs = c(0, 0, 0, 1, 1), br = 0.05, bo = 0.20, tau = 0.1),
  list(yi = c(0.10, 0.40, 0.90, 0.75, 1.10, 0.20), vi = c(0.090, 0.040, 0.010, 0.005, 0.020, 0.008), obs = c(0, 0, 1, 1, 1, 1), br = 0, bo = 0.10, tau = 0),
  list(yi = c(-1.2, -0.3, -0.3, -1.1), vi = c(0.01, 0.02, 0.03, 0.01), obs = c(1, 0, 0, 1), br = 0, bo = 0.05, tau = 0.05)
)
crit <- function(m) uniroot(function(x) pnorm(x - m) - pnorm(-x - m) - 0.95, c(0, m + 40), tol = 1e-13)$root
one <- function(d) {
  v <- d$vi + d$tau^2; B <- ifelse(d$obs == 1, d$bo, d$br); k <- length(v)
  half <- function(p) { l <- exp(p - max(p)); l <- l / sum(l); se <- sqrt(sum(l^2 * v)); se * crit(sum(l * B) / se) }
  p <- log(1 / v)
  for (i in 1:6) p <- optim(p, half, method = "BFGS", control = list(reltol = 1e-15, maxit = 5000))$par
  l <- exp(p - max(p)); l <- l / sum(l); mu <- sum(l * d$yi); h <- half(p)
  w <- 1 / v; m <- sum(w * d$yi) / sum(w); Q <- sum(w * (d$yi - m)^2)
  signs <- as.matrix(expand.grid(rep(list(c(-1, 1)), k)))            # largest noncentrality over the corners of the bias box
  ncp <- max(apply(signs, 1, function(s) { D <- s * B; sum(w * D^2) - sum(w * D)^2 / sum(w) }))
  c(d, list(mu = mu, half = h, share = sum(l[d$obs == 1]), Q = Q, compatP = pchisq(Q, k - 1, ncp = ncp, lower.tail = FALSE)))
}
num <- function(x) paste0("[", paste(sprintf("%.12g", x), collapse = ", "), "]")
out <- vapply(lapply(cases, one), function(r) paste0("  {", paste(sprintf("\"%s\": %s", names(r), vapply(r, num, "")), collapse = ", "), "}"), "")
writeLines(c("[", paste(out, collapse = ",\n"), "]"), commandArgs(TRUE)[1])
