# clubSandwich HTZ joint test and robumeta CR2 interval for every data set. Usage: Rscript htz.R data.csv out.csv
suppressPackageStartupMessages({library(robumeta); library(clubSandwich)})
a <- commandArgs(TRUE); d <- read.csv(a[1]); key <- paste(d$cell, d$rep); done <- 0
con <- file(a[2], "w"); writeLines("cell,rep,htz_p,b,lower,upper", con)
for (g in split(d, factor(key, unique(key)))) {
  r <- tryCatch({
    f <- robu(y ~ x1 + x2 + x3, data = g, studynum = study, var.eff.size = v, small = TRUE)
    c(Wald_test(f, constrain_zero(2:4), vcov = "CR2", test = "HTZ")$p_val, f$reg_table$b.r[2], f$reg_table$CI.L[2], f$reg_table$CI.U[2])
  }, error = function(e) rep(NA, 4))
  writeLines(paste(c(g$cell[1], g$rep[1], sprintf("%.15g", r)), collapse = ","), con)
  done <- done + 1; if (done %% 100 == 0) flush(con)
}
close(con); cat(R.version.string, "robumeta", as.character(packageVersion("robumeta")), "clubSandwich", as.character(packageVersion("clubSandwich")), "\n")
