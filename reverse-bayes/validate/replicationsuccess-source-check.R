# reverse-bayes page against the ReplicationSuccess package (1.3.3): the package had never been run against the page.
#
# Run:  Rscript replicationsuccess-source-check.R > replicationsuccess-source-check.json
#   with ReplicationSuccess installed, or with REPLICATIONSUCCESS_SRC pointing at the package's R/ folder (CRAN
#   source; the functions used here are plain R). The second form is how the repo's bundled webR ran it.
#
# Package functions that correspond to page output:
#   ci2se(), ci2z()                    -> SE and z recovered from a confidence interval (difference and ratio scales)
#   z2p()                              -> two-sided p
#   pIntrinsic(type = "Held")          -> the page's intrinsic (sceptical) p-value
#   thresholdIntrinsic(type = "Held")  -> the page's intrinsic-credibility threshold on the p scale
# Note: pIntrinsic(z = z) without `alternative` returns one value per alternative (four numbers) in 1.3.3, because the
# default p is computed before `alternative` is matched; p = z2p(z) is passed here instead.
# The Matthews critical prior variance has no function in the package; it is checked here from Held's
# sufficiently sceptical prior identity instead: with relative prior variance g = tau^2 / se^2, the posterior
# z-value z * sqrt(g / (1 + g)) equals z_alpha exactly at the critical prior (computed below with uniroot,
# not with the page's closed form).
src <- Sys.getenv("REPLICATIONSUCCESS_SRC")
if (nzchar(src)) { for (f in c("conversionHelpers.R", "pIntrinsic.R", "thresholdIntrinsic.R")) source(file.path(src, f)); ver <- "1.3.3 (R sources)"
} else { suppressMessages(library(ReplicationSuccess)); ver <- as.character(packageVersion("ReplicationSuccess")) }
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x) || !is.finite(x)) "null" else format(x, digits = 17)
cases <- list()
add <- function(id, est, lo, hi, alpha = 0.05, ratio = FALSE) cases[[length(cases) + 1]] <<- list(id = id, est = est, lo = lo, hi = hi, alpha = alpha, ratio = ratio)
add("page default-like: HR 0.80 (0.70 to 0.91)", 0.80, 0.70, 0.914, ratio = TRUE)
add("borderline: OR 0.75 (0.57 to 0.99)", 0.75, 0.57, 0.99, ratio = TRUE)
add("strong: RR 0.50 (0.40 to 0.625)", 0.50, 0.40, 0.625, ratio = TRUE)
add("not significant: HR 0.92 (0.80 to 1.06)", 0.92, 0.80, 1.058, ratio = TRUE)
add("harmful direction: OR 1.45 (1.10 to 1.91)", 1.45, 1.10, 1.911, ratio = TRUE)
add("difference: -2.4 (-4.1 to -0.7)", -2.4, -4.1, -0.7)
add("difference, intrinsically credible: 5.0 (2.6 to 7.4)", 5.0, 2.6, 7.4)
add("difference, just significant: 1.0 (0.01 to 1.99)", 1.0, 0.01, 1.99)
add("difference, large z: 12 (10 to 14)", 12, 10, 14)
add("alpha 0.01: OR 0.60 (0.45 to 0.80)", 0.60, 0.45, 0.80, alpha = 0.01, ratio = TRUE)
add("alpha 0.10: difference 0.30 (0.02 to 0.58)", 0.30, 0.02, 0.58, alpha = 0.10)
add("alpha 0.005: difference 3.0 (1.4 to 4.6)", 3.0, 1.4, 4.6, alpha = 0.005)
add("tiny scale: 2.0e-6 (0.9e-6 to 3.1e-6)", 2.0e-6, 0.9e-6, 3.1e-6)
add("huge scale: 4.0e7 (1.5e7 to 6.5e7)", 4.0e7, 1.5e7, 6.5e7)
out <- character(0)
for (cs in cases) {
  # the page's interval is always a 95% interval; alpha is the significance level of the analysis
  se <- ci2se(lower = cs$lo, upper = cs$hi, conf.level = 0.95, ratio = cs$ratio)
  theta <- if (cs$ratio) log(cs$est) else cs$est
  z <- theta / se; za <- qnorm(1 - cs$alpha / 2)
  g <- if (abs(z) > za) uniroot(function(g) abs(z) * sqrt(g / (1 + g)) - za, c(1e-12, 1e12), tol = 1e-15)$root else NA
  if (!is.na(g)) g <- { f <- function(lg) abs(z) * sqrt(exp(lg) / (1 + exp(lg))) - za; exp(uniroot(f, c(-40, 40), tol = 1e-14)$root) }
  out <- c(out, sprintf('  {"id":"%s","est":%s,"lo":%s,"hi":%s,"alpha":%s,"ratio":%s,"se":%s,"z":%s,"pObs":%s,"pIntrinsicHeld":%s,"thresholdIntrinsicHeld":%s,"pIntrinsicMatthews":%s,"criticalPriorVar":%s}',
    cs$id, num(cs$est), num(cs$lo), num(cs$hi), num(cs$alpha), if (cs$ratio) "true" else "false", num(se), num(z),
    num(z2p(z)), num(pIntrinsic(p = z2p(z), type = "Held")), num(thresholdIntrinsic(alpha = cs$alpha, type = "Held")),
    num(pIntrinsic(p = z2p(z), type = "Matthews")), num(g * se^2)))
}
cat(sprintf('{"R":"%s","ReplicationSuccess":"%s","cases":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), ver, paste(out, collapse = ",\n")))
