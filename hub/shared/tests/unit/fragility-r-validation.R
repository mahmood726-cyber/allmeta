## fragility-r-validation.R - the fragility page against the CRAN package itself:
## fragility::frag.ma (fragility 2.0, Lin & Chu) with its defaults (method = "DL", test = "z",
## drop00 = FALSE, alpha = 0.05, mod.dir = "both"), every pooled fit by metafor::rma.uni.
## For each data set and each of OR, RR, RD: original pooled estimate and CI, direction text,
## FI, FQ and the full modification path (study, control change, treatment change).
## Data: the page example, 11 published 2x2 data sets (metadat), 4 constructed edge cases (identical arms;
## too few participants) and 60 simulated sets (k = 2..8, zero cells included).
## Needs metafor, metadat and fragility. Where fragility is not installed, set FRAGILITY_SRC to the
## R/ folder of its CRAN source (github.com/cran/fragility): frag.ma.R is sourced from there.
##   Rscript fragility-r-validation.R [part 1..5] > fragility-r-validation.json
suppressPackageStartupMessages({ library(metafor); library(metadat) })
if (!requireNamespace("fragility", quietly = TRUE)) {
  src <- Sys.getenv("FRAGILITY_SRC"); stopifnot(nzchar(src)); source(file.path(src, "frag.ma.R"))
} else frag.ma <- fragility::frag.ma
g <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 16, format = "g"))
arr <- function(x) if (is.null(x)) "[]" else paste0("[", paste(g(x), collapse = ","), "]")
sets <- list()
add <- function(id, e1, n1, e0, n0) { ok <- is.finite(e1) & is.finite(n1) & is.finite(e0) & is.finite(n0); sets[[id]] <<- list(e1 = e1[ok], n1 = n1[ok], e0 = e0[ok], n0 = n0[ok]) }
add("page example", c(12, 8, 15, 20, 9), c(120, 95, 150, 200, 88), c(24, 18, 30, 35, 19), c(118, 97, 148, 198, 90))
with(dat.bcg, add("dat.bcg", tpos, tpos + tneg, cpos, cpos + cneg))
with(dat.hine1989, add("dat.hine1989", ai, n1i, ci, n2i))
with(dat.li2007, add("dat.li2007[1:8]", ai[1:8], n1i[1:8], ci[1:8], n2i[1:8]))
with(dat.dorn2007[1:8, ], add("dat.dorn2007[1:8]", x.a, n.a, x.p, n.p))
with(dat.yusuf1985[dat.yusuf1985$table == "6", ][1:8, ], add("dat.yusuf1985/6[1:8]", ai, n1i, ci, n2i))
with(dat.yusuf1985[dat.yusuf1985$table == "10", ][1:8, ], add("dat.yusuf1985/10[1:8]", ai, n1i, ci, n2i))
with(dat.collins1985b, add("dat.collins1985b/pre-eclampsia", pre.xti, pre.nti, pre.xci, pre.nci))
with(dat.nielweise2007[1:9, ], add("dat.nielweise2007[1:9]", ai, n1i, ci, n2i))
with(dat.linde2005[1:10, ], add("dat.linde2005[1:10]", ai, n1i, ci, n2i))
with(dat.egger2001[1:10, ], add("dat.egger2001[1:10]", ai, n1i, ci, n2i))
with(dat.lee2004[1:8, ], add("dat.lee2004[1:8]", ai, n1i, ci, n2i))
## non-significant, arms identical: the two directions tie
add("symmetric", c(10, 12, 7), c(100, 110, 60), c(10, 12, 7), c(100, 110, 60))
add("symmetric small", c(3, 2), c(20, 18), c(3, 2), c(20, 18))
## too few participants for any set of changes to reach significance
add("tiny", c(1, 0), c(2, 1), c(1, 1), c(2, 1))
add("tiny 2", c(1, 1), c(2, 2), c(1, 1), c(2, 2))
set.seed(20261215)
for (s in 1:60) {
  k <- sample(2:8, 1); n1 <- sample(15:250, k, TRUE); n0 <- pmax(10, round(n1 * runif(k, 0.7, 1.3)))
  p0 <- runif(1, 0.02, 0.5); or <- exp(rnorm(1, c(-0.9, 0.9, -0.4, 0)[1 + s %% 4], 0.2))
  p1 <- p0 * or / (1 - p0 + p0 * or)
  add(sprintf("sim%02d", s), rbinom(k, n1, p1), n1, rbinom(k, n0, p0), n0)
}
arg <- suppressWarnings(as.integer(commandArgs(trailingOnly = TRUE)[1])); if (is.na(arg)) arg <- suppressWarnings(as.integer(Sys.getenv("RH_PART", "")))
ids <- names(sets); if (!is.na(arg)) ids <- if (arg == 5) c("symmetric", "symmetric small", "tiny", "tiny 2") else setdiff(ids[seq_along(ids) %% 4 == arg %% 4], c("symmetric", "symmetric small", "tiny", "tiny 2"))
if (is.na(arg)) cat("{\"_reference\":\"", R.version.string, ", fragility ", if (requireNamespace("fragility", quietly = TRUE)) as.character(packageVersion("fragility")) else "2.0 (CRAN source)",
    ", metafor ", as.character(packageVersion("metafor")), ", metadat ", as.character(packageVersion("metadat")), "\",\n\"cases\":[\n", sep = "")
first <- TRUE
for (id in ids) for (m in c("OR", "RR", "RD")) {
  d <- sets[[id]]
  f <- tryCatch(suppressWarnings(frag.ma(e0 = d$e0, n0 = d$n0, e1 = d$e1, n1 = d$n1, measure = m)), error = function(e) conditionMessage(e))
  cat(if (first && is.na(arg)) "" else if (first) "" else ",\n", "{\"id\":\"", id, "\",\"measure\":\"", m, "\",\"e1\":", arr(d$e1), ",\"n1\":", arr(d$n1), ",\"e0\":", arr(d$e0), ",\"n0\":", arr(d$n0), sep = "")
  if (is.character(f)) cat(",\"error\":\"", gsub("\"", "'", f), "\"}", sep = "")
  else cat(",\"est\":", g(f$est.ori), ",\"ci\":", arr(as.numeric(f$ci.ori)), ",\"pval\":", g(f$pval.ori), ",\"dir\":\"", f$dir, "\",\"FI\":", g(f$FI), ",\"FQ\":", g(f$FQ),
           ",\"sid\":", arr(f$sid.iter), ",\"g0\":", arr(f$g0.mod.iter), ",\"g1\":", arr(f$g1.mod.iter), "}", sep = "")
  first <- FALSE
}
if (is.na(arg)) cat("\n]}\n") else cat(",\n")
