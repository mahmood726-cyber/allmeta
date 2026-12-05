# [B4] nma-inconsistency: netmeta reference values for the scale-relative pivot fix.
# The page's matrix inversion (invert() in nma-inconsistency/index.html) refused a pivot below an
# ABSOLUTE 1e-14. Its matrices are in weight units, 1 / (effect units)^2, so the same network with
# effects and SEs multiplied by 1e8 was refused as "singular" (fixed effect included). With a
# relative pivot, the multi-arm path then exposed netmeta's invmat() shift, solve(X - J/n) + J/n,
# which is also not unit-free (see the fix commit).
# Run from the repo root: Rscript tests/fixtures/b4-nma-inconsistency-pivot-reference.R
# Writes tests/fixtures/b4-nma-inconsistency-pivot-reference.json (versions are written to the JSON).
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })

# (1) Two-arm network: four treatments, nine independent two-arm studies, two closed loops
#     (the plain-name network of b4-nma-inconsistency-reference.R).
two <- data.frame(
  A     = c("A", "A", "A", "A", "A", "B", "B", "C", "C"),
  B     = c("B", "B", "C", "D", "D", "C", "D", "D", "D"),
  te    = c(0.30, 0.25, 0.55, 0.90, 0.70, 0.20, 0.00, 0.35, 0.15),
  se    = c(0.12, 0.15, 0.14, 0.13, 0.16, 0.15, 0.12, 0.18, 0.17),
  study = paste0("s", 1:9), stringsAsFactors = FALSE)
# (2) Network with one three-arm study (m1: all three pairwise contrasts, exactly consistent)
#     and between-study heterogeneity (DL tau2 > 0).
multi <- data.frame(
  A     = c("A", "A", "B", "A", "B", "A", "C", "B", "A"),
  B     = c("B", "C", "C", "B", "C", "C", "D", "D", "D"),
  te    = c(0.30, 0.50, 0.20, -0.10, 0.45, 0.90, 0.30, 0.40, 1.20),
  se    = c(0.12, 0.13, 0.14, 0.15, 0.16, 0.12, 0.20, 0.18, 0.17),
  study = c("m1", "m1", "m1", "s2", "s3", "s4", "s5", "s6", "s7"), stringsAsFactors = FALSE)
# x1 is the reference. netmeta is also run at x1e4 and x1e8 and recorded, to show how far its own
# output moves with the units; the unit test compares the page at every factor with netmeta at x1
# under the exact unit transformation (tau2 x s^2; estimates and SEs x s; z, p, Q, df unchanged).
scales <- c(1, 1e4, 1e8)

fit <- function(d, model) {
  tr <- sort(unique(c(d$A, d$B)), method = "radix")
  m <- tryCatch(netmeta(TE = d$te, seTE = d$se, treat1 = d$A, treat2 = d$B, studlab = d$study, sm = "MD",
               reference.group = tr[1], common = TRUE, random = TRUE, method.tau = "DL",
               sep.trts = " ~~ ", warn = FALSE), error = function(e) e)
  if (inherits(m, "error")) return(list(model = model, status = "error", error = conditionMessage(m)))
  tau <- if (model == "FE") 0 else m$tau
  s <- netsplit(m, method = "Back-calculation", tol.direct = 0)
  sfx <- if (model == "FE") "common" else "random"
  direct <- s[[paste0("direct.", sfx)]]; indirect <- s[[paste0("indirect.", sfx)]]; cmp <- s[[paste0("compare.", sfx)]]
  splits <- list()
  for (j in seq_len(nrow(cmp))) {
    pair <- strsplit(cmp$comparison[j], " ~~ ", fixed = TRUE)[[1]]
    ord <- sort(pair, method = "radix"); sgn <- if (pair[1] == ord[1]) 1 else -1
    if (!is.finite(direct$TE[j]) || !is.finite(indirect$TE[j])) next
    splits[[length(splits) + 1]] <- list(label = paste(ord[1], ord[2], sep = " vs "),
      direct = sgn * direct$TE[j], direct_se = direct$seTE[j],
      indirect = sgn * indirect$TE[j], indirect_se = indirect$seTE[j],
      diff = sgn * cmp$TE[j], diff_se = cmp$seTE[j], z = sgn * cmp$statistic[j], p = cmp$p[j])
  }
  dec <- decomp.design(m, tau.preset = tau, warn = FALSE)
  qq <- if (model == "FE") dec$Q.decomp else dec$Q.inc.random.preset
  r <- match("Between designs", rownames(qq))
  te <- if (model == "FE") m$TE.common else m$TE.random
  se <- if (model == "FE") m$seTE.common else m$seTE.random
  list(model = model, status = "ok", tau2 = tau^2, splits = splits,
       global = list(Q = qq$Q[r], df = qq$df[r], p = qq$pval[r]),
       network = lapply(setNames(tr, tr), function(t) list(est = te[t, tr[1]], se = se[t, tr[1]])))
}

cases <- list()
for (net in c("two", "multi")) for (s in scales) for (model in c("FE", "DL")) {
  d <- get(net); d$te <- d$te * s; d$se <- d$se * s
  cases[[length(cases) + 1]] <- c(list(network_name = net, scale = s), fit(d, model))
}
ref <- list(
  meta = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
              jsonlite = as.character(packageVersion("jsonlite")),
              note = paste("netsplit(method = 'Back-calculation'), oriented a minus b with a < b (radix);",
                           "global = decomp.design Between designs (Q.decomp for FE, Q.inc.random.preset at the DL tau for DL);",
                           "network = TE/seTE of each treatment versus the first (radix) treatment.")),
  networks = list(two = two, multi = multi), cases = cases)
write_json(ref, "tests/fixtures/b4-nma-inconsistency-pivot-reference.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
cat("wrote tests/fixtures/b4-nma-inconsistency-pivot-reference.json:", length(cases), "cases\n")
for (cs in cases) cat(sprintf("%-5s x%-6g %s  %s\n", cs$network_name, cs$scale, cs$model,
  if (cs$status != "ok") cs$error else sprintf("tau2/s^2 = %.12g  Q = %.12g  p = %.12g  split p = %s", cs$tau2 / cs$scale^2,
    cs$global$Q, cs$global$p, paste(sapply(cs$splits, function(x) sprintf("%s:%.10g", x$label, x$p)), collapse = " "))))
