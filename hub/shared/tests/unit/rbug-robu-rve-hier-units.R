# rve-meta HIER model in small units: reference for rbug-robu-rve-hier-units.test.mjs.
# robumeta 2.1 takes the inverse square root of the HIER adjustment matrices with a fixed cut-off
# (eigenvalue < 1e-10 -> 0). Those eigenvalues carry the squared units of the variances, so the
# cut-off bites when total variances are around 1e-5 or smaller. The reference here is the same
# function with the cut-off made relative to the largest eigenvalue of each block
# (eigenval < 1e-12 * max(abs(eigenval))); it is checked below to equal robumeta 2.1 at scale 1
# and to be invariant to the unit. robumeta 2.1's own output at each scale is recorded as "robu21".
# Run: Rscript rbug-robu-rve-hier-units.R > rbug-robu-rve-hier-units.json
# Without robumeta installed, set ROBU_SRC to a folder holding robumeta's R/robu.R, hierdat.RData, corrdat.RData.
if (requireNamespace("robumeta", quietly = TRUE)) {
  robu <- robumeta::robu; data(hierdat, corrdat, package = "robumeta", envir = environment())
  ver <- as.character(packageVersion("robumeta"))
} else {
  src <- Sys.getenv("ROBU_SRC"); source(file.path(src, "robu.R"))
  load(file.path(src, "hierdat.RData")); load(file.path(src, "corrdat.RData")); ver <- "2.1 (robu.R sourced)"
}
tx <- deparse(robu, width.cutoff = 500L)
stopifnot(sum(grepl("eigenval < 10^-10", tx, fixed = TRUE)) == 3)
robu_rel <- eval(parse(text = gsub("eigenval < 10^-10", "eigenval < 1e-12 * max(abs(eigenval))", tx, fixed = TRUE)))
environment(robu_rel) <- environment(robu)
num <- function(x) if (is.finite(x)) sprintf("%.17g", x) else "null"
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
fit <- function(fun, fo, d) tryCatch(suppressWarnings(fun(fo, data = d, studynum = st, var.eff.size = v, modelweights = "HIER", small = TRUE)), error = function(e) NULL)
tab <- function(f) if (is.null(f)) "null" else sprintf('{"b":%s,"se":%s,"df":%s,"tau2":%s,"omega2":%s}', vec(f$reg_table$b.r), vec(f$reg_table$SE), vec(f$reg_table$dfs), num(f$mod_info$tau.sq), num(f$mod_info$omega.sq))
case <- function(name, fo, d, scales) {
  base <- fit(robu, fo, d); rel1 <- fit(robu_rel, fo, d)
  stopifnot(identical(base$reg_table$SE, rel1$reg_table$SE), identical(base$reg_table$dfs, rel1$reg_table$dfs))
  X <- model.matrix(fo, d)
  rows <- vapply(seq_len(nrow(X)), function(i) sprintf('{"cluster":"%s","yi":%s,"vi":%s,"X":%s}', as.character(d$st[i]), num(d$y[i]), num(d$v[i]), vec(X[i, ])), "")
  per <- vapply(scales, function(s) { ds <- d; ds$y <- d$y * s; ds$v <- d$v * s^2
    sprintf('{"scale":%s,"relative":%s,"robu21":%s}', num(s), tab(fit(robu_rel, fo, ds)), tab(fit(robu, fo, ds))) }, "")
  sprintf('{"name":"%s","rows":[%s],"scale1":%s,"scaled":[%s]}', name, paste(rows, collapse = ","), tab(base), paste(per, collapse = ","))
}
sc <- c(0.1, 0.01, 0.006, 0.004, 0.001, 1e-6, 100)
h <- data.frame(st = hierdat$studyid, y = hierdat$effectsize, v = hierdat$var, hierdat[c("binge", "followup", "sreport", "age")])
cc <- data.frame(st = corrdat$studyid, y = corrdat$effectsize, v = corrdat$var, corrdat[c("males", "binge")])
cases <- c(case("hierdat-example", y ~ binge + followup + sreport + age, h, sc), case("hierdat-intercept", y ~ 1, h, sc),
           case("corrdat-two-moderators", y ~ males + binge, cc, sc))
# Data already in small units: sampling SE 0.001-0.01 (variances 1e-6 to 1e-4), 20 clusters.
set.seed(20261224)
for (r in 1:6) {
  m <- 20; kj <- sample(1:5, m, replace = TRUE); k <- sum(kj); st <- rep(sprintf("S%02d", 1:m), kj)
  se <- runif(k, 0.001, 0.01); x1 <- round(rnorm(k), 3)
  y <- 0.004 * x1 + rep(rnorm(m, 0, 0.0005), kj) + rnorm(k, 0, 0.0005) + rnorm(k, 0, se)
  d <- data.frame(st, y = signif(y, 6), v = signif(se^2, 6), x1)
  fo <- if (r %% 2) y ~ 1 else y ~ x1
  f0 <- fit(robu_rel, fo, d); if (is.null(f0)) next
  X <- model.matrix(fo, d); d100 <- d; d100$y <- d$y * 100; d100$v <- d$v * 1e4
  rows <- vapply(seq_len(nrow(X)), function(i) sprintf('{"cluster":"%s","yi":%s,"vi":%s,"X":%s}', as.character(d$st[i]), num(d$y[i]), num(d$v[i]), vec(X[i, ])), "")
  cases <- c(cases, sprintf('{"name":"small-units-%d","rows":[%s],"scale1":null,"scaled":[{"scale":1,"relative":%s,"robu21":%s},{"scale":100,"relative":%s,"robu21":%s}]}',
    r, paste(rows, collapse = ","), tab(f0), tab(fit(robu, fo, d)), tab(fit(robu_rel, fo, d100)), tab(fit(robu, fo, d100))))
}
# One cluster alone identifies a coefficient: the adjustment matrix of that cluster is rank-deficient.
# robumeta 2.1 drops the null direction (with a 'NaNs produced' warning) and returns the generalised-inverse result.
cc$dm <- as.numeric(cc$st == unique(cc$st)[2])
d1 <- fit(robu, y ~ dm, cc); d2 <- fit(robu_rel, y ~ dm, cc)
X <- model.matrix(y ~ dm, cc)
rows <- vapply(seq_len(nrow(X)), function(i) sprintf('{"cluster":"%s","yi":%s,"vi":%s,"X":%s}', as.character(cc$st[i]), num(cc$y[i]), num(cc$v[i]), vec(X[i, ])), "")
dummy <- sprintf('{"name":"one-cluster-dummy","rows":[%s],"robu21":%s,"relative":%s}', paste(rows, collapse = ","), tab(d1), tab(d2))
cat('{"source":"robumeta::robu(modelweights = \\"HIER\\", small = TRUE); relative = same function, eigenvalue cut-off 1e-12 * largest eigenvalue of the block","robumeta_version":"', ver,
    '","R_version":"', R.version.string, '","cases":[', paste(cases, collapse = ","), '],"dummy":', dummy, '}\n', sep = "")
