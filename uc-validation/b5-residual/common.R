# shared helper: accumulate (part, claim, page value, R value, tolerance) and print a table
.rows <- list()
add_claim <- function(part, claim, page, r, tol = 1e-6, pkg = "", note = "") {
  d <- abs(page - r)
  .rows[[length(.rows) + 1]] <<- data.frame(part = part, claim = claim, R_source = pkg, page = page, R = r, absdiff = d, tol = tol,
                                           agree = !is.na(d) && d <= tol, note = note, stringsAsFactors = FALSE)
}
write_claims <- function(file) {
  d <- do.call(rbind, .rows); write.csv(d, file, row.names = FALSE)
  cat(sprintf("%-14s %-46s %16s %16s %9s %s\n", "part", "claim", "page", "R", "|diff|", "agree"))
  for (i in seq_len(nrow(d))) cat(sprintf("%-14s %-46s %16.10g %16.10g %9.2e %s\n", d$part[i], substr(d$claim[i], 1, 46), d$page[i], d$R[i], d$absdiff[i], if (d$agree[i]) "yes" else "NO"))
  cat(sprintf("\n%d claims, %d agree, %d disagree\n", nrow(d), sum(d$agree), sum(!d$agree)))
  invisible(d)
}
