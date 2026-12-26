# gmeta exact method for rare events on the studies entered on the allmeta page 'Exact meta-analysis of rare events'.
# Needs the R package gmeta (2.3-1 or later).
library(gmeta)

x <- c(1, 2, 0, 1, 3, 0, 2, 1)   # events, treatment
n <- c(100, 150, 80, 120, 200, 60, 170, 90)   # treatment arm size
y <- c(0, 1, 1, 0, 1, 1, 1, 0)   # events, control
m <- c(100, 150, 80, 120, 200, 60, 170, 90)   # control arm size

fit <- gmeta(cbind(x, n, y, m), gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-4, 4, by = 0.05), ci.level = 0.95)
# log odds ratio: median of the confidence distribution, interval and p-value
fit$combined.mean; fit$combined.ci; fit$pvalue
# adjusted version
fit$combined.mean.adjusted; fit$combined.ci.adjusted; fit$pvalue.adj

# Page results (log odds ratio): median 0.6876572117400236, interval -0.5131810372990191 to 2.1800901674660667, p 0.27115712596025776
# Adjusted: median 0.6124512268100465, interval -0.25178047705394363 to 1.584816099929054, p 0.16885769662640782
# R's uniroot finds every limit to a tolerance of 0.001 on the odds-ratio scale; the page does the same.
