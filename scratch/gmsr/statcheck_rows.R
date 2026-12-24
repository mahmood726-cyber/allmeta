source("common.R")
suppressMessages(library(statcheck))
cat("statcheck", as.character(packageVersion("statcheck")), R.version.string, "\n")
sc <- function(txt, ...) { r <- statcheck(txt, messages = FALSE, ...); if (is.null(r)) cat("NO RESULT for:", txt, "\n") else print(as.data.frame(r)[, setdiff(names(r), c("source", "apa_factor"))]); invisible(r) }
row("S1 inequality test statistics", { sc("t(60) > 2.0, p = .047"); sc("t(60) < 2.0, p = .053"); cat("exact p at t=2.0, 1.95, 2.05, df 60:", 2 * pt(-c(2, 1.95, 2.05), 60), "\n"); sc("t(60) > 2.0, p < .05"); sc("t(60) > 2.0, p = .03"); sc("t(60) < 2.0, p = .08"); sc("F(1, 60) > 4.0, p = .049"); sc("t(60) = 2.0, p = .047") })
row("S2 scientific notation p", { sc("t(100) = 4.50, p = 1.8e-5"); cat("true p:", 2 * pt(-4.5, 100), "\n"); sc("t(100) = 4.50, p = .000018"); sc("t(100) = 4.50, p = 1.8E-5"); sc("t(100) = 4.50, p < 1e-4") ; sc("t(100) = 4.50, p = 1.82e-5")})
row("S3 r = 1.00 crashes run", { sc("r(20) = 1.00, p < .001") })
row("S3b crash takes other results with it", { sc(c("t(28) = 2.20, p = .036", "r(20) = 1.00, p < .001", "F(1, 30) = 4.50, p = .042")) })
row("S3c r = -1.00, r = .999, r > 1", { sc("r(20) = .999, p < .001"); sc("r(20) = -1.00, p < .001"); sc("r(20) = 1.20, p < .001") })
row("S4 t = 0.0, p = 1.00", { sc("t(30) = 0.0, p = 1.00"); sc("t(30) = 0.00, p = 1.00"); sc("t(30) = 0.0, p = .99"); sc("t(30) = 0.0, p > .99"); sc("F(1, 30) = 0.00, p = 1.00"); sc("t(30) = 0.01, p = .99") })
row("S5 'non-directional' triggers one-tailed correction", {
  a <- "We used a non-directional test. t(30) = 2.05, p = .025"; b <- "We used a two-sided test. t(30) = 2.05, p = .025"; c <- "This was not a one-tailed test. t(30) = 2.05, p = .025"; d <- "Unidirectional flow was seen. t(30) = 2.05, p = .025"; e <- "The effect was bidirectional. t(30) = 2.05, p = .025"
  for (x in list(a, b, c, d, e)) { cat("--", x, "\n"); sc(x, OneTailedTxt = TRUE) }
  cat("extract_1tail regex:\n"); print(statcheck:::extract_1tail) })
row("S6 d() and R2() parsed as chi-square", { sc("d(28) = 0.50, p = .01"); sc("R2(3) = .25, p = .01"); sc("Cohen's d(28) = 0.50, p = .01"); sc("b(28) = 0.50, p = .01"); sc("B(28) = 0.50, p = .01"); sc("W(28) = 0.50, p = .01"); sc("U(28) = 12.50, p = .01"); sc("H(2) = 7.50, p = .02"); sc("G2(2) = 7.50, p = .02"); sc("The model fit, R2(3) = .25, p = .01") })
row("S7 plus sign becomes minus", { sc("F(1, 20) = +4.50, p = .047"); sc("t(20) = +2.20, p = .040"); sc("t(20) = 2.20, p = .040"); sc("F(1, 20) = 4.50, p = .047"); sc("t(20) = ~2.20, p = .040"); sc("t(20) = *2.20, p = .040") })
row("S8 progress bar length(text)", { cat("length(text) in the statcheck namespace:", length(get("text", envir = asNamespace("statcheck"))), "\n"); r <- statcheck(c("t(28) = 2.20, p = .036", "t(28) = 2.20, p = .036", "t(28) = 2.20, p = .036")); print(nrow(r)) })
# extras
row("SX1 thousands separator, Unicode minus, df with decimals, chi2 with N", { sc("t(1,234) = 2.20, p = .028"); sc("F(1, 1,234) = 4.50, p = .034"); sc("t(28) = \u22122.20, p = .036"); sc("t(27.5) = 2.20, p = .036"); sc("\u03c72(2, N = 150) = 7.50, p = .024"); sc("chi2(2) = 7.50, p = .024"); sc("X2(2) = 7.50, p = .024"); sc("Z = 1.96, p = .05"); sc("z = -1.96, p = .050") })
row("SX2 p = .05 and ns handling, p = .000, p > 1", { sc("t(28) = 2.05, p = .05"); sc("t(28) = 2.05, ns"); sc("t(28) = 5.20, p = .000"); sc("t(28) = 5.20, p < .000"); sc("t(28) = 0.50, p = 1.2"); sc("t(28) = 2.05, p = 0.05"); sc("t(28) = 2.20, p = .04") })
row("SX3 Q tests and F with df1 as l/I", { sc("Q(5) = 12.50, p = .029"); sc("Qb(2) = 7.50, p = .024"); sc("Qw(12) = 20.10, p = .065"); sc("F(l, 20) = 4.50, p = .047"); sc("F(I, 20) = 4.50, p = .047") })
row("SX4 rounding edge: p reported at boundary of rounded statistic", { sc("t(60) = 2.0, p = .050"); sc("t(60) = 2.0, p = .056"); sc("t(60) = 2.0, p = .045"); sc("t(60) = 2.00, p = .0500"); sc("t(60) = -2.0, p = .045"); sc("r(60) = -.25, p = .050"); sc("r(60) = .25, p = .050") })
row("SX5 one-tailed whole-run option and decision errors", { sc("t(30) = 1.80, p = .041", OneTailedTests = TRUE); sc("t(30) = 1.80, p = .041"); sc("t(30) = -1.80, p = .041", OneTailedTests = TRUE); sc("F(1, 30) = 3.24, p = .041", OneTailedTests = TRUE); sc("\u03c72(1) = 3.24, p = .036", OneTailedTests = TRUE) })
row("SX6 huge statistic / zero df / negative F", { sc("t(30) = 250.00, p < .001"); sc("F(1, 30) = -4.50, p = .042"); sc("t(0) = 2.20, p = .036"); sc("\u03c72(0) = 7.50, p = .024"); sc("F(0, 30) = 4.50, p = .042"); sc("r(0) = .50, p = .04") })
sessionInfo()
