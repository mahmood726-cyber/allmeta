# E-value reference: EValue package on synthetic inputs. Writes evalue_r.json (inputs and R results).
suppressPackageStartupMessages({library(EValue); library(jsonlite)})
cat("R", as.character(getRversion()), "EValue", as.character(packageVersion("EValue")), "\n")
pt <- function(m) if (is.matrix(m)) as.numeric(m["E-values", "point"]) else as.numeric(m$est.Evalue)
ci <- function(m) {
  v <- if (is.matrix(m)) as.numeric(m["E-values", c("lower", "upper")]) else as.numeric(c(if (!is.null(m$lower.Evalue)) m$lower.Evalue else NA, if (!is.null(m$upper.Evalue)) m$upper.Evalue else NA))
  v <- v[!is.na(v)]; if (length(v)) v[1] else NA_real_
}
cases <- list()
add <- function(...) cases[[length(cases) + 1]] <<- list(...)
for (a in list(c(2, 1.5, 2.7), c(0.6, 0.4, 0.9), c(1.3, 0.9, 1.9), c(3.9, 1.8, 8.7), c(0.25, 0.1, 0.55), c(1.02, 0.98, 1.06))) {
  m <- evalues.RR(a[1], lo = a[2], hi = a[3]); add(measure = "RR", est = a[1], lo = a[2], hi = a[3], point = pt(m), ci = ci(m))
}
for (rare in c(TRUE, FALSE)) for (a in list(c(2.5, 1.6, 3.9), c(0.6, 0.4, 0.9), c(1.2, 0.8, 1.8))) {
  m <- evalues.OR(a[1], lo = a[2], hi = a[3], rare = rare); add(measure = "OR", rare = rare, est = a[1], lo = a[2], hi = a[3], point = pt(m), ci = ci(m))
}
for (rare in c(TRUE, FALSE)) for (a in list(c(0.7, 0.55, 0.9), c(1.8, 1.2, 2.7))) {
  m <- evalues.HR(a[1], lo = a[2], hi = a[3], rare = rare); add(measure = "HR", rare = rare, est = a[1], lo = a[2], hi = a[3], point = pt(m), ci = ci(m))
}
for (a in list(c(0.5, 0.1), c(-0.3, 0.08), c(0.2, 0.15), c(1.1, 0.2))) {
  m <- evalues.MD(a[1], se = a[2]); lo <- a[1] - qnorm(0.975) * a[2]; hi <- a[1] + qnorm(0.975) * a[2]
  # evalues.MD builds the RR limit as exp(0.91*est - 1.78*se) (1.78 = 0.91 * 1.96 rounded); "exact" uses 0.91 * (est - qnorm(.975) * se)
  rr178 <- evalues.RR(exp(0.91 * a[1]), lo = exp(0.91 * a[1] - 1.78 * a[2]), hi = exp(0.91 * a[1] + 1.78 * a[2]))
  rrex <- evalues.RR(exp(0.91 * a[1]), lo = exp(0.91 * lo), hi = exp(0.91 * hi))
  add(measure = "SMD", est = a[1], lo = lo, hi = hi, point = pt(m), ci = ci(m), ci_rr178 = ci(rr178), ci_exact = ci(rrex))
}
# Risk difference: EValue::evalues.RD takes counts. rr_equiv = E-value of the risk ratio p1/p0 (what the page computes).
for (a in list(c(60, 140, 40, 160), c(30, 170, 55, 145), c(120, 380, 80, 420))) {
  n11 <- a[1]; n10 <- a[2]; n01 <- a[3]; n00 <- a[4]; p1 <- n11 / (n11 + n10); p0 <- n01 / (n01 + n00)
  m <- if (p1 >= p0) evalues.RD(n11, n10, n01, n00) else evalues.RD(n01, n00, n11, n10)   # EValue needs RD > 0: relabel the exposure
  rr <- if (p1 >= p0) p1 / p0 else p1 / p0
  mr <- evalues.RR(rr)
  add(measure = "RD", p1 = p1, p0 = p0, rd = p1 - p0, point = pt(m), rr_equiv = pt(mr))
}
write_json(list(version = as.character(packageVersion("EValue")), cases = cases), "evalue_r.json", auto_unbox = TRUE, digits = NA, na = "string")
cat(length(cases), "cases\n")
