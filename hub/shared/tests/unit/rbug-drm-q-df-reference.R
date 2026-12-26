# Reference for the per-coefficient Q tests (register I023, I024): dosresmeta::qtest and mixmeta::qtest on the
# SAME study coefficients and covariances (the first stage of the dosresmeta fit).
# Run (webR or native R 4.5.1, dosresmeta 2.2.0, mixmeta 1.2.2); the ALMJSON line is unit/rbug-drm-q-df-reference.json.
suppressPackageStartupMessages({ library(dosresmeta); library(mixmeta) })
data(alcohol_cvd); data(alcohol_crc)
alcohol_crc$n <- alcohol_crc$peryears; alcohol_crc$id <- as.integer(factor(alcohol_crc$id, levels = unique(alcohol_crc$id)))
num <- function(x) paste0("[", paste(ifelse(is.na(x), "null", sprintf("%.17g", x)), collapse = ","), "]")
rcsb <- function(x, kn) { nk <- length(kn); last <- kn[nk]; pen <- kn[nk - 1]; ans <- matrix(x, ncol = 1)
  for (j in seq_len(nk - 2)) ans <- cbind(ans, (pmax(x - kn[j], 0)^3 - pmax(x - pen, 0)^3 * (last - kn[j])/(last - pen) + pmax(x - last, 0)^3 * (pen - kn[j])/(last - pen))/(last - kn[1])^2)
  ans }
one <- function(name, d, model, mod = NULL, ids = NULL) {
  if (!is.null(ids)) { d <- d[d$id %in% ids, ]; d$id <- as.integer(factor(d$id, levels = unique(d$id))) }
  kn <- numeric(0)
  if (model == "quadratic") f <- logrr ~ dose + I(dose^2) else { kn <- as.numeric(quantile(d$dose, c(.05, .35, .65, .95))); B <- rcsb(d$dose, kn); d$B <- B; f <- logrr ~ B }
  if (!is.null(mod)) d$moderator <- mod[d$id]
  fit <- if (is.null(mod)) dosresmeta(f, id = id, type = type, se = se, cases = cases, n = n, data = d, method = "fixed")
         else dosresmeta(f, id = id, type = type, se = se, cases = cases, n = n, data = d, method = "fixed", mod = ~ moderator)
  qd <- qtest(fit)
  Sv <- do.call(rbind, lapply(fit$Si, vechMat))
  mm <- if (is.null(mod)) mixmeta(fit$bi ~ 1, S = Sv, method = "fixed") else { z <- mod; mixmeta(fit$bi ~ z, S = Sv, method = "fixed") }
  qm <- qtest(mm)
  cat(sprintf("%s %s k=%d%s\n  dosresmeta Q %s df %s p %s\n  mixmeta    Q %s df %s p %s\n", name, model, length(fit$Si), if (is.null(mod)) "" else " + covariate",
    paste(signif(qd$Q, 7), collapse = " "), paste(qd$df, collapse = " "), paste(signif(qd$pvalue, 5), collapse = " "),
    paste(signif(qm$Q, 7), collapse = " "), paste(qm$df, collapse = " "), paste(signif(qm$pvalue, 5), collapse = " ")))
  rows <- paste0("[", paste(sprintf('{"id":%d,"dose":%.17g,"cases":%.17g,"n":%.17g,"logrr":%.17g,"se":%s,"type":"%s"}', as.integer(d$id), d$dose, d$cases, d$n, d$logrr, ifelse(is.na(d$se), "null", sprintf("%.17g", d$se)), as.character(d$type)), collapse = ","), "]")
  sprintf('{"name":"%s","model":"%s","knots":%s,"mod":%s,"k":%d,"rows":%s,"dosresmeta":{"Q":%s,"df":%s,"p":%s},"mixmeta":{"Q":%s,"df":%s,"p":%s}}', name, model, num(kn), if (is.null(mod)) "null" else num(mod), length(fit$Si), rows,
    num(qd$Q), num(qd$df), num(qd$pvalue), num(qm$Q), num(qm$df), num(qm$pvalue))
}
out <- c(
  one("alcohol_cvd", alcohol_cvd, "quadratic"),
  one("alcohol_crc", alcohol_crc, "rcs4"),
  one("alcohol_cvd", alcohol_cvd, "quadratic", mod = c(1, 2, 4, 3, 6, 5)),
  one("alcohol_crc", alcohol_crc, "rcs4", mod = c(3, 1, 4, 1, 5, 9, 2, 6)),
  one("alcohol_cvd first 2 studies", alcohol_cvd, "quadratic", ids = 1:2),          # per-coefficient df 0 in dosresmeta
  one("alcohol_cvd first 3 studies", alcohol_cvd, "quadratic", ids = 1:3),
  one("alcohol_crc first 3 studies", alcohol_crc, "rcs4", ids = 1:3))                # df 0 with three dose terms
cat("ALMJSON:", sprintf('{"R":"%s","dosresmeta":"%s","mixmeta":"%s","cases":[%s]}', R.version.string, packageVersion("dosresmeta"), packageVersion("mixmeta"), paste(out, collapse = ",")), "\n", sep = "")
