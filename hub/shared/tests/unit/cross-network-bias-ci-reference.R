# From repository root: Rscript hub/shared/tests/unit/cross-network-bias-ci-reference.R
# Synthetic inputs only. Conditional GLS with plug-in DL variance components;
# shared bias covariance is sd^2 on EVERY entry of each retained stream block.
for (pkg in c("metafor", "jsonlite")) {
  if (!requireNamespace(pkg, quietly = TRUE)) stop("Required installed package missing: ", pkg)
}
cases <- list(
  list(id = "known-single", yi = c(-0.2, -0.7), vi = c(0.04, 0.02),
       design = c("rct", "obs"), prior = list(obs = list(mean = -0.3, sd = 0))),
  list(id = "shared-obs", yi = c(-0.2, -0.24, -0.18, -0.7, -0.6),
       vi = c(0.04, 0.03, 0.05, 0.01, 0.02),
       design = c("rct", "rct", "rct", "obs", "obs"),
       prior = list(obs = list(mean = -0.1, sd = 0.3))),
  list(id = "both-heterogeneous", yi = c(-0.6, 0.1, -0.2, -1.2, 0.8, -1.4, 0.7),
       vi = c(0.02, 0.03, 0.04, 0.02, 0.05, 0.03, 0.06),
       design = c("rct", "rct", "rct", "ipd", "ipd", "obs", "obs"),
       prior = list(ipd = list(mean = 0.15, sd = 0.1), obs = list(mean = -0.25, sd = 0.4))),
  list(id = "omit-unprioritised-ipd", yi = c(-0.2, -0.3, 1.1, 1.3, -0.8),
       vi = c(0.02, 0.04, 0.001, 0.002, 0.03),
       design = c("rct", "rct", "ipd", "ipd", "obs"),
       prior = list(obs = list(mean = -0.2, sd = 0.15)))
)
reference <- function(c) {
  r <- c$design == "rct"
  anchor <- metafor::rma.uni(yi = c$yi[r], vi = c$vi[r], method = "DL", test = "z")
  tau2 <- as.numeric(anchor$tau2)
  sigma2 <- c(ipd = 0, obs = 0)
  shift <- numeric(length(c$yi))
  keep <- r
  for (s in c("ipd", "obs")) {
    ix <- c$design == s
    if (sum(ix) >= 2) {
      sigma2[s] <- metafor::rma.uni(yi = c$yi[ix] - as.numeric(anchor$b),
        vi = c$vi[ix] + tau2, method = "DL", test = "z")$tau2
    }
    if (!is.null(c$prior[[s]])) {
      keep <- keep | ix
      shift[ix] <- c$prior[[s]]$mean
    }
  }
  d <- c$design[keep]
  extra <- c(rct = 0, sigma2)[d]
  V <- diag(c$vi[keep] + tau2 + extra)
  for (s in names(c$prior)) {
    ix <- which(d == s)
    V[ix, ix] <- V[ix, ix] + c$prior[[s]]$sd^2
  }
  adjusted_y <- (c$yi - shift)[keep]
  fit <- metafor::rma.mv(yi = adjusted_y, V = V, method = "FE", test = "z", level = 95)
  c$expected <- list(mu_synthesis = as.numeric(fit$b), se_synthesis = fit$se,
    ci_lo = fit$ci.lb, ci_hi = fit$ci.ub, mu_anchor = as.numeric(anchor$b),
    se_anchor = anchor$se, tau2_rct = tau2,
    sigma2_ipd = unname(sigma2["ipd"]), sigma2_obs = unname(sigma2["obs"]))
  c
}
out <- list(R = R.version.string,
  packages = list(metafor = as.character(utils::packageVersion("metafor")),
                  jsonlite = as.character(utils::packageVersion("jsonlite"))),
  call = 'metafor::rma.mv(yi = adjusted_y, V = V, method = "FE", test = "z", level = 95)',
  variance_call = 'metafor::rma.uni(yi, vi, method = "DL", test = "z")',
  method = "Conditional GLS: plug-in DL anchor and stream variances, shared external bias covariance; normal 95% CI",
  cases = lapply(cases, reference))
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])
target <- file.path(dirname(script), "cross-network-bias-ci-reference.json")
jsonlite::write_json(out, target, auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat(out$R, "\nmetafor", out$packages$metafor, "; jsonlite", out$packages$jsonlite,
    "\n", out$call, "\nWrote", target, "with", length(out$cases), "synthetic cases\n")
