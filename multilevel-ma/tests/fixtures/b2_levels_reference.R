# Reference values for multilevel-ma/levels-engine.js (three-level likelihood fits,
# likelihood-ratio tests of each level, level-specific I^2, information criteria, t inference).
# Run from this folder:  Rscript b2_levels_reference.R   (writes b2_levels_reference.json)
# Generated in the cloud with R 4.5 (webR) + metafor 4.8-0 + metadat. jsonlite is not used
# (unavailable in that webR); JSON is written by hand with 17 significant digits.
suppressPackageStartupMessages(library(metafor))
# Tight nlminb first; if it reports non-convergence, BFGS with a tight reltol.
ctrls <- list(list(optimizer = "nlminb", rel.tol = 1e-12, iter.max = 5000, eval.max = 10000),
              list(optimizer = "nlminb", rel.tol = 1e-10, iter.max = 5000, eval.max = 10000),
              list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-14, maxit = 10000))
used <- character(0)
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else
  if (is.infinite(x)) "null" else formatC(x, digits = 17, format = "g")
str <- function(x) paste0('"', gsub('"', '\\\\"', x), '"')
obj <- function(lst) paste0("{", paste0(str(names(lst)), ":", unlist(lst), collapse = ","), "}")
arr <- function(v) paste0("[", paste(v, collapse = ","), "]")

example <- read.csv(text = "1,0.35,0.12
1,0.28,0.11
1,0.40,0.14
2,0.18,0.09
2,0.22,0.10
3,0.50,0.15
3,0.48,0.14
3,0.55,0.17
4,0.10,0.08
5,0.25,0.11
5,0.30,0.13
6,0.42,0.13
6,0.38,0.14", header = FALSE, col.names = c("cluster", "yi", "sei"))
example$vi <- example$sei^2
example$unit <- seq_len(nrow(example))

kon <- dat.konstantopoulos2011
bor <- escalc(measure = "OR", ai = waward, n1i = wtotal, ci = maward, n2i = mtotal, data = dat.bornmann2007)
ass <- dat.assink2016
# A design whose between-cluster variance is estimated on the zero boundary: the first
# 40 rows of dat.assink2016 with each study's mean effect removed and the grand mean added.
bnd <- ass[ass$study <= 6, ]
bnd$yi <- bnd$yi - ave(bnd$yi, bnd$study) + mean(bnd$yi)

sets <- list(
  list(id = "page_example", d = example, cl = "cluster", un = "unit"),
  list(id = "dat.konstantopoulos2011", d = kon, cl = "district", un = "school"),
  list(id = "dat.assink2016", d = ass, cl = "study", un = "esid"),
  list(id = "dat.bornmann2007_logOR", d = bor, cl = "study", un = "obs"),
  list(id = "synthetic_zero_between", d = bnd, cl = "study", un = "esid")
)

# dfs is passed only with test = "t": supplying dfs makes rma.mv use t inference.
fitone <- function(d, method, sigma2, test = "z") {
  for (i in seq_along(ctrls)) {
    f <- tryCatch(if (test == "t") rma.mv(yi, vi, random = ~ 1 | cl / un, data = d, method = method, sigma2 = sigma2,
                         test = "t", dfs = "contain", control = ctrls[[i]]) else
                  rma.mv(yi, vi, random = ~ 1 | cl / un, data = d, method = method, sigma2 = sigma2,
                         control = ctrls[[i]]), error = function(e) NULL)
    if (!is.null(f)) { used <<- c(used, i); return(f) }
  }
  stop("no optimiser converged")
}
i2 <- function(f, d) {
  W <- diag(1 / d$vi); X <- matrix(1, nrow(d), 1)
  P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
  typical <- (f$k - f$p) / sum(diag(P))
  100 * c(f$sigma2, sum(f$sigma2)) / (sum(f$sigma2) + typical)
}
fs <- function(f) { s <- fitstats(f); list(logLik = num(s[1]), deviance = num(s[2]), AIC = num(s[3]), BIC = num(s[4]), AICc = num(s[5]), parms = num(f$parms)) }

out <- character(0)
for (s in sets) {
  d <- s$d; d$cl <- factor(d[[s$cl]]); d$un <- d[[s$un]]
  d <- d[is.finite(d$yi) & is.finite(d$vi), ]
  methods <- character(0)
  for (m in c("REML", "ML")) {
    full <- fitone(d, m, c(NA, NA)); fullt <- fitone(d, m, c(NA, NA), test = "t")
    nob <- fitone(d, m, c(0, NA)); now <- fitone(d, m, c(NA, 0))
    a1 <- anova(full, nob); a2 <- anova(full, now)
    I <- i2(full, d)
    model <- function(f) obj(c(list(mu = num(coef(f)), se = num(f$se), zval = num(f$zval), pval = num(f$pval),
      ci_lb = num(f$ci.lb), ci_ub = num(f$ci.ub), sigma2_between = num(f$sigma2[1]), sigma2_within = num(f$sigma2[2])), fs(f)))
    methods <- c(methods, paste0(str(m), ":", obj(list(
      full = model(full), no_between = model(nob), no_within = model(now),
      t = obj(list(df = num(fullt$ddf), tval = num(fullt$zval), pval = num(fullt$pval), ci_lb = num(fullt$ci.lb), ci_ub = num(fullt$ci.ub))),
      lrt_between = obj(list(LRT = num(a1$LRT), pval = num(a1$pval))),
      lrt_within = obj(list(LRT = num(a2$LRT), pval = num(a2$pval))),
      I2 = obj(list(between = num(I[1]), within = num(I[2]), total = num(I[3]))),
      QE = obj(list(Q = num(full$QE), df = num(full$k - full$p), pval = num(full$QEp)))
    ))))
  }
  rows <- arr(sprintf('{"cluster":%s,"y":%s,"v":%s}', str(as.character(d$cl)), sapply(d$yi, num), sapply(d$vi, num)))
  out <- c(out, paste0('{"id":', str(s$id), ',"k":', nrow(d), ',"clusters":', nlevels(droplevels(d$cl)),
    ',"rows":', rows, ',', paste(methods, collapse = ","), "}"))
}
json <- paste0('{"generator":"b2_levels_reference.R","R":', str(R.version.string), ',"metafor":',
  str(as.character(packageVersion("metafor"))), ',"control":"nlminb rel.tol=1e-12, else 1e-10, else optim BFGS reltol=1e-14","cases":[\n',
  paste(out, collapse = ",\n"), "\n]}\n")
writeLines(json, "b2_levels_reference.json")
cat("wrote", length(out), "cases; control used per fit:", table(used), "\n")
