# p-uniform on the p-curve page against the puniform package itself, on many more inputs than the 8 pinned fixtures.
#
# Run:  Rscript puniform-source-check.R > puniform-source-check.json
#   with puniform installed, or with PUNIFORM_SRC pointing at the package's R/ folder (CRAN source, version 0.2.8;
#   method "P" uses no compiled code). The second form is how the repo's bundled webR ran it.
#
# The page calls the estimator as puniform(yi = z, vi = 1, alpha = .05, side = "right", method = "P") with
# z = qnorm(p/2, lower.tail = FALSE). Two runs per case: the package as shipped (bisection tolerance 1e-4) and with the
# tolerance set to 1e-12, which is what the page uses.
src <- Sys.getenv("PUNIFORM_SRC")
if (nzchar(src)) {
  for (f in setdiff(list.files(src, pattern = "[.]R$"), c("RcppExports.R", "zzz.R", "data.R"))) source(file.path(src, f))
  ver <- "0.2.8 (R sources)"
} else { suppressMessages(library(puniform)); ver <- as.character(packageVersion("puniform")); bisect <- puniform:::bisect }
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x) || !is.finite(x)) "null" else format(x, digits = 17)
vec <- function(x) paste0("[", paste(sapply(x, num), collapse = ","), "]")
run <- function(p) {
  z <- qnorm(p / 2, lower.tail = FALSE)   # not qnorm(1 - p/2), which is Inf below p ~ 1e-16
  r <- tryCatch(suppressWarnings(puniform(yi = z, vi = rep(1, length(z)), alpha = .05, side = "right", method = "P", plot = FALSE)), error = function(e) NULL)
  if (is.null(r)) return("null")
  sprintf('{"est":%s,"ci_lb":%s,"ci_ub":%s,"L0":%s,"pval0":%s}', num(r$est), num(r$ci.lb), num(r$ci.ub), num(r$L.0), num(r$pval.0))
}
set.seed(20261215)
cases <- list()
add <- function(id, p) cases[[length(cases) + 1]] <<- list(id = id, p = signif(p, 6))
for (k in c(1, 2, 3, 5, 8, 12, 20, 40, 100, 101, 150)) {
  add(sprintf("null (flat), k = %d", k), runif(k, 0, 0.05))
  add(sprintf("true effect z = 2.5, k = %d", k), { p <- numeric(0); while (length(p) < k) { x <- 2 * pnorm(-abs(rnorm(4 * k, 2.5))); p <- c(p, x[x < 0.05]) }; p[1:k] })
  add(sprintf("strong effect z = 4, k = %d", k), { p <- numeric(0); while (length(p) < k) { x <- 2 * pnorm(-abs(rnorm(4 * k, 4))); p <- c(p, x[x < 0.05]) }; p[1:k] })
  add(sprintf("just significant, k = %d", k), runif(k, 0.04, 0.05))
}
add("tiny p-values", c(1e-12, 1e-20, 1e-8, 1e-15, 1e-30))
add("mixed with one extreme", c(0.04, 0.03, 0.049, 1e-100, 0.02))
add("extreme p (z above 38)", c(1e-320, 1e-300, 1e-310))
add("all identical", rep(0.01, 7))
add("page default", c(0.001, 0.003, 0.002, 0.008, 0.012, 0.004, 0.006, 0.001, 0.017, 0.005, 0.009, 0.002))
tolDefault <- formals(bisect)$tol
out <- character(0)
for (cs in cases) {
  formals(bisect)$tol <- tolDefault; if (!nzchar(src)) assignInNamespace("bisect", bisect, "puniform"); a <- run(cs$p)
  formals(bisect)$tol <- 1e-12;      if (!nzchar(src)) assignInNamespace("bisect", bisect, "puniform"); b <- run(cs$p)
  out <- c(out, sprintf('  {"id":"%s","p":%s,"default_tol":%s,"tol_1e12":%s}', cs$id, vec(cs$p), a, b))
}
cat(sprintf('{"R":"%s","puniform":"%s","cases":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), ver, paste(out, collapse = ",\n")))
