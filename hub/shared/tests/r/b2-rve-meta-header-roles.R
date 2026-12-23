# rve-meta header roles: which header column is the cluster and which is yi.
# Run from the repo root:  Rscript hub/shared/tests/r/b2-rve-meta-header-roles.R
# Writes hub/shared/tests/fixtures/b2-rve-meta-header-roles-reference.json.
#
# Each case is a CSV text built from a robumeta example data set with a header
# that names the cluster or effect-size column twice over (an "id" column before
# "study"; a "g" column before "yi"). The reference is what an R user fits from
# the same text: read.csv, then robumeta::robu(modelweights = "CORR",
# small = TRUE) with studynum = the study column, yi = the yi column, and
# clubSandwich::coef_test(vcov = "CR2", test = "Satterthwaite"). The page fits
# every header column without a role as a predictor, so the formula names them.
suppressPackageStartupMessages({ library(jsonlite); library(robumeta); library(clubSandwich) })
data(hierdat); data(corrdat)
num <- function(x) formatC(x, digits = 17, format = "g")

csv_text <- function(df) paste(c(paste(names(df), collapse = ","),
  do.call(paste, c(lapply(df, as.character), sep = ","))), collapse = "\n")

fit_case <- function(id, text, formula, rho, note) {
  d <- read.csv(text = text, stringsAsFactors = FALSE)
  fit <- robu(formula, data = d, studynum = study, var.eff.size = vi,
              modelweights = "CORR", rho = rho, small = TRUE)
  ct <- coef_test(fit, vcov = "CR2", test = "Satterthwaite")
  list(id = id, note = note, text = text, rho = rho, formula = deparse(formula),
       k = nrow(d), m = length(unique(d$study)),
       terms = I(as.character(fit$reg_table$labels)),
       beta = I(unname(as.numeric(fit$b.r))), se = I(unname(ct$SE)), df = I(unname(ct$df_Satt)),
       tau2 = unname(fit$mod_info$tau.sq[1]))
}

h <- data.frame(id = seq_len(nrow(hierdat)), study = hierdat$studyid,
                yi = num(hierdat$effectsize), vi = num(hierdat$var))
c2 <- data.frame(study = corrdat$studyid, g = corrdat$binge,
                 yi = num(corrdat$effectsize), vi = num(corrdat$var))
cases <- list(
  fit_case("id_before_study", csv_text(h), yi ~ id, 0.5,
           "hierdat: an effect-size 'id' column precedes 'study'; the clusters are the 15 studies (id is a predictor: the page fits every other column as one)"),
  fit_case("g_before_yi", csv_text(c2), yi ~ g, 0.8,
           "corrdat: a 0/1 moderator named 'g' precedes 'yi'; the effect size is 'yi', g is a predictor"))

res <- list(generated_by = "hub/shared/tests/r/b2-rve-meta-header-roles.R",
  R = R.version.string, platform = R.version$platform,
  robumeta = as.character(packageVersion("robumeta")),
  clubSandwich = as.character(packageVersion("clubSandwich")),
  cases = cases)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE),
           "hub/shared/tests/fixtures/b2-rve-meta-header-roles-reference.json", useBytes = TRUE)
for (cs in cases) cat(cs$id, "k", cs$k, "m", cs$m, "beta", cs$beta, "se", cs$se, "df", cs$df, "\n")
