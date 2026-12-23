# Independent check of the anytime-valid e-value and confidence sequence, in base R (no packages).
# The e-value is computed by numerical integration of the likelihood ratio over the normal prior (integrate()), NOT by the closed form.
# Usage: the Playwright test (ALM_WEBR=1) substitutes the page engine's numbers into `cases` and runs this in WebR.
e_int <- function(est, V, rho, theta0) {
  f <- function(th) dnorm(th, theta0, 1/sqrt(rho)) * exp(V*(est-theta0)*(th-theta0) - 0.5*V*(th-theta0)^2)
  integrate(f, theta0 - 14/sqrt(rho), theta0 + 14/sqrt(rho), rel.tol = 1e-12, subdivisions = 2000L)$value
}
halfw <- function(V, rho, a) sqrt((V+rho) * log((V+rho)/(a^2*rho))) / V
rho_for <- function(V, a) { # minimise the half-width over rho numerically (independent of the Lambert W closed form)
  optimize(function(r) halfw(V, r, a), c(V*1e-4, V*10), tol = 1e-12)$minimum }
cases <- CASES
bad <- 0
for (cs in cases) {
  rho <- cs$rho; e_closed <- cs$e
  e_num <- e_int(cs$est, cs$V, rho, 0)
  hw <- halfw(cs$V, rho, 0.05)
  # the interval endpoints must have e-value exactly 1/alpha
  e_up <- e_int(cs$est, cs$V, rho, cs$est + hw); e_lo <- e_int(cs$est, cs$V, rho, cs$est - hw)
  rho_opt <- rho_for(cs$V, 0.05)
  ok <- abs(e_num/e_closed - 1) < 1e-8 && abs(e_up/20 - 1) < 1e-7 && abs(e_lo/20 - 1) < 1e-7 && abs(hw - cs$hw) < 1e-12
  cat(sprintf("est=%.4f V=%.2f rho=%.4f: e closed %.10g integrate %.10g | endpoint e %.8f %.8f | half-width %.12f vs page %.12f %s\n", cs$est, cs$V, rho, e_closed, e_num, e_up, e_lo, hw, cs$hw, if (ok) "ok" else "DIFFERS"))
  if (!ok) bad <- bad + 1
}
rho_pg <- cases[[1]]$rhoOpt; rho_r <- rho_for(cases[[1]]$V0, 0.05)
cat(sprintf("rho for planned information %.2f: engine (Lambert W) %.6f, R optimize() %.6f\n", cases[[1]]$V0, rho_pg, rho_r))
if (abs(rho_pg/rho_r - 1) > 1e-4) bad <- bad + 1
cat(if (bad == 0) "MATCH all" else sprintf("MISMATCH %d", bad), "\n")
