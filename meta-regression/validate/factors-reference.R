# Reference values for meta-regression/factor-panel.js (categorical moderators, linear hypotheses, permutation tests).
# Self-contained: needs only metafor (and metadat, which it loads). Prints one line per item; build the JSON with
#   Rscript factors-reference.R > out.txt && node factors-reference-build.mjs out.txt
# (in the browser-free check the same script was run with R 4.5.1 / metafor 4.8-0 under webR).
# Part 1 (FIT):  rma(yi, vi, mods = ~ ...) with categorical moderators, 8 tau^2 estimators x 4 tests; for every
#                categorical moderator anova(res, btt = ) and all pairwise level differences via anova(res, X = );
#                two further linear hypotheses with a non-zero right-hand side, tested singly and jointly.
# Part 2 (PERM): permutest(res, exact = TRUE) on the first rows of the same datasets (every distinct permutation of
#                the model-matrix rows; sign flips for the intercept-only model).
suppressMessages(library(metafor))
PART <- Sys.getenv("ALM_PART", "all")   # "i/n" runs every n-th job (to run n processes side by side)
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', v, '"', collapse = ","), "]")
CONTROL <- list(threshold = 1e-12, tol = 1e-15, maxiter = 10000)
METHODS <- c("REML", "DL", "PM", "ML", "HE", "SJ", "EB", "HS"); TESTS <- c("z", "t", "knha", "adhoc")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), as.character(packageVersion("metadat")), "\n")

# spec: character vector of moderators; a name written "f:name" is forced to a factor (numeric codes)
prep <- function(d, spec) {
  d <- as.data.frame(d)
  vars <- sub("^f:", "", spec)
  d <- d[, c("yi", "vi", vars)]
  d <- d[complete.cases(d), ]
  d$yi <- as.numeric(d$yi); d$vi <- as.numeric(d$vi)
  for (i in seq_along(spec)) {
    v <- vars[i]
    if (grepl("^f:", spec[i]) || is.character(d[[v]]) || is.factor(d[[v]])) d[[v]] <- factor(gsub("[,\"\\\\]", ";", trimws(as.character(d[[v]]))))
  }
  d
}
emit_data <- function(id, d, spec) {
  vars <- sub("^f:", "", spec)
  cols <- sapply(seq_along(vars), function(i) { x <- d[[vars[i]]]
    if (is.factor(x)) paste0('{"name":"', vars[i], '","forced":', ifelse(grepl("^f:", spec[i]), "true", "false"), ',"levels":', s(levels(x)), ',"cells":', s(as.character(x)), '}')
    else paste0('{"name":"', vars[i], '","values":', j(x), '}') })
  cat("ALMDATA", id, paste0('{"yi":', j(d$yi), ',"vi":', j(d$vi), ',"columns":[', paste(cols, collapse = ","), ']}'), "\n")
}
hyp_json <- function(a) paste0('{"est":', j(a$Xb), ',"se":', j(a$se), ',"zval":', j(a$zval), ',"pval":', j(a$pval), ',"QM":', f(a$QM), ',"QMdf":', j(a$QMdf), ',"QMp":', f(a$QMp), '}')
one <- function(id, d, spec) {
  d <- prep(d, spec); vars <- sub("^f:", "", spec)
  emit_data(id, d, spec)
  fml <- as.formula(paste("~", paste(vars, collapse = " + ")))
  X <- model.matrix(fml, data = d); asg <- attr(X, "assign"); p <- ncol(X)
  for (m in METHODS) for (tst in TESTS) {
    res <- try(suppressWarnings(rma(yi, vi, mods = fml, data = d, method = m, test = tst, control = CONTROL)), silent = TRUE)
    if (inherits(res, "try-error")) { cat("ALMFIT", id, m, tst, "ERR", gsub("[\r\n]+", " ", as.character(res)), "\n"); next }
    terms <- c()
    for (ti in seq_along(vars)) if (is.factor(d[[vars[ti]]])) {
      btt <- which(asg == ti); a <- anova(res, btt = btt)
      L <- NULL; nl <- nlevels(d[[vars[ti]]])
      for (a1 in 1:(nl - 1)) for (b1 in (a1 + 1):nl) { r <- rep(0, p); r[btt[b1 - 1]] <- 1; if (a1 > 1) r[btt[a1 - 1]] <- -1; L <- rbind(L, r) }
      pr <- anova(res, X = L)
      terms <- c(terms, paste0('{"name":"', vars[ti], '","btt":', j(btt), ',"QM":', f(a$QM), ',"QMdf":', j(a$QMdf), ',"QMp":', f(a$QMp), ',"pairs":', hyp_json(pr), '}'))
    }
    L2 <- rbind(c(1, 1, rep(0, p - 2))); rhs <- 0.1
    if (p >= 3) { L2 <- rbind(L2, c(0, 1, -1, rep(0, p - 3))); rhs <- c(0.1, -0.05) }
    h <- anova(res, X = L2, rhs = rhs)
    cat("ALMFIT", id, m, tst, paste0('{"names":', s(rownames(res$beta)), ',"tau2":', f(res$tau2), ',"beta":', j(res$beta), ',"se":', j(res$se), ',"zval":', j(res$zval), ',"pval":', j(res$pval),
      ',"ci_lb":', j(res$ci.lb), ',"ci_ub":', j(res$ci.ub), ',"QM":', f(res$QM), ',"QMdf":', j(res$QMdf), ',"QMp":', f(res$QMp), ',"QE":', f(res$QE),
      ',"terms":[', paste(terms, collapse = ","), '],"hyp":', hyp_json(h), '}'), "\n")
  }
}
perm <- function(id, d, spec, n, m, tst) {
  if (length(spec)) {
    d <- prep(d, spec); rows <- seq_len(n)
    # a categorical moderator with one level in the leading rows: swap the last row for the next study of another level
    for (v in sub("^f:", "", spec)) if (is.factor(d[[v]]) && length(unique(d[[v]][rows])) < 2) rows[n] <- which(d[[v]] != d[[v]][1] & seq_len(nrow(d)) > n)[1]
    d <- d[rows, ]; for (v in sub("^f:", "", spec)) if (is.factor(d[[v]])) d[[v]] <- droplevels(d[[v]])
  }
  else { d <- as.data.frame(d)[, c("yi", "vi")]; d <- d[complete.cases(d), ][seq_len(n), ]; d$yi <- as.numeric(d$yi); d$vi <- as.numeric(d$vi) }
  pid <- paste0(id, "#", n)
  if (length(spec)) emit_data(pid, d, spec) else cat("ALMDATA", pid, paste0('{"yi":', j(d$yi), ',"vi":', j(d$vi), ',"columns":[]}'), "\n")
  res <- if (length(spec)) rma(yi, vi, mods = as.formula(paste("~", paste(sub("^f:", "", spec), collapse = " + "))), data = d, method = m, test = tst, control = CONTROL)
         else rma(yi, vi, data = d, method = m, test = tst, control = CONTROL)
  stopifnot(res$p == 1 + sum(vapply(sub("^f:", "", spec), function(v) if (is.factor(d[[v]])) nlevels(d[[v]]) - 1 else 1, numeric(1))))   # no moderator dropped
  pt <- permutest(res, exact = TRUE, progbar = FALSE)
  cat("ALMPERM", pid, m, tst, paste0('{"iter":', f(pt$exact.iter), ',"failed":', f(sum(is.na(pt$QM.perm))), ',"zval":', j(res$zval), ',"QM":', f(res$QM), ',"pval":', j(pt$pval), ',"QMp":', f(pt$QMp), '}'), "\n")
}

D <- list(
  bcg = function() escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg),
  raudenbush1985 = function() dat.raudenbush1985,
  molloy2014 = function() escalc("ZCOR", ri = ri, ni = ni, data = dat.molloy2014),
  curtis1998 = function() escalc("ROM", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.curtis1998),
  landenberger2005 = function() escalc("OR", ai = n.ctrl.rec, bi = n.ctrl.non, ci = n.cbt.rec, di = n.cbt.non, data = dat.landenberger2005),
  baskerville2012 = function() { d <- dat.baskerville2012; d$yi <- d$smd; d$vi <- d$se^2; d },
  assink2016 = function() dat.assink2016,
  mcdaniel1994 = function() escalc("ZCOR", ri = ri, ni = ni, data = dat.mcdaniel1994),
  crede2010 = function() escalc("ZCOR", ri = ri, ni = ni, data = dat.crede2010),
  tannersmith2016 = function() dat.tannersmith2016,
  knapp2017 = function() dat.knapp2017,
  bangertdrowns2004 = function() dat.bangertdrowns2004,
  lopez2019 = function() { d <- dat.lopez2019; d$yi <- d$diff; d$vi <- d$se^2; d },
  dorn2007 = function() escalc("RR", ai = x.a, n1i = n.a, ci = x.p, n2i = n.p, data = dat.dorn2007),
  linde2005 = function() escalc("RR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.linde2005)
)
FITS <- list(
  list("bcg", "alloc"), list("bcg", c("alloc", "ablat")),
  list("raudenbush1985", "tester"), list("raudenbush1985", c("setting", "weeks")), list("raudenbush1985", c("tester", "setting")),
  list("molloy2014", "design"), list("molloy2014", c("controls", "quality")), list("molloy2014", c("a_measure", "c_measure")),
  list("curtis1998", "fungrp"), list("curtis1998", c("method", "time")), list("curtis1998", c("fungrp", "method")),
  list("landenberger2005", "design"), list("landenberger2005", c("program", "setting")), list("landenberger2005", "pubtype"),
  list("baskerville2012", "design"), list("baskerville2012", c("design", "score")), list("baskerville2012", "country"),
  list("assink2016", "deltype"), list("assink2016", c("deltype", "year")),
  list("mcdaniel1994", "type"), list("mcdaniel1994", c("type", "struct")),
  list("crede2010", "source"), list("crede2010", "criterion"),
  list("tannersmith2016", "sexmix"), list("tannersmith2016", c("sexmix", "aget1")),
  list("knapp2017", "task"), list("knapp2017", c("group2", "difficulty")),
  list("bangertdrowns2004", "f:grade"), list("bangertdrowns2004", c("f:grade", "length")),
  list("lopez2019", "treatment"), list("lopez2019", c("scale", "sessions")),
  list("dorn2007", "ibs.crit"), list("linde2005", "country")
)
# dataset, moderators, number of leading rows, estimator, test
PERMS <- list(
  list("bcg", "ablat", 6, "REML", "z"), list("bcg", "ablat", 7, "DL", "knha"), list("bcg", c("ablat", "year"), 7, "PM", "adhoc"),
  list("bcg", "alloc", 9, "REML", "knha"), list("bcg", c("alloc", "ablat"), 8, "ML", "t"), list("bcg", "alloc", 10, "DL", "z"),
  list("raudenbush1985", "tester", 12, "REML", "z"), list("raudenbush1985", c("setting", "weeks"), 7, "EB", "knha"), list("raudenbush1985", "weeks", 7, "HE", "t"),
  list("molloy2014", "design", 11, "SJ", "z"), list("molloy2014", c("controls", "quality"), 7, "REML", "adhoc"), list("molloy2014", "meanage", 7, "HS", "z"),
  list("baskerville2012", "design", 9, "PM", "knha"), list("baskerville2012", "duration", 7, "ML", "z"),
  list("dorn2007", "ibs.crit", 9, "REML", "t"), list("dorn2007", "jadad", 8, "DL", "adhoc"),
  list("bangertdrowns2004", "f:grade", 9, "REML", "z"), list("linde2005", "baseline", 7, "REML", "knha"),
  list("bcg", character(0), 10, "REML", "z"), list("raudenbush1985", character(0), 9, "DL", "knha"), list("molloy2014", character(0), 10, "PM", "adhoc"),
  list("dorn2007", character(0), 8, "ML", "t"), list("baskerville2012", character(0), 10, "HE", "z"), list("linde2005", character(0), 9, "SJ", "knha")
)
ONLY <- Sys.getenv("ALM_ONLY", "")   # "fit" or "perm" to run one part
JOBS <- c(lapply(FITS, function(x) list("fit", x)), lapply(PERMS, function(x) list("perm", x)))
if (nzchar(ONLY)) JOBS <- JOBS[sapply(JOBS, function(x) x[[1]] == ONLY)]
if (PART != "all") { kn <- as.integer(strsplit(PART, "/")[[1]]); JOBS <- JOBS[seq_along(JOBS) %% kn[2] == kn[1] %% kn[2]] }
for (job in JOBS) {
  x <- job[[2]]; d <- D[[x[[1]]]]()
  if (job[[1]] == "fit") one(paste0(x[[1]], "~", paste(x[[2]], collapse = "+")), d, x[[2]])
  else perm(paste0(x[[1]], "~", if (length(x[[2]])) paste(x[[2]], collapse = "+") else "1"), d, x[[2]], x[[3]], x[[4]], x[[5]])
}
cat("ALMEND", PART, "\n")
