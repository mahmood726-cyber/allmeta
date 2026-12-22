# B7: the probabilistic ICER is mean(delta cost) / mean(delta QALY), as in BCEA (bcea()$ICER) and dampack
# (calculate_icers on PSA means), not the mean of per-draw ICERs, which mixes quadrants and explodes as
# delta QALY nears 0. Base R, plus jsonlite to write the JSON.  Rscript --vanilla tests/fixtures/b7_psa_icer.R  (from HTA/)
set.seed(20261208)
n <- 1000
de <- round(rnorm(n, 0.02, 0.05), 6)
dc <- round(rnorm(n, 800, 400), 2)
writeLines(jsonlite::toJSON(list(R = R.version.string, dc = dc, de = de,
  icer = mean(dc) / mean(de), mean_of_ratios = mean((dc / de)[de != 0])), digits = NA, auto_unbox = TRUE),
  "tests/fixtures/b7_psa_icer.json")
