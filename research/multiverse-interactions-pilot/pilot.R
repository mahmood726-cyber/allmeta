# Pilot: how much of the spread across a full factorial of meta-analysis choices
# comes from main effects vs interactions? Open data only (metadat).
suppressMessages({library(metafor); library(metadat)})
set.seed(1)
outdir <- paste0("research/multiverse-interactions-pilot/results_", Sys.getenv("MODE", "all"))
dir.create(outdir, showWarnings = FALSE, recursive = TRUE)

mode <- Sys.getenv("MODE", "all")
estimators <- if (mode == "re") c("DL", "REML", "PM") else c("FE", "DL", "REML", "PM")
cis        <- c("z", "knha")           # FE has no knha: collapses to z (noted)
droprules  <- c("none", "influence")   # drop studies with |rstudent|>2 under baseline REML
subsets    <- c("all", "drop_smallest_quartile", "drop_largest_weight")
biasadj    <- c("none", "trimfill")

get_es <- function(d, type, measure, zero) {
  if (type == "bin") {
    args <- switch(zero,
      only0 = list(add = 1/2, to = "only0"),
      all   = list(add = 1/2, to = "all"),
      none  = list(add = 0,   to = "none"))
    do.call(escalc, c(list(measure = measure, ai = d$ai, bi = d$bi, ci = d$ci, di = d$di, data = d), args))
  } else {
    escalc(measure = measure, n1i = d$n1i, m1i = d$m1i, sd1i = d$sd1i,
           n2i = d$n2i, m2i = d$m2i, sd2i = d$sd2i, data = d)
  }
}

run_cell <- function(d, type, measure, zero, est, ci, drop, sub, bias) {
  tryCatch({
    es <- get_es(d, type, measure, zero)
    es$n <- if (type == "bin") d$ai + d$bi + d$ci + d$di else d$n1i + d$n2i
    es <- es[is.finite(es$yi) & is.finite(es$vi) & es$vi > 0, ]
    if (drop == "influence") {
      b <- rma(yi, vi, data = es, method = "REML")
      es <- es[abs(rstudent(b)$z) <= 2, ]
    }
    if (sub == "drop_smallest_quartile") es <- es[es$n >= quantile(es$n, .25), ]
    if (sub == "drop_largest_weight")    es <- es[-which.min(es$vi), ]
    if (nrow(es) < 3) return(c(est = NA, z = NA))
    test <- if (est == "FE") "z" else ci
    m <- rma(yi, vi, data = es, method = est, test = test)
    if (bias == "trimfill") m <- trimfill(m)
    c(est = as.numeric(m$beta), z = as.numeric(m$zval))
  }, error = function(e) c(est = NA, z = NA), warning = function(w) {
    # re-run without warning conversion
    tryCatch({
      suppressWarnings({
        es <- get_es(d, type, measure, zero); es$n <- if (type == "bin") d$ai+d$bi+d$ci+d$di else d$n1i+d$n2i
        es <- es[is.finite(es$yi) & is.finite(es$vi) & es$vi > 0, ]
        if (drop == "influence") { b <- rma(yi, vi, data = es, method = "REML"); es <- es[abs(rstudent(b)$z) <= 2, ] }
        if (sub == "drop_smallest_quartile") es <- es[es$n >= quantile(es$n, .25), ]
        if (sub == "drop_largest_weight") es <- es[-which.min(es$vi), ]
        if (nrow(es) < 3) return(c(est = NA, z = NA))
        test <- if (est == "FE") "z" else ci
        m <- rma(yi, vi, data = es, method = est, test = test)
        if (bias == "trimfill") m <- trimfill(m)
        c(est = as.numeric(m$beta), z = as.numeric(m$zval))
      })
    }, error = function(e) c(est = NA, z = NA))
  })
}

analyse <- function(name, d, type, measures, zeros) {
  g <- expand.grid(measure = measures, zero = zeros, est = estimators, ci = cis,
                   drop = droprules, sub = subsets, bias = biasadj, stringsAsFactors = TRUE)
  res <- t(mapply(function(...) run_cell(d, type, ...),
                  as.character(g$measure), as.character(g$zero), as.character(g$est),
                  as.character(g$ci), as.character(g$drop), as.character(g$sub), as.character(g$bias)))
  g$z <- res[, "z"]; g$est_val <- res[, "est"]
  # FE x ci duplicates are exact copies by design; keep (balanced factorial)
  ok <- is.finite(g$z)
  # sign convention: z>0 = effect favours the intervention arm direction of escalc yi
  g$sig <- as.integer(abs(g$z) > 1.96); g$dir <- sign(g$z)
  g$concl <- ifelse(g$sig == 1, g$dir, 0)           # -1, 0, +1
  write.csv(g, file.path(outdir, paste0(name, "_cells.csv")), row.names = FALSE)

  facs <- c("measure", "zero", "est", "ci", "drop", "sub", "bias")
  facs <- facs[sapply(facs, function(f) nlevels(droplevels(g[[f]])) > 1)]
  gg <- droplevels(g[ok, ])
  decomp <- function(yname) {
    f <- as.formula(paste(yname, "~", paste(facs, collapse = "*")))
    a <- summary(aov(f, data = gg))[[1]]
    ss <- a[["Sum Sq"]]; nm <- trimws(rownames(a))
    ss <- ss[nm != "Residuals"]; nm <- nm[nm != "Residuals"]
    ord <- lengths(strsplit(nm, ":"))
    tot <- sum(ss)
    shap <- sapply(facs, function(f) sum(ss[sapply(strsplit(nm, ":"), function(t) f %in% t)] / ord[sapply(strsplit(nm, ":"), function(t) f %in% t)])) / tot
    list(shap = shap, main = sum(ss[ord == 1]) / tot, two = sum(ss[ord == 2]) / tot,
         three_plus = sum(ss[ord >= 3]) / tot,
         top = head(data.frame(term = nm, share = ss / tot)[order(-ss), ], 8))
  }
  dz <- decomp("z"); dc <- decomp("concl")
  # flip map: smallest number of choice changes from baseline that changes conclusion
  base <- list(measure = if (type == "bin") "OR" else "SMD", zero = if (type == "bin") "only0" else NA,
               est = "REML", ci = "z", drop = "none", sub = "all", bias = "none")
  gk <- gg
  isbase <- rep(TRUE, nrow(gk))
  for (f in facs) isbase <- isbase & as.character(gk[[f]]) == base[[f]]
  b <- gk[isbase, ][1, ]
  dist <- rowSums(sapply(facs, function(f) as.character(gk[[f]]) != base[[f]]))
  flips <- gk[gk$concl != b$concl, ]; flips$dist <- dist[gk$concl != b$concl]
  flips <- flips[order(flips$dist), ]
  list(name = name, n_cells = nrow(g), n_valid = sum(ok), facs = facs, base = b,
       dz = dz, dc = dc, flips = head(flips, 5), nflip = nrow(flips),
       zrange = range(gg$z), pct_sig = mean(gg$sig), pct_pos = mean(gg$dir > 0))
}

sets <- list(
  bcg = analyse("bcg", dat.bcg |> transform(ai = tpos, bi = tneg, ci = cpos, di = cneg), "bin",
                c("RR", "OR", "RD"), c("only0", "all", "none")),
  yusuf = analyse("yusuf1985", dat.yusuf1985 |> transform(bi = n1i - ai, di = n2i - ci), "bin",
                c("RR", "OR", "RD"), c("only0", "all", "none")),
  normand = analyse("normand1999", dat.normand1999, "cont", c("SMD", "SMDH", "MD"), "none")
)

con <- file(file.path(outdir, "RESULTS.md"), "w")
w <- function(...) writeLines(sprintf(...), con)
w("# Interaction-share pilot (open data, metafor %s)\n", as.character(packageVersion("metafor")))
for (s in sets) {
  w("## %s", s$name)
  w("Cells: %d, valid: %d. Factors varied: %s.", s$n_cells, s$n_valid, paste(s$facs, collapse = ", "))
  w("z range %.2f to %.2f; %.0f%% of cells significant at 1.96; %.0f%% with z>0.",
    s$zrange[1], s$zrange[2], 100 * s$pct_sig, 100 * s$pct_pos)
  w("Share of variance in z: main effects %.1f%%, two-way %.1f%%, three-way+ %.1f%%.",
    100 * s$dz$main, 100 * s$dz$two, 100 * s$dz$three_plus)
  w("Share of variance in conclusion (-1/0/+1): main %.1f%%, two-way %.1f%%, three-way+ %.1f%%.",
    100 * s$dc$main, 100 * s$dc$two, 100 * s$dc$three_plus)
  w("Shapley shares of z variance: %s", paste(sprintf("%s %.1f%%", names(s$dz$shap), 100 * s$dz$shap), collapse = ", "))
  w("Top terms for z:"); print_top <- s$dz$top
  for (i in seq_len(nrow(print_top))) w("- %s: %.1f%%", print_top$term[i], 100 * print_top$share[i])
  w("Baseline conclusion %s; %d cells reach a different conclusion; nearest flips (changes needed):",
    s$base$concl, s$nflip)
  if (nrow(s$flips)) for (i in seq_len(nrow(s$flips))) {
    r <- s$flips[i, ]; w("- %d change(s): %s", r$dist,
      paste(sapply(s$facs, function(f) paste0(f, "=", r[[f]])), collapse = ", "))
  }
  w("")
}
close(con)
cat(readLines(file.path(outdir, "RESULTS.md")), sep = "\n")
