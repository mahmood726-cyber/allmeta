# rve-meta cluster labels that differ only by surrounding whitespace or case.
# Run from the repo root:  Rscript hub/shared/tests/r/b2-rve-meta-cluster-labels.R
# Writes hub/shared/tests/fixtures/b2-rve-meta-cluster-labels-reference.json.
#
# Owner decision: the page reads cluster labels as read.csv reads them.
# read.csv (strip.white = FALSE, its default) keeps whitespace around a label,
# also whitespace outside the quotes of a quoted label, so "A " and "A" are two
# clusters, as are "B" and "b". The reference is what an R user fits from the
# same text: read.csv, then robumeta::robu(modelweights = "CORR", small = TRUE)
# with studynum = study, and clubSandwich::coef_test(vcov = "CR2",
# test = "Satterthwaite"). The data are deliberately artificial.
suppressPackageStartupMessages({ library(jsonlite); library(robumeta); library(clubSandwich) })
invisible(Sys.setlocale("LC_COLLATE", "C"))

text <- paste(c(
  "study,yi,vi,dose",
  "A,0.12,0.010,1",
  "A,0.30,0.020,2",
  "A ,0.25,0.015,1",
  "A ,0.41,0.030,3",
  "B,0.05,0.012,2",
  "b,0.22,0.018,1",
  "C,0.60,0.025,3",
  "C,0.48,0.020,2",
  "D,0.10,0.010,1",
  "\"A\" ,0.33,0.022,2",
  "E,0.35,0.016,2",
  "E,0.28,0.014,3"), collapse = "\n")

fit_case <- function(id, formula, rho, note) {
  d <- read.csv(text = text, stringsAsFactors = FALSE)
  fit <- robu(formula, data = d, studynum = study, var.eff.size = vi,
              modelweights = "CORR", rho = rho, small = TRUE)
  ct <- coef_test(fit, vcov = "CR2", test = "Satterthwaite")
  list(id = id, note = note, text = text, rho = rho, formula = deparse(formula),
       k = nrow(d), m = length(unique(d$study)),
       clusters = I(d$study), levels = I(sort(unique(d$study))),
       terms = I(as.character(fit$reg_table$labels)),
       beta = I(unname(as.numeric(fit$b.r))), se = I(unname(ct$SE)), df = I(unname(ct$df_Satt)),
       tau2 = unname(fit$mod_info$tau.sq[1]))
}

cases <- list(
  fit_case("intercept", yi ~ 1, 0.8, "'A ' (unquoted and quoted with a space after the quote), 'A', 'B' and 'b' are separate clusters"),
  fit_case("dose", yi ~ dose, 0.5, "same text with the dose moderator"))

res <- list(generated_by = "hub/shared/tests/r/b2-rve-meta-cluster-labels.R",
  R = R.version.string, platform = R.version$platform,
  robumeta = as.character(packageVersion("robumeta")),
  clubSandwich = as.character(packageVersion("clubSandwich")),
  cases = cases)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE),
           "hub/shared/tests/fixtures/b2-rve-meta-cluster-labels-reference.json", useBytes = TRUE)
for (cs in cases) cat(cs$id, "k", cs$k, "m", cs$m, "beta", cs$beta, "se", cs$se, "df", cs$df, "tau2", cs$tau2, "\n")
