# Reference values for the spline and collinearity parts of meta-regression/factor-panel.js.
# Needs metafor (with metadat) and the source of Hmisc for rcspline.eval(), the function rms::rcs() calls
# (HMISC_SRC = path of the Hmisc source tree; only R/rcspline.eval.s is read). Prints one line per item:
#   Rscript splines-reference.R > out.txt && node splines-reference-build.mjs out.txt
# (run with R 4.5.1 / metafor 4.8-0 / Hmisc 5.2 source under webR).
# Part 1 (KNOT): knots chosen by rcspline.eval(x, nk = 3..7) and the basis it returns (inclx = TRUE, norm = 2),
#                for moderators of real data sets and constructed vectors (ties at the ends, few distinct values,
#                100 values or more). Errors and warnings of R are recorded.
# Part 2 (FIT):  rma(yi, vi, mods = cbind(spline basis, other moderators)); anova(res, btt = ) for the whole spline
#                and for its non-linear part; the curve as differences from the median by anova(res, X = );
#                vif(res) and vif(res, btt = ) for every moderator with several coefficients; and the largest
#                difference in fitted values from the same model with splines::ns() (a natural cubic spline with
#                the same knots spans the same curves, so the fitted values must agree).
suppressMessages(library(metafor)); library(splines)
source(file.path(Sys.getenv("HMISC_SRC", "Hmisc"), "R", "rcspline.eval.s"))
PART <- Sys.getenv("ALM_PART", "all")
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', gsub('"', '\\\\"', v), '"', collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(as.matrix(M), 1, j), collapse = ","), "]")
clean <- function(x) gsub("[\r\n\"\\\\]+", " ", x)
CONTROL <- list(threshold = 1e-12, tol = 1e-15, maxiter = 10000)
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), as.character(packageVersion("metadat")),
    read.dcf(file.path(Sys.getenv("HMISC_SRC", "Hmisc"), "DESCRIPTION"))[, "Version"], "\n")

D <- list(
  bcg = function() escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg),
  raudenbush1985 = function() dat.raudenbush1985,
  molloy2014 = function() escalc("ZCOR", ri = ri, ni = ni, data = dat.molloy2014),
  curtis1998 = function() escalc("ROM", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.curtis1998),
  baskerville2012 = function() { d <- dat.baskerville2012; d$yi <- d$smd; d$vi <- d$se^2; d },
  assink2016 = function() dat.assink2016,
  tannersmith2016 = function() dat.tannersmith2016,
  bangertdrowns2004 = function() dat.bangertdrowns2004,
  lopez2019 = function() { d <- dat.lopez2019; d$yi <- d$diff; d$vi <- d$se^2; d },
  dorn2007 = function() escalc("RR", ai = x.a, n1i = n.a, ci = x.p, n2i = n.p, data = dat.dorn2007),
  linde2005 = function() escalc("RR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.linde2005)
)
num <- function(id, v) { d <- as.data.frame(D[[id]]()); x <- as.numeric(d[[v]]); x[is.finite(x)] }

# ---- Part 1: knots and basis ----
set.seed(20261216)
VEC <- list(
  bcg.ablat = num("bcg", "ablat"), bcg.year = num("bcg", "year"), raud.weeks = num("raudenbush1985", "weeks"),
  molloy.meanage = num("molloy2014", "meanage"), molloy.quality = num("molloy2014", "quality"), curtis.time = num("curtis1998", "time"),
  assink.year = num("assink2016", "year"), tanner.aget1 = num("tannersmith2016", "aget1"), bangert.length = num("bangertdrowns2004", "length"),
  bangert.wic = num("bangertdrowns2004", "wic"), lopez.sessions = num("lopez2019", "sessions"), dorn.jadad = num("dorn2007", "jadad"),
  linde.baseline = num("linde2005", "baseline"), basker.duration = num("baskerville2012", "duration"),
  six = c(1, 2, 3, 4, 5, 6), five = c(1, 2, 3, 4, 5), seven.ties = c(1, 1, 2, 3, 4, 5, 5), eight = c(0.5, 1, 2, 4, 8, 16, 32, 64),
  zeros.then = c(rep(0, 12), round(rexp(40, 0.2), 2)), top.heavy = c(round(runif(40, 0, 10), 1), rep(10, 9)),
  both.ends = c(rep(0, 6), round(runif(45, 0, 1), 3)[-1], rep(1, 7)), two.values = rep(c(0, 1), 10), three.values = rep(c(0, 1, 2), 8),
  few.distinct = rep(1:5, 6), nine.distinct = rep(1:9, 3), big = round(rnorm(150, 50, 12), 1), big.ties = round(rnorm(240, 10, 2)),
  skew = round(exp(rnorm(60, 1, 1)), 3), n99 = round(rnorm(99), 4), n100 = round(rnorm(100), 4), n101 = round(rnorm(101), 4),
  zero.inflated = c(rep(0, 30), round(rexp(25), 2)), neg = -c(1, 3, 3, 7, 9, 11, 12, 20, 21, 30, 44)
)
knot_job <- function(nm) for (nk in 3:7) {
  x <- VEC[[nm]]; w <- NULL
  junk <- capture.output(r <- withCallingHandlers(try(rcspline.eval(x, nk = nk, inclx = TRUE), silent = TRUE),
                           warning = function(e) { w <<- c(w, conditionMessage(e)); invokeRestart("muffleWarning") }))
  if (inherits(r, "try-error")) { cat("ALMKNOT", nm, nk, paste0('{"x":', j(x), ',"error":"', clean(as.character(r)), '"}'), "\n"); next }
  cat("ALMKNOT", nm, nk, paste0('{"x":', j(x), ',"knots":', j(attr(r, "knots")), ',"warning":', if (is.null(w)) "null" else paste0('"', clean(w[1]), '"'), ',"basis":', mat(unclass(r)[seq_len(min(nrow(r), 40)), , drop = FALSE]), '}'), "\n")
}

# ---- Part 2: fits ----
# spec: dataset, spline variable, number of knots (or a vector of knots), other moderators ("f:name" forces a factor)
FITS <- list(
  list("bcg", "ablat", 3, character(0)), list("bcg", "ablat", 3, "alloc"), list("bcg", "year", 3, "ablat"), list("bcg", "ablat", c(15, 30, 45), "year"),
  list("raudenbush1985", "weeks", 3, character(0)), list("raudenbush1985", "weeks", 3, "tester"), list("raudenbush1985", "weeks", c(0.5, 2, 6, 12), "setting"),
  list("molloy2014", "meanage", 3, character(0)), list("molloy2014", "meanage", 4, "quality"), list("molloy2014", "quality", 3, c("controls", "meanage")),
  list("curtis1998", "time", 3, character(0)), list("curtis1998", "time", 4, "fungrp"), list("curtis1998", "time", 5, c("method", "fungrp")),
  list("assink2016", "year", 4, character(0)), list("assink2016", "year", 3, "deltype"),
  list("tannersmith2016", "aget1", 3, character(0)), list("tannersmith2016", "aget1", 4, "sexmix"),
  list("bangertdrowns2004", "length", 3, character(0)), list("bangertdrowns2004", "length", 4, "f:grade"), list("bangertdrowns2004", "length", 5, "wic"),
  list("lopez2019", "sessions", 3, "scale"), list("dorn2007", "jadad", 3, "ibs.crit"), list("linde2005", "baseline", 3, character(0)), list("linde2005", "baseline", 4, "country"),
  list("baskerville2012", "duration", 3, "design")
)
MT <- list(c("REML", "z"), c("DL", "knha"), c("ML", "t"), c("PM", "adhoc"), c("EB", "z"), c("SJ", "knha"))
wald <- function(a) paste0('{"QM":', f(a$QM), ',"QMdf":', j(a$QMdf), ',"QMp":', f(a$QMp), '}')
fit_job <- function(sp) {
  d <- as.data.frame(D[[sp[[1]]]]()); v <- sp[[2]]; others <- sp[[4]]; ov <- sub("^f:", "", others)
  d <- d[, c("yi", "vi", v, ov)]; d <- d[complete.cases(d), ]; d$yi <- as.numeric(d$yi); d$vi <- as.numeric(d$vi); d[[v]] <- as.numeric(d[[v]])
  for (i in seq_along(others)) if (grepl("^f:", others[i]) || is.character(d[[ov[i]]]) || is.factor(d[[ov[i]]])) d[[ov[i]]] <- factor(gsub("[,\"\\\\]", ";", trimws(as.character(d[[ov[i]]]))))
  x <- d[[v]]; kn <- sp[[3]]
  idk <- paste0(sp[[1]], "~rcs(", v, ",", if (length(kn) == 1) kn else paste0("c(", paste(kn, collapse = ";"), ")"), ")", if (length(ov)) paste0("+", paste(others, collapse = "+")) else "")
  junk <- capture.output(B <- try(if (length(kn) == 1) suppressWarnings(rcspline.eval(x, nk = kn, inclx = TRUE)) else rcspline.eval(x, knots = kn, inclx = TRUE), silent = TRUE))
  if (inherits(B, "try-error")) { cat("ALMNOSPLINE", idk, paste0('{"x":', j(x), ',"ask":', kn[1], '}'), "\n"); return(invisible()) }
  knots <- attr(B, "knots"); B <- unclass(B); attr(B, "knots") <- NULL; ns1 <- length(knots) - 1
  colnames(B) <- paste0(v, substring(paste(rep("'", ns1), collapse = ""), 1, 0:(ns1 - 1)))
  O <- if (length(ov)) model.matrix(as.formula(paste("~", paste(ov, collapse = " + "))), data = d) else matrix(1, nrow(d), 1)
  asg <- attr(O, "assign"); X <- cbind(B, O[, -1, drop = FALSE]); p <- ncol(X) + 1
  id <- paste0(sp[[1]], "~rcs(", v, ",", if (length(kn) == 1) kn else paste0("c(", paste(kn, collapse = ";"), ")"), ")", if (length(ov)) paste0("+", paste(others, collapse = "+")) else "")
  cols <- sapply(seq_along(ov), function(i) { z <- d[[ov[i]]]
    if (is.factor(z)) paste0('{"name":"', ov[i], '","forced":', ifelse(grepl("^f:", others[i]), "true", "false"), ',"levels":', s(levels(z)), ',"cells":', s(as.character(z)), '}')
    else paste0('{"name":"', ov[i], '","values":', j(z), '}') })
  cat("ALMDATA", id, paste0('{"yi":', j(d$yi), ',"vi":', j(d$vi), ',"spline":{"name":"', v, '","values":', j(x), ',"ask":', if (length(kn) == 1) kn else j(kn), ',"knots":', j(knots), '},"columns":[', paste(cols, collapse = ","), ']}'), "\n")
  ref <- median(x); pts <- setdiff(sort(unique(c(min(x), knots, max(x)))), ref)
  bas <- function(u) { r <- unclass(rcspline.eval(u, knots = knots, inclx = TRUE)); attr(r, "knots") <- NULL; r }
  L <- matrix(0, length(pts), p); L[, 2:(ns1 + 1)] <- bas(pts) - bas(rep(ref, length(pts)))
  # the same curves as a natural cubic spline (B-spline basis of the splines package)
  N <- ns(x, knots = knots[-c(1, length(knots))], Boundary.knots = range(knots)); XN <- cbind(N, O[, -1, drop = FALSE])
  for (mt in MT) {
    res <- try(suppressWarnings(rma(d$yi, d$vi, mods = X, method = mt[1], test = mt[2], control = CONTROL)), silent = TRUE)
    if (inherits(res, "try-error") || res$p != p) { cat("ALMFIT", id, mt[1], mt[2], "ERR", clean(if (inherits(res, "try-error")) as.character(res) else "a moderator was dropped"), "\n"); next }
    a1 <- anova(res, btt = 2:(ns1 + 1)); a2 <- anova(res, btt = 3:(ns1 + 1)); cv <- anova(res, X = L)
    vf <- vif(res); gv <- c()
    groups <- c(list(2:(ns1 + 1)), lapply(seq_along(ov), function(i) which(asg == i) + ns1))
    for (g in groups) if (length(g) > 1 && length(g) < p - 1) { gg <- vif(res, btt = g)$vif[[1]]; gv <- c(gv, paste0('{"btt":', j(g), ',"m":', gg$m, ',"gvif":', f(gg$vif), ',"gsif":', f(gg$sif), '}')) }
    rn <- try(suppressWarnings(rma(d$yi, d$vi, mods = XN, method = mt[1], test = mt[2], control = CONTROL)), silent = TRUE)
    nsd <- if (inherits(rn, "try-error")) NA else max(abs(fitted(rn) - fitted(res)), abs(rn$tau2 - res$tau2), abs(rn$QE - res$QE))
    cat("ALMFIT", id, mt[1], mt[2], paste0('{"names":', s(rownames(res$beta)), ',"tau2":', f(res$tau2), ',"beta":', j(res$beta), ',"se":', j(res$se), ',"pval":', j(res$pval), ',"ci_lb":', j(res$ci.lb), ',"ci_ub":', j(res$ci.ub),
      ',"QM":', f(res$QM), ',"QMp":', f(res$QMp), ',"QE":', f(res$QE), ',"whole":', wald(a1), ',"nonlinear":', wald(a2), ',"ref":', f(ref), ',"points":', j(pts), ',"curve_est":', j(cv$Xb), ',"curve_se":', j(cv$se), ',"curve_p":', j(cv$pval),
      ',"vif":', j(sapply(vf$vif, function(z) z$vif)), ',"sif":', j(sapply(vf$vif, function(z) z$sif)), ',"gvif":[', paste(gv, collapse = ","), '],"ns_diff":', f(nsd), '}'), "\n")
  }
}
JOBS <- c(lapply(names(VEC), function(n) list("knot", n)), lapply(FITS, function(x) list("fit", x)))
if (PART != "all") { kn <- as.integer(strsplit(PART, "/")[[1]]); JOBS <- JOBS[seq_along(JOBS) %% kn[2] == kn[1] %% kn[2]] }
for (job in JOBS) if (job[[1]] == "knot") knot_job(job[[2]]) else fit_job(job[[2]])
cat("ALMEND", PART, "\n")
