## [B6] R's reading of the data-table cells used in strict_cells.test.js: a cell is a number only if the WHOLE cell
## parses (as.numeric), and a count (events, n) only if that number is whole. The page must make the same decisions.
## Usage: Rscript mapriors/tests/strict_cells.R   (exits non-zero if R's decisions differ from the test's expectations)
cells <- list(
  list(field = "events", raw = "23.7", count = TRUE,  page_uses = FALSE),   # main read 23
  list(field = "events", raw = "12",   count = TRUE,  page_uses = TRUE),
  list(field = "n",      raw = "1e2",  count = TRUE,  page_uses = TRUE),    # main read 1; R and the fix read 100
  list(field = "events", raw = "5abc", count = TRUE,  page_uses = FALSE),   # main read 5
  list(field = "mean",   raw = "-1.25",count = FALSE, page_uses = TRUE),
  list(field = "sd",     raw = ".5",   count = FALSE, page_uses = TRUE),
  list(field = "mean",   raw = "0.5x", count = FALSE, page_uses = FALSE),   # main read 0.5
  list(field = "n",      raw = "50.5", count = TRUE,  page_uses = FALSE),   # main read 50
  list(field = "n",      raw = "2,5",  count = TRUE,  page_uses = FALSE))   # main read 2 (semicolon file)
ok <- TRUE
for (c in cells) {
  v <- suppressWarnings(as.numeric(c$raw))
  r_uses <- !is.na(v) && is.finite(v) && (!c$count || v == round(v))
  cat(sprintf("%-6s %-6s R value %-6s R uses: %-5s test expects: %-5s %s\n", c$field, dQuote(c$raw, FALSE),
              format(v), r_uses, c$page_uses, if (r_uses == c$page_uses) "agree" else "DISAGREE"))
  ok <- ok && r_uses == c$page_uses
}
## The consequence for the analysis: the rate of a trial with 23.7 events out of 100 entered as 23 (main) vs refused.
cat(sprintf("logit rate 23/100 = %.6f vs 23.7/100 = %.6f (main used the first without a word)\n", qlogis(23/100), qlogis(23.7/100)))
if (!ok) quit(status = 1)
cat("R and the page agree on every cell\n")
