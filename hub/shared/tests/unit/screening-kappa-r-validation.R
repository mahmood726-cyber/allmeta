# prisma-screen and screen: Cohen's kappa between two reviewers, against irr::kappa2 (irr 0.85, unweighted).
# irr is not in the bundled webR library: when it is not installed, kappa2.R is sourced from the CRAN
# source tree (git clone https://github.com/cran/irr; IRR_SRC, default /host/cran/irr).
# 60 cases: 2, 3 and 4 categories, n 2 to 400, balanced and very unbalanced margins, perfect agreement,
# total disagreement (kappa < 0), a category used by one reviewer only. One-category cases (kappa is 0/0;
# irr returns NaN) are listed with kappa null.
# Run: Rscript screening-kappa-r-validation.R > screening-kappa-r-validation.json
if (!requireNamespace("irr", quietly = TRUE)) { source(file.path(Sys.getenv("IRR_SRC", "/host/cran/irr"), "R", "kappa2.R")); ver <- "0.85 (CRAN source)" } else { kappa2 <- irr::kappa2; ver <- as.character(packageVersion("irr")) }
set.seed(931)
cats <- c("include", "exclude", "maybe", "duplicate")
num <- function(x) if (is.finite(x)) sprintf("%.17g", x) else "null"
case <- function(name, a, b) {
  k <- suppressWarnings(kappa2(data.frame(a, b), weight = "unweighted"))
  sprintf('{"name":"%s","r1":[%s],"r2":[%s],"n":%d,"agree":%d,"kappa":%s}', name, paste0('"', a, '"', collapse = ","), paste0('"', b, '"', collapse = ","),
          length(a), sum(a == b), num(k$value))
}
out <- character(0)
for (i in 1:48) {
  nc <- sample(2:4, 1); n <- sample(c(2:12, 20, 50, 150, 400), 1); pr <- rexp(nc)^sample(1:3, 1)
  a <- sample(cats[1:nc], n, TRUE, pr); flip <- runif(n) < runif(1, 0, 0.6)
  b <- ifelse(flip, sample(cats[1:nc], n, TRUE, rev(pr)), a)
  out <- c(out, case(paste0("rand", i), a, b))
}
out <- c(out, case("perfect-2cat", rep(c("include", "exclude"), c(7, 30)), rep(c("include", "exclude"), c(7, 30))))
out <- c(out, case("total-disagreement", rep(c("include", "exclude"), 10), rep(c("exclude", "include"), 10)))
out <- c(out, case("one-reviewer-one-category", rep("exclude", 12), c(rep("exclude", 9), rep("include", 3))))
out <- c(out, case("category-used-by-one-reviewer", c(rep("include", 5), rep("exclude", 15)), c(rep("include", 4), rep("maybe", 3), rep("exclude", 13))))
out <- c(out, case("two-records", c("include", "exclude"), c("include", "exclude")))
out <- c(out, case("rare-include", c(rep("exclude", 396), rep("include", 4)), c(rep("exclude", 394), "include", "include", rep("exclude", 2), "include", "include")))
out <- c(out, case("fifty-fifty-chance", rep(c("include", "exclude"), 20), rep(c("include", "include", "exclude", "exclude"), 10)))
out <- c(out, case("one-category-both", rep("exclude", 9), rep("exclude", 9)))
out <- c(out, case("one-category-include", rep("include", 2), rep("include", 2)))
for (i in 1:3) { n <- sample(30:90, 1); a <- sample(cats[1:3], n, TRUE); out <- c(out, case(paste0("independent", i), a, sample(cats[1:3], n, TRUE))) }
cat(sprintf('{"R":"%s","irr":"%s","cases":[\n%s\n]}\n', R.version.string, ver, paste(out, collapse = ",\n")))
