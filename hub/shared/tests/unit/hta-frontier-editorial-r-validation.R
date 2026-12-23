# R reference for HTA frontierMeta.js EditorialStandards: the seven tau2 estimators and the
# Knapp-Hartung interval, against metafor. 40 simulated meta-analyses plus the BCG trials.
# The last block records, for the BCG trials only, what metafor / metasens give for the other
# methods of the class (Henmi-Copas, influence diagnostics, Egger, Begg, fail-safe N, limit
# meta-analysis); the page's versions of those do not match and are listed for a decision.
suppressMessages({library(metafor); library(meta); library(metasens)})
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
ctl <- list(maxiter = 10000, threshold = 1e-13, stepadj = 0.5)
one <- function(id, y, v) {
  t2 <- sapply(c("DL", "PM", "REML", "ML", "EB", "SJ", "HS"), function(m) {
    f <- try(rma(y, v, method = m, control = if (m %in% c("REML", "ML", "EB")) ctl else list(tol = 1e-14, maxiter = 10000)), silent = TRUE)
    if (inherits(f, "try-error")) NA else f$tau2 })
  kh <- rma(y, v, tau2 = t2["REML"], test = "knha")
  paste0('{"id":"', id, '","y":', arr(y), ',"v":', arr(v), ',"tau2":{', paste0('"', names(t2), '":', num(t2), collapse = ","),
    '},"kh":{"est":', num(kh$beta[1]), ',"se":', num(kh$se), ',"ci":', arr(c(kh$ci.lb, kh$ci.ub)), '}}')
}
set.seed(20261222); out <- c()
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); yb <- as.numeric(d$yi); vb <- as.numeric(d$vi)
out <- c(out, one("bcg", yb, vb))
for (i in 1:40) {
  k <- c(3, 4, 5, 8, 12, 20, 35)[1 + i %% 7]; sc <- c(1, 0.01, 50)[1 + i %% 3]
  v <- (runif(k, 0.05, 0.6) * sc)^2; tau <- c(0, 0.1, 0.3, 0.8)[1 + i %% 4] * sc
  y <- rnorm(k, 0.3 * sc, sqrt(v + tau^2))
  out <- c(out, one(paste0("E", i), y, v))
}
fr <- rma(yb, vb, method = "REML"); h <- hc(rma(yb, vb, method = "DL")); inf <- influence(fr)$inf
e <- regtest(fr, model = "lm", predictor = "sei"); r <- ranktest(fr); lm1 <- limitmeta(metagen(yb, sqrt(vb)))
rec <- paste0('{"hc":', arr(c(h$beta, h$se, h$ci.lb, h$ci.ub)), ',"rstudent":', arr(inf$rstudent), ',"cook":', arr(inf$cook.d), ',"egger_lm_t_p":', arr(c(e$zval, e$pval)),
  ',"begg_tau_p":', arr(c(r$tau, r$pval)), ',"fsn_rosenthal_orwin_rosenberg":', arr(c(fsn(yb, vb)$fsnum, fsn(yb, vb, type = "Orwin")$fsnum, fsn(yb, vb, type = "Rosenberg")$fsnum)),
  ',"limitmeta_est_se":', arr(c(lm1$TE.adjust, lm1$seTE.adjust)), '}')
cat('{"reference":"metafor ', as.character(packageVersion("metafor")), ', metasens ', as.character(packageVersion("metasens")), ', R ', as.character(getRversion()), '","cases":[\n', sep = "")
cat(paste(out, collapse = ",\n")); cat('\n],"bcg_for_the_record":', rec, "}\n")
