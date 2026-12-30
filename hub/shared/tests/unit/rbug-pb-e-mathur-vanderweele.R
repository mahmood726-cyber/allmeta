# Reference for hub/shared/tests/unit/rbug-pb-e-mathur-vanderweele.test.mjs
# PublicationBias 2.4.0, metabias 0.1.1, robumeta 2.1 sources (CRAN) sourced into webR (R 4.5.1), metafor 4.8-0.
#   cd /home/user/rh && NODE_PATH=/home/user/rh/stub node runfile.js <this file>
src <- "/host/cran"
suppressMessages({ library(metafor); library(dplyr); library(glue); library(tibble) })
.data <- rlang::.data
for (f in c("metabias/R/metabias-class.R", "metabias/R/utils.R", "robumeta/R/robu.R", "PublicationBias/R/worst.R", "PublicationBias/R/meta.R", "PublicationBias/R/svalue.R")) {
  e <- parse(file.path(src, f)); for (x in e) eval(x, globalenv()) }
metabias <- list2env(list(metabias = metabias, robu_ci = robu_ci)); robumeta <- list2env(list(robu = robu))
`::` <- function(pkg, name) { p <- as.character(substitute(pkg)); n <- as.character(substitute(name))
  if (p %in% c("metabias", "robumeta")) get(n, envir = get(p, envir = globalenv())) else getExportedValue(p, n) }
q <- function(e) suppressMessages(suppressWarnings(e))
show <- function(tag, expr) { r <- try(q(expr), silent = TRUE)
  if (inherits(r, "try-error")) { cat(tag, "ERROR", conditionMessage(attr(r, "condition")), "\n"); return(invisible()) }
  s <- r$stats; cat(tag, paste(names(s), vapply(s, function(x) paste(if (is.numeric(x)) sprintf("%.15g", x) else as.character(x), collapse = ";"), ""), sep = "=", collapse = " "),
    "| q", sprintf("%.15g", if (is.null(r$values$q)) NA else r$values$q), "k", sprintf("%.15g", r$values$k), "kA", r$values$k_affirmative, "\n") }
y <- c(0.4901,0.4422,0.326,0.6992,0.2398,0.909,0.5307,-0.1723,0.397); v <- c(0.03515,0.073059,0.009921,0.011075,0.006636,0.026769,0.090368,0.149239,0.104705)
show("A1 fixed q0.1 fav+", pubbias_svalue(yi=y, vi=v, q=0.1, model_type="fixed", favor_positive=TRUE))
show("A2 mirrored fixed q-0.1 fav-", pubbias_svalue(yi=-y, vi=v, q=-0.1, model_type="fixed", favor_positive=FALSE))
show("A3 robust q0.1 fav+", pubbias_svalue(yi=y, vi=v, q=0.1, model_type="robust", favor_positive=TRUE))
show("A4 mirrored robust q-0.1 fav-", pubbias_svalue(yi=-y, vi=v, q=-0.1, model_type="robust", favor_positive=FALSE))
show("A5 meta fixed eta4 worst", pubbias_meta(yi=y, vi=v, selection_ratio=4, model_type="fixed", favor_positive=TRUE, return_worst_meta=TRUE))
show("A6 meta fixed eta4 worst alpha.10 level.90", pubbias_meta(yi=y, vi=v, selection_ratio=4, model_type="fixed", favor_positive=TRUE, alpha_select=0.10, ci_level=0.90, return_worst_meta=TRUE))
show("A7 meta robust eta4 worst alpha.10 level.90", pubbias_meta(yi=y, vi=v, selection_ratio=4, model_type="robust", favor_positive=TRUE, alpha_select=0.10, ci_level=0.90, return_worst_meta=TRUE))
show("A8 meta robust eta4 worst alpha.10 level.95", pubbias_meta(yi=y, vi=v, selection_ratio=4, model_type="robust", favor_positive=TRUE, alpha_select=0.10, ci_level=0.95, return_worst_meta=TRUE))
show("A9 sval robust q0.1 alpha.10", pubbias_svalue(yi=y, vi=v, q=0.1, model_type="robust", favor_positive=TRUE, alpha_select=0.10))
# favoured direction opposite to the pooled estimate, q not 0 (register row 4)
y2 <- c(y, -0.6); v2 <- c(v, 0.04)
show("B0 meta fixed eta1 fav-", pubbias_meta(yi=y2, vi=v2, selection_ratio=1, model_type="fixed", favor_positive=FALSE))
for (qq in c(0, 0.1, 0.3, 0.5)) { show(paste("B fixed fav- q", qq), pubbias_svalue(yi=y2, vi=v2, q=qq, model_type="fixed", favor_positive=FALSE)); show(paste("B robust fav- q", qq), pubbias_svalue(yi=y2, vi=v2, q=qq, model_type="robust", favor_positive=FALSE)) }
show("B meta fixed eta 10 fav-", pubbias_meta(yi=y2, vi=v2, selection_ratio=10, model_type="fixed", favor_positive=FALSE))
# single nonaffirmative study, small = TRUE
y3 <- c(0.5,0.6,0.7,0.02); v3 <- c(0.01,0.01,0.01,0.04)
show("C fixed worst", pubbias_meta(yi=y3, vi=v3, selection_ratio=4, model_type="fixed", favor_positive=TRUE, small=TRUE, return_worst_meta=TRUE))
show("C robust worst", pubbias_meta(yi=y3, vi=v3, selection_ratio=4, model_type="robust", favor_positive=TRUE, small=TRUE, return_worst_meta=TRUE))
