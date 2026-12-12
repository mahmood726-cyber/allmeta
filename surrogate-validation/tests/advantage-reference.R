# What R does by default with the input of tests/ADVANTAGE.test.cjs: the page's six built-in example trials plus a
# seventh ("Missing final effect", surrogate 4, SE 0.1) whose final effect is missing. Base R's weighted lm -- the fit
# the page's own R check uses for the trial-level R2 -- drops the incomplete trial silently (na.action = na.omit) and
# reports an R2 from 6 trials, with no warning or message. The page refuses and names row 7.
# Run: Rscript --vanilla surrogate-validation/tests/advantage-reference.R
# Surrogate::TrialLevelMA is not installed on this machine, so nothing is claimed about it.
s   <- c(-9.4, -4.3, -8.7, -7, -11, -2.3, 4)
f   <- c(-0.21, -0.26, -0.30, -0.18, -0.34, -0.13, NA)
seF <- c(0.06, 0.11, 0.18, 0.09, 0.14, 0.07, 0.1)
said <- character(0)
fit <- withCallingHandlers(lm(f ~ s, weights = 1 / seF^2),
                           warning = function(w) { said <<- c(said, conditionMessage(w)); invokeRestart("muffleWarning") },
                           message = function(m) { said <<- c(said, conditionMessage(m)); invokeRestart("muffleMessage") })
cat(R.version.string, "\n")
cat("rows supplied:", length(f), "| rows fitted:", nobs(fit), "| R2:", format(summary(fit)$r.squared, digits = 15), "\n")
cat("warnings/messages from R:", length(said), "\n")
stopifnot(nobs(fit) == 6, length(said) == 0)   # R's default: one trial dropped, nothing said
cat("CONFIRMED: base R fitted 6 of 7 trials without saying so\n")
