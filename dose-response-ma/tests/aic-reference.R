# Run from the repository root. Uses only the example already contained in the page.
library(dosresmeta)
cat(R.version.string, "dosresmeta", as.character(packageVersion("dosresmeta")), "\n")
html <- readLines("dose-response-ma/index.html", warn = FALSE)
start <- grep("var EXAMPLE =", html, fixed = TRUE)
end <- start + which(grepl('].join', html[(start + 1):length(html)], fixed = TRUE))[1]
lines <- html[(start + 1):(end - 1)]
quoted <- unlist(regmatches(lines, gregexpr('"[^"]*"', lines)))
csv <- substring(quoted, 2, nchar(quoted) - 1)
d <- read.csv(text = paste(csv[!startsWith(csv, "#")], collapse = "\n"), header = FALSE,
              col.names = c("study", "dose", "cases", "n", "logRR", "SE", "type"), strip.white = TRUE)
fit <- function(proc, method, scale = 1, quadratic = FALSE) {
  dat <- d
  dat$dose <- dat$dose * scale
  dosresmeta(if (quadratic) logRR ~ dose + I(dose^2) else logRR ~ dose,
             id = study, type = type, se = SE, cases = cases, n = n, data = dat,
             covariance = "gl", proc = proc, method = method)
}
near <- function(got, want, tol = 2e-4) stopifnot(abs(as.numeric(got) - want) < tol)
for (method in c("reml", "ml", "fixed")) {
  expected <- switch(method, reml = c(14.03415, -20.50463), ml = c(17.40512, -24.04141), fixed = c(14.45187, -26.99466))
  near(logLik(fit("2stage", method)), expected[1])
  near(logLik(fit("2stage", method, 0.001)), expected[2])
  change <- as.numeric(logLik(fit("1stage", method, 0.001)) - logLik(fit("1stage", method)))
  near(change, if (method == "reml") log(1000) else 0, 1e-4)
}
near(AIC(fit("2stage", "fixed")), -26.904, 1e-3)
near(AIC(fit("2stage", "fixed", quadratic = TRUE)), -74.579, 1e-3)
near(AIC(fit("1stage", "fixed")), 36.572, 1e-3)
near(AIC(fit("1stage", "fixed", quadratic = TRUE)), 35.038, 1e-3)
cat("PASS: draft likelihood and AIC references, including dose-unit changes.\n")
