# POTH package replay; no installation or network calls.
# App version: p23-transfer-1
# Export SHA-256: a2a1e6ccd9552ae521cfab64ab16bbf395f093ed600b963daa204dc39e7275ed
# R uses the uncentred formula: off-centre scores can differ from the page.
if (!requireNamespace("poth", quietly = TRUE)) stop("Install poth 0.3-0 separately before running this script.")
if (as.character(packageVersion("poth")) != "0.3.0") stop("This replay targets poth 0.3-0 (R version string 0.3.0).")
scores <- c(0.838, 0.71, 0.40399999999999997, 0.048)
names(scores) <- c("D", "C", "B", "A")
result <- poth::poth(x = scores)
print(result)
# Stored page result (reference, not a package parity assertion):
page_result <- c(poth = 0.6693551999999999, n = 4, s2 = 0.092966, s2max = 0.1388888888888889, meanSucra = 0.5)
print(page_result)
sessionInfo()
