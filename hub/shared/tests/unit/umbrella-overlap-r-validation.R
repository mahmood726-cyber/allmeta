# umbrella-overlap: Corrected Covered Area and the citation matrix against ccaR (Bougioukas et al.,
# https://github.com/thdiakon/ccaR, version 0.1.0; not on CRAN) and base R.
# ccaR::cca(cm) gives N (citations), r (unique primary studies), c (reviews) and the overall CCA
# (N - r) / (r c - r), Pieper et al. J Clin Epidemiol 2014. The pairwise shared-study counts are
# crossprod(cm), the per-study citation counts rowSums(cm), the number of multiply-cited studies
# sum(rowSums(cm) > 1). 50 random citation matrices: 2 to 12 reviews, 3 to 80 primary studies, from no
# overlap to complete overlap; plus fixed cases at the 5%, 10% and 15% band cut-offs.
# ccaR is not in the bundled webR library: cca.R is sourced from the GitHub source tree
# (CCAR_SRC, default /host/cran/ccaR).
# Run: Rscript umbrella-overlap-r-validation.R > umbrella-overlap-r-validation.json
if (!requireNamespace("ccaR", quietly = TRUE)) { source(file.path(Sys.getenv("CCAR_SRC", "/host/cran/ccaR"), "R", "cca.R")); ver <- "0.1.0 (GitHub source)" } else { cca <- ccaR::cca; ver <- as.character(packageVersion("ccaR")) }
num <- function(x) sprintf("%.17g", x)
band <- function(p) if (p < 0.05) "Slight" else if (p < 0.10) "Moderate" else if (p < 0.15) "High" else "Very High"
case <- function(name, m) {
  r <- nrow(m); c <- ncol(m); ids <- sprintf("S%03d", seq_len(r))
  cm <- data.frame(studies = ids, m, check.names = FALSE); colnames(cm)[-1] <- sprintf("R%02d", seq_len(c))
  res <- cca(cm); sh <- crossprod(m); fr <- rowSums(m)
  revs <- vapply(seq_len(c), function(j) sprintf('{"label":"R%02d","study_ids":[%s]}', j, paste0('"', ids[m[, j] == 1], '"', collapse = ",")), "")
  sprintf('{"name":"%s","reviews":[%s],"N":%d,"r":%d,"c":%d,"cca":%s,"band":"%s","shared":%d,"matrix":[%s],"freq":[%s]}', name, paste(revs, collapse = ","),
    as.integer(res$N), as.integer(res$r), as.integer(res$c), num(res$CCA_Proportion), band(res$CCA_Proportion), as.integer(sum(fr > 1)),
    paste(apply(sh, 1, function(z) paste0("[", paste(z, collapse = ","), "]")), collapse = ","), paste(fr, collapse = ","))
}
set.seed(34)
out <- character(0)
for (i in 1:50) {
  c <- sample(2:12, 1); r <- sample(3:80, 1); p <- c(0.02, 0.1, 0.3, 0.6, 0.95)[(i %% 5) + 1]
  m <- matrix(rbinom(r * c, 1, p), r, c)
  for (s in which(rowSums(m) == 0)) m[s, sample(c, 1)] <- 1     # every study is cited at least once
  for (j in which(colSums(m) == 0)) m[sample(r, 1), j] <- 1     # every review cites at least one study
  out <- c(out, case(paste0("rand", i), m))
}
out <- c(out, case("no-overlap", diag(6)[c(1:6, 1:6, 1:6), ][1:6, ]))
out <- c(out, case("complete-overlap", matrix(1, 9, 4)))
# CCA exactly 5%, 10%, 15% (N - r = 1, 2, 3 with r(c - 1) = 20)
for (z in 1:3) { m <- cbind(rep(1, 20), 0); m[seq_len(z), 2] <- 1; out <- c(out, case(sprintf("cutoff-%d%%", 5 * z), m)) }
cat(sprintf('{"R":"%s","ccaR":"%s","cases":[\n%s\n]}\n', R.version.string, ver, paste(out, collapse = ",\n")))
