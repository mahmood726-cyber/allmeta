# Live R reference. RIS: the documented normal-theory formulas with R's exact qnorm, and pwr::pwr.2p.test (equal arms) as a
# package cross-check; mpower: metapower::mpower() (fixed_power, random_power, variance, effect_size).
suppressPackageStartupMessages({library(jsonlite); library(metapower); library(pwr)})
cases <- fromJSON("validation/r-hub-live/powerma/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metapower %s pwr %s\n", getRversion(), packageVersion("metapower"), packageVersion("pwr")), file = stderr())
out <- list()
for (o in cases$ris) {
  za <- qnorm(1 - o$alpha / 2); zb <- qnorm(o$power)
  if (o$outcome == "binary") {
    p1 <- o$p0 * (1 - o$rrr); d <- abs(2 * asin(sqrt(p1)) - 2 * asin(sqrt(o$p0)))
    n <- (za + zb)^2 / d^2 * (1 + 1 / o$ratio); ev <- round(n * o$p0 + n * o$ratio * p1)
  } else { d <- o$md / o$sdC; n <- (za + zb)^2 * (1 + 1 / o$ratio) / d^2; ev <- NULL }
  tot <- n * (1 + o$ratio)
  if (o$ratio == 1) {   # independent package check of the equal-arm case (Cohen's h / standardised difference, normal theory)
    pn <- pwr.2p.test(h = d, sig.level = o$alpha, power = o$power)$n
    # pwr.2p.test's two-sided power also counts the opposite tail (about 1e-6 of the power here), so it is 1e-4-relative, not exact
    rel <- abs(pn - n) / n; cat(sprintf('pwr check %s: rel diff %.2e\n', o$name, rel), file = stderr()); stopifnot(rel < 1e-4)
  }
  nc <- ceiling(n)
  r <- list(za = za, zb = zb, nPerArmRaw = n, totalNRaw = tot, nPerArm = nc,
            totalN = if (o$ratio == 1) ceiling(tot) else nc + ceiling(o$ratio * nc - 1e-9))
  r$eventsTarget <- if (is.null(ev)) NULL else ev
  out[[paste0("ris|", o$name)]] <- r
}
for (g in cases$mpower) {
  a <- tryCatch(suppressWarnings(
    if (g$es_type == "or") mpower(study_size = g$study_size, k = g$k, i2 = g$i2, es_type = "or", test_type = g$test_type, p = g$p, con_table = unlist(g$con_table))
    else mpower(effect_size = g$effect_size, study_size = g$study_size, k = g$k, i2 = g$i2, es_type = g$es_type, test_type = g$test_type, p = g$p)),
    error = function(e) NULL)
  out[[paste0("mp|", g$name)]] <- if (is.null(a)) list(refused = TRUE) else
    list(fixed = a$power$fixed_power, random = a$power$random_power, variance = as.numeric(a$variance), effect = as.numeric(a$effect_size))
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
