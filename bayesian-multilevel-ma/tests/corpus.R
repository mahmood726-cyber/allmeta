# Builds the pre-registered corpus (VALIDATION_PROTOCOL.md section 3) as fixtures/corpus.json.
# Usage: Rscript --vanilla corpus.R fixtures/corpus.json
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 1)
library(metafor)
library(metadat)
rowsOf <- function(cluster, es, y, v) {
  ok <- is.finite(y) & is.finite(v) & v > 0
  lapply(which(ok), function(i) list(cluster = as.character(cluster[i]), es = as.character(es[i]), y = unname(y[i]), v = unname(v[i])))
}
K <- dat.konstantopoulos2011
A <- dat.assink2016
B <- escalc(measure = "OR", ai = waward, n1i = wtotal, ci = maward, n2i = mtotal, data = dat.bornmann2007)
C <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.crede2010)
C$es <- ave(seq_len(nrow(C)), C$studyid, FUN = seq_along)
set.seed(20261204)
# S1: true sigma_w = 0, sigma_b = 0.3, v = 0.04; 10 clusters x 3 effects
s1c <- rep(1:10, each = 3); s1u <- rnorm(10, 0, 0.3)
S1y <- 0.2 + s1u[s1c] + rnorm(30, 0, 0.2)
# S2: small k, 3 clusters x 2 effects
s2c <- rep(1:3, each = 2); s2v <- c(0.02, 0.03, 0.025, 0.04, 0.02, 0.05)
S2y <- 0.3 + rnorm(3, 0, 0.2)[s2c] + rnorm(6, 0, 0.1) + rnorm(6, 0, sqrt(s2v))
# S3: single cluster, 12 effects
s3v <- runif(12, 0.01, 0.05); S3y <- 0.25 + rnorm(12, 0, 0.15) + rnorm(12, 0, sqrt(s3v))
# S4: all singletons, 10 clusters
s4v <- runif(10, 0.01, 0.05); S4y <- 0.1 + rnorm(10, 0, 0.2) + rnorm(10, 0, sqrt(s4v))
# S5: k = 2
corpus <- list(
  K = rowsOf(K$district, K$school, K$yi, K$vi),
  A = rowsOf(A$study, A$esid, A$yi, A$vi),
  B = rowsOf(B$study, B$obs, as.numeric(B$yi), B$vi),
  C = rowsOf(C$studyid, C$es, as.numeric(C$yi), C$vi),
  S1 = rowsOf(s1c, rep(1:3, 10), S1y, rep(0.04, 30)),
  S2 = rowsOf(s2c, rep(1:2, 3), S2y, s2v),
  S3 = rowsOf(rep(1, 12), 1:12, S3y, s3v),
  S4 = rowsOf(1:10, rep(1, 10), S4y, s4v),
  S5 = rowsOf(c(1, 1), c(1, 2), c(0.2, 0.4), c(0.02, 0.03))
)
jsonlite::write_json(list(
  versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), metadat = as.character(packageVersion("metadat"))),
  seed = 20261204, corpus = corpus), args[1], digits = NA, auto_unbox = TRUE, pretty = TRUE)
