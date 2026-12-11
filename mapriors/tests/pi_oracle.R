# Oracle for the MAPriors R-check panel prediction interval (see mapriors/PI_FIX_PROTOCOL.md).
# Usage: Rscript --vanilla mapriors/tests/pi_oracle.R mapriors/tests/fixtures/pi_oracle.json
# Reference: metafor predict(rma(yi, vi, method = "REML", test = "t")) pi.lb / pi.ub.
# Writes nothing unless predict() agrees with b +/- qt(1 - (1 - L)/2, k - 1) * sqrt(tau2 + se^2) to 1e-12.
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
out <- commandArgs(trailingOnly = TRUE)[1]
if (is.na(out)) stop("usage: pi_oracle.R <out.json>")
ctl <- list(threshold = 1e-10, maxiter = 1000)

# The page's binary transform (deriveMAPBinary): 0.5 on a study with 0 or all events; logit rate, vi = 1/(n p (1-p)).
bin <- function(events, n) { e <- ifelse(events == 0, 0.5, ifelse(events == n, n - 0.5, events)); p <- e / n
  list(yi = log(p / (1 - p)), vi = 1 / (n * p * (1 - p)), studies = data.frame(trial = paste0("S", seq_along(n)), events = events, n = n)) }
cont <- function(m, sd, n) list(yi = m, vi = sd^2 / n, studies = data.frame(trial = paste0("S", seq_along(n)), mean = m, sd = sd, n = n))

bcg <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
cr_e <- c(15, 22, 18, 25, 12, 30, 20, 28); cr_n <- c(80, 120, 95, 150, 70, 175, 110, 160)
cases <- list(
  bcg_logrr   = list(d = list(yi = as.numeric(bcg$yi), vi = as.numeric(bcg$vi), studies = NULL), type = NA, level = 0.95),
  bcg_ctrl    = list(d = bin(dat.bcg$cpos, dat.bcg$cpos + dat.bcg$cneg), type = "binary", level = 0.95),
  crohns_demo = list(d = bin(cr_e, cr_n), type = "binary", level = 0.95),
  crohns_k2   = list(d = bin(cr_e[1:2], cr_n[1:2]), type = "binary", level = 0.95),
  tau0        = list(d = cont(c(1.00, 1.10, 0.90, 1.05), rep(2, 4), rep(50, 4)), type = "continuous", level = 0.95),
  hetero90    = list(d = cont(c(1, 3, 0, 4, 2), rep(2, 5), rep(50, 5)), type = "continuous", level = 0.90)
)
res <- list()
for (id in names(cases)) {
  cs <- cases[[id]]; yi <- cs$d$yi; vi <- cs$d$vi; k <- length(yi); L <- cs$level
  ft <- rma(yi, vi, method = "REML", test = "t", control = ctl)
  fz <- rma(yi, vi, method = "REML", control = ctl)                 # default test = "z" (the old panel's reference)
  fd <- rma(yi, vi, method = "DL")
  pt <- predict(ft, level = 100 * L); pz <- predict(fz, level = 100 * L)
  b <- as.numeric(ft$b); crit <- qt(1 - (1 - L) / 2, k - 1); h <- crit * sqrt(ft$tau2 + ft$se^2)
  if (abs(pt$pi.lb - (b - h)) > 1e-12 || abs(pt$pi.ub - (b + h)) > 1e-12) stop("predict() is not b +/- qt(k-1)*sqrt(tau2+se^2) for ", id)
  if (abs(ft$se - fz$se) > 1e-14 || abs(ft$tau2 - fz$tau2) > 1e-14) stop("test='t' changed se or tau2 for ", id)
  # The exact line the fixed panel's R code prints (same order as runWebRValidation parses).
  panel <- paste(ft$beta[1], ft$tau2, ft$se, ft$I2, fd$beta[1], fd$tau2, fd$se, fd$I2, pt$pi.lb, pt$pi.ub, sep = "|")
  res[[id]] <- list(k = k, level = L, type = cs$type, yi = yi, vi = vi, studies = cs$d$studies,
    mu = b, se = ft$se, tau2 = ft$tau2, df = k - 1, qt = crit, qz = qnorm(1 - (1 - L) / 2),
    pi_lb = pt$pi.lb, pi_ub = pt$pi.ub, pi_lb_z = pz$pi.lb, pi_ub_z = pz$pi.ub, ci_lb = pz$ci.lb, ci_ub = pz$ci.ub,
    panel_output = panel)
}
meta <- list(generated = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"), R = R.version.string,
  metafor = as.character(packageVersion("metafor")), metadat = as.character(packageVersion("metadat")),
  jsonlite = as.character(packageVersion("jsonlite")),
  reference = 'predict(rma(yi, vi, method="REML", test="t", control=list(threshold=1e-10, maxiter=1000)), level=100*L)')
writeLines(toJSON(list(meta = meta, cases = res), auto_unbox = TRUE, digits = NA, pretty = TRUE, null = "null", dataframe = "rows"), out)
cat("wrote", out, "\n")
