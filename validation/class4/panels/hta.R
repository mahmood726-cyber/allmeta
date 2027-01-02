source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
suppressPackageStartupMessages(library(metafor))
cat("metafor", as.character(packageVersion("metafor")), "\n")
ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
for (d in inp$datasets) {
  y <- num(d$y); se <- num(d$se); k <- length(y)
  for (method in c("DL", "REML", "PM", "EB")) for (hk in c(FALSE, TRUE)) {
    g <- paste(d$id, method, if (hk) "adhoc" else "z", sep = "|")
    f <- try_(rma(y, sei = se, method = method, test = if (hk) "adhoc" else "z", control = ctl))
    P <- function(key, v) put(paste(g, key, sep = "|"), if (is.null(f)) NULL else v)
    P("tau2", if (!is.null(f)) f$tau2); P("mu", if (!is.null(f)) as.numeric(f$beta)); P("se", if (!is.null(f)) f$se)
    P("ciLo", if (!is.null(f)) f$ci.lb); P("ciHi", if (!is.null(f)) f$ci.ub); P("p", if (!is.null(f)) f$pval)
    fe <- try_(rma(y, sei = se, method = "FE")); put(paste(g, "muFE", sep = "|"), if (is.null(fe)) NULL else as.numeric(fe$beta)); put(paste(g, "seFE", sep = "|"), if (is.null(fe)) NULL else fe$se)
    P("Q", if (!is.null(f)) f$QE); P("pQ", if (!is.null(f)) f$QEp)
    # the page's I2 is the Q-based (Higgins) value for every estimator: (Q - df) / Q, floored at 0
    P("I2Q", if (!is.null(f)) (if (k > 1) max(0, (f$QE - (k - 1)) / f$QE * 100) else 0)); P("H2", if (!is.null(f)) (if (k > 1) f$QE / (k - 1) else 1))
    # prediction interval as the page states it (Cochrane Handbook: t with k - 1 df), from R's own mu, se, tau2; reported from k >= 3 only
    if (k >= 3 && !is.null(f)) { cr <- qt(0.975, k - 1); s <- sqrt(f$se^2 + f$tau2); P("piLo", as.numeric(f$beta) - cr * s); P("piHi", as.numeric(f$beta) + cr * s) }
    else { P("piLo", NULL); P("piHi", NULL) }
    if (method == "DL") P("I2meta", if (!is.null(f)) f$I2)
    P("wRE1", if (!is.null(f)) weights(f)[1])
  }
}
for (d in inp$datasets) {
  y <- num(d$y); se <- num(d$se); k <- length(y)
  fit <- try_(rma(y, sei = se, method = "DL"))
  g <- paste(d$id, "egger", sep = "|")
  eg <- if (is.null(fit)) NULL else try_(regtest(fit, model = "lm"))
  put(paste(g, "intercept", sep = "|"), if (is.null(eg)) NULL else unname(coef(eg$fit)[2])); put(paste(g, "t", sep = "|"), if (is.null(eg)) NULL else eg$zval); put(paste(g, "p", sep = "|"), if (is.null(eg)) NULL else eg$pval)
  bg <- if (is.null(fit)) NULL else try_(ranktest(fit)); h <- paste(d$id, "begg", sep = "|")
  put(paste(h, "tau", sep = "|"), if (is.null(bg)) NULL else bg$tau); put(paste(h, "p", sep = "|"), if (is.null(bg)) NULL else bg$pval)
  fe <- try_(rma(y, sei = se, method = "FE"))
  for (est in c("L0", "R0")) for (side in c("left", "right")) {
    c_ <- paste(d$id, "tf", est, side, sep = "|")
    tf <- if (is.null(fe) || k < 3) NULL else try_(trimfill(fe, side = side, estimator = est, verbose = FALSE))
    put(paste(c_, "k0", sep = "|"), if (is.null(tf)) NULL else tf$k0); put(paste(c_, "effect", sep = "|"), if (is.null(tf)) NULL else as.numeric(tf$beta)); put(paste(c_, "se", sep = "|"), if (is.null(tf)) NULL else tf$se)
  }
}
save()
