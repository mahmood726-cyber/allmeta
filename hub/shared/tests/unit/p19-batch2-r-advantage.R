# Section 7 evidence: what netmeta 3.7.0 does on the inputs used by the page's advantage tests. Prints only.
suppressPackageStartupMessages(library(netmeta))
cat("netmeta", as.character(packageVersion("netmeta")), "\n")
fitC <- function(A, B, te, se) {
  trts <- sort(unique(c(A, B)))
  tokens <- lapply(trts, function(t) if (t == "control") character() else strsplit(t, "+", fixed = TRUE)[[1]])
  comps <- sort(unique(unlist(tokens)))
  C <- matrix(0, length(trts), length(comps), dimnames = list(trts, comps))
  for (i in seq_along(tokens)) for (a in tokens[[i]]) C[i, a] <- 1
  suppressWarnings(discomb(te, se, A, B, studlab = seq_along(te), C.matrix = C, inactive = "control", sm = "MD",
                           common = TRUE, random = TRUE))
}
cat("== A1: additivity test p-value, strongly non-additive input\n")
x <- fitC(c("a", "b", "a+b", "a+b"), rep("control", 4), c(0, 0, 1.5, 1.5), rep(0.1, 4))
cat(sprintf("Q.diff = %.17g df.Q.diff = %d pval.Q.diff = %.17g ; pchisq(Q.diff, df, lower.tail = FALSE) = %.17g\n",
            x$Q.diff, x$df.Q.diff, x$pval.Q.diff, pchisq(x$Q.diff, x$df.Q.diff, lower.tail = FALSE)))
cat(sprintf("pval.Q.additive = %.17g ; upper tail = %.17g\n", x$pval.Q.additive, pchisq(x$Q.additive, x$df.Q.additive, lower.tail = FALSE)))
cat("== A2: degenerate requests on the tiny input\n")
y <- fitC(c("a", "b", "a+b", "a+c", "c", "b+c", "a+b+c"), rep("control", 7),
          c(-0.40, -0.30, -0.65, -0.55, -0.20, -0.45, -0.80), c(0.12, 0.15, 0.13, 0.16, 0.18, 0.14, 0.20))
show1 <- function(label, expr) { r <- tryCatch(expr, error = function(e) paste("ERROR:", conditionMessage(e)))
  if (is.character(r)) cat(label, "->", r, "\n") else cat(label, "-> TE.random =", format(r$te, digits = 17), " seTE.random =",
    format(r$se, digits = 17), " statistic =", format(r$z), " pval =", format(r$p), "\n") }
nc <- function(q) { o <- netcomplex(y, q); list(te = o$Comb.random, se = o$seComb.random, z = o$statistic.Comb.random, p = o$pval.Comb.random) }
ncp <- function(a, b) { o <- netcomparison(y, a, b, nchar.comps = 666); list(te = o$TE.random, se = o$seTE.random, z = o$statistic.random, p = o$pval.random) }
show1("netcomplex 'control' (no active component)", nc("control"))
show1("netcomparison 'a+b' vs 'b+a' (identical sides)", ncp("a+b", "b+a"))
show1("netcomplex 'a+a' (repeated component)", nc("a+a"))
show1("netcomplex 'a' (reference)", nc("a"))
z <- fitC(c("drug+exercise", "drug", "exercise", "drug+education", "drug+exercise+education", "exercise+education", "drug", "drug+exercise"),
          c("control", "control", "control", "control", "control", "control", "exercise", "drug"),
          c(-0.45, -0.30, -0.20, -0.40, -0.55, -0.30, -0.12, -0.18), c(0.12, 0.10, 0.11, 0.14, 0.15, 0.13, 0.10, 0.11))
o <- tryCatch(netcomplex(z, "dru"), error = function(e) NULL)
cat("netcomplex 'dru' (prefix of drug) ->", if (is.null(o)) "ERROR" else paste("accepted as", o$complex, "TE.random =", format(o$Comb.random, digits = 17)), "\n")
o2 <- netcomplex(z, "drug"); cat("netcomplex 'drug' -> TE.random =", format(o2$Comb.random, digits = 17), "\n")
