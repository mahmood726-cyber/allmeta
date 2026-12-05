# [B4] nma-dose-response-app fitEmax: weighted Emax fit without baseline, y = Emax * d / (ED50 + d),
# at several dose units. Changing the dose unit (dose x s) must give ED50 x s with the same Emax and SSE.
# The page bounds ED50 to [0.01 * min positive dose, 5 * max dose] and Emax to [-2R, 3R] (R = effect range);
# the minimum below is interior to both, so it is the unconstrained weighted least-squares fit.
#   1. nls(algorithm = "port") from the profile minimum
#   2. base-R optimize() over log(ED50) with Emax profiled out by weighted least squares (relative tolerance)
# Run: Rscript --vanilla tests/fixtures/b4-dose-response-emax-ed50-reference.R
d0 <- c(5, 10, 40, 20, 30, 15)
y <- c(0.28, 0.49, 1.30, 0.66, 0.35, 0.60)
w <- c(69, 59, 44, 69, 51, 60)
fit_at <- function(s) {
  d <- d0 * s
  prof <- function(le) { g <- d / (exp(le) + d); em <- sum(w * g * y) / sum(w * g^2); sum(w * (y - em * g)^2) }
  lo <- log(0.01 * min(d)); hi <- log(5 * max(d))
  o <- optimize(prof, c(lo, hi), tol = 1e-12 * max(1, abs(lo), abs(hi)))
  ed <- exp(o$minimum); g <- d / (ed + d); em <- sum(w * g * y) / sum(w * g^2)
  n <- nls(y ~ emax * d / (ed50 + d), start = list(emax = em, ed50 = ed), weights = w, algorithm = "port",
           control = nls.control(tol = 1e-12, scaleOffset = 1))
  cf <- coef(n)
  list(s = s, emax = unname(cf["emax"]), ed50 = unname(cf["ed50"]), sse = sum(w * residuals(n)^2),
       emax_profile = em, ed50_profile = ed, sse_profile = o$objective)
}
cases <- lapply(c(1, 1e-4, 1e-6, 1e-7), fit_at)
for (cs in cases) cat(sprintf("s = %g  nls: Emax %.12g ED50/s %.12g SSE %.12g | profile: Emax %.12g ED50/s %.12g SSE %.12g\n",
  cs$s, cs$emax, cs$ed50 / cs$s, cs$sse, cs$emax_profile, cs$ed50_profile / cs$s, cs$sse_profile))
num <- function(z) sprintf("%.17g", z)
json <- paste0('{\n  "generator": "tests/fixtures/b4-dose-response-emax-ed50-reference.R",\n  "R": "', R.version.string, '",\n',
  '  "dose": [', paste(d0, collapse = ", "), '],\n  "effect": [', paste(num(y), collapse = ", "), '],\n  "weight": [', paste(w, collapse = ", "), '],\n',
  '  "cases": [\n', paste(sapply(cases, function(cs) paste0('    {"s": ', num(cs$s), ', "emax": ', num(cs$emax), ', "ed50": ', num(cs$ed50), ', "sse": ', num(cs$sse), '}')), collapse = ",\n"),
  '\n  ]\n}\n')
writeLines(json, "tests/fixtures/b4-dose-response-emax-ed50-reference.json")
