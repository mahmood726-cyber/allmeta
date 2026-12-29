# Independent base-R reference for the simulated arm-level covariate fixture.
# Run from the repository root:
# Rscript hub/shared/tests/unit/fixtures/robma-bench-b-dose-covariate.R
# Redirect stdout to robma-bench-b-dose-covariate.json in this directory to regenerate.
args <- commandArgs(FALSE)
here <- dirname(sub("^--file=", "", args[grepl("^--file=", args)]))
d <- read.csv(file.path(here, "robma-bench-b-dose-covariate.csv"))
fit <- function(d) {
  observed <- !is.na(d$covariate)
  centre <- weighted.mean(d$covariate[observed], 1 / d$se[observed]^2)
  d$covariate[!observed] <- centre
  # Study intercepts plus two drug curves anchored at zero dose. The design
  # deliberately uses the raw covariate: centring must not alter the slopes.
  d$A <- (d$treatment == "DrugA") * log1p(d$dose / 50)
  d$B <- (d$treatment == "DrugB") * log1p(d$dose / 50)
  m <- lm(effect ~ 0 + factor(study) + A + B + covariate, data = d, weights = 1 / se^2)
  c(beta = unname(coef(m)["covariate"]), A = unname(coef(m)["A"]),
    B = unname(coef(m)["B"]), mean = centre)
}
complete <- fit(d)
d$covariate[seq(1, nrow(d), by = 5)] <- NA
missing <- fit(d)
json <- function(x) paste(sprintf('"%s": %.16g', names(x), x), collapse = ", ")
cat(sprintf('{\n  "complete": {%s},\n  "missing": {%s}\n}\n', json(complete), json(missing)))
