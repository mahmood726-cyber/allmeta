# robu_fix: robumeta::robu with (a) eigenvalue cut-off relative to the largest eigenvalue of each block
# and (b) the working variances restored in the userweights Satterthwaite df. Built from the installed function.
mk_fix <- function(cut = TRUE, dfw = TRUE) {
  f <- if (exists("robu", envir = globalenv(), inherits = FALSE)) get("robu", globalenv()) else robumeta::robu
  tx <- deparse(f, width.cutoff = 500L)
  n1 <- sum(grepl("eigenval < 10^-10", tx, fixed = TRUE))
  if (cut) tx <- gsub("eigenval < 10^-10", "eigenval < 1e-12 * max(abs(eigenval))", tx, fixed = TRUE)
  n2 <- sum(grepl("B_matrix_half <- gi_matrix", tx, fixed = TRUE))
  if (dfw) tx <- sub("B_matrix_half <- gi_matrix", "B_matrix_half <- lapply(X = gi_matrix, FUN = function(gi_mat) sqrt(V.big) %*% gi_mat)", tx, fixed = TRUE)
  stopifnot(n1 == 3, n2 == 1)
  g <- eval(parse(text = tx)); environment(g) <- environment(f); g
}
robu_fix <- mk_fix(); robu_cut <- mk_fix(TRUE, FALSE)
