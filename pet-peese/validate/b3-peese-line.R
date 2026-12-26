# [B3] pet-peese A5: R reference for the PET line and the PEESE curve drawn on the funnel plot.
# PET:   lm(yi ~ sei, weights = 1/vi)  ->  yi = b0 + b1 * SE      (a straight line in SE)
# PEESE: lm(yi ~ vi,  weights = 1/vi)  ->  yi = b0 + b1 * SE^2    (a parabola in SE)
# Cross-checked with metafor::rma(yi, vi, mods = ~ sei | ~ vi, method = "FE").
# Run: Rscript pet-peese/validate/b3-peese-line.R > pet-peese/validate/b3-peese-line-r.json
suppressMessages(library(metafor))
sets <- list(
  example = list(  # the page's built-in example (its <textarea>)
    yi  = c(0.18,0.22,0.30,0.27,0.15,0.45,0.10,0.35,0.22,0.40),
    sei = c(0.12,0.08,0.14,0.09,0.07,0.18,0.06,0.16,0.10,0.20)),
  C1 = list(       # tfgen.R seed 20261115 case 2 (hub/shared/tests/unit/pet-peese-r-audit8.test.mjs)
    yi  = c(0.470129949337889, 0.305776628305536, 0.928762038593188, 1.18637324950998, 0.157237120107683, 0.580317336228903, 0.354224012063572, 0.379139558784478, 1.44808115477147, 0.702922253212067, 0.467472208100822, 0.310188834300515, 1.0315979949296, 0.409253501458921),
    sei = c(0.216927209624555, 0.0959889037883841, 0.490299969632179, 0.415639120782726, 0.303453849302605, 0.276651842088904, 0.096037579595577, 0.0885782908415422, 0.405708898312878, 0.22042144285515, 0.113895747333299, 0.470430356776342, 0.404843815288041, 0.187743642833084)))
out <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")), sets = list())
for (nm in names(sets)) {
  d <- sets[[nm]]; vi <- d$sei^2
  pet <- lm(d$yi ~ d$sei, weights = 1/vi); peese <- lm(d$yi ~ vi, weights = 1/vi)
  pm <- rma(d$yi, vi, mods = ~ d$sei, method = "FE"); qm <- rma(d$yi, vi, mods = ~ vi, method = "FE")
  stopifnot(max(abs(coef(pet) - coef(pm))) < 1e-10, max(abs(coef(peese) - coef(qm))) < 1e-10)
  out$sets[[nm]] <- list(yi = d$yi, sei = d$sei,
    pet_b0 = unname(coef(pet)[1]), pet_b1 = unname(coef(pet)[2]),
    peese_b0 = unname(coef(peese)[1]), peese_b1 = unname(coef(peese)[2]))
}
cat(jsonlite::toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE), "\n")
