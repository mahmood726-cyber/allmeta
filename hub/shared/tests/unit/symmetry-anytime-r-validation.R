# Independent base R check of shared/symmetry-anytime.js. Usage: Rscript symmetry-anytime-r-validation.R out.json
# Written from the density form 2 q(z) / (q(z) + q(-z)) with dnorm(), not from the logistic form the page uses.
cases <- list(
  list(yi = c(-0.30, -0.25, -0.40, -0.20, -0.50, -0.35, -0.60, -0.45), vi = c(0.010, 0.014, 0.018, 0.012, 0.015, 0.012, 0.020, 0.011), scale = 0.4, wt = 0.3),
  list(yi = c(0.9, -0.2, 0.5, 0.1, 0.7, 0.4, 0.6, 0.3, 0.8, 0.2), vi = c(0.20, 0.05, 0.10, 0.02, 0.15, 0.04, 0.08, 0.03, 0.12, 0.06), scale = 0.2, wt = 0),
  list(yi = c(1.2, 1.9, 0.8, 1.1, 1.6, 1.3, 1.4), vi = c(0.04, 0.09, 0.03, 0.05, 0.06, 0.02, 0.07), scale = 1, wt = 0.5)
)
one <- function(d) {
  m <- d$scale * qnorm(0.5 + (1:20 - 0.5) / 40); m <- c(m, -m); s <- sqrt(d$vi + d$wt^2)
  e <- function(theta, k) { z <- d$yi[1:k] - theta; mean(vapply(m, function(b) { q <- dnorm(z, b, s[1:k]); r <- dnorm(-z, b, s[1:k]); prod(2 * q / (q + r)) }, 0)) }
  k <- length(d$yi); f <- function(x) e(x, k) - 20; r <- range(d$yi); u <- 3 * max(diff(r), 0.5)
  c(d, list(e = vapply(1:k, function(j) e(0, j), 0), lo = uniroot(f, c(r[1] - u, mean(d$yi)), tol = 1e-13)$root, hi = uniroot(f, c(mean(d$yi), r[2] + u), tol = 1e-13)$root))
}
num <- function(x) paste0("[", paste(sprintf("%.12g", x), collapse = ", "), "]")
out <- vapply(lapply(cases, one), function(r) paste0("  {", paste(sprintf("\"%s\": %s", names(r), vapply(r, num, "")), collapse = ", "), "}"), "")
writeLines(c("[", paste(out, collapse = ",\n"), "]"), commandArgs(TRUE)[1])
