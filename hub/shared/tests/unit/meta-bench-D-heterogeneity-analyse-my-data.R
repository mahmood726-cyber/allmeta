# Reference values for meta-bench-D-heterogeneity-analyse-my-data.test.mjs. GENERATED: the blocks below are the R scripts
# the "Analyse my data" page exports for the six tables of the test (node <test file> --write-r); only the lines that
# store the result are added. Run: Rscript meta-bench-D-heterogeneity-analyse-my-data.R > ../fixtures/meta-bench-D-heterogeneity-analyse-my-data.json
# (made with metafor 4.8-0 on R 4.5.1 in webR; META_BENCH_OUT=<file> writes the file instead of stdout).
suppressMessages(library(metafor))
q <- function(x) paste0("[", paste(ifelse(is.finite(x), formatC(x, digits = 15, format = "g"), "null"), collapse = ","), "]")
out <- character(0)

# ---- binary
# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("S1", "S2", "S3", "S5", "S6", "S7", "S9")
ai <- c(4, 0, 12, 30, 5, 1, 14); n1i <- c(50, 40, 80, 120, 33, 45, 90); ci <- c(9, 3, 15, 41, 0, 4, 30); n2i <- c(52, 41, 79, 118, 35, 44, 91)
res <- rma(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha", add = 1/2, to = "only0", drop00 = FALSE)

chk <- function(name, r, page, tol = 1e-5) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); invisible(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }
oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), -0.6003836016837831), chk('CI lower', res$ci.lb, -1.1250721059080675), chk('CI upper', res$ci.ub, -0.07569509745949887), chk('tau2', res$tau2, 0), chk('I2 (%)', res$I2, 0, 1e-3))
invisible(0) # if (all(oks)) invisible(sprintf('MATCH %d/%d\n', sum(oks), length(oks))) else invisible(sprintf('MISMATCH %d/%d agree\n', sum(oks), length(oks)))

out <- c(out, paste0('"binary":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))

# ---- continuous
# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("S1", "S2", "S4", "S5", "S7")
m1i <- c(5.1, 4.2, 3.9, 5.5, 6); sd1i <- c(1.2, 1.9, 1.1, 1.6, 2.1); n1i <- c(50, 40, 60, 120, 45); m2i <- c(4.4, 4.6, 3.1, 5.9, 4.8); sd2i <- c(1.4, 1.6, 1.3, 1.9, 1.8); n2i <- c(52, 41, 66, 118, 44)
res <- rma(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha")

chk <- function(name, r, page, tol = 1e-5) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); invisible(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }
oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), 0.2614346975533379), chk('CI lower', res$ci.lb, -0.3053307164066822), chk('CI upper', res$ci.ub, 0.828200111513358), chk('tau2', res$tau2, 0.17434554283060844), chk('I2 (%)', res$I2, 83.62904857802813, 1e-3))
invisible(0) # if (all(oks)) invisible(sprintf('MATCH %d/%d\n', sum(oks), length(oks))) else invisible(sprintf('MISMATCH %d/%d agree\n', sum(oks), length(oks)))

out <- c(out, paste0('"continuous":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))

# ---- correlation
# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("S1", "S2", "S4", "S5", "S7")
ri <- c(0.1, 0.35, 0.2, 0.45, 0.7); ni <- c(50, 40, 60, 120, 45)
res <- rma(measure = "ZCOR", ri = ri, ni = ni, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha")

chk <- function(name, r, page, tol = 1e-5) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); invisible(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }
oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), 0.40293353807016413), chk('CI lower', res$ci.lb, 0.03923056805444747), chk('CI upper', res$ci.ub, 0.7666365080858808), chk('tau2', res$tau2, 0.06397345508068336), chk('I2 (%)', res$I2, 78.30913322938585, 1e-3))
invisible(0) # if (all(oks)) invisible(sprintf('MATCH %d/%d\n', sum(oks), length(oks))) else invisible(sprintf('MISMATCH %d/%d agree\n', sum(oks), length(oks)))

out <- c(out, paste0('"correlation":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))

# ---- proportion
# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("S1", "S2", "S3", "S5", "S7")
xi <- c(4, 0, 12, 30, 45); ni <- c(50, 40, 80, 120, 45)
res <- rma(measure = "PLO", xi = xi, ni = ni, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha", add = 1/2, to = "only0")

chk <- function(name, r, page, tol = 1e-5) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); invisible(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }
oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), -1.1162152965655776), chk('CI lower', res$ci.lb, -5.019316035222293), chk('CI upper', res$ci.ub, 2.7868854420911378), chk('tau2', res$tau2, 8.007301392237085), chk('I2 (%)', res$I2, 97.63930079924967, 1e-3))
invisible(0) # if (all(oks)) invisible(sprintf('MATCH %d/%d\n', sum(oks), length(oks))) else invisible(sprintf('MISMATCH %d/%d agree\n', sum(oks), length(oks)))

out <- c(out, paste0('"proportion":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))

# ---- effse
# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("S1", "S2", "S4", "S6", "S7")
yi <- c(0.3, -0.2, 0.1, -0.4, 0.8)   # analysis scale
vi <- c(0.04000000000000001, 0.09, 0.0625, 0.12249999999999998, 0.07840000000000001)
res <- rma(yi = yi, vi = vi, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha")

chk <- function(name, r, page, tol = 1e-5) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); invisible(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }
oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), 0.15151261283212614), chk('CI lower', res$ci.lb, -0.4031968662177273), chk('CI upper', res$ci.ub, 0.7062220918819796), chk('tau2', res$tau2, 0.11090262654650651), chk('I2 (%)', res$I2, 60.882219441990884, 1e-3))
invisible(0) # if (all(oks)) invisible(sprintf('MATCH %d/%d\n', sum(oks), length(oks))) else invisible(sprintf('MISMATCH %d/%d agree\n', sum(oks), length(oks)))

out <- c(out, paste0('"effse":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))

# ---- orci
# Analyse my data: R script for the analysis shown on the page
# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
lab <- c("S1", "S2", "S5", "S6")
yi <- c(-0.2231435513142097, 0.33647223662121284, -0.35667494393873245, 0.09531017980432493)   # analysis scale (log)
vi <- c(0.05941766944500567, 0.05199264347133455, 0.02947150322346149, 0.09433593988744973)
res <- rma(yi = yi, vi = vi, slab = lab, method = "REML", control = list(threshold = 1e-8, maxiter = 1000), test = "knha")

chk <- function(name, r, page, tol = 1e-5) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); invisible(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }
oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), -0.06346332099417988), chk('CI lower', res$ci.lb, -0.5800973202024153), chk('CI upper', res$ci.ub, 0.4531706782140556), chk('tau2', res$tau2, 0.061608036781797076), chk('I2 (%)', res$I2, 53.84629592147362, 1e-3))
invisible(0) # if (all(oks)) invisible(sprintf('MATCH %d/%d\n', sum(oks), length(oks))) else invisible(sprintf('MISMATCH %d/%d agree\n', sum(oks), length(oks)))

out <- c(out, paste0('"orci":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))

json <- paste0('{"provenance":{"R":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '"},"tables":{', paste(out, collapse = ","), "}}")
o <- Sys.getenv("META_BENCH_OUT"); if (nzchar(o)) writeLines(json, o) else cat(json, "\n")
