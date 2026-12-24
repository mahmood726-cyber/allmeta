# HTA Mathur-VanderWeele panel, robust model with the small-sample correction: Satterthwaite degrees of freedom.
# robumeta 2.1 (register row 2, robu.R 529-536): with userweights and small = TRUE the working variances are
# left out of the Satterthwaite df (the line that used them is commented out). PublicationBias::pubbias_meta
# calls robu() that way, so its df, interval and p inherit the fault.
# Reference here, per data set and selection ratio:
#   robumeta   = robu(y ~ 1, userweights = w, small = TRUE) as shipped (what pubbias_meta reports)
#   working    = the same function with the working variances restored in the df
#                (B_matrix_half <- sqrt(V.big) %*% gi_mat); estimate and SE are identical
#   club       = clubSandwich::coef_test(robu fit, vcov = "CR2") Satterthwaite df, when clubSandwich is installed
# Input: rbug-robu-hta-userweights-df-input.csv (the 15 data sets of hta-mathur-vanderweele-r.json, with metafor's tau2).
# Run from this folder: Rscript rbug-robu-hta-userweights-df.R > rbug-robu-hta-userweights-df.json
# Without robumeta installed, set ROBU_SRC to a folder holding robumeta's R/robu.R.
if (requireNamespace("robumeta", quietly = TRUE)) { robu <- robumeta::robu; ver <- as.character(packageVersion("robumeta"))
} else { source(file.path(Sys.getenv("ROBU_SRC"), "robu.R")); ver <- "2.1 (robu.R sourced)" }
club <- if (exists("coef_test")) coef_test else if (requireNamespace("clubSandwich", quietly = TRUE)) clubSandwich::coef_test else NULL
tx <- deparse(robu, width.cutoff = 500L)
stopifnot(sum(grepl("B_matrix_half <- gi_matrix", tx, fixed = TRUE)) == 1)
robu_w <- eval(parse(text = sub("B_matrix_half <- gi_matrix", "B_matrix_half <- lapply(X = gi_matrix, FUN = function(gi_mat) sqrt(V.big) %*% gi_mat)", tx, fixed = TRUE)))
environment(robu_w) <- environment(robu)
IN <- read.csv(Sys.getenv("MV_DF_INPUT", "rbug-robu-hta-userweights-df-input.csv"))
num <- function(x) if (length(x) == 1 && is.finite(x)) sprintf("%.17g", x) else "null"
out <- character()
for (k in unique(IN$set)) {
  d <- IN[IN$set == k, ]; t2 <- d$tau2[1]
  if (min(d$vi) < 1e-9) next    # "small-units" set: robumeta's absolute eigenvalue cut-off bites there (separate fault)
  affirm <- { z <- d$yi / sqrt(d$vi); fav <- sum(d$yi / d$vi) > 0; if (!fav) z <- -z; 2 * pnorm(-abs(z)) < 0.05 & z > 0 }
  if (!any(affirm) || all(affirm)) next
  for (eta in c(1, 2, 5, 20, 200)) {
    d$w <- ifelse(affirm, 1, eta) / (d$vi + t2)
    a <- suppressWarnings(robu(yi ~ 1, data = d, studynum = cluster, var.eff.size = vi, userweights = w, small = TRUE))
    b <- suppressWarnings(robu_w(yi ~ 1, data = d, studynum = cluster, var.eff.size = vi, userweights = w, small = TRUE))
    stopifnot(identical(a$reg_table$b.r, b$reg_table$b.r), identical(a$reg_table$SE, b$reg_table$SE))
    cs <- if (is.null(club)) NA else tryCatch(club(a, vcov = "CR2")$df_Satt, error = function(e) NA)
    out <- c(out, sprintf('{"set":%d,"name":"%s","eta":%s,"estimate":%s,"se":%s,"df_robumeta":%s,"df_working":%s,"df_clubSandwich":%s,"ci_working":[%s,%s],"p_working":%s}',
      k, d$name[1], num(eta), num(b$reg_table$b.r), num(b$reg_table$SE), num(a$reg_table$dfs), num(b$reg_table$dfs), num(cs),
      num(b$reg_table$CI.L), num(b$reg_table$CI.U), num(b$reg_table$prob)))
  }
}
cat('{"source":"robumeta::robu(userweights, small = TRUE): as shipped, and with the working variances restored in the Satterthwaite df; clubSandwich::coef_test(CR2)","robumeta_version":"', ver,
    '","R_version":"', R.version.string, '","cases":[', paste(out, collapse = ","), ']}\n', sep = "")
