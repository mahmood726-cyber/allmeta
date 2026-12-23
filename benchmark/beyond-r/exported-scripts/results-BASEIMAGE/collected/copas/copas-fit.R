# Copas selection model: a different reference analysis using the displayed inputs and settings.
# This script runs unmodified metasens::copas(); it does not reproduce the displayed fit.
# Both engines use L-BFGS-B, but the page also uses a second start for the stage-5 residual-bias fit.
# The second start can lower residual-bias p-values and change the selected adjusted estimate or cause it to be withheld.
for (p in c("meta", "metasens"))
  if (!requireNamespace(p, quietly = TRUE)) stop("this script needs the R package ", p)
if (as.character(packageVersion("metasens")) != "1.5.3" || as.character(packageVersion("meta")) != "8.5.0")
  warning("written for meta 8.5.0 and metasens 1.5.3; installed: meta ", packageVersion("meta"),
          ", metasens ", packageVersion("metasens"))
TE <- c(0.25, 0.18, 0.4, 0.3, 0.12, 0.55, 0.22, 0.32, 0.45, 0.28)
seTE <- c(0.08, 0.1, 0.15, 0.09, 0.07, 0.2, 0.08, 0.12, 0.17, 0.1)
studlab <- c("1", "2", "3", "4", "5", "6", "7", "8", "9", "10")
m <- meta::metagen(TE, seTE, studlab = studlab, method.tau = "REML", level.ma = 0.95)
fit <- metasens::copas(m, ngrid = 20, level.ma = 0.95, sign.rsb = 0.1)
print(fit)
print(summary(fit))
if (interactive()) plot(fit)
sessionInfo()
