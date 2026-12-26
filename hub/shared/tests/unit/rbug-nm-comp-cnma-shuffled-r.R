# Fixture source for rbug-nm-comp-cnma-shuffled-r.json: netmeta::discomb, the call the component NMA multi-arm panel
# names (cnma-multiarm.js rCall), on rows in shuffled order with contrasts written in either direction, study labels
# that sort differently by locale ("10", "9", "alpha", "Alpha", "Zed 2001") and one three-arm study. Each
# combination is written one way, because the panel refuses two spellings of one combination.
suppressPackageStartupMessages(library(netmeta))
cat("@@ netmeta", as.character(packageVersion("netmeta")), "\n")
d <- data.frame(
  studlab = c("9", "Zed 2001", "alpha", "10", "Zed 2001", "2", "Alpha", "Zed 2001", "b7", "b8"),
  treat1 = c("drug", "control", "exercise", "drug+exercise", "exercise", "exercise", "drug", "drug", "education+drug", "control"),
  treat2 = c("drug+exercise", "drug", "control", "control", "control", "drug+exercise", "control", "exercise", "control", "education"),
  TE = c(0.12, 0.30, -0.25, -0.45, -0.20, 0.31, 0.15, -0.10, -0.6, 0.15),
  seTE = c(0.13, 0.10, 0.14, 0.12, 0.11, 0.15, 0.1, 0.12, 0.2, 0.18), stringsAsFactors = FALSE)
for (lev in c(0.95, 0.8)) {
  dc <- discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = "control", level.ma = lev)
  f <- function(x) paste(formatC(x, digits = 15, format = "g"), collapse = " ")
  cat("@@", lev, "comps", paste(dc$comps, collapse = "|"), "\n")
  for (k in c("Comp.common", "seComp.common", "lower.Comp.common", "upper.Comp.common", "Comp.random", "seComp.random", "lower.Comp.random", "upper.Comp.random"))
    cat("@@", lev, k, f(dc[[k]]), "\n")
  cat("@@", lev, "stats", f(c(dc$Q.additive, dc$df.Q.additive, dc$tau^2, dc$Q.standard, dc$df.Q.standard, dc$Q.diff, dc$df.Q.diff)), "\n")
}
