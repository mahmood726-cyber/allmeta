## ---- preamble: load selectMeta (installed on pc2; sourced from CRAN files in cloud webR, where DEoptim is missing) ----
if (requireNamespace("selectMeta", quietly=TRUE)) { suppressWarnings(suppressMessages(library(selectMeta))); HAVE_DE <- TRUE; cat("selectMeta", as.character(packageVersion("selectMeta")), "(installed), DEoptim", as.character(packageVersion("DEoptim")), R.version.string, "\n"); data(education); data(passive_smoking)
} else { for (f in list.files("/host/cran/selectMeta/R", full.names=TRUE)) source(f); load("/host/cran/selectMeta/data/education.rda"); load("/host/cran/selectMeta/data/passive_smoking.rda"); HAVE_DE <- FALSE; cat("selectMeta 1.0.9 (sourced, no DEoptim)\n") }
tc <- function(expr) { w <- character(0); r <- withCallingHandlers(tryCatch(expr, error=function(e) structure(list(err=conditionMessage(e)), class="xerr")), warning=function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }); attr(r, "warn") <- w; r }
iserr <- function(r) inherits(r, "xerr")
quiet <- function(expr) { zz <- file(tempfile(), "w"); sink(zz); on.exit({sink(); close(zz)}); expr }
pex <- function(q, u, theta, sigma2) { eta <- sqrt(u^2+sigma2); z <- qnorm(1-q/2); pnorm((-u*z-theta)/eta) + 1 - pnorm((u*z-theta)/eta) }   # exact P(two-sided p <= q) when Y ~ N(theta, u^2+sigma2)
## the package's Dear-Begg log-likelihood for unsorted data, and a deterministic multi-start optimiser of it (mono=TRUE: weights non-decreasing in the package's order)
ll <- function(par, y, u, lam=2) { n <- length(y); k <- 1+floor(n/2); ts <- abs(y)/u; o <- rev(order(2*pnorm(-ts))); y <- y[o]; u <- u[o]; ts <- ts[o]; DearBeggLoglik(par[1:k], par[k+1], par[k+2], y, u, Hij(par[k+1], par[k+2], y, u, ts)$Hij, lam)$LL }
ref <- function(y, u, lam=2, nst=12, seed=1, mono=FALSE) { set.seed(seed); n <- length(y); k <- 1+floor(n/2); best <- NULL; s <- sd(y)
  tr <- function(p) if (mono) c(rev(cumprod(rev(p[1:k]))), p[k+1], p[k+2]) else p        # monotone: w_k = p_k, w_j = w_{j+1} * p_j, all p in (0,1]
  f <- function(p) { v <- tryCatch(-ll(tr(p), y, u, lam), error=function(e) 1e10); if (!is.finite(v)) 1e10 else v }
  for (i in 1:nst) { st <- c(if (mono) c(runif(k-1, .5, 1), runif(1,.3,1)) else runif(k, .05, 1), rnorm(1, mean(y), s/2), runif(1, 0, 2*s)); o <- nlminb(st, f, lower=c(rep(1e-8,k), -Inf, 0), upper=c(rep(1,k), Inf, Inf), control=list(iter.max=3000, eval.max=6000, rel.tol=1e-13)); if (is.null(best) || o$objective < best$objective) best <- o }
  p <- tr(best$par); list(w=p[1:k], theta=p[k+1], sigma=p[k+2], ll=-best$objective) }
NRP <- 3000
try({
cat("\n==== rw_s_a: selectMeta 1.0.9 - p-value distribution functions, Iyengar-Greenhouse, Dear-Begg ====\n")
})
try({
cat("\n## [reg 20] P1 pPval() against the closed form P(p<=q) = pnorm((-u z - theta)/eta) + 1 - pnorm((u z - theta)/eta), z = qnorm(1-q/2)\n")
q <- c(1e-6,.001,.05,.5,1)
for (a in list(c(.2,0,0), c(.2,.3,.04), c(.2,1,0), c(.2,1.6,0), c(.1,1,0), c(.05,1,0), c(.05,.4,.01), c(.02,.3,0), c(.1,.5,.25), c(1,0,25)))
  { r <- tc(pPval(q, a[1], a[2], a[3])); cat(sprintf("u=%-4g theta=%-3g sigma2=%-4g (theta/eta=%4.1f): pPval(q) = %s | exact = %s | class %s\n", a[1],a[2],a[3], a[2]/sqrt(a[1]^2+a[3]), if (iserr(r)) r$err else paste(format(r, digits=5), collapse=" "), paste(format(pex(q,a[1],a[2],a[3]), digits=5), collapse=" "), class(r))) }
cat("dPval() against the derivative of the closed-form cdf at p = 1e-4, .01, .2, .7 (max relative difference; the density itself is right): ")
for (a in list(c(.2,.3,.04), c(.2,1,0), c(.1,.5,.25))) { pg <- c(1e-4,.01,.2,.7); h <- 1e-4; nd <- (pex(pg*(1+h), a[1], a[2], a[3]) - pex(pg*(1-h), a[1], a[2], a[3]))/(2*pg*h); cat(format(max(abs(dPval(pg, a[1], a[2], a[3])/nd - 1)), digits=2), " ") }; cat("\n")
})
try({
cat("\n## [reg 21] P2 qPval()\n")
for (a in list(c(.2,.3,.04), c(.2,1,0), c(.2,1.6,0), c(.1,.5,.25))) for (pr in c(.01,.3,.9)) { r <- tc(qPval(pr, a[1],a[2],a[3]))
  qex <- tryCatch(uniroot(function(q) pex(q,a[1],a[2],a[3]) - pr, c(1e-300,1), tol=1e-14)$root, error=function(e) NA)
  cat(sprintf("u=%-3g theta=%-3g sigma2=%-4g prob=%-4g: qPval = %-12s exact quantile = %-11.5g  P(p < 1e-10) = %.3g\n", a[1],a[2],a[3],pr, if (iserr(r)) r$err else format(r, digits=6), qex, pex(1e-10,a[1],a[2],a[3]))) }
})
try({
cat("\n## [reg 22] P3 rPval(): rn = p-values, yn = effect sizes; yn should be N(theta, u^2+sigma2) and have two-sided p-value rn\n")
NR <- if (exists("NRP")) NRP else 3000
for (a in list(c(.5,0,0), c(.5,.5,0), c(.5,.5,.25), c(.5,1,0), c(.2,.3,.04), c(.2,.1,.01))) { r <- quiet(tc(rPval(NR, a[1], a[2], a[3], seed=3))); if (iserr(r)) { cat("ERR", r$err, "\n"); next }
  eta <- sqrt(a[1]^2+a[3]); y <- r$yn; pp <- 2*pnorm(-abs(y)/a[1])
  cat(sprintf("u=%-3g theta=%-3g sigma2=%-4g n=%d: mean(yn) %.3f (exp %.3f) sd(yn) %.3f (exp %.3f) P(yn<0) %.3f (exp %.3f) KS p vs N(theta,eta) %.1e | rn vs exact cdf: KS p %.2f | share of yn whose p-value equals rn: %.3f\n",
     a[1],a[2],a[3], NR, mean(y), a[2], sd(y), eta, mean(y<0), pnorm(-a[2]/eta), ks.test(y, pnorm, a[2], eta)$p.value, ks.test(r$rn, function(q) pex(q,a[1],a[2],a[3]))$p.value, mean(abs(pp - r$rn) < 1e-6*pmax(r$rn, 1e-12) + 1e-9))) }
r <- quiet(tc(rPval(1, u=.03, theta=.3, sigma2=.0025))); cat("one large study, u = .03, theta = .3, sigma = .05 (expected z = 10): rPval ->", if (iserr(r)) paste("ERROR:", r$err) else paste("rn", format(r$rn), "yn", format(r$yn), " (a typical draw has |y|/u near 10, p near 1e-23; exact median p =", format(uniroot(function(q) pex(q,.03,.3,.0025) - .5, c(1e-300,1), tol=1e-300)$root, digits=3), ")"), "\n")
r <- quiet(tc(rPval(1, u=.02, theta=.3, sigma2=0))); cat("u = .02, theta = .3, sigma = 0 (z = 15): rPval ->", if (iserr(r)) paste("ERROR:", r$err) else paste("rn", format(r$rn), "yn", format(r$yn)), "\n")
r <- quiet(tc(rPval(1, u=.1, theta=1, sigma2=0))); cat("u = .1, theta = 1, sigma = 0 (z = 10): rPval ->", if (iserr(r)) paste("ERROR:", r$err) else paste("rn", format(r$rn), "yn", format(r$yn)), "\n")
set.seed(99); a <- runif(3); r1 <- quiet(rPval(2, .5, .2, 0)); b <- runif(3); set.seed(99); a2 <- runif(3); b2 <- runif(3); cat("rPval() resets the session's RNG (seed = 1 by default): runif(3) after rPval =", round(b, 4), " ; without the call =", round(b2, 4), " ; two calls give identical draws:", identical(quiet(rPval(3,.5,.2,0))$rn, quiet(rPval(3,.5,.2,0))$rn), "\n")

t <- education$t; qd <- education$q; N <- education$N; y <- education$theta; u <- sqrt(2/N)
})
try({
cat("\n## [reg 23] I  IyenGreenMLE() on the education data (10 studies)\n")
for (ty in 1:2) { r <- quiet(tc(IyenGreenMLE(t, qd, N, type=ty))); cat(sprintf("type %d: theta %.5f beta %.5f loglik %.5f\n", ty, r$theta, r$beta, IyenGreenLoglikT(c(r$theta, r$beta), t, qd, N, ty)))
  r2 <- quiet(tc(IyenGreenMLE(t, qd, N, type=ty, alpha=.5))); r2b <- quiet(tc(IyenGreenMLE(t, qd, N, type=ty, alpha=.001))); cat(sprintf("   alpha = .5: theta %.5f beta %.5f ; alpha = .001: theta %.5f beta %.5f  (identical to alpha = .05 => argument ignored)\n", r2$theta, r2$beta, r2b$theta, r2b$beta))
  r3 <- quiet(tc(IyenGreenMLE(-t, qd, N, type=ty))); cat(sprintf("   mirrored t (expect -theta, same beta): theta %.5f beta %.5f loglik %.5f\n", r3$theta, r3$beta, IyenGreenLoglikT(c(r3$theta, r3$beta), -t, qd, N, ty)))
  o <- c(3,7,1,10,5,2,9,4,8,6); r4 <- quiet(tc(IyenGreenMLE(t[o], qd[o], N[o], type=ty))); cat(sprintf("   rows reordered: theta %.5f beta %.5f\n", r4$theta, r4$beta))
  best <- -Inf; for (st in list(c(1,1), c(0,0), c(.1,.5), c(-.5,2), c(.3,-.5), c(0,3))) { o2 <- tryCatch(optim(st, function(p) -IyenGreenLoglikT(p, t, qd, N, ty), method="Nelder-Mead", control=list(reltol=1e-13, maxit=3000)), error=function(e) NULL); if (!is.null(o2) && -o2$value > best) { best <- -o2$value; bp <- o2$par } }
  cat(sprintf("   multi-start Nelder-Mead on the package's log-likelihood: theta %.5f beta %.5f loglik %.5f\n", bp[1], bp[2], best)) }
for (ty in 1:2) { pr <- quiet(IyenGreenMLE(t, qd, N, type=ty)); d <- sapply(seq_along(t), function(i) { a1 <- integrate(normalizeT, -Inf, Inf, stop.on.error=FALSE, theta=pr$theta, b=pr$beta, q=qd[i], N=N[i], type=ty)$value; tc0 <- qt(.975, qd[i]); br <- c(-Inf, -tc0, 0, tc0, Inf); a2 <- sum(sapply(1:4, function(j) integrate(normalizeT, br[j], br[j+1], rel.tol=1e-10, theta=pr$theta, b=pr$beta, q=qd[i], N=N[i], type=ty)$value)); a1/a2 - 1 })
  cat(sprintf("type %d: normalising integral as computed (one integrate() over the whole line, discontinuous integrand) vs piecewise: max relative error %.2e\n", ty, max(abs(d)))) }
cat("returned p (2*pnorm(-|t|)) :", signif(quiet(IyenGreenMLE(t,qd,N))$p, 3), "\n t-distribution p          :", signif(2*pt(-abs(t), qd), 3), "\n")

})
try({
cat("\n## [reg 24, 25] D  DearBegg() (coordinate-wise optimisation) on the education data\n")
r <- tc(DearBegg(y, u, trace=FALSE)); b <- ref(y, u)
cat(sprintf("DearBegg: theta %.5f sigma %.5f loglik %.5f w %s\nmulti-start reference (nlminb, same likelihood): theta %.5f sigma %.5f loglik %.5f w %s\n", r$theta, r$sigma, r$loglik, paste(round(r$w,4), collapse=" "), b$theta, b$sigma, b$ll, paste(round(b$w,4), collapse=" ")))
cat("-- units: y*c, u*c (expect theta/c, sigma/c, w and loglik + n*log(c) unchanged) --\n")
for (cc in c(1e-4,1e-2,.1,10,30,1e3)) { r <- tc(DearBegg(y*cc, u*cc, trace=FALSE)); if (iserr(r)) { cat("c =", cc, "ERROR:", r$err, "\n"); next }
  cat(sprintf("c=%-6g theta/c %.5f sigma/c %.5f loglik+n*log(c) %.4f w %s\n", cc, r$theta/cc, r$sigma/cc, r$loglik + length(y)*log(cc), paste(round(r$w,3), collapse=" "))) }
r <- tc(DearBegg(-y, u, trace=FALSE)); cat(sprintf("mirrored (-y): theta %.5f sigma %.5f loglik %.5f w %s\n", r$theta, r$sigma, r$loglik, paste(round(r$w,3), collapse=" ")))
o <- c(3,7,1,10,5,2,9,4,8,6); r <- tc(DearBegg(y[o], u[o], trace=FALSE)); cat(sprintf("rows reordered: theta %.5f sigma %.5f loglik %.5f\n", r$theta, r$sigma, r$loglik))
r <- tc(DearBegg(y + 15, u, trace=FALSE)); cat("all effects + 15 (e.g. a mean on a 0-100 scale; mean y =", mean(y) + 15, "): theta =", if (iserr(r)) r$err else r$theta, "\n")
cat("-- small n, zero effect, duplicates --\n")
for (n in 2:5) { r <- tc(DearBegg(y[1:n], u[1:n], trace=FALSE)); cat("n =", n, ":", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta,4), "sigma", round(r$sigma,4), "w", paste(round(r$w,3), collapse=" ")), "\n") }
r <- tc(DearBegg(c(0, y[-1]), u, trace=FALSE)); cat("one y = 0:", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta,5), "w", paste(round(r$w,3), collapse=" ")), "\n")
r <- tc(DearBegg(c(y, y[1:3]), c(u, u[1:3]), trace=FALSE)); cat("3 duplicated studies:", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta,5), "w", paste(round(r$w,3), collapse=" ")), "\n")
yy <- passive_smoking$lnRR; uu <- passive_smoking$selnRR
r <- tc(DearBegg(yy, uu, trace=FALSE)); b2 <- ref(yy, uu, nst=6); cat(sprintf("passive smoking (n=37): DearBegg theta %.5f sigma %.5f loglik %.5f | reference theta %.5f sigma %.5f loglik %.5f\n", r$theta, r$sigma, r$loglik, b2$theta, b2$sigma, b2$ll))
cat("  DearBegg w :", round(r$w, 3), "\n  reference w:", round(b2$w, 3), "\n")
cat("sum of the log-weight multiplicities lambda (lam = 2):", sum(c(2, rep(2, 19-2), 1 + 37 %% 2)), "for n = 37 ;", sum(c(2, rep(2, 6-2), 1)), "for n = 10\n")

})
try({
cat("\n## [reg 26, 27] E  effectBias(): E[Y_i - theta | published] by direct numerical integration vs the function\n")
if (!iserr(r <- tc(DearBegg(y, u, trace=FALSE)))) { eta <- sqrt(r$sigma^2 + r$u^2); eb <- effectBias(r$y, r$u, r$w, r$theta, eta)$dat; k <- length(r$w); ts <- abs(r$y)/r$u
  wfun <- function(x, ui) { z <- abs(x)/ui; j <- findInterval(z, ts[2*(1:(k-1))]) + 1; r$w[j] }
  direct <- sapply(seq_along(r$y), function(i) { br <- sort(c(-Inf, -ts[2*(1:(k-1))]*r$u[i], ts[2*(1:(k-1))]*r$u[i], Inf)); num <- den <- 0; for (j in 1:(length(br)-1)) { num <- num + integrate(function(x) (x - r$theta)*wfun(x, r$u[i])*dnorm(x, r$theta, eta[i]), br[j], br[j+1])$value; den <- den + integrate(function(x) wfun(x, r$u[i])*dnorm(x, r$theta, eta[i]), br[j], br[j+1])$value }; num/den })
  print(cbind(eb[, c("y","u","bias")], direct.integration=round(direct, 4), sign.agrees=sign(eb[,"bias"]) == sign(direct)))
  o <- order(education$i); eb2 <- tc(effectBias(y, u, r$w, r$theta, sqrt(r$sigma^2 + u^2))); cat("called with the ORIGINAL data order (y, u as given to DearBegg) instead of res$y, res$u: bias =", if (iserr(eb2)) eb2$err else paste(eb2$dat[, "bias"], collapse=" "), "\n   same studies from the sorted call: ", paste(eb[match(round(y, 4), eb[, "y"]), "bias"], collapse=" "), "\n") }

})
cat("\n## [reg 24, 28] M  DearBeggMonotone() (differential evolution): seed dependence, units, mirror, against a deterministic constrained optimum of the same likelihood\n")
if (HAVE_DE) {
  mono <- function(y, u, seed, ...) { set.seed(seed); tm <- system.time(r <- quiet(tc(DearBeggMonotone(y, u, trace=FALSE, ...))))[3]; r$time <- tm; r }
  show <- function(lab, r, cc=1, n=length(r$y)) cat(sprintf("%-34s theta/c %9.5f sigma/c %8.5f loglik+n*log(c) %10.4f  min w %.4f  monotone %s  (%.0f s)\n", lab, r$theta/cc, r$sigma/cc, r$loglik + n*log(cc), min(r$w), all(diff(r$w) >= 0), r$time))
  bm <- ref(y, u, mono=TRUE, nst=20); cat(sprintf("education, reference monotone optimum (nlminb, 20 starts): theta %.5f sigma %.5f loglik %.4f w %s\n", bm$theta, bm$sigma, bm$ll, paste(round(bm$w, 4), collapse=" ")))
  for (s in c(1, 2, 3, 1977)) { r <- mono(y, u, s); if (iserr(r)) cat("seed", s, "ERROR:", r$err, "\n") else show(paste("education default, seed", s), r) }
  r <- mono(y, u, 1977, maxiter=1000, CR=1); if (!iserr(r)) { show("help example (seed 1977, CR=1)", r); cat("   w:", round(r$w, 4), "\n") }
  for (cc in c(1e-4, 1e-2, 10, 100, 1e3)) { r <- mono(y*cc, u*cc, 1); if (iserr(r)) cat("c =", cc, "ERROR:", r$err, "\n") else show(paste0("education * ", cc, ", seed 1"), r, cc) }
  r <- mono(-y, u, 1); if (!iserr(r)) show("education mirrored (-y), seed 1", r)
  r <- mono(y + 25, u, 1); if (!iserr(r)) cat(sprintf("education + 25 (mean y = %.2f): theta %.4f sigma %.4f (search box for theta is [-20, 20])\n", mean(y) + 25, r$theta, r$sigma)) else cat("education + 25: ERROR:", r$err, "\n")
  for (n in 2:4) { r <- mono(y[1:n], u[1:n], 1); cat("n =", n, ":", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta, 4), "w", paste(round(r$w, 3), collapse=" ")), "\n") }
  bm2 <- ref(yy, uu, mono=TRUE, nst=8); cat(sprintf("passive smoking (n=37, 21 parameters), reference monotone optimum: theta %.5f sigma %.5f loglik %.4f\n   w %s\n", bm2$theta, bm2$sigma, bm2$ll, paste(round(bm2$w, 3), collapse=" ")))
  for (s in 1:3) { r <- mono(yy, uu, s); if (iserr(r)) cat("seed", s, "ERROR:", r$err, "\n") else { show(paste("passive smoking default, seed", s), r); cat("   w:", round(r$w, 3), "\n") } }
  r <- mono(yy, uu, 1, maxiter=2000, CR=1); if (!iserr(r)) show("help example (seed 1, 2000, CR=1)", r)
} else cat("skipped: DEoptim not available here\n")
