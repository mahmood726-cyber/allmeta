# Reference for exact-rare-events: the REAL R code of gmeta 2.3-1 (gmeta.exact.indiv / gmeta.exact.combine / .Estimates),
# sourced unchanged from the CRAN mirror (cran/gmeta, R/gmeta.r). Only BiasedUrn's two functions, which are compiled C++
# and absent from webR, are replaced by exact enumeration of Fisher's noncentral hypergeometric distribution.
# (BiasedUrn itself stops its tail sums at precision 1e-7; the enumeration is exact, so values can differ by about 1e-7.)
args <- commandArgs(TRUE)
src <- "/gm/gmeta.r"
if (!file.exists(src)) stop("gmeta.r not mounted")
.fnch_w <- function(m1, m2, n, odds) {
  lo <- max(0, n - m2); hi <- min(n, m1); xs <- lo:hi
  lw <- lchoose(m1, xs) + lchoose(m2, n - xs) + xs * log(odds)
  w <- exp(lw - max(lw)); list(xs = xs, p = w / sum(w))
}
dFNCHypergeo <- function(x, m1, m2, n, odds, precision = 1e-7) {
  r <- .fnch_w(m1, m2, n, odds); out <- numeric(length(x))
  for (i in seq_along(x)) out[i] <- if (x[i] %in% r$xs) r$p[match(x[i], r$xs)] else 0
  out
}
pFNCHypergeo <- function(x, m1, m2, n, odds, precision = 1e-7, lower.tail = TRUE) {
  r <- .fnch_w(m1, m2, n, odds); out <- numeric(length(x))
  for (i in seq_along(x)) { v <- sum(r$p[r$xs <= x[i]]); out[i] <- if (lower.tail) v else 1 - v }
  out
}
source(src)
sets <- list(
  list(id = "rosi8", x = c(1,2,0,1,3,0,2,1), n = c(100,150,80,120,200,60,170,90), y = c(0,1,1,0,1,1,1,0), m = c(100,150,80,120,200,60,170,90)),
  list(id = "zeros", x = c(0,0,1,0,2), n = c(50,60,70,40,90), y = c(1,0,0,2,1), m = c(50,60,70,40,90)),
  list(id = "unequal", x = c(3,1,2,5,0,2), n = c(200,80,120,400,60,100), y = c(5,2,1,9,2,3), m = c(210,90,110,390,70,95)),
  list(id = "small4", x = c(1,0,2,1), n = c(30,25,40,35), y = c(0,2,1,3), m = c(32,25,38,36)),
  list(id = "twoStudy", x = c(2,4), n = c(60,90), y = c(5,7), m = c(62,88)),
  list(id = "balanced10", x = c(2,3,1,4,2,1,3,2,5,1), n = rep(120,10), y = c(4,6,3,7,5,2,6,4,9,3), m = rep(120,10))
)
grid <- seq(-4, 4, by = 0.05)
out <- list()
for (s in sets) {
  gmi <- cbind(s$x, s$n, s$y, s$m)
  dm <- as.matrix(cbind(gmi[,1], gmi[,3], gmi[,2], gmi[,4], gmi[,1] + gmi[,3]))
  colnames(dm) <- c("x","y","N","M","x+y")
  for (lvl in c(0.95, 0.90)) {
    set.seed(1)
    d <- gmeta.exact.indiv(dm, grid, lvl)
    r <- gmeta.exact.combine(d, NULL, grid, lvl, 100, FALSE)
    xs <- .Estimates(dm[,1:4])
    out[[length(out) + 1]] <- list(id = s$id, level = lvl, x = s$x, n = s$n, y = s$y, m = s$m,
      weight = as.numeric(r$weight), or_hat = xs$or.hat, pt_hat = as.numeric(xs$pt.hat), pc_hat = as.numeric(xs$pc.hat),
      mean = r$combined.mean, ci = as.numeric(r$combined.ci), pvalue = r$pvalue,
      mean_adj = r$combined.mean.adjusted, ci_adj = as.numeric(r$combined.ci.adjusted), pvalue_adj = r$pvalue.adj,
      indiv_ci = lapply(seq_len(nrow(r$individual.cis)), function(i) as.numeric(r$individual.cis[i,])),
      indiv_med = as.numeric(r$individual.medians))
  }
}
w <- function(v) { if (is.null(v)) "null" else if (is.list(v)) { if (!is.null(names(v))) paste0("{", paste0('"', names(v), '":', sapply(v, w), collapse = ","), "}") else paste0("[", paste(sapply(v, w), collapse = ","), "]") } else if (is.character(v)) paste0('"', v, '"') else if (length(v) == 1 && !is.na(v) && is.infinite(v)) (if (v > 0) '"Inf"' else '"-Inf"') else if (length(v) == 1) { if (is.na(v)) "null" else formatC(v, digits = 17, format = "g") } else paste0("[", paste(sapply(v, w), collapse = ","), "]") }
cat("##JSON##", w(out), "##END##\n", sep = "")
