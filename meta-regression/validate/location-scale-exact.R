# Location-scale meta-regression: exact optimum and exact scale SEs.  Independent R check.
#
# Run (R >= 4.3 with metafor, metadat, numDeriv; also runs in the repo's bundled webR):
#   Rscript meta-regression/validate/location-scale-exact.R > meta-regression/validate/location-scale-exact.json
#
# Model: metafor::rma(yi, vi, mods = ~ x, scale = ~ x, link = "log", method = "ML", test = "z").
# metafor maximises the profile likelihood by BFGS and takes the scale (alpha) covariance
# from a NUMERICAL Hessian (numDeriv). Here the full log-likelihood in (b0, b1, a0, a1) is
# differentiated SYMBOLICALLY (stats::deriv3); Newton steps from metafor's solution give the
# exact ML optimum, and the alpha block of the inverse exact Hessian gives the exact scale
# covariance (identical to the inverse Hessian of the profile likelihood). Reported per
# dataset: metafor's estimates/SEs, the exact ones, the exact gradient at metafor's solution
# and both log-likelihoods.
# shared/location-scale.js is compared with the `exact` values in
# hub/shared/tests/unit/location-scale-exact.test.mjs.
#
# Data: the three P08 parity inputs (hub/shared/tests/r/p08-meta-regression-input.json)
# embedded below, plus metadat examples built in the script.
suppressMessages({library(metafor); library(metadat)})
cases <- list(
  list(id="constant_scale",
    y=c(-0.9,0.1,-0.6,0.4,-0.3,0.7,0.0,1.0,0.3,1.3),
    v=c(0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001),
    x=c(-2,-2,-1,-1,0,0,1,1,2,2)),
  list(id="varying_scale",
    y=c(-0.7,-0.1,-0.55,0.35,-0.4,0.8,-0.35,1.35,-0.4,2.0),
    v=c(0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001,0.04000000000000001),
    x=c(-2,-2,-1,-1,0,0,1,1,2,2)),
  list(id="bcg_rounded",
    y=c(-0.9386941409,-1.666190729,-1.3862943611,-1.4564435493,-0.2191410857,-0.9581220408,-1.6337758382,0.0120206015,-0.4717460358,-1.4012101393,-0.3408496464,0.4466346823,-0.0173418739),
    v=c(0.3571249523,0.2081323937,0.4334130781,0.020314413,0.0519517773,0.0099052655,0.2270096752,0.004006962,0.056977124,0.0754217263,0.0125251338,0.5341621725,0.0716351173),
    x=c(44,55,42,52,13,44,19,13,27,42,18,33,33))
)
add <- function(id, dat, x) cases[[length(cases) + 1]] <<- list(id = id, y = as.numeric(dat$yi), v = as.numeric(dat$vi), x = as.numeric(x))
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("dat.bcg ablat", d, d$ablat)
add("dat.bcg year", d, d$year - 1948)
d <- dat.bangertdrowns2004; d <- d[!is.na(d$length), ]; add("dat.bangertdrowns2004 length", d, d$length)
d <- dat.raudenbush1985; add("dat.raudenbush1985 weeks", d, d$weeks)
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.mcdaniel1994); add("dat.mcdaniel1994 log(ni)", d, log(d$ni))
d <- dat.konstantopoulos2011; add("dat.konstantopoulos2011 year", d, d$year - 1976)

ll <- quote(-0.5*log(2*pi) - 0.5*log(v + exp(a0 + a1*x)) - (y - b0 - b1*x)^2/(2*(v + exp(a0 + a1*x))))
f <- deriv3(ll, c("b0", "b1", "a0", "a1"), function.arg = c("b0", "b1", "a0", "a1", "y", "v", "x"))
full <- function(th, cs) {
  r <- f(th[1], th[2], th[3], th[4], cs$y, cs$v, cs$x)
  list(ll = sum(r), g = colSums(attr(r, "gradient")), H = apply(attr(r, "hessian"), c(2, 3), sum))
}
vecs <- function(x) paste0("[", paste(sprintf("%.15g", x), collapse = ","), "]")
num <- function(x) sprintf("%.15g", x)
out <- character(0)
for (cs in cases) {
  m <- suppressWarnings(rma(yi = cs$y, vi = cs$v, mods = ~ cs$x, scale = ~ cs$x, link = "log", method = "ML", test = "z",
    control = list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-12, maxit = 10000)))
  th0 <- c(as.numeric(m$beta), as.numeric(m$alpha)); at0 <- full(th0, cs)
  th <- th0
  for (it in 1:50) { a <- full(th, cs); step <- solve(a$H, a$g); th <- th - step; if (max(abs(step)/(1 + abs(th))) < 1e-14) break }
  e <- full(th, cs); V <- solve(-e$H)
  out <- c(out, sprintf('  {"id":"%s","k":%d,"y":%s,"v":%s,"x":%s,\n   "metafor":{"beta":%s,"alpha":%s,"alphaSE":%s,"betaSE":%s,"logLik":%s,"exactGradientHere":%s},\n   "exact":{"beta":%s,"alpha":%s,"alphaSE":%s,"alphaVcov01":%s,"logLik":%s,"gradient":%s,"newtonSteps":%d}}',
    cs$id, length(cs$y), vecs(cs$y), vecs(cs$v), vecs(cs$x),
    vecs(th0[1:2]), vecs(th0[3:4]), vecs(m$se.alpha), vecs(m$se), num(as.numeric(logLik(m))), vecs(at0$g),
    vecs(th[1:2]), vecs(th[3:4]), vecs(sqrt(diag(V)[3:4])), num(V[3, 4]), num(e$ll), vecs(e$g), it))
}
cat(sprintf('{"metafor":"%s","R":"%s","cases":[\n', as.character(packageVersion("metafor")), paste(R.version$major, R.version$minor, sep = ".")))
cat(paste(out, collapse = ",\n")); cat("\n]}\n")
