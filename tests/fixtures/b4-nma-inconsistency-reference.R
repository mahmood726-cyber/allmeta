# [B4] nma-inconsistency: netmeta reference values for KNOWN_BUGS B22.
#  (a) treatment names that contain " vs " made two different comparisons share one
#      label ("A vs B combo vs C" is both A versus "B combo vs C" and "A vs B combo"
#      versus C), so label-keyed results were merged;
#  (b) the DerSimonian-Laird denominator was cut off at an absolute 1e-12, so tau2
#      depended on the measurement units of the effects and SEs.
# Run from the repo root: Rscript tests/fixtures/b4-nma-inconsistency-reference.R
# Writes tests/fixtures/b4-nma-inconsistency-reference.json.
# Recorded with R 4.6.0, netmeta 3.6.1, metafor 5.2.1, jsonlite 2.0.0 (versions are written to the JSON).
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })

# Four treatments, nine independent two-arm studies, every pair compared directly (two closed
# loops of independent evidence), and a P-C contrast that disagrees with the rest of the network.
rows <- data.frame(
  A     = c("A", "A", "A", "A", "A", "A vs B combo", "A vs B combo", "B combo vs C", "B combo vs C"),
  B     = c("A vs B combo", "A vs B combo", "B combo vs C", "C", "C", "B combo vs C", "C", "C", "C"),
  te    = c(0.30, 0.25, 0.55, 0.90, 0.70, 0.20, 0.00, 0.35, 0.15),
  se    = c(0.12, 0.15, 0.14, 0.13, 0.16, 0.15, 0.12, 0.18, 0.17),
  study = paste0("s", 1:9), stringsAsFactors = FALSE)
# Unit changes: x100 (e.g. a proportion as a percentage), x0.01, and x3e7, the largest factor
# at which the page's network fit is still accepted for these data (an absolute 1e-14 pivot in the page's
# invert() refuses x1e8, a separate defect); at x3e7 the DL denominator C falls below the old absolute
# 1e-12 cutoff. netmeta's own x3e7 output drifts from its x1 output by up to ~3e-4 in p (FE included),
# so the unit test uses x1 times the exact unit transformation as the x3e7 reference.
scales <- c(1, 100, 0.01, 3e7)

# The page's display label for a compared pair (a < b in code-unit order). A treatment name that
# contains " vs" or starts with a double quote is written as a quoted string (backslash and quote
# escaped), so that one label always names one pair. Plain names are written as they are.
q <- '"'; bs <- intToUtf8(92L)
lab1 <- function(x) if (grepl(" vs", x, fixed = TRUE) || startsWith(x, q))
  paste0(q, gsub(q, paste0(bs, q), gsub(bs, paste0(bs, bs), x, fixed = TRUE), fixed = TRUE), q) else x
label <- function(a, b) paste(lab1(a), lab1(b), sep = " vs ")

fit <- function(d, model) {
  tr <- sort(unique(c(d$A, d$B)), method = "radix")
  m <- netmeta(TE = d$te, seTE = d$se, treat1 = d$A, treat2 = d$B, studlab = d$study, sm = "MD",
               reference.group = tr[1], common = TRUE, random = TRUE, method.tau = "DL",
               sep.trts = " ~~ ", warn = FALSE)
  tau <- if (model == "FE") 0 else m$tau
  s <- netsplit(m, method = "Back-calculation", tol.direct = 0)
  sfx <- if (model == "FE") "common" else "random"
  direct <- s[[paste0("direct.", sfx)]]; indirect <- s[[paste0("indirect.", sfx)]]; cmp <- s[[paste0("compare.", sfx)]]
  splits <- list()
  for (j in seq_len(nrow(cmp))) {
    pair <- strsplit(cmp$comparison[j], " ~~ ", fixed = TRUE)[[1]]
    ord <- sort(pair, method = "radix"); sgn <- if (pair[1] == ord[1]) 1 else -1
    if (!is.finite(direct$TE[j]) || !is.finite(indirect$TE[j])) next
    splits[[length(splits) + 1]] <- list(a = ord[1], b = ord[2], label = label(ord[1], ord[2]),
      k = sum((d$A == ord[1] & d$B == ord[2]) | (d$A == ord[2] & d$B == ord[1])),
      direct = sgn * direct$TE[j], direct_se = direct$seTE[j],
      indirect = sgn * indirect$TE[j], indirect_se = indirect$seTE[j],
      diff = sgn * cmp$TE[j], diff_se = cmp$seTE[j], z = sgn * cmp$statistic[j], p = cmp$p[j])
  }
  dec <- decomp.design(m, tau.preset = tau, warn = FALSE)
  qq <- if (model == "FE") dec$Q.decomp else dec$Q.inc.random.preset
  r <- match("Between designs", rownames(qq))
  te <- if (model == "FE") m$TE.common else m$TE.random
  se <- if (model == "FE") m$seTE.common else m$seTE.random
  list(model = model, tau2 = tau^2, splits = splits,
       global = list(Q = qq$Q[r], df = qq$df[r], p = qq$pval[r]),
       heterogeneity = list(Q = m$Q, df = m$df.Q, I2 = m$I2),
       network = lapply(setNames(tr, tr), function(t) list(est = te[t, tr[1]], se = se[t, tr[1]])))
}

cases <- list()
for (s in scales) for (model in c("FE", "DL")) {
  d <- rows; d$te <- d$te * s; d$se <- d$se * s
  cases[[length(cases) + 1]] <- c(list(scale = s), fit(d, model))
}
ref <- list(
  meta = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
              metafor = as.character(packageVersion("metafor")), jsonlite = as.character(packageVersion("jsonlite")),
              note = paste("netsplit(method = 'Back-calculation'), oriented a minus b with a < b (radix);",
                           "global = decomp.design Between designs (Q.decomp for FE, Q.inc.random.preset at the DL tau for DL);",
                           "network = TE/seTE of each treatment versus the first (radix) treatment.")),
  rows = rows, cases = cases)
write_json(ref, "tests/fixtures/b4-nma-inconsistency-reference.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
cat("wrote tests/fixtures/b4-nma-inconsistency-reference.json:", length(cases), "cases\n")
