# [B4] nma: reference values for KNOWN_BUGS B9 (the "Load from extraction" import of nma/).
# (a) small effects and standard errors with many digits must survive the import unrounded;
# (b) study IDs containing CSV syntax (comma, tab, quote, leading #) must not drop, merge or refuse studies.
# Run from the repo root: Rscript tests/fixtures/b4-nma-extraction-reference.R
# Writes tests/fixtures/b4-nma-extraction-reference.json. The arm-level data written there are the
# single source for the tests: they put exactly these arms on the extraction bus (ma-comparisons-v1).
# netmeta fits the INTENDED data: contrasts derived in R by pairwise() from the same arms (MD, unpooled SE).
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })

arms <- function(id, trt, mean, sd, n) data.frame(id = id, treatment = trt, mean = mean, sd = sd, n = n,
                                                  stringsAsFactors = FALSE)
scenarios <- list(
  # (a) Effects of order 4e-4 and 4e-7 with SEs of order 1e-4: six decimals keep 1 to 3 significant
  # digits of an effect, turn 4e-7 into 0 and change every SE in its third significant digit.
  precision = rbind(
    arms("P1", c("A", "B"), c(0, 0.0004), c(0.0007, 0.0009), c(50, 52)),
    arms("P2", c("A", "B"), c(0, 0.00091), c(0.0008, 0.0007), c(48, 50)),
    arms("P3", c("B", "C"), c(0.0004, 0.0004004), c(0.0008, 0.0009), c(45, 47)),
    arms("P4", c("A", "B", "C"), c(0, 0.00039, 0.0003997), c(0.0007, 0.0008, 0.0009), c(60, 61, 59)),
    arms("P5", c("A", "C"), c(0, 0.0000002), c(0.0009, 0.0008), c(40, 42))),
  # (b1) IDs that contain CSV separators or quotes. Arm SDs 0.3 and 0.4 with n = 100 give SE = 0.05
  # and means have two decimals, so these numbers are not affected by (a): only the labels are at stake.
  separators = rbind(
    arms("7,Smith 2004", c("A", "B"), c(1.20, 1.05), c(0.3, 0.4), c(100, 100)),
    arms("Ng \"B\" 2015", c("B", "C"), c(1.10, 0.85), c(0.3, 0.4), c(100, 100)),
    arms("Park  et al.\t2012", c("A", "C"), c(1.30, 0.90), c(0.3, 0.4), c(100, 100)),
    arms("Cho, Kim & Lee 2018", c("A", "B"), c(1.25, 1.15), c(0.3, 0.4), c(100, 100))),
  # (b2) IDs the import used to lose with no message: a leading # (read as a comment line) and an ID
  # that is another ID wrapped in quotes (unquoted by the CSV reader, so the two studies merged).
  silent = rbind(
    arms("#2 Lee 2010", c("A", "B"), c(1.20, 1.00), c(0.3, 0.4), c(100, 100)),
    arms("S9", c("A", "C"), c(1.30, 0.95), c(0.3, 0.4), c(100, 100)),
    arms("\"S9\"", c("B", "C"), c(1.10, 0.90), c(0.3, 0.4), c(100, 100)),
    arms("Plain 1", c("A", "B"), c(1.25, 1.10), c(0.3, 0.4), c(100, 100)),
    arms("Plain 2", c("A", "C"), c(1.35, 1.05), c(0.3, 0.4), c(100, 100)))
)

mat <- function(M) unname(lapply(seq_len(nrow(M)), function(i) unname(M[i, ])))
fit <- function(d) {
  p <- pairwise(treat = treatment, mean = mean, sd = sd, n = n, studlab = id, data = d, sm = "MD")
  net <- netmeta(TE, seTE, treat1, treat2, studlab, data = p, sm = "MD", common = TRUE, random = TRUE)
  ids <- unique(d$id)
  list(
    effectMeasure = "MD",
    studies = lapply(ids, function(s) {
      a <- d[d$id == s, ]
      list(id = s, arms = lapply(seq_len(nrow(a)), function(i)
        list(treatment = a$treatment[i], mean = a$mean[i], sd = a$sd[i], n = a$n[i])))
    }),
    study_ids = ids, k = net$k, m = net$m, treatments = rownames(net$TE.common),
    TE_common = mat(net$TE.common), seTE_common = mat(net$seTE.common),
    TE_random = mat(net$TE.random), seTE_random = mat(net$seTE.random),
    tau2 = net$tau^2, Q = net$Q)
}
ref <- c(list(meta = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
                          jsonlite = as.character(packageVersion("jsonlite")),
                          note = paste("netmeta TE is treat1 minus treat2; TE_common[i][j] is treatment i versus j.",
                                       "Contrasts from pairwise(sm = 'MD'), SE = sqrt(sd1^2/n1 + sd2^2/n2)."))),
         lapply(scenarios, fit))
writeLines(toJSON(ref, digits = NA, auto_unbox = TRUE, pretty = TRUE, null = "null"),
           "tests/fixtures/b4-nma-extraction-reference.json")
cat("wrote reference; netmeta", as.character(packageVersion("netmeta")), "\n")
