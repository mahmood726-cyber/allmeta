# Three synthetic K=3 REML checks: retain a study reporting only one outcome.
# Run from any directory: Rscript --vanilla <this-file.R>
# No downloads, random generation, or clinical data.
for (p in c("metafor", "Matrix", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package: ", p)
}
script <- sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE))
stopifnot(length(script) == 1L)
destination <- sub("\\.R$", ".json", normalizePath(script, mustWork = TRUE))
base <- rbind(c(-0.4, -0.2, 0.2), c(0.6, -0.2, 0.2),
              c(-0.4, 0.8, 0.2), c(0.6, 0.8, 0.2),
              c(-0.4, -0.2, 1.2), c(0.6, -0.2, 1.2),
              c(-0.4, 0.8, 1.2), c(0.6, 0.8, 1.2))
singletons <- list(c(1.0, NA, NA), c(NA, -0.5, NA), c(NA, NA, 1.5))
se <- c(0.12, 0.18, 0.15)
rho <- 0.35
exact_call <- paste0('metafor::rma.mv(y, V = V[observed, observed, drop = FALSE], ',
  'mods = ~ 0 + outcome, random = ~ outcome | study, struct = "UN", ',
  'method = "REML", test = "z", data = d[observed, ], ',
  'control = list(optimizer = "nlm", gradtol = 1e-10, steptol = 1e-10, iterlim = 1000, tau2.init = start$tau2, rho.init = start$rho)); ',
  'start is the same call with control = list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-14, maxit = 10000)')
cases <- lapply(seq_along(singletons), function(i) {
  Y <- rbind(base, singletons[[i]])
  S <- matrix(rep(se, nrow(Y)), ncol = 3, byrow = TRUE)
  S[is.na(Y)] <- NA_real_
  blocks <- lapply(seq_len(nrow(Y)), function(j) {
    v <- outer(S[j, ], S[j, ]) * rho
    diag(v) <- S[j, ]^2
    v
  })
  V <- as.matrix(Matrix::bdiag(blocks))
  d <- data.frame(y = as.vector(t(Y)),
    outcome = factor(rep(1:3, nrow(Y))), study = rep(seq_len(nrow(Y)), each = 3))
  observed <- !is.na(d$y)
  stopifnot(sum(observed) == 25L, all(is.finite(V[observed, observed])))
  # Drop only missing outcome rows and matching covariance rows/columns.
  reml <- function(control) metafor::rma.mv(y, V = V[observed, observed, drop = FALSE],
    mods = ~ 0 + outcome, random = ~ outcome | study, struct = "UN",
    method = "REML", test = "z", data = d[observed, ], control = control)
  # BFGS alone stops about 1.6e-6 short of the REML maximum on these inputs;
  # nlm started from its answer reaches it to within about 4e-7.
  start <- reml(list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-14, maxit = 10000))
  fit <- reml(list(optimizer = "nlm", gradtol = 1e-10, steptol = 1e-10, iterlim = 1000,
    tau2.init = start$tau2, rho.init = start$rho))
  stopifnot(all(is.finite(c(fit$b, fit$se, fit$vb, fit$G, fit$ci.lb, fit$ci.ub))))
  list(name = paste0("only_outcome_", i), K = 3L, rho_within = rho,
    studies = lapply(seq_len(nrow(Y)), function(j) list(y = Y[j, ], se = S[j, ])),
    observed = sum(observed), mu = as.numeric(fit$b), se = unname(fit$se),
    cov = unname(fit$vb), Sigma_RE = unname(fit$G),
    ci_lo = unname(fit$ci.lb), ci_hi = unname(fit$ci.ub))
})
out <- list(R_version = R.version.string,
  packages = setNames(lapply(c("metafor", "Matrix", "jsonlite"),
    function(p) as.character(utils::packageVersion(p))), c("metafor", "Matrix", "jsonlite")),
  call = exact_call, cases = cases)
jsonlite::write_json(out, destination, digits = 17, pretty = TRUE, auto_unbox = TRUE, na = "null")
cat(R.version.string, "\n")
print(out$packages)
cat(exact_call, "\nWrote", length(cases), "synthetic cases to", basename(destination), "\n")
