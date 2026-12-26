# R reference for meta-bench-C-pubbias-generic.test.mjs (register of faults in R package meta, rows 41, 74, 109, 122).
# Run: RH_OUT=../fixtures/meta-bench-C-pubbias-generic.json Rscript meta-bench-C-pubbias-generic.R
# Made in webR (R 4.5.1, meta 8.3-0, metafor 4.8-0). No jsonlite needed.
suppressMessages({library(meta); library(metafor)})
options(warn = -1)
js <- function(x) {
  if (is.null(x)) return('null')
  if (is.list(x)) { v <- vapply(x, js, ''); if (!is.null(names(x))) return(paste0('{', paste(paste0('"', names(x), '":', v), collapse = ','), '}')); return(paste0('[', paste(v, collapse = ','), ']')) }
  if (length(x) != 1) return(paste0('[', paste(vapply(as.list(x), js, ''), collapse = ','), ']'))
  if (is.na(x)) return('null')
  if (is.character(x)) return(paste0('"', gsub('"', "'", x), '"'))
  if (is.logical(x)) return(if (x) 'true' else 'false')
  if (!is.finite(x)) return('null')
  sprintf('%.17g', x)
}
tr <- function(expr) tryCatch(expr, error = function(e) list(error = conditionMessage(e)))
out <- list(provenance = list(R = R.version.string, meta = as.character(packageVersion("meta")), metafor = as.character(packageVersion("metafor"))))

# ---- the register's effect / SE data ----
y <- c(.3, -.2, .5, .1, .45, -.4, .8, .22, .05); se <- c(.2, .3, .15, .25, .1, .35, .28, .2, .18)
out$generic <- list(y = y, se = se)
# Row 109: meta::trimfill() on an analysis with tau.preset re-estimates tau and reports the re-estimate.
out$row109 <- list(meta_tau_after_preset_0.9 = trimfill(metagen(y, se, tau.preset = .9))$tau, meta_tau_no_preset = trimfill(metagen(y, se))$tau)
# Trim and fill for every tau^2 estimator and side: metafor (model's own method throughout) and meta.
tf <- list()
for (m in c("REML", "DL", "PM", "ML", "HE", "SJ", "EB", "HS", "FE")) for (side in c("auto", "left", "right")) {
  a <- tr({ x <- rma(y, sei = se, method = m, control = list(threshold = 1e-12, maxiter = 10000)); t <- if (side == "auto") trimfill(x) else trimfill(x, side = side)
    list(k0 = t$k0, side = t$side, est = unname(t$beta[1]), se = t$se, tau2 = t$tau2) })
  b <- if (m == "FE") NULL else tr({ x <- metagen(y, se, method.tau = m, control = list(threshold = 1e-12, maxiter = 10000)); t <- if (side == "auto") trimfill(x) else trimfill(x, left = side == "left")
    list(k0 = t$k0, est = t$TE.random, se = t$seTE.random, tau2 = t$tau2) })
  tf[[length(tf) + 1]] <- list(method = m, side = side, metafor = a, meta = b)
}
out$trimfill <- tf
# Row 74: every SE equal.
eq <- list()
for (s in c(.2, .118, .07)) {
  e <- rep(s, 9)
  eq[[length(eq) + 1]] <- list(se = s,
    meta_auto = tr(list(k0 = trimfill(metagen(y, e))$k0)),
    meta_left = tr({ t <- trimfill(metagen(y, e), left = TRUE); list(k0 = t$k0, est = t$TE.random) }),
    meta_right = tr({ t <- trimfill(metagen(y, e), left = FALSE); list(k0 = t$k0, est = t$TE.random) }),
    metafor_auto = tr(list(k0 = trimfill(rma(y, sei = e))$k0)),
    metafor_left = tr({ t <- trimfill(rma(y, sei = e), side = "left"); list(k0 = t$k0, est = unname(t$beta[1])) }),
    metafor_right = tr({ t <- trimfill(rma(y, sei = e), side = "right"); list(k0 = t$k0, est = unname(t$beta[1])) }),
    egger = tr(list(statistic = unname(metabias(metagen(y, e), "Egger", k.min = 3)$statistic))))
}
out$equal_se <- eq

# ---- Peters' test from counts, odds ratio and risk ratio (limit-ma, Truthcert1): by hand ----
set.seed(41)
k <- 14; n2 <- sample(40:600, k); n1 <- round(n2 * runif(k, .5, 3)); e2 <- pmax(2, rbinom(k, n2, .25)); e1 <- pmin(n1 - 2, pmax(2, rbinom(k, n1, .18)))
N <- n1 + n2; w <- 1 / (1 / (e1 + e2) + 1 / (N - e1 - e2))
lor <- log(e1 * (n2 - e2) / ((n1 - e1) * e2)); selor <- sqrt(1 / e1 + 1 / (n1 - e1) + 1 / e2 + 1 / (n2 - e2))
lrr <- log((e1 / n1) / (e2 / n2)); selrr <- sqrt(1 / e1 - 1 / n1 + 1 / e2 - 1 / n2)
pet <- function(te) { s <- summary(lm(te ~ I(1 / N), weights = w))$coef; list(statistic = unname(s[2, 3]), p = unname(s[2, 4]), slope = unname(s[2, 1]), se = unname(s[2, 2]), df = k - 2) }
out$peters <- list(rows = lapply(1:k, function(i) c(e1[i], n1[i], e2[i], n2[i])), OR = list(te = lor, se = selor, ref = pet(lor),
    meta = unname(metabias(metabin(e1, n1, e2, n2, sm = "OR", method = "Inverse"), "Peters")$statistic)),
  RR = list(te = lrr, se = selrr, ref = pet(lrr), meta = unname(metabias(metabin(e1, n1, e2, n2, sm = "RR", method = "Inverse"), "Peters")$statistic)))

# ---- Deeks' test for diagnostic accuracy (dta-sroc): by hand; row 122 is about what the predictor is called ----
set.seed(122)
kd <- 12; nd <- sample(30:300, kd); nn <- sample(40:500, kd); tp <- pmin(nd - 1, pmax(1, rbinom(kd, nd, .8))); fp <- pmin(nn - 1, pmax(1, rbinom(kd, nn, .15)))
fn <- nd - tp; tn <- nn - fp; ldor <- log(tp * tn / (fp * fn)); ess <- 4 * nd * nn / (nd + nn)
s1 <- summary(lm(ldor ~ I(1 / sqrt(ess)), weights = ess))$coef; s2 <- summary(lm(ldor ~ I(1 / ess^2), weights = ess))$coef
mb <- metabias(metabin(tp, nd, fp, nn, sm = "DOR", method = "Inverse"), "Deeks")
out$deeks <- list(rows = lapply(1:kd, function(i) c(tp[i], fp[i], fn[i], tn[i])),
  inv_sqrt_ess = list(slope = unname(s1[2, 1]), statistic = unname(s1[2, 3]), p = unname(s1[2, 4]), intercept = unname(s1[1, 1])),
  inv_squared_ess = list(statistic = unname(s2[2, 3])),
  meta = list(statistic = unname(mb$statistic), printed = paste(grep("predictor", capture.output(print(mb)), value = TRUE), collapse = " ")))
json <- js(out)
if (nzchar(Sys.getenv("RH_OUT"))) writeLines(json, Sys.getenv("RH_OUT")) else cat(json, "\n")
