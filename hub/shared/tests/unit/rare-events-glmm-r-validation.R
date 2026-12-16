## rare-events-glmm-r-validation.R - re-run of the rare-events page's four models against
## metafor::rma.glmm(measure = "OR") on current main:
##   UM.FS, UM.RS, CM.AL  metafor defaults (lme4::glmer underneath)
##   CM.EL                the exact conditional likelihood. metafor's default density routine
##                        needs the package BiasedUrn; control = list(dnchgcalc = "dnoncenhypergeom")
##                        selects metafor's own routine instead (same model, no extra package).
## For each fit: log OR, SE, tau2 (and sigma2 for UM.RS), log-likelihood, the Wald and LRT
## heterogeneity statistics; a fit metafor could not make is recorded with its message.
## Data: the page example, 9 published 2x2 data sets (metadat), 40 simulated rare-event sets.
##   Rscript rare-events-glmm-r-validation.R [part 1..4] > metafor-stage.json
## This mode emits the metafor stage only, not the combined committed fixture.
##
## Second stage, "who is nearer the optimum" (run when RH_PAGE names a file of the page's
## parameters, one line per fit: id <tab> model <tab> comma-separated parameters):
##   UM.FS, UM.RS, CM.AL  lme4's own deviance function (glmer(..., devFunOnly = TRUE), data laid
##                        out as metafor does) evaluated at the page's parameters, at the parameters
##                        of a default glmer fit, and at a tightly converged optimum (nlminb from
##                        the better of the two);
##   CM.EL                an independent exact conditional likelihood (noncentral hypergeometric
##                        density, normal random log OR, integrate() at rel.tol 1e-12), maximised
##                        tightly, with a Richardson-extrapolated Hessian for the standard error.
##   RH_PAGE=page-params.txt Rscript rare-events-glmm-r-validation.R [part] > combined.json
## With RH_PAGE, each model contains both metafor and optimum, with the original
## input counts retained. All modes (including parts) emit a complete JSON object.
## Parameter order is the engines' params (UM.RS: sigma,tau,beta,intercept).
## CM.EL uses beta,log(tau2); write NA for log(tau2) on the zero boundary.
## The historical webR fixture was assembled from separate stage outputs; it was
## not verbatim stdout. Native package versions can change optimizer results.
suppressPackageStartupMessages({ library(metafor); library(metadat) })
g <- function(x) if (is.null(x) || length(x) == 0) "null" else ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 16, format = "g"))
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
metafor_json <- function(d, m) {
  warn <- character(0)
  f <- withCallingHandlers(tryCatch(rma.glmm(measure = "OR", ai = d$e1, n1i = d$n1, ci = d$e0, n2i = d$n0, model = m,
                              control = if (m == "CM.EL") list(dnchgcalc = "dnoncenhypergeom") else list()),
               error = function(e) conditionMessage(e)), warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (is.character(f)) cat("{\"error\":\"", gsub("[\"\n\\\\]", " ", f), "\"}", sep = "")
  else cat("{\"k\":", f$k, ",\"beta\":", g(as.numeric(f$beta)), ",\"se\":", g(f$se), ",\"ci\":", arr(c(f$ci.lb, f$ci.ub)), ",\"tau2\":", g(f$tau2),
           ",\"sigma2\":", g(if (is.null(f$sigma2)) NA else f$sigma2), ",\"ll\":", g(f$fit.stats["ll", "ML"]), ",\"QE_Wld\":", g(f$QE.Wld), ",\"QE_LRT\":", g(f$QE.LRT),
           ",\"warnings\":", length(warn), "}", sep = "")
}
sets <- list()
add <- function(id, e1, n1, e0, n0) { ok <- complete.cases(e1, n1, e0, n0); sets[[id]] <<- list(e1 = e1[ok], n1 = n1[ok], e0 = e0[ok], n0 = n0[ok]) }
add("page example", c(0,2,0,1,3,0,2,1), c(250,500,180,320,600,95,450,210), c(1,5,3,4,7,2,6,3), c(248,510,182,325,605,98,445,215))
with(dat.nielweise2007, add("dat.nielweise2007", ai, n1i, ci, n2i))
with(dat.collins1985b, add("dat.collins1985b/pre-eclampsia", pre.xti, pre.nti, pre.xci, pre.nci))
with(dat.hine1989, add("dat.hine1989", ai, n1i, ci, n2i))
with(dat.yusuf1985[dat.yusuf1985$table == "6", ][1:12, ], add("dat.yusuf1985/6[1:12]", ai, n1i, ci, n2i))
with(dat.bcg, add("dat.bcg", tpos, tpos + tneg, cpos, cpos + cneg))
with(dat.dorn2007[1:10, ], add("dat.dorn2007[1:10]", x.a, n.a, x.p, n.p))
with(dat.egger2001, add("dat.egger2001", ai, n1i, ci, n2i))
with(dat.lee2004, add("dat.lee2004", ai, n1i, ci, n2i))
with(dat.li2007[1:12, ], add("dat.li2007[1:12]", ai, n1i, ci, n2i))
set.seed(20261215)
for (s in 1:40) {
  k <- sample(3:12, 1); n1 <- sample(30:400, k, TRUE); n0 <- pmax(20, round(n1 * runif(k, 0.7, 1.3)))
  p0 <- runif(1, 0.005, 0.1); tau <- c(0, 0, 0.3, 0.8)[1 + s %% 4]
  lor <- rnorm(k, c(-0.8, 0.6, 0)[1 + s %% 3], tau); p1 <- plogis(qlogis(p0) + lor)
  add(sprintf("sim%02d", s), rbinom(k, n1, p1), n1, rbinom(k, n0, p0), n0)
}
arg <- suppressWarnings(as.integer(commandArgs(trailingOnly = TRUE)[1])); if (is.na(arg)) arg <- suppressWarnings(as.integer(Sys.getenv("RH_PART", "")))
ids <- names(sets); if (!is.na(arg)) ids <- ids[seq_along(ids) %% 4 == arg %% 4]
if (nzchar(Sys.getenv("RH_ONLY", ""))) ids <- Sys.getenv("RH_ONLY")
cat("{\"_reference\":\"", R.version.string, ", metafor ", as.character(packageVersion("metafor")), ", lme4 ", as.character(packageVersion("lme4")),
    ", metadat ", as.character(packageVersion("metadat")), "\",\n\"cases\":[\n", sep = "")
page_file <- Sys.getenv("RH_PAGE", "")
if (nzchar(page_file)) {
  suppressPackageStartupMessages(library(lme4))
  pp <- list(); for (ln in readLines(page_file)) { f <- strsplit(ln, "\t")[[1]]; pp[[paste(f[1], f[2])]] <- suppressWarnings(as.numeric(strsplit(f[3], ",")[[1]])) }
  quiet <- function(e) suppressMessages(suppressWarnings(e))
  tight <- function(fn, par, nvar) {       # tight minimisation; variance parameters bounded at 0
    lo <- c(rep(0, nvar), rep(-Inf, length(par) - nvar)); best <- list(par = par, objective = fn(par))
    for (i in 1:6) { o <- nlminb(best$par, fn, lower = lo, control = list(rel.tol = 1e-15, x.tol = 1e-13, abs.tol = 0, eval.max = 4000, iter.max = 2000))
      if (o$objective < best$objective - 1e-12) best <- o else { if (o$objective < best$objective) best <- o; break } }
    best }
  ## exact conditional likelihood, own code
  lden <- function(a, n1, n2, m, th) { x <- max(0, m - n2):min(n1, m); lw <- lchoose(n1, x) + lchoose(n2, m - x) + x * th; M <- max(lw)
    (lchoose(n1, a) + lchoose(n2, m - a) + a * th) - (M + log(sum(exp(lw - M)))) }
  nll_el <- function(par, d) { tau <- par[2]; s <- 0
    for (i in seq_along(d$e1)) { a <- d$e1[i]; n1 <- d$n1[i]; n2 <- d$n0[i]; m <- a + d$e0[i]
      if (tau < 1e-12) s <- s + lden(a, n1, n2, m, par[1])
      else { c0 <- lden(a, n1, n2, m, par[1])   # scale so the integrand is O(1)
        v <- integrate(function(z) sapply(z, function(zz) exp(lden(a, n1, n2, m, par[1] + tau * zz) - c0)) * dnorm(z), -12, 12, rel.tol = 1e-12, subdivisions = 2000L)$value
        s <- s + c0 + log(v) } }
    -s }
  hess <- function(fn, x, h) { n <- length(x); H <- matrix(0, n, n)     # 4th-order central differences
    D <- function(hh) { A <- matrix(0, n, n); f0 <- fn(x)
      for (i in 1:n) for (j in i:n) { ei <- replace(numeric(n), i, hh); ej <- replace(numeric(n), j, hh)
        A[i, j] <- A[j, i] <- if (i == j) (fn(x + ei) - 2 * f0 + fn(x - ei)) / hh^2 else (fn(x + ei + ej) - fn(x + ei - ej) - fn(x - ei + ej) + fn(x - ei - ej)) / (4 * hh^2) }
      A }
    (4 * D(h / 2) - D(h)) / 3 }
  first <- TRUE
  for (id in ids) {
    original <- sets[[id]]; d <- original; keep <- (d$e1 + d$e0 > 0) & (d$e1 + d$e0 < d$n1 + d$n0)       # metafor drop00
    d <- lapply(d, function(v) v[keep]); k <- length(d$e1)
    cat(if (first) "" else ",\n", "{\"id\":\"", id, "\",\"e1\":", arr(original$e1), ",\"n1\":", arr(original$n1),
        ",\"e0\":", arr(original$e0), ",\"n0\":", arr(original$n0), sep = ""); first <- FALSE
    xi <- c(rbind(d$e1, d$e0)); mi <- c(rbind(d$n1 - d$e1, d$n0 - d$e0)); group1 <- rep(c(1, 0), k); group <- rep(c(0.5, -0.5), k)
    study <- factor(rep(seq_len(k), each = 2)); const <- rep(1, 2 * k); y <- cbind(xi, mi)
    yc <- cbind(d$e1, d$e0); off <- log(d$n1 / d$n0); studyc <- factor(seq_len(k)); one <- rep(1, k)
    forms <- list("UM.FS" = list(quote(glmer(y ~ 0 + group1 + study + (0 + group | study), family = binomial, nAGQ = 7)), 1),
                  "UM.RS" = list(quote(glmer(y ~ 0 + group1 + const + (group || study), family = binomial, nAGQ = 1)), 2),
                  "CM.AL" = list(quote(glmer(yc ~ 0 + one + (1 | studyc), offset = off, family = binomial, nAGQ = 7)), 1))
    for (m in names(forms)) {
      cl <- forms[[m]][[1]]; nvar <- forms[[m]][[2]]; pg <- pp[[paste(id, m)]]
      fit <- tryCatch(quiet(eval(cl)), error = function(e) NULL)
      ## UM.RS (Laplace): with lme4's default PIRLS tolerance (tolPwrss 1e-7) the deviance function does not return
      ## the converged Laplace value, so it is built with 1e-12 (or the first of 1e-11 .. 1e-9 that evaluates).
      cat(",\n \"", m, "\":{\"metafor\":", sep = ""); metafor_json(original, m)
      cat(",\"optimum\":"); dev <- NULL; tp_used <- NA
      if (!is.null(pg)) for (tp in if (m == "UM.RS") c(1e-12, 1e-11, 1e-10, 1e-9) else NA) {
        cl2 <- cl; cl2$devFunOnly <- TRUE; if (!is.na(tp)) cl2$control <- glmerControl(tolPwrss = tp)
        dev <- tryCatch(quiet(eval(cl2)), error = function(e) NULL)
        if (!is.null(dev) && is.finite(tryCatch(dev(pg), error = function(e) Inf))) { tp_used <- tp; break } else dev <- NULL
      }
      if (is.null(dev) || is.null(pg)) { cat("null}"); next }
      fn <- function(p) { v <- tryCatch(dev(p), error = function(e) Inf); if (is.finite(v)) v else 1e300 }
      pr <- if (is.null(fit)) NULL else c(getME(fit, "theta"), fixef(fit))
      dp <- fn(pg); dr <- if (is.null(pr)) NA else fn(pr)
      o <- tight(fn, if (!is.na(dr) && dr < dp) pr else pg, nvar)
      ## SE as lme4 computes it in its Hessian regime (fewer than 20 parameters, no sd parameter at zero): fixed-effect
      ## block of 2 x inverse Hessian of the deviance, here with a 4th-order difference at the tight optimum.
      ## Step 0.02 for the quadrature models; 0.06 for UM.RS, whose deviance function carries PIRLS noise that a
      ## smaller step amplifies (dat.bcg: SE 0.18326, 0.18209, 0.18214 at steps 0.005, 0.02, 0.08).
      se_h <- NA
      if (length(o$par) < 20 && all(o$par[seq_len(nvar)] > 0.05)) se_h <- tryCatch(sqrt(2 * solve(hess(fn, o$par, if (m == "UM.RS") 0.06 else 0.02))[nvar + 1, nvar + 1]), error = function(e) NA)
      cat("{\"page_par\":", arr(pg), ",\"se_hess\":", g(se_h), ",\"dev_page\":", g(dp), ",\"dev_glmer\":", g(dr), ",\"dev_opt\":", g(o$objective), ",\"opt_par\":", arr(o$par),
          ",\"glmer_par\":", arr(if (is.null(pr)) NA else pr), ",\"tolPwrss\":", g(tp_used), "}}", sep = "")
    }
    pg <- pp[[paste(id, "CM.EL")]]
    cat(",\n \"CM.EL\":{\"metafor\":"); metafor_json(original, "CM.EL")
    cat(",\"optimum\":")
    if (is.null(pg)) { cat("null}}"); next }
    ptau <- if (is.na(pg[2])) 0 else exp(pg[2] / 2)
    fe <- optimize(function(b) nll_el(c(b, 0), d), c(pg[1] - 2, pg[1] + 2), tol = 1e-13)
    fn <- function(p) nll_el(p, d)
    o <- tight(function(p) fn(c(p[2], p[1])), c(max(ptau, 0.3), pg[1]), 1); o$par <- c(o$par[2], o$par[1])
    if (fe$objective <= o$objective) o <- list(par = c(fe$minimum, 0), objective = fe$objective)
    se <- NA
    if (o$par[2] > 1e-4) { H <- hess(function(q) fn(c(q[1], exp(q[2] / 2))), c(o$par[1], log(o$par[2]^2)), 0.02); se <- sqrt(solve(H)[1, 1]) }
    else { H <- hess(function(q) fn(c(q[1], 0)), o$par[1], 0.02); se <- sqrt(1 / H[1, 1]) }
    cat("{\"page_par\":", arr(c(pg[1], ptau^2)), ",\"nll_page\":", g(fn(c(pg[1], ptau))), ",\"nll_opt\":", g(o$objective), ",\"opt_beta\":", g(o$par[1]),
        ",\"opt_tau2\":", g(o$par[2]^2), ",\"opt_se\":", g(se), "}}}", sep = "")
  }
} else {
first <- TRUE
for (id in ids) {
  d <- sets[[id]]
  cat(if (first) "" else ",\n", "{\"id\":\"", id, "\",\"e1\":", arr(d$e1), ",\"n1\":", arr(d$n1), ",\"e0\":", arr(d$e0), ",\"n0\":", arr(d$n0), sep = "")
  for (m in c("UM.FS", "UM.RS", "CM.AL", "CM.EL")) {
    cat(",\n \"", m, "\":", sep = "")
    metafor_json(d, m)
  }
  cat("}")
  first <- FALSE
}
}
cat("\n]}\n")
