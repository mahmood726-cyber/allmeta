# rve-meta HIER working model: archived R reference (robumeta 2.1, robu(modelweights = "HIER")).
# Cases: robumeta's own hierdat example (and its intercept-only model), corrdat with two
# moderators, and 40 random data sets (3-25 clusters, 1-6 effects each, 0-2 moderators, a mix of
# tau2/omega2 sizes), each fitted with small = TRUE (CR2 + Satterthwaite df).
# Output per case: the design rows (cluster, yi, vi, X incl. intercept) and b, SE, df, tau2, omega2.
# Run (R with robumeta installed): Rscript rve-hier-r-validation.R > rve-hier-r-validation.json
# Without robumeta, set ROBU_SRC to a directory holding robumeta's R/robu.R and data/*.RData.
if (requireNamespace("robumeta", quietly = TRUE)) {
  robu <- robumeta::robu; data(hierdat, corrdat, package = "robumeta", envir = environment())
  ver <- as.character(packageVersion("robumeta"))
} else {
  src <- Sys.getenv("ROBU_SRC"); source(file.path(src, "robu.R"))
  load(file.path(src, "hierdat.RData")); load(file.path(src, "corrdat.RData")); ver <- "2.1 (robu.R sourced)"
}
num <- function(x) sprintf("%.17g", x)
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
case <- function(name, formula, d, study, var) {
  d$..study <- d[[study]]; d$..var <- d[[var]]
  f <- robu(formula, data = d, studynum = ..study, var.eff.size = ..var, modelweights = "HIER", small = TRUE)
  mf <- model.frame(formula, d); X <- model.matrix(formula, mf); y <- model.response(mf)
  rows <- vapply(seq_len(nrow(X)), function(i) sprintf('{"cluster":"%s","yi":%s,"vi":%s,"X":%s}',
    as.character(d$..study[i]), num(y[i]), num(d$..var[i]), vec(X[i, ])), "")
  sprintf('{"name":"%s","rows":[%s],"b":%s,"se":%s,"df":%s,"tau2":%s,"omega2":%s}', name, paste(rows, collapse = ","),
    vec(f$reg_table$b.r), vec(f$reg_table$SE), vec(f$reg_table$dfs), num(f$mod_info$tau.sq), num(f$mod_info$omega.sq))
}
cases <- c(
  case("hierdat-example", effectsize ~ binge + followup + sreport + age, hierdat, "studyid", "var"),
  case("hierdat-intercept", effectsize ~ 1, hierdat, "studyid", "var"),
  case("corrdat-two-moderators", effectsize ~ males + binge, corrdat, "studyid", "var"))
set.seed(20261214)
for (r in 1:40) {
  m <- sample(3:25, 1); kj <- sample(1:6, m, replace = TRUE); k <- sum(kj)
  tau <- c(0, 0.05, 0.3)[1 + r %% 3]; om <- c(0, 0.1, 0.4)[1 + (r %/% 3) %% 3]
  st <- rep(sprintf("S%02d", 1:m), kj)
  x1 <- rnorm(k); x2 <- rep(rbinom(m, 1, 0.5), kj)
  v <- runif(k, 0.005, 0.2)
  y <- 0.3 + 0.2 * x1 + rep(rnorm(m, 0, tau), kj) + rnorm(k, 0, om) + rnorm(k, 0, sqrt(v))
  d <- data.frame(st, y = round(y, 4), v = round(v, 5), x1 = round(x1, 3), x2)
  nmod <- r %% 3
  fo <- list(y ~ 1, y ~ x1, y ~ x1 + x2)[[nmod + 1]]
  if (m <= nmod + 1) fo <- y ~ 1
  res <- tryCatch(case(sprintf("rand%02d", r), fo, d, "st", "v"), error = function(e) NULL)
  if (!is.null(res)) cases <- c(cases, res)
}
cat('{"source":"robumeta::robu(modelweights = \\"HIER\\", small = TRUE)","robumeta_version":"', ver, '","R_version":"', R.version.string,
    '","cases":[', paste(cases, collapse = ","), ']}\n', sep = "")
