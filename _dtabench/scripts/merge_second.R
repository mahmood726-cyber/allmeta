BENCH <- "F:/claude-temp/dtabench/repo/_dtabench"
a <- read.csv(file.path(BENCH, "results/register_repro_second.csv"), stringsAsFactors = FALSE)
d10 <- read.csv(file.path(BENCH, "results/D10_equalvar_models.csv"))
upd <- function(id, status, pv = NULL, rv = NULL, how = NULL, note = NULL) { i <- which(a$id == id); a$status[i] <<- status; if (!is.null(pv)) a$package_value[i] <<- pv; if (!is.null(rv)) a$reference_value[i] <<- rv; if (!is.null(how)) a$how_reference_derived[i] <<- how; if (!is.null(note)) a$note[i] <<- note }
fm <- function(d) paste(paste0(d$model, " AUC ", round(d$AUC, 2)), collapse = "; ")
upd("B25", "reproduced", "ggplot warning at render: Removed 2 rows containing missing values (geom_bar) with xlim(0,1), binwidth 0.03", "no removed rows", "same geom_histogram(binwidth=0.03)+xlim(0,1) layer as plotsesp.R, rendered (the warning is raised at print time, not at ggplot_build; my first test looked at build time and wrongly said not reproduced)", "plotsesp.R lines with xlim(0,1)")
upd("D10", "partly", paste("logistic:", fm(d10[d10$distr == "logistic", ]), "| normal:", fm(d10[d10$distr == "normal", ])), "DS and CIDS AUC lowest by 0.10-0.15 but register says 0.54/0.51 and AIC 370 vs 663",
    "all 8 models, equalvar=TRUE, both distributions, Schneider2017 (150 rows)", "AUC deficit for DS/CIDS reproduced in both distributions (0.62-0.69 vs 0.75-0.79); magnitude smaller than the register's 0.54/0.51; DS/CIDS do NOT have the lowest AIC (DIDS lowest: 658 logistic, 366 normal); 'fixed group...' text of the register not tested")
upd("D9", "reproduced", NULL, NULL, NULL, "package gradient = my transcription of diagmeta.R lines 640-650 (S, dalpha0, dalpha1, dbeta0 -- identical to package source); reference = numDeriv::grad of the optimal-cutoff formula (diagmeta.R line 61) whose value matches the package's optcut (23.878); register's gradient/interval numbers differ from mine because parameters differ, the discrepancy (package gradient ~2x numeric for alpha0, alpha1 with the sign of beta0 flipped) is what is reproduced. Package CI 19.38-28.38 vs delta-method CI from numeric gradient 20.42-27.34 using the package's own covariance block")
upd("D11a", "reproduced", "plot.diagmeta.R:1086 q <- sqrt(qchisq(0.05, 2, lower.tail = FALSE))", "level-dependent quantile", "by reading: the ellipse radius is hard-coded to 0.05 regardless of `level`", "by reading; ran nothing")
upd("D11b", "reproduced", "plot.diagmeta.R:838 ylim = c(0, 1); 3 of 150 study Youden values outside [0,1]", "0 hidden", "computed Sens+Spec-1 per row with the package's incr=0.5 shrinkage", "")
upd("D11c", "reproduced", "plot.diagmeta.R:842 for (s in studlab) with studlab <- x$studlab[o] (line 311): one entry per ROW, so each study's lines() is drawn once per row", "once per study", "by reading", "by reading; ran nothing")
old <- read.csv(file.path(BENCH, "results/register_repro.csv"), stringsAsFactors = FALSE)
old <- old[!old$id %in% a$id, ]
new <- rbind(old, a); write.csv(new, file.path(BENCH, "results/register_repro.csv"), row.names = FALSE)
print(table(new$status)); print(table(a$status)); cat(nrow(new), "rows\n")
