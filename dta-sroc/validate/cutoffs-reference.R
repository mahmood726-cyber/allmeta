# Several cutoffs per study (Steinhauser, Schumacher & Ruecker 2016): R reference for dta-sroc/cutoffs.js.
#
#   DIAGMETA_SRC=/path/to/diagmeta ALMCUT_PART=1 Rscript cutoffs-reference.R > part1.txt    (parts 1 to 12, 0 = all)
#   node cutoffs-reference-build.mjs part*.txt
#
# diagmeta 0.5-1 is read from its CRAN source (DIAGMETA_SRC; the package itself when the variable is not set); it
# needs meta and lme4. For every data set and setting the script records
#   shipped   diagmeta() as it comes (lme4::lmer with its default optimiser settings),
#   converged diagmeta() again, started at the minimum of lme4's own REML criterion (the function lmer returns with
#             devFunOnly = TRUE, minimised by nlminb from several starts until it no longer falls),
#   exact     quantities that follow from the converged coefficients, computed here without diagmeta's formulas:
#             the cutoff that maximises the weighted Youden index (grid, then uniroot on the derivative), its
#             delta-method variance from numerical derivatives of that maximiser, and the area under the fitted ROC
#             curve by integrate(),
#   stats     diagstats() and the package's ciYouden() at given cutoffs.
# Output: one line "ALMCUT {json}" per record.
suppressMessages({ library(meta); library(lme4) })
src <- Sys.getenv("DIAGMETA_SRC", "")
if (nzchar(src)) {
  for (f in list.files(file.path(src, "R"), full.names = TRUE)) if (!grepl("package|Schneider2017", f)) source(f)
  load(file.path(src, "data", "Schneider2017.rda")); packageDescription <- function(...) list(Version = "0.5-1 (CRAN source)")
  # keep the mixed model also when diagmeta() stops after fitting it (the same call, evaluated where diagmeta made it)
  last.lmer <- NULL
  lmer <- function(formula, ...) { cl <- match.call(); cl[[1]] <- quote(lme4::lmer); fit <- eval(cl, parent.frame()); last.lmer <<- fit; fit }
} else { suppressMessages(library(diagmeta)); data(Schneider2017)
  for (nm in c("calcYouden", "ciYouden", "pdiag", "qdiag", "ddiag")) assign(nm, getFromNamespace(nm, "diagmeta")) }
part <- as.integer(Sys.getenv("ALMCUT_PART", "0"))

num <- function(x) ifelse(is.na(x), "null", ifelse(is.infinite(x), ifelse(x > 0, '"Inf"', '"-Inf"'), sprintf("%.17g", x)))
J <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (is.null(names(x))) return(paste0("[", paste(vapply(x, J, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf('"%s":%s', names(x), vapply(x, J, "")), collapse = ","), "}")) }
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("\\\\", "\\\\\\\\", gsub("[\r\n]+", " ", x))), '"'); return(if (length(s) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) { s <- ifelse(is.na(x), "null", ifelse(x, "true", "false")); return(if (length(s) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.matrix(x)) return(paste0("[", paste(apply(x, 1, function(r) paste0("[", paste(num(r), collapse = ","), "]")), collapse = ","), "]"))
  s <- num(as.numeric(x)); if (length(s) == 1) s else paste0("[", paste(s, collapse = ","), "]")
}
A <- function(x) structure(as.list(x), names = NULL)          # always an array, also for length 1
emit <- function(x) cat("ALMCUT", J(x), "\n")

# ---- data sets ------------------------------------------------------------------------------------------------
sim <- function(seed, k, ncut, mean0 = 20, sd0 = 6, mean1 = 32, sd1 = 9, tau = 3, n = c(40, 160), lognormal = FALSE, cuts = c(12, 16, 20, 24, 28, 32, 36, 42), scale = 1) {
  set.seed(seed); out <- NULL
  for (s in seq_len(k)) {
    n0 <- sample(n[1]:n[2], 1); n1 <- sample(n[1]:n[2], 1); sh <- rnorm(1, 0, tau)
    v0 <- rnorm(n0, mean0 + sh, sd0); v1 <- rnorm(n1, mean1 + sh, sd1); if (lognormal) { v0 <- exp(v0 / 10); v1 <- exp(v1 / 10) }
    cs <- sort(sample(if (lognormal) exp(cuts / 10) else cuts, sample(ncut, 1)))
    for (cc in cs) out <- rbind(out, data.frame(study = sprintf("Study %02d", s), cutoff = round(cc, 3) * scale, TP = sum(v1 >= cc), FP = sum(v0 >= cc), FN = sum(v1 < cc), TN = sum(v0 < cc)))
  }
  out
}
S17 <- data.frame(study = paste(Schneider2017$author, Schneider2017$year, Schneider2017$group), cutoff = Schneider2017$cutpoint,
                  TP = Schneider2017$tpos, FP = Schneider2017$fpos, FN = Schneider2017$fneg, TN = Schneider2017$tneg, stringsAsFactors = FALSE)
simA <- sim(11, 10, 3:6)
sets <- list(
  list(id = "schneider.log", label = "Schneider 2017 (FeNO for asthma, 29 studies), log cutoff", data = S17, log = TRUE),
  list(id = "schneider.raw", label = "Schneider 2017, cutoff not transformed", data = S17, log = FALSE),
  list(id = "simA", label = "Simulated, 10 studies, 3 to 6 cutoffs", data = simA, log = FALSE),
  list(id = "simB", label = "Simulated, 5 studies, 2 or 3 cutoffs", data = sim(12, 5, 2:3), log = FALSE),
  list(id = "simC", label = "Simulated, 15 studies, 1 to 4 cutoffs", data = sim(13, 15, 1:4), log = FALSE),
  list(id = "simD", label = "Simulated lognormal marker, 8 studies, log cutoff", data = sim(14, 8, 3:5, lognormal = TRUE), log = TRUE),
  list(id = "simE", label = "Simulated without heterogeneity, 12 studies", data = sim(15, 12, 2:5, tau = 0), log = FALSE),
  list(id = "simF", label = "Simulated, extreme cutoffs with empty cells, 6 studies", data = sim(16, 6, 4:6, cuts = c(2, 8, 14, 20, 26, 32, 38, 44, 52, 60), n = c(25, 60)), log = FALSE),
  list(id = "simA.x1000", label = "simA with the cutoff multiplied by 1000", data = transform(simA, cutoff = cutoff * 1000), log = FALSE, scaleOf = "simA", factor = 1000),
  list(id = "simA.x1e-4", label = "simA with the cutoff multiplied by 0.0001", data = transform(simA, cutoff = cutoff * 1e-4), log = FALSE, scaleOf = "simA", factor = 1e-4),
  list(id = "simA.reversed", label = "simA with the sign of the marker reversed (smaller values indicate disease)", data = transform(simA, cutoff = -cutoff), log = FALSE),
  list(id = "simG", label = "Simulated, 20 larger studies, 4 to 8 cutoffs", data = sim(17, 20, 4:8, n = c(150, 500), tau = 2), log = FALSE))
models <- c("CI", "DI", "CS", "DS", "CICS", "DICS", "CIDS", "DIDS")

# ---- one fit ----------------------------------------------------------------------------------------------------
grab <- function(r) {
  fit <- r$result.lmer; vcm <- as.matrix(unclass(VarCorr(fit)$Study)); attr(vcm, "stddev") <- NULL; attr(vcm, "correlation") <- NULL
  list(regr = lapply(r$regr, as.numeric), dist = lapply(r$dist, as.numeric), optcut = r$optcut, lower.optcut = r$lower.optcut, upper.optcut = r$upper.optcut,
       Sens.optcut = r$Sens.optcut, lower.Sens.optcut = r$lower.Sens.optcut, upper.Sens.optcut = r$upper.Sens.optcut,
       Spec.optcut = r$Spec.optcut, lower.Spec.optcut = r$lower.Spec.optcut, upper.Spec.optcut = r$upper.Spec.optcut,
       AUCSens = r$AUCSens, AUCSens.lower = r$AUCSens.lower, AUCSens.upper = r$AUCSens.upper, AUCSpec = r$AUCSpec, AUCSpec.lower = r$AUCSpec.lower, AUCSpec.upper = r$AUCSpec.upper,
       var.diseased = r$var.diseased, var.nondiseased = r$var.nondiseased, AIC = as.numeric(r$AIC), BIC = as.numeric(r$BIC), REMLcrit = as.numeric(REMLcrit(fit)), sigma = sigma(fit),
       varcor = vcm, re.names = A(rownames(vcm)), singular = isSingular(fit), iter = r$iter, k = r$k, sum.w = sum(r$weights), w1 = r$weights[1], theta = A(getME(fit, "theta")))
}
quiet <- function(expr) { msgs <- character(0)
  val <- withCallingHandlers(tryCatch(expr, error = function(e) structure(conditionMessage(e), class = "almerr")),
    warning = function(w) { msgs <<- c(msgs, conditionMessage(w)); invokeRestart("muffleWarning") }, message = function(m) { msgs <<- c(msgs, conditionMessage(m)); invokeRestart("muffleMessage") })
  list(value = val, msgs = unique(substr(gsub("[\r\n]+", " ", msgs), 1, 160))) }
polish <- function(fit) {
  dev <- update(fit, devFunOnly = TRUE); th <- getME(fit, "theta"); lw <- getME(fit, "lower"); q <- sum(lw == 0)
  ctl <- list(rel.tol = 1e-15, x.tol = 1e-13, abs.tol = 0, iter.max = 3000, eval.max = 6000)
  run <- function(start) { best <- list(par = start, value = dev(start))
    for (r in 1:8) { o <- tryCatch(nlminb(best$par, dev, lower = lw, control = ctl), error = function(e) NULL); if (is.null(o) || !(o$objective < best$value - 1e-13)) break; best <- list(par = o$par, value = o$objective) }
    best }
  cand <- list(run(th)); sc <- max(mean(abs(th[lw == 0])), 1e-3)
  for (d in c(1, 0.2, 3)) { cand[[length(cand) + 1]] <- run(ifelse(lw == 0, d, 0)); cand[[length(cand) + 1]] <- run(ifelse(lw == 0, d * sc, 0)) }
  set.seed(1); for (r in 1:4) cand[[length(cand) + 1]] <- run(ifelse(lw == 0, abs(rnorm(length(th), 0, 1.5 * sc)), rnorm(length(th), 0, 0.7 * sc)))
  vals <- vapply(cand, function(z) z$value, 0); b <- cand[[which.min(vals)]]; b$from.lmer <- cand[[1]]$value; b$all <- vals
  # coefficients and their covariance at the minimum, straight from lme4's internal objects
  rho <- environment(dev); b$value <- dev(b$par); n <- length(rho$resp$y); p <- length(rho$pp$beta(1))
  b$fixef <- rho$pp$beta(1); b$sigma2 <- (rho$resp$wrss() + rho$pp$sqrL(1)) / (n - p); b$vcov <- b$sigma2 * chol2inv(rho$pp$RX()); b
}
exact <- function(rg, distr, lambda, Cov) {
  a0 <- rg$alpha0; a1 <- rg$alpha1; b0 <- rg$beta0; b1 <- rg$beta1
  best <- function(p, bracket = NULL) { a0 <- p[1]; a1 <- p[2]; b0 <- p[3]; b1 <- p[4]
    g <- function(x) (1 - lambda) * b0 * ddiag(a0 + b0 * x, distr) - lambda * b1 * ddiag(a1 + b1 * x, distr)
    Jf <- function(x) 2 * (1 - lambda) * pdiag(a0 + b0 * x, distr) + 2 * lambda * pdiag(a1 + b1 * x, distr, lower.tail = FALSE) - 1
    if (!is.null(bracket)) return(uniroot(g, bracket, tol = 1e-15 * max(1, abs(bracket)), maxiter = 10000)$root)
    m0 <- -a0 / b0; m1 <- -a1 / b1; s <- max(1 / b0, 1 / b1); xs <- seq(min(m0, m1) - 45 * s, max(m0, m1) + 45 * s, length.out = 20001); gs <- g(xs)
    nz <- which(gs != 0); xs <- xs[nz]; gs <- gs[nz]            # far in the tails both densities underflow to exactly 0
    idx <- which(gs[-length(gs)] > 0 & gs[-1] < 0); if (!length(idx)) return(c(NA, NA, 0))
    roots <- vapply(idx, function(i) uniroot(g, xs[i + 0:1], tol = 1e-15 * max(1, abs(xs[i])), maxiter = 10000)$root, 0); js <- Jf(roots); c(roots[which.max(js)], max(js), length(idx)) }
  if (!(b0 > 0 && b1 > 0)) return(list(optcut = NA))
  p <- c(a0, a1, b0, b1); o <- best(p); if (is.na(o[1])) return(list(optcut = NA, n.maxima = 0))
  s <- max(1 / b0, 1 / b1); br <- o[1] + c(-0.2, 0.2) * s
  grad <- vapply(1:4, function(j) { d <- function(h) { pp <- p; pm <- p; pp[j] <- pp[j] + h; pm[j] <- pm[j] - h; (best(pp, br) - best(pm, br)) / (2 * h) }
    h <- 1e-4 * max(abs(p[j]), 1e-3 / s); (4 * d(h / 2) - d(h)) / 3 }, 0)
  m0 <- -a0 / b0; sd0 <- 1 / b0
  auc <- tryCatch(integrate(function(u) dlogis(0) * 0 + ddiag(u, distr) * pdiag(a1 + b1 * (m0 + sd0 * u), distr, lower.tail = FALSE), -45, 45, rel.tol = 1e-13, abs.tol = 0, subdivisions = 5000L)$value, error = function(e) NA)
  list(optcut = o[1], youden = o[2], n.maxima = o[3], gradient = A(grad), var.optcut = as.numeric(t(grad) %*% Cov %*% grad), auc = auc)
}
one <- function(set, model, distr, equalvar, weights = "invvar", lambda = 0.5, level = 0.95, incr = 0.5, stats = FALSE) {
  d <- set$data; t0 <- proc.time()[3]
  rec <- list(set = set$id, model = model, distr = distr, equalvar = equalvar, weights = weights, lambda = lambda, level = level, incr = incr, log.cutoff = set$log)
  call1 <- function(...) diagmeta(d$TP, d$FP, d$TN, d$FN, d$cutoff, studlab = d$study, distr = distr, model = model, equalvar = equalvar, lambda = lambda, log.cutoff = set$log,
                                  method.weights = weights, level = level, incr = incr, ...)
  # the mixed model as diagmeta passes it to lmer (so that a fit exists when diagmeta stops after fitting)
  if (nzchar(src)) last.lmer <<- NULL
  a <- quiet(call1()); rec$msgs <- A(a$msgs)
  if (inherits(a$value, "almerr")) { rec$error <- substr(a$value, 1, 200) } else rec$shipped <- grab(a$value)
  fit <- if (is.null(rec$error)) a$value$result.lmer else if (nzchar(src)) last.lmer else NULL
  if (!is.null(fit)) {
    if (!is.null(rec$error)) rec$shipped.fit <- list(REMLcrit = as.numeric(REMLcrit(fit)), fixef = A(fixef(fit)))
    p <- tryCatch(polish(fit), error = function(e) NULL)
    if (!is.null(p)) {
      rec$polish <- list(value = p$value, from.lmer = p$from.lmer, shipped.gap = as.numeric(REMLcrit(fit)) - p$value, starts = A(p$all), fixef = A(p$fixef), vcov = p$vcov, sigma2 = p$sigma2)
      b <- quiet(call1(start = p$par, control = lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 2e-7, rhoend = 1e-10, maxfun = 100000), calc.derivs = FALSE)))
      if (!inherits(b$value, "almerr")) { rec$converged <- grab(b$value); rec$converged$gap <- rec$converged$REMLcrit - p$value
        rg <- b$value$regr; rec$exact <- tryCatch(exact(rg, distr, lambda, b$value$Cov.common), error = function(e) list(error = conditionMessage(e)))
        if (stats) { x <- b$value; cs <- as.numeric(quantile(d$cutoff, c(0.1, 0.5, 0.9)))
          ds <- function(...) { z <- quiet(diagstats(x, ...)); if (inherits(z$value, "almerr")) list(error = as.character(z$value)) else lapply(as.list(z$value), A) }
          cut.int <- if (set$log) log(cs) else cs
          yy <- ciYouden(cut.int, distr, lambda, rg$alpha0, rg$var.alpha0, rg$beta0, rg$var.beta0, rg$cov.alpha0.alpha1, rg$cov.alpha0.beta0, rg$cov.alpha0.beta1,
                         rg$alpha1, rg$var.alpha1, rg$beta1, rg$var.beta1, rg$cov.alpha1.beta0, rg$cov.alpha1.beta1, rg$cov.beta0.beta1, x$var.nondiseased, x$var.diseased, level)
          rec$stats <- list(cutoffs = A(cs), default = ds(), at = ds(cs, prevalence = 0.1), sens = ds(sens = 0.9), spec = ds(spec = 0.95), both = ds(cs[2], sens = 0.8, spec = 0.7, prevalence = c(0.05, 0.2, 0.5)),
                            youden = list(TE = A(yy$TE), seTE = A(yy$seTE), lower = A(yy$lower), upper = A(yy$upper)))
        }
      } else rec$converged.error <- substr(b$value, 1, 200)
    }
  }
  rec$seconds <- as.numeric(proc.time()[3] - t0); emit(rec)
}

emit(list(info = TRUE, R = R.version.string, lme4 = as.character(packageVersion("lme4")), meta = as.character(packageVersion("meta")),
          diagmeta = if (nzchar(src)) "0.5-1 (CRAN source)" else as.character(packageVersion("diagmeta")), part = part))
if (part %in% c(0, 1)) for (s in sets) emit(list(dataset = s$id, label = s$label, log.cutoff = s$log, scaleOf = s$scaleOf, factor = s$factor,
  data = list(study = A(s$data$study), cutoff = A(s$data$cutoff), TP = A(s$data$TP), FP = A(s$data$FP), FN = A(s$data$FN), TN = A(s$data$TN))))
grid <- function(i, weights = "invvar", stats.models = c("CICS", "DIDS"), ...) for (distr in c("logistic", "normal")) for (ev in c(FALSE, TRUE)) for (m in models)
  one(sets[[i]], m, distr, ev, weights = weights, stats = m %in% stats.models, ...)
for (i in seq_along(sets)) if (part %in% c(0, i)) grid(i)
if (part %in% c(0, 13)) { grid(1, weights = "size", stats.models = character(0)); grid(1, weights = "equal", stats.models = character(0)) }
if (part %in% c(0, 14)) { grid(3, weights = "size", stats.models = character(0)); grid(3, weights = "equal", stats.models = character(0)) }
if (part %in% c(0, 15)) for (i in c(1, 3, 12)) for (distr in c("logistic", "normal")) for (ev in c(FALSE, TRUE)) for (m in c("CICS", "DIDS", "DI")) {
  for (lam in c(0.2, 0.35, 0.7, 0.9)) one(sets[[i]], m, distr, ev, lambda = lam, stats = TRUE)
  one(sets[[i]], m, distr, ev, level = 0.8, stats = TRUE); one(sets[[i]], m, distr, ev, incr = 0.1); one(sets[[i]], m, distr, ev, incr = 1) }
if (part %in% c(0, 16)) { one(sets[[3]], "CICS", "logistic", FALSE, incr = 0); one(sets[[8]], "CICS", "logistic", FALSE, incr = 0); one(sets[[8]], "CICS", "normal", FALSE, incr = 0)
  one1 <- sets[[3]]; one1$id <- "simA.onecutoff"; one1$data <- transform(one1$data, cutoff = 20); emit(list(dataset = one1$id, label = "simA with every cutoff set to 20", log.cutoff = FALSE,
    data = list(study = A(one1$data$study), cutoff = A(one1$data$cutoff), TP = A(one1$data$TP), FP = A(one1$data$FP), FN = A(one1$data$FN), TN = A(one1$data$TN)))); one(one1, "CICS", "logistic", FALSE) }
emit(list(done = TRUE, part = part))
