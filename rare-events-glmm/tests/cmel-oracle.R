# Independent oracle for the P30 zero-event cases (written by the takeover lane, 29 Nov 2026).
# CM.EL: exact conditional likelihood = Fisher noncentral hypergeometric, normal random log-OR,
# integrated by adaptive quadrature (integrate), maximised by optim + a tau=0 boundary profile.
# Does NOT call rma.glmm. UM.FS single_arm_all: metafor with several optimizers, compare loglik.
suppressMessages({library(jsonlite); library(BiasedUrn); library(metafor)})
args <- commandArgs(TRUE)
cases <- fromJSON(args[1], simplifyVector = FALSE)
app   <- fromJSON(args[2], simplifyVector = FALSE)$results
drop00 <- function(rows) Filter(function(r) { s <- r[[1]] + r[[3]]; s > 0 && s < r[[2]] + r[[4]] }, rows)
ll_study <- function(r, th, tau) {
  a <- r[[1]]; n1 <- r[[2]]; c <- r[[3]]; n2 <- r[[4]]; m <- a + c
  if (tau < 1e-10) return(log(dFNCHypergeo(a, n1, n2, m, exp(th))))
  f <- function(u) sapply(u, function(uu) dFNCHypergeo(a, n1, n2, m, exp(th + uu))) * dnorm(u, 0, tau)
  log(integrate(f, -12 * tau, 12 * tau, rel.tol = 1e-12, subdivisions = 2000L)$value)
}
ll <- function(rows, th, tau) sum(sapply(rows, ll_study, th = th, tau = tau))
out <- list()
for (nm in c("base", "double_zero", "double_all", "single_arm_all", "k2_after")) {
  rows <- drop00(cases[[nm]])
  b0 <- optimize(function(t) -ll(rows, t, 0), c(-8, 8), tol = 1e-12)
  fit <- optim(c(b0$minimum, log(0.3)), function(p) -ll(rows, p[1], exp(p[2])),
               method = "Nelder-Mead", control = list(reltol = 1e-14, maxit = 5000))
  best <- if (-fit$value > -b0$objective) list(th = fit$par[1], tau2 = exp(2 * fit$par[2]), ll = -fit$value)
          else list(th = b0$minimum, tau2 = 0, ll = -b0$objective)
  a <- app[[paste0(nm, "|CM.EL")]]
  ll_app <- ll(rows, a$theta, sqrt(max(a$tau2, 0)))
  out[[nm]] <- list(k = length(rows), oracle = best, app = list(theta = a$theta, tau2 = a$tau2, k = a$k, ll = ll_app),
                    d_theta = abs(a$theta - best$th), ll_app_minus_oracle = ll_app - best$ll)
  cat(sprintf("%-15s k=%d/%d  oracle th=%.9f tau2=%.3g ll=%.10f | app th=%.9f tau2=%.3g ll=%.10f | dth=%.2e dll=%+.2e\n",
      nm, length(rows), a$k, best$th, best$tau2, best$ll, a$theta, a$tau2, ll_app, abs(a$theta - best$th), ll_app - best$ll))
}
# UM.FS on single_arm_all: is R's default fit the optimum?
rows <- drop00(cases$single_arm_all); d <- do.call(rbind, lapply(rows, unlist))
a <- app[["single_arm_all|UM.FS"]]
for (opt in c("default", "bobyqa", "nloptwrap", "Nelder_Mead")) {
  ctrl <- if (opt == "default") list() else list(optimizer = opt)
  f <- try(suppressWarnings(rma.glmm(measure = "OR", ai = d[,1], n1i = d[,2], ci = d[,3], n2i = d[,4], model = "UM.FS", control = ctrl)), silent = TRUE)
  if (inherits(f, "try-error")) { cat("UM.FS", opt, "error\n"); next }
  cat(sprintf("UM.FS %-11s beta=%.9f tau2=%.9f logLik=%.10f\n", opt, f$beta, f$tau2, logLik(f)))
}
cat(sprintf("UM.FS app         beta=%.9f tau2=%.9f\n", a$theta, a$tau2))
write_json(out, args[3], auto_unbox = TRUE, digits = NA)
