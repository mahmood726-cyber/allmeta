# Reference values for correlation-ma's converter (conv-core.js) from psychmeta::convert_es(output_es = "r").
# Rscript p17-conv-reference.R > p17-conv-reference.json   (psychmeta 2.7.0; the committed JSON was produced in
# webR 0.5.5 with psychmeta's CRAN source, as for p17-hs-reference.R).
suppressPackageStartupMessages(library(psychmeta))
set.seed(20261217)
j <- function(x) sprintf("%.17g", x)
out <- character()
row <- function(type, es, a, b = NA, r, n) out <<- c(out, sprintf("{\"type\":\"%s\",\"es\":%s,\"a\":%s,\"b\":%s,\"r\":%s,\"n\":%s}", type, j(es), j(a), if (is.na(b)) "null" else j(b), j(r), j(n)))
tv <- c(round(rnorm(25, 0, 3), 2), 0, 40, -0.01); tdf <- c(sample(3:500, 25, TRUE), 10, 2000, 18)
x <- convert_es(es = tv, input_es = "t", output_es = "r", df1 = tdf); for (i in seq_along(tv)) row("t", tv[i], tdf[i], NA, x$r[i], x$n[i])
Fv <- c(round(rexp(25, 0.2), 2), 0, 900); Fdf <- c(sample(3:500, 25, TRUE), 30, 2000)
x <- convert_es(es = Fv, input_es = "F", output_es = "r", df1 = 1, df2 = Fdf); for (i in seq_along(Fv)) row("F", Fv[i], Fdf[i], NA, x$r[i], x$n[i])
dv <- c(round(rnorm(25, 0, 0.8), 2), 0, 3.5, -2); n1 <- c(sample(4:300, 25, TRUE), 10, 15, 200); n2 <- c(sample(4:300, 25, TRUE), 10, 40, 8)
x <- convert_es(es = dv, input_es = "d", output_es = "r", n1 = n1, n2 = n2); for (i in seq_along(dv)) row("d2", dv[i], n1[i], n2[i], x$r[i], x$n[i])
dN <- c(round(rnorm(15, 0, 0.8), 2)); NN <- sample(8:600, 15, TRUE)
x <- suppressMessages(convert_es(es = dN, input_es = "d", output_es = "r", n1 = NN)); for (i in seq_along(dN)) row("dN", dN[i], NN[i], NA, x$r[i], x$n[i])
cat("{\"psychmeta\":\"", as.character(packageVersion("psychmeta")), "\",\"cases\":[\n", paste(out, collapse = ",\n"), "\n]}\n", sep = "")
