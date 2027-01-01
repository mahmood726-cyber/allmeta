suppressPackageStartupMessages({library(RoBMA)})
for (f in c("brma", "bselmodel", "bPET", "bPEESE", "add_marglik.brma", "logml.brma", "bridge_sampler.brma")) { cat("\n---", f, "\n"); print(args(getFromNamespace(f, "RoBMA"))) }
yi <- c(0.41, 0.12, 0.55, 0.30, -0.05, 0.62, 0.22, 0.48); sei <- c(0.20, 0.15, 0.25, 0.18, 0.12, 0.30, 0.14, 0.22)
try({ f <- brma(yi = yi, sei = sei, measure = "GEN", prior_effect = prior("normal", list(0, 1)), prior_heterogeneity = prior("invgamma", list(1, 0.15)),
  prior_unit_information_sd = 1, chains = 2, sample = 1000, burnin = 500, adapt = 200, seed = 1)
  f <- add_marglik(f); print(class(f)); print(logml(f)); print(summary(f)) })
try({ f <- brma(yi = yi, sei = sei, measure = "GEN", prior_effect = prior("spike", list(0)), prior_heterogeneity = prior("spike", list(0)),
  prior_unit_information_sd = 1, chains = 2, sample = 1000, burnin = 500, adapt = 200, seed = 1)
  f <- add_marglik(f); cat("null-null logml\n"); print(logml(f)) })
