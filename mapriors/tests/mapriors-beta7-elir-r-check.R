## RBesT's own ELIR ESS for the one Beta case the stored mixtures flag (beta7 = 0.8 Beta(1.2, 40) + 0.2 Beta(3, 60)),
## against the exact defining integral E[i(p)/i_F(p)] on the logit scale (relative tolerance 1e-12).
## Run: Rscript mapriors-beta7-elir-r-check.R
## --exact-only needs base R only; the archived RBesT result is not regenerated in that mode.
exact_only <- "--exact-only" %in% commandArgs(TRUE)
if (exact_only) {
  m <- cbind(c(.8, 1.2, 40), c(.2, 3, 60))
} else {
  suppressMessages(library(RBesT))
  m <- mixbeta(c(.8, 1.2, 40), c(.2, 3, 60))
  rb <- as.numeric(ess(m, method = "elir"))
}
f <- function(x) { p <- plogis(x); sapply(seq_along(p), function(i) { pp <- p[i]; q <- plogis(-x[i]); l <- log(m[1, ]) + dbeta(pp, m[2, ], m[3, ], log = TRUE); mx <- max(l); w <- exp(l - mx); z <- sum(w)
  g <- (m[2, ] - 1) / pp - (m[3, ] - 1) / q; h <- -(m[2, ] - 1) / pp^2 - (m[3, ] - 1) / q^2; gm <- sum(w * g) / z; hm <- sum(w * (h + g^2)) / z
  v <- exp(mx) * z * (gm^2 - hm) * (pp * q)^2; if (is.finite(v)) v else 0 }) }
br <- seq(-300, 300, by = 2); ex <- 0
for (i in seq_len(length(br) - 1)) ex <- ex + integrate(f, br[i], br[i + 1], rel.tol = 1e-12, abs.tol = 0, subdivisions = 500L, stop.on.error = FALSE)$value
stopifnot(is.finite(ex), abs(ex - 37.773734) < 5e-7)
if (exact_only) cat(sprintf("Base R exact ELIR integral: %.6f\n", ex)) else cat(sprintf("RBesT %s ess(method='elir'): %.6f   exact integral: %.6f   RBesT - exact: %.4f (relative %.3f)\n", as.character(packageVersion("RBesT")), rb, ex, rb - ex, (rb - ex) / ex))
