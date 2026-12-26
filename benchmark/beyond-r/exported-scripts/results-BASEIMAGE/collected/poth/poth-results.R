# POTH package replay; no installation or network calls.
# App version: p23-transfer-1
# Export SHA-256: e12708ae073c896e73d7ec34faff1af584f1a384535801873cf11e89ac23e67a
# R uses the uncentred formula: off-centre scores can differ from the page.
if (!requireNamespace("poth", quietly = TRUE)) stop("Install poth 0.3-0 separately before running this script.")
if (as.character(packageVersion("poth")) != "0.3.0") stop("This replay targets poth 0.3-0 (R version string 0.3.0).")
scores <- c(0.92, 0.74, 0.55, 0.41, 0.23, 0.15)
names(scores) <- c("Drug A", "Drug B", "Drug C", "Drug D", "Drug E", "Drug F")
result <- poth::poth(x = scores)
print(result)
# Stored page result (reference, not a package parity assertion):
page_result <- c(poth = 0.6285714285714287, n = 6, s2 = 0.07333333333333335, s2max = 0.11666666666666667, meanSucra = 0.5)
print(page_result)
sessionInfo()
