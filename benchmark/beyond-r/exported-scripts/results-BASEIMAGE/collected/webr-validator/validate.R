# WebR Validator — auto-generated metafor script
library(metafor)

yi  <- c(-0.22, -0.31, 0.04, -0.18, -0.42, -0.09, -0.28, -0.15)
sei <- c(0.11, 0.14, 0.19, 0.09, 0.17, 0.13, 0.12, 0.1)
slab <- c("Trial A", "Trial B", "Trial C", "Trial D", "Trial E", "Trial F", "Trial G", "Trial H")

# Tight convergence: metafor's defaults (PM: tol = .Machine$double.eps^0.25; REML:
# threshold = 1e-5) stop up to ~5e-4 short of the optimum, which the 1e-4 comparison
# then flags as a mismatch. These controls take R to the optimum the browser computes.
res <- rma(yi, sei = sei, method = "PM", test = "z", slab = slab,
           control = list(tol = 1e-12, maxiter = 10000))
cat(sprintf("estimate=%.10f\nse=%.10f\nci.lb=%.10f\nci.ub=%.10f\ntau^2=%.10f\nI^2=%.10f\nQE=%.10f\n",
            as.numeric(res$b), as.numeric(res$se), as.numeric(res$ci.lb),
            as.numeric(res$ci.ub), as.numeric(res$tau2), as.numeric(res$I2),
            as.numeric(res$QE)))
# 95% prediction interval, t with k-1 df (Cochrane Handbook v6.5), with the model's SE as the browser
# uses it; predict(res) on a test = "z" fit would use z.
if (res$k >= 2) {
  pi.t <- as.numeric(res$b) + c(-1, 1) * qt(0.975, res$k - 1) * sqrt(res$tau2 + as.numeric(res$se)^2)
  cat(sprintf("pi.lb=%.10f\npi.ub=%.10f\n", pi.t[1], pi.t[2]))
}
cat("R:", R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")