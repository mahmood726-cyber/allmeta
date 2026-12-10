# [B4] nma: reference values for KNOWN_BUGS A1 (pasted netmeta pairwise() output read with the wrong sign)
# and the non-estimable I^2 interval shown as "0.0% to 0.0%".
# Run from the repo root: Rscript tests/fixtures/b4-nma-pairwise-reference.R
# Writes tests/fixtures/b4-nma-pairwise-input.csv (netmeta pairwise() output exactly as a user would paste it)
# and tests/fixtures/b4-nma-pairwise-reference.json.
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })
data(smokingcessation, package = "netmeta")
p <- pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3),
              n = list(n1, n2, n3), data = smokingcessation, sm = "OR")
out <- data.frame(studlab = p$studlab, treat1 = p$treat1, treat2 = p$treat2, TE = p$TE, seTE = p$seTE)
write.csv(out, "tests/fixtures/b4-nma-pairwise-input.csv", row.names = FALSE, quote = FALSE)
# Re-read the CSV as it was written (17 significant digits) so R and the page start from identical numbers.
inp <- read.csv("tests/fixtures/b4-nma-pairwise-input.csv", stringsAsFactors = FALSE)
net <- netmeta(TE, seTE, treat1, treat2, studlab, data = inp, sm = "OR", common = TRUE, random = TRUE)
trts <- rownames(net$TE.common)
mat <- function(M) unname(lapply(seq_len(nrow(M)), function(i) unname(M[i, ])))
# I^2 interval case: three two-arm studies on a triangle (df = 1) with small Q, so the CI is not estimable.
tri <- data.frame(studlab = c("s1", "s2", "s3"), treat1 = c("A", "A", "B"), treat2 = c("B", "C", "C"),
                  TE = c(0.20, 0.50, 0.31), seTE = c(0.10, 0.12, 0.11))
nt <- netmeta(TE, seTE, treat1, treat2, studlab, data = tri, common = TRUE, random = TRUE)
ref <- list(
  meta = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
              jsonlite = as.character(packageVersion("jsonlite")),
              note = "netmeta TE is treat1 minus treat2; TE.common[i, j] is treatment i versus j."),
  smoking = list(treatments = trts, TE_common = mat(net$TE.common), TE_random = mat(net$TE.random),
                 seTE_common = mat(net$seTE.common), Q = net$Q, df = net$df.Q, tau2 = net$tau^2,
                 I2 = net$I2, lower_I2 = net$lower.I2, upper_I2 = net$upper.I2),
  triangle = list(rows = tri, Q = nt$Q, df = nt$df.Q, I2 = nt$I2,
                  lower_I2 = if (is.na(nt$lower.I2)) NULL else nt$lower.I2,
                  upper_I2 = if (is.na(nt$upper.I2)) NULL else nt$upper.I2,
                  lower_I2_is_na = is.na(nt$lower.I2), upper_I2_is_na = is.na(nt$upper.I2)))
writeLines(toJSON(ref, digits = NA, auto_unbox = TRUE, pretty = TRUE, null = "null"),
           "tests/fixtures/b4-nma-pairwise-reference.json")
cat("wrote reference; netmeta", as.character(packageVersion("netmeta")), "\n")
