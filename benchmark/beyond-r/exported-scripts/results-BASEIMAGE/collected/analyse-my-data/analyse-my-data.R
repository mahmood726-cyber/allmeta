# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("Aronson 1948", "Ferguson & Simes 1949", "Rosenthal 1960", "Hart & Sutherland 1977", "Frimodt-Moller 1973", "Stein & Aronson 1953", "Vandiviere 1973", "Madras 1980", "Coetzee & Berjak 1968", "Rosenthal 1961", "Comstock 1974", "Comstock & Webster 1969", "Comstock 1976")
ai <- c(4, 6, 3, 62, 33, 180, 8, 505, 29, 17, 186, 5, 27); n1i <- c(123, 306, 231, 13598, 5069, 1541, 2545, 88391, 7499, 1716, 50634, 2498, 16913); ci <- c(11, 29, 11, 248, 47, 372, 10, 499, 45, 65, 141, 3, 29); n2i <- c(139, 303, 220, 12867, 5808, 1451, 629, 88391, 7277, 1665, 27338, 2341, 17854)
res <- rma(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha", add = 1/2, to = "only0", drop00 = FALSE)
print(res)
predict(res, transf = exp)
forest(res, atransf = exp)
