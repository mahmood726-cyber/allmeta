# Reference for the "Effect sizes from raw values" panel of the converter page (effect-size-converter/dominance.js).
# effsize 0.8.1: cliff.delta (default partitioning algorithm and return.dm = TRUE, unbiased and consistent variance,
# t and normal intervals, two confidence levels), VD.A, cohen.d (pooled, Hedges, Glass; two levels), on seeded data
# sets with and without ties, plus the same quantities from their definitions in base R (dominance matrix).
# Prints one JSON object per line. Run: Rscript dominance-reference.R > out.txt; node dominance-reference-build.mjs out.txt
# EFFSIZE_SRC = the package's R directory when it is not installed.
options(digits = 17, warn = 1)
src <- Sys.getenv("EFFSIZE_SRC")
if (nzchar(src)) { for (f in list.files(src, full.names = TRUE)) source(f); ver <- "0.8.1 (CRAN source)" } else { suppressMessages(library(effsize)); ver <- as.character(packageVersion("effsize")) }
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.nan(v), '"NaN"', ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"'))))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
try1 <- function(expr) { w <- character(0); v <- withCallingHandlers(tryCatch(expr, error = function(e) structure(conditionMessage(e), class = "almerr")), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") }); list(v = v, w = w) }
out("ALMDOMINFO", list(R = R.version.string, effsize = ver))

# ---- data sets (printed, so the JSON carries them) ----
set.seed(20261216)
sets <- list()
add <- function(name, x, y) sets[[name]] <<- list(x = as.numeric(x), y = as.numeric(y))
add("example", c(5, 6, 7, 7, 8, 9, 9, 10, 12, 13), c(3, 4, 5, 6, 6, 7, 7, 8, 9, 10))
for (i in 1:20) { n1 <- sample(3:40, 1); n2 <- sample(3:40, 1); add(paste0("normal", i), round(rnorm(n1, runif(1, -1, 1), runif(1, 0.5, 2)), 3), round(rnorm(n2, 0, 1), 3)) }
for (i in 1:20) { n1 <- sample(4:60, 1); n2 <- sample(4:60, 1); add(paste0("likert", i), sample(1:5, n1, TRUE, prob = c(1, 2, 3, 3, 2)), sample(1:5, n2, TRUE, prob = c(2, 3, 3, 2, 1))) }
for (i in 1:10) { n1 <- sample(2:6, 1); n2 <- sample(2:6, 1); add(paste0("tiny", i), sample(1:6, n1, TRUE), sample(1:6, n2, TRUE)) }
for (i in 1:10) { n1 <- sample(5:30, 1); n2 <- sample(5:30, 1); add(paste0("skew", i), round(rexp(n1, 1), 2), round(rexp(n2, 1.5), 2)) }
for (i in 1:6) { n1 <- sample(3:15, 1); n2 <- sample(3:15, 1); add(paste0("disjoint.high", i), 10 + sample(1:9, n1, TRUE), sample(1:9, n2, TRUE)) }
for (i in 1:4) { n1 <- sample(3:15, 1); n2 <- sample(3:15, 1); add(paste0("disjoint.low", i), sample(1:9, n1, TRUE), 10 + sample(1:9, n2, TRUE)) }
add("touching", c(5, 6, 7, 8), c(1, 2, 3, 5)); add("all.equal", rep(3, 6), rep(3, 8)); add("constant.vs.spread", rep(4, 7), c(1, 2, 4, 4, 6, 9))
add("spread.vs.constant", c(1, 2, 4, 4, 6, 9), rep(4, 7)); add("two.two", c(1, 3), c(2, 4)); add("two.values", c(0, 1, 1, 0, 1, 1, 1), c(0, 0, 1, 0, 0, 1))
add("unbalanced", round(rnorm(200, 0.3), 2), round(rnorm(8), 2)); add("large", round(rnorm(300, 0.2), 1), round(rnorm(250), 1))
add("negative.values", c(-3.5, -1, 0, 2.25, -0.5), c(-2, -2, 1.5, 4, 0, -7)); add("big.numbers", c(1e6 + 1:7), c(1e6 + c(2, 2, 5, 9, 11)))
add("interleaved", seq(1, 19, 2), seq(2, 20, 2)); add("one.outlier", c(1, 2, 3, 4, 100), c(5, 6, 7, 8, 9))
for (n in names(sets)) out("ALMDOMDATA", c(list(set = n), sets[[n]]))

own <- function(x, y, conf, unbiased, normal) {         # definitions, with the dominance matrix
  n1 <- length(x); n2 <- length(y); D <- sign(outer(x, y, "-")); d <- mean(D); dd <- if (abs(d) == 1) d * (n1 * n2 - 1) / (n1 * n2) else d
  di <- rowMeans(D); dj <- colMeans(D); SSR <- sum((D - dd)^2)
  v <- if (unbiased) (n2^2 * sum((di - dd)^2) + n1^2 * sum((dj - dd)^2) - SSR) / (n1 * n2 * (n1 - 1) * (n2 - 1))
       else ((n2 - 1) * sum((di - dd)^2) / (n1 - 1) + (n1 - 1) * sum((dj - dd)^2) / (n2 - 1) + SSR / ((n1 - 1) * (n2 - 1))) / (n1 * n2)
  Z <- if (normal) -qnorm((1 - conf) / 2) else -qt((1 - conf) / 2, n1 + n2 - 2)
  ci <- suppressWarnings(c((dd - dd^3 - Z * sqrt(v) * sqrt((1 - dd^2)^2 + Z^2 * v)) / (1 - dd^2 + Z^2 * v), (dd - dd^3 + Z * sqrt(v) * sqrt((1 - dd^2)^2 + Z^2 * v)) / (1 - dd^2 + Z^2 * v)))
  if (d == 1) ci[2] <- 1; if (d == -1) ci[1] <- -1
  list(estimate = d, lower = ci[1], upper = ci[2], var = v, A = (sum(D > 0) + 0.5 * sum(D == 0)) / (n1 * n2))
}
pick <- function(r) if (inherits(r$v, "almerr")) list(error = as.character(r$v)) else c(list(estimate = r$v$estimate, lower = unname(r$v$conf.int[1]), upper = unname(r$v$conf.int[2]), var = as.numeric(r$v$var), magnitude = as.character(r$v$magnitude)), if (length(r$w)) list(warnings = paste(unique(r$w), collapse = " | ")))
for (n in names(sets)) { x <- sets[[n]]$x; y <- sets[[n]]$y
  for (conf in c(0.95, 0.9)) for (unb in c(TRUE, FALSE)) for (nrm in c(FALSE, TRUE)) {
    rec <- list(set = n, fn = "cliff.delta", conf = conf, unbiased = unb, normal = nrm)
    rec$partition <- pick(try1(cliff.delta(x, y, conf.level = conf, use.unbiased = unb, use.normal = nrm)))
    rec$matrix <- pick(try1(cliff.delta(x, y, conf.level = conf, use.unbiased = unb, use.normal = nrm, return.dm = TRUE)))
    rec$own <- tryCatch(own(x, y, conf, unb, nrm), error = function(e) list(error = conditionMessage(e)))
    out("ALMDOMCALL", rec) }
  a <- try1(VD.A(x, y))
  out("ALMDOMCALL", list(set = n, fn = "VD.A", estimate = if (inherits(a$v, "almerr")) NA_real_ else a$v$estimate, magnitude = if (inherits(a$v, "almerr")) "" else as.character(a$v$magnitude), wilcox = unname(suppressWarnings(wilcox.test(x, y)$statistic)) / (length(x) * length(y))))
  for (conf in c(0.95, 0.99)) for (kind in c("d", "g", "glass")) {
    r <- try1(cohen.d(x, y, pooled = kind != "glass", hedges.correction = kind == "g", conf.level = conf))
    rec <- c(list(set = n, fn = "cohen.d", conf = conf, kind = kind), pick(r)); if (!inherits(r$v, "almerr")) rec$sd <- as.numeric(r$v$sd)
    out("ALMDOMCALL", rec) }
}
cat("ALMDOMDONE\n")
