# Row 1 simulation: null HIER data, sampling SE 0.001-0.01; same data multiplied by 100; original vs patched robu.
if (!exists("HERE")) HERE <- Sys.getenv("ROBU_HERE", "/host/work"); source(file.path(HERE,"load_pkgs.R")); source(file.path(HERE,"patch.R"))
NREP <- as.integer(Sys.getenv("NREP", "1000")); TAU <- as.numeric(Sys.getenv("SIMTAU", "0")); set.seed(20261224)
cat("design: 20 studies, 1-5 effects each, sampling SE uniform 0.001-0.01, tau = omega =", TAU, ", NREP =", NREP, "\n")
res <- matrix(NA, NREP, 8); colnames(res) <- c("p_orig","p_orig_x100","p_fix","p_fix_x100","se_orig","se_orig_x100_resc","se_fix","zeroSE")
for (r in 1:NREP) {
  m <- 20; kj <- sample(1:5, m, replace=TRUE); k <- sum(kj); st <- rep(1:m, kj)
  se <- runif(k, 0.001, 0.01); v <- se^2
  y <- rep(rnorm(m, 0, TAU), kj) + rnorm(k, 0, TAU) + rnorm(k, 0, se)   # true mean 0; tau = omega = TAU
  d <- data.frame(st, y, v); d2 <- data.frame(st, y = 100*y, v = 1e4*v)
  f <- function(fun, dd) tryCatch(suppressWarnings(fun(y ~ 1, data=dd, studynum=st, var.eff.size=v, modelweights="HIER", small=TRUE)$reg_table), error=function(e) NULL)
  a <- f(robu, d); b <- f(robu, d2); c1 <- f(robu_fix, d); c2 <- f(robu_fix, d2)
  if (is.null(a) || is.null(b) || is.null(c1) || is.null(c2)) next
  res[r,] <- c(a$prob, b$prob, c1$prob, c2$prob, a$SE, b$SE/100, c1$SE, as.numeric(a$SE == 0))
}
ok <- !is.na(res[, "se_fix"]); cat("replicates fitted:", sum(ok), "of", NREP, "\n")
rej <- function(p) mean(ifelse(is.na(p), TRUE, p < 0.05))   # NaN p (SE = 0) counted as a rejection would overstate; report both
cat(sprintf("false-positive rate at 5%% (NaN p excluded): original %.3f | original x100 %.3f | patched %.3f | patched x100 %.3f\n",
  mean(res[ok,"p_orig"] < 0.05, na.rm=TRUE), mean(res[ok,"p_orig_x100"] < 0.05, na.rm=TRUE), mean(res[ok,"p_fix"] < 0.05, na.rm=TRUE), mean(res[ok,"p_fix_x100"] < 0.05, na.rm=TRUE)))
cat("original: share of replicates with SE exactly 0 / p NaN:", mean(res[ok,"zeroSE"]), "/", mean(is.na(res[ok,"p_orig"])), "\n")
cat("median ratio original SE / patched SE:", median(res[ok,"se_orig"]/res[ok,"se_fix"]), " min:", min(res[ok,"se_orig"]/res[ok,"se_fix"]), "\n")
cat("max |x100 SE rescaled / patched SE - 1| (original):", max(abs(res[ok,"se_orig_x100_resc"]/res[ok,"se_fix"] - 1)), "\n")
write.csv(res, file.path(HERE, paste0("sim_row1_result_tau", TAU, ".csv")), row.names=FALSE)
cat("DONE sim_row1.R\n")
