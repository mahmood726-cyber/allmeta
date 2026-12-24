## nma-pro-v2-contribution-r-validation.R - R reference for the "evidence contribution" table of NMA Pro (nma-pro-v2).
## The page reports, for each treatment-versus-reference contrast, the share of every direct comparison, from the absolute
## GLS study weights summed per direct comparison (hat-matrix row, column-normalised to 100 %). R reference:
##   netmeta::netcontrib(netmeta(..., common = TRUE), method = "randomwalk")   and   method = "shortestpath"
## (netmeta 3.4-0; the percentages are 100 * x$common[<contrast>, <direct comparison>]).
## Networks: the Senn 2013 diabetes data (28 rows, one three-arm study given as three contrasts), two star networks, and
## 8 generated two-arm networks (5 to 8 treatments, tree + extra edges + repeat studies), set.seed(20261224).
## Base R + netmeta only (no jsonlite).   Rscript nma-pro-v2-contribution-r-validation.R > nma-pro-v2-contribution-r-validation.json
suppressPackageStartupMessages(library(netmeta))
set.seed(20261224)
g <- function(x) formatC(x, digits = 15, format = "g")
js <- function(x) paste0('"', x, '"')
senn <- read.csv(Sys.getenv("SENN_CSV", "nma-pro-v2/tests/fixtures/nmapro3-senn2013-full.csv"))
nets <- list(senn = list(d = data.frame(study = senn$study, t1 = senn$treat1, t2 = senn$treat2, y = senn$yi, se = senn$sei), ref = "plac"))
for (s in c("star1", "star2")) {
  k <- if (s == "star1") 6 else 9
  d <- data.frame(study = paste0("S", 1:k), t1 = rep(c("B", "C", "D"), length.out = k), t2 = "A", y = round(rnorm(k, 0, 0.3), 3), se = round(runif(k, 0.1, 0.3), 3))
  nets[[s]] <- list(d = d, ref = "A")
}
for (s in 1:8) {
  nt <- sample(5:8, 1); tr <- LETTERS[1:nt]
  edges <- lapply(2:nt, function(i) c(tr[sample(1:(i - 1), 1)], tr[i]))
  extra <- sample(2:5, 1); for (e in 1:extra) edges[[length(edges) + 1]] <- sample(tr, 2)
  edges <- c(edges, edges[sample(seq_along(edges), sample(2:4, 1))])
  d <- data.frame(study = paste0("S", seq_along(edges)), t1 = sapply(edges, `[`, 1), t2 = sapply(edges, `[`, 2), y = round(rnorm(length(edges), 0, 0.4), 3), se = round(runif(length(edges), 0.08, 0.35), 3))
  nets[[paste0("gen", s)]] <- list(d = d, ref = "A")
}
out <- character(0)
for (nm in names(nets)) {
  d <- nets[[nm]]$d; ref <- nets[[nm]]$ref
  net <- netmeta(d$y, d$se, d$t1, d$t2, d$study, common = TRUE, random = FALSE, reference.group = ref)
  mats <- character(0)
  for (m in c("randomwalk", "shortestpath")) {
    nc <- tryCatch(netcontrib(net, method = m), error = function(e) NULL)
    if (is.null(nc)) { mats <- c(mats, paste0(js(m), ":null")); next }
    M <- nc$common
    rows <- paste0(js(rownames(M)), ":[", apply(M, 1, function(r) paste(g(100 * r), collapse = ",")), "]")
    mats <- c(mats, paste0(js(m), ':{"rows":', "[", paste(js(rownames(M)), collapse = ","), '],"cols":[', paste(js(colnames(M)), collapse = ","), '],"pct":[',
      paste(apply(M, 1, function(r) paste0("[", paste(g(100 * r), collapse = ","), "]")), collapse = ","), "]}"))
  }
  out <- c(out, paste0('{"id":', js(nm), ',"reference":', js(ref), ',"data":{"study":[', paste(js(d$study), collapse = ","), '],"t1":[', paste(js(d$t1), collapse = ","),
    '],"t2":[', paste(js(d$t2), collapse = ","), '],"y":[', paste(g(d$y), collapse = ","), '],"se":[', paste(g(d$se), collapse = ","), ']},', paste(mats, collapse = ","), "}"))
}
cat("{\"_reference\":\"", R.version.string, ", netmeta ", as.character(packageVersion("netmeta")), "\",\n\"networks\":[\n", paste(out, collapse = ",\n"), "\n]}\n", sep = "")
