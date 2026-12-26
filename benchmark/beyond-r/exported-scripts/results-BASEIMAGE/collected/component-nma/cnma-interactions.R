# Component network meta-analysis with interaction terms, as shown on the allmeta component-nma page
library(netmeta)
d <- data.frame(
  studlab = c("Abel 2001", "Abel 2001", "Abel 2001", "Baker 2004", "Cruz 2008", "Cruz 2008", "Cruz 2008", "Cruz 2008", "Cruz 2008", "Cruz 2008", "Dahl 2010", "Evans 2012", "Evans 2012", "Evans 2012", "Ford 2015", "Gray 2017", "Hale 2019"),
  treat1 = c("drug", "drug+exercise", "drug+exercise", "exercise", "drug", "exercise", "drug+exercise", "exercise", "drug+exercise", "drug+exercise", "drug+education", "education", "exercise+education", "exercise+education", "drug+exercise", "drug+exercise+education", "drug"),
  treat2 = c("placebo", "placebo", "drug", "placebo", "placebo", "placebo", "placebo", "drug", "drug", "exercise", "drug", "placebo", "placebo", "education", "exercise", "placebo", "placebo"),
  TE = c(-0.32, -0.5, -0.18, 0.1, -0.25, -0.22, -0.47, 0.03, -0.22, -0.25, -0.12, -0.08, -0.31, -0.23, -0.35, -0.95, -0.75),
  seTE = c(0.212, 0.224, 0.235, 0.187, 0.245, 0.255, 0.265, 0.255, 0.265, 0.274, 0.212, 0.235, 0.235, 0.245, 0.2, 0.219, 0.205))
additive <- discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = "placebo")
C <- additive$C.matrix
C <- createC(C, comb.ia = "drug+exercise")
full <- discomb(TE, seTE, treat1, treat2, studlab, data = d, C.matrix = C)
print(full)
# test of the interaction terms: difference of the two Q statistics
Q <- additive$Q.additive - full$Q.additive; c(Q = Q, df = 1, p = pchisq(Q, 1, lower.tail = FALSE))
