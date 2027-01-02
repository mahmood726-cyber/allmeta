# Full robust Bayesian meta-analysis (effect × heterogeneity × publication bias).
# The in-app result covers the effect/heterogeneity model-averaging; RoBMA adds
# weight-function & PET-PEESE bias models via MCMC. RoBMA needs JAGS (mcmc-jags.sourceforge.io).
if (!requireNamespace('RoBMA', quietly = TRUE)) stop('Install RoBMA (4.0.0 or later) and JAGS separately before running this script.')
rv <- utils::packageVersion('RoBMA')
if (rv < '4.0.0') stop('This script needs RoBMA 4.0.0 or later (yi/sei/measure arguments); installed ', as.character(rv), '.')
if (rv != '4.0.0') warning('The page and its paper were checked with RoBMA 4.0.0; installed is ', as.character(rv), '. The call below uses the same arguments and priors; the MCMC bias-model part can differ in the last digits and by version defaults.')
library(RoBMA)
y  <- c(-0.355169640940107, -0.347940022739099, -2.31756916016373, -1.88798225293685, -0.383964141169701, 0.172148669069591, 0.272052073852932, -0.424596271894261, 0.289556230080755)
se <- c(0.11430081163985539, 0.25390721946974387, 0.21403763753177335, 0.40077142604753274, 0.4532474802932985, 0.19212123776501625, 0.2454936370589525, 0.12191406161445324, 0.19045139578919998)
# measure: the scale of y ("SMD", "OR", "RR", "HR", "ZCOR", ...); it sets RoBMA's default bias priors.
fit <- RoBMA(yi = y, sei = se, measure = "SMD", prior_effect = prior("normal", list(0, 1)), prior_heterogeneity = prior("normal", list(0, 1), truncation = list(0, Inf)), seed = 1)
summary(fit)                              # inclusion BFs for effect, heterogeneity, bias