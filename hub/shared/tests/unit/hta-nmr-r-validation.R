# HTA Pro network meta-regression (NetworkMetaAnalysis.runNetworkMetaRegression in HTA/src/engine/nma.js)
# against metafor.
#
# Model: fixed-effect, contrast-based network meta-analysis of two-arm studies with one study-level
# covariate and a treatment-by-covariate interaction that is either common to every treatment against
# the reference, or separate for each treatment.  Reference: metafor::rma(yi, vi, mods = ~ 0 + X + Z,
# method = "FE"), with X the treatment design matrix and Z the interaction columns; the interaction
# test is anova(fit, btt = <interaction coefficients>); effects at another covariate value come from
# predict(fit, newmods = ...).  Residual Q is the weighted residual sum of squares from fitted(fit).
# Run:  Rscript hta-nmr-r-validation.R > hta-nmr-r-validation.json
suppressPackageStartupMessages(library(metafor))
set.seed(4107)
num <- function(x) { x <- as.numeric(x); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; trimws(s) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
out <- character(0)
for (i in 1:80) {
  inter <- if (i %% 2 == 0) "common" else "treatment"
  type <- if (i %% 4 < 2) "binary" else "hr"             # "hr": the page takes log(HR) and its SE as entered
  repeat {
    nt <- sample(3:6, 1); trts <- LETTERS[1:nt]; ref <- sample(trts, 1); others <- setdiff(trts, ref)
    p <- (nt - 1) + if (inter == "common") 1 else nt - 1
    ns <- if (i %% 10 == 0) p else sample(p:(p + 3 * nt), 1)      # every tenth case has no residual df
    pairs <- t(sapply(1:ns, function(j) sample(trts, 2)))
    if (!all(trts %in% pairs)) next
    sc <- c(1, 0.05, 1, 250, 1)[1 + i %% 5]; off <- c(0, 0, 2015, -3000, 60)[1 + i %% 5]
    x <- signif(off + sc * rnorm(ns, 0, 3), 8)
    X <- matrix(0, ns, nt - 1, dimnames = list(NULL, others))
    for (j in 1:ns) { if (pairs[j, 2] != ref) X[j, pairs[j, 2]] <- 1; if (pairs[j, 1] != ref) X[j, pairs[j, 1]] <- -1 }
    centre <- if (i %% 3 == 0) signif(off + sc * 1.3, 6) else mean(x)
    xc <- x - centre
    Z <- if (inter == "common") cbind(common = rowSums(X) * xc) else { z <- X * xc; colnames(z) <- paste0("x", others); z }
    D <- cbind(X, Z)
    if (qr(scale(D, center = FALSE))$rank < p) next
  d <- setNames(rnorm(nt, 0, 0.6), trts); slope <- setNames(rnorm(nt, 0, 0.15) / sc, trts)
  rows <- character(0); yi <- vi <- numeric(ns)
  for (j in 1:ns) {
    a1 <- pairs[j, 1]; a2 <- pairs[j, 2]                 # contrast: arm 2 against arm 1
    truth <- d[a2] - d[a1] + (slope[a2] - slope[a1]) * xc[j]
    if (type == "binary") {
      n <- sample(40:500, 2, replace = TRUE); p0 <- runif(1, 0.15, 0.6)
      ev <- pmin(n - 1, pmax(1, rbinom(2, n, plogis(qlogis(p0) + c(0, truth)))))
      es <- escalc("OR", ai = ev[2], n1i = n[2], ci = ev[1], n2i = n[1])
      yi[j] <- es$yi; vi[j] <- es$vi
      rows <- c(rows, sprintf('{"study":"S%d","treatment":"%s","n":%d,"events":%d}', j, c(a1, a2), n, ev))
    } else {
      se <- signif(runif(1, 0.05, 0.5), 6); lhr <- signif(truth + rnorm(1, 0, se), 8); hr <- exp(lhr)
      yi[j] <- log(hr); vi[j] <- se^2
      rows <- c(rows, sprintf('{"study":"S%d","treatment":"%s","n":100,"hr":%s,"seLogHR":%s}', j, c(a1, a2), c("1", num(hr)), c("0", num(se))))
    }
  }
  fit <- tryCatch(rma(yi, vi, mods = D, intercept = FALSE, method = "FE"), error = function(e) NULL)
  if (!is.null(fit)) break                               # metafor refuses a nearly collinear design: draw another network
  }
  bt <- (nt):p
  # Residual Q: the weighted residual sum of squares of this fit, from metafor's own fitted values.
  # (fit$QE is not used: for a model without an intercept metafor computes it from mean-centred
  # outcomes, which is not the residual sum of squares of the fitted model - it can even come out
  # below the minimum the weighted least-squares fit attains.)
  QE <- sum((yi - c(fitted(fit)))^2 / vi); dfE <- fit$k - fit$p
  QEp <- if (dfE > 0) pchisq(QE, dfE, lower.tail = FALSE) else 1
  an <- anova(fit, btt = bt)
  x0 <- signif(off + sc * 4, 6); h <- x0 - centre
  nm <- t(sapply(seq_along(others), function(j) { r <- numeric(p); r[j] <- 1; r[if (inter == "common") nt else nt - 1 + j] <- h; r }))
  pr <- predict(fit, newmods = nm)
  out <- c(out, sprintf('{"id":"M%d","interaction":"%s","type":"%s","reference":"%s","rows":[%s],"x":%s,"centre":%s,"centre_given":%s,"treatments":%s,"d":%s,"d_se":%s,"beta":%s,"beta_se":%s,"vcov":%s,"QE":%s,"df":%d,"QEp":%s,"QM":%s,"QMp":%s,"x0":%s,"at":%s,"at_se":%s,"at_lo":%s,"at_hi":%s,"pval":%s}',
    i, inter, type, ref, paste(rows, collapse = ","), arr(x), num(centre), if (i %% 3 == 0) "true" else "false", sarr(others),
    arr(coef(fit)[1:(nt - 1)]), arr(fit$se[1:(nt - 1)]), arr(coef(fit)[bt]), arr(fit$se[bt]), mat(vcov(fit)),
    num(QE), dfE, num(QEp), num(an$QM), num(an$QMp), num(x0), arr(pr$pred), arr(pr$se), arr(pr$ci.lb), arr(pr$ci.ub), arr(fit$pval)))
}
cat('{"reference":"metafor ', as.character(packageVersion("metafor")), ' rma(method = \\"FE\\") with treatment and interaction moderators","r_version":"', R.version.string, '",\n"cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
