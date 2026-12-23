# B7, owed on pc2 (a machine with dampack installed): check the base-R reimplementation in
# b7_frontier.R, and so HTA's frontier, against real dampack::calculate_icers().
# From HTA/:  Rscript --vanilla tests/fixtures/b7_frontier_dampack_pc2.R
# Prints one line per case and MATCH n/n or MISMATCH n/n; exits with status 1 on any mismatch.
stopifnot(requireNamespace("dampack", quietly = TRUE), requireNamespace("jsonlite", quietly = TRUE))
ref <- jsonlite::fromJSON("tests/fixtures/b7_frontier.json", simplifyVector = TRUE)
cat("dampack", as.character(utils::packageVersion("dampack")), "|", R.version.string, "| oracle written by", ref$R, "\n")
same <- function(a, b) all((is.na(a) & is.na(b)) | (!is.na(a) & !is.na(b) & abs(a - b) <= 1e-9 * pmax(1, abs(b))))
ok <- 0
for (n in names(ref$cases)) {
  cs <- ref$cases[[n]]
  got <- as.data.frame(dampack::calculate_icers(cost = cs$input$Cost, effect = cs$input$Effect, strategies = cs$input$Strategy))
  exp <- cs$output
  pass <- nrow(got) == nrow(exp) && identical(as.character(got$Strategy), exp$Strategy) &&
    identical(as.character(got$Status), exp$Status) &&
    all(sapply(c("Cost", "Effect", "Inc_Cost", "Inc_Effect", "ICER"), function(k) same(as.numeric(got[[k]]), as.numeric(exp[[k]]))))
  cat(sprintf("%-15s %s\n", n, if (pass) "MATCH" else "MISMATCH"))
  if (!pass) { cat("dampack:\n"); print(got); cat("oracle:\n"); print(exp) }
  ok <- ok + pass
}
cat(if (ok == length(ref$cases)) "MATCH" else "MISMATCH", sprintf("%d/%d\n", ok, length(ref$cases)))
if (ok != length(ref$cases)) quit(status = 1)
