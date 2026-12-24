# Reference for rbug-robu-rve-pins.test.mjs (robumeta 2.1 register rows 6, 16/56 and 18).
# Run: Rscript rbug-robu-rve-pins.R > rbug-robu-rve-pins.json
# Without robumeta installed, set ROBU_SRC to a folder holding robumeta's R/robu.R and corrdat.RData.
if (requireNamespace("robumeta", quietly = TRUE)) {
  robu <- robumeta::robu; data(corrdat, package = "robumeta", envir = environment()); ver <- as.character(packageVersion("robumeta"))
} else {
  src <- Sys.getenv("ROBU_SRC"); source(file.path(src, "robu.R")); load(file.path(src, "corrdat.RData")); ver <- "2.1 (robu.R sourced)"
}
num <- function(x) if (is.finite(x)) sprintf("%.17g", x) else "null"
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
tab <- function(f) sprintf('{"clusters":%d,"effects":%d,"b":%s,"se":%s,"df":%s,"tau2":%s}', as.integer(f$N), as.integer(f$M), vec(f$reg_table$b.r), vec(f$reg_table$SE), vec(f$reg_table$dfs), num(f$mod_info$tau.sq))
csv <- function(d) paste(c(paste(names(d), collapse = ","), apply(d, 1, function(r) paste(trimws(format(r, digits = 17)), collapse = ","))), collapse = "\\n")
d <- corrdat
# Row 6: a covariate that happens to be called studynum.
d$studynum <- (d$studyid %% 31) + 1
wrong <- robu(effectsize ~ studynum, data = d, studynum = studyid, var.eff.size = var, modelweights = "CORR", rho = 0.8, small = TRUE)
d$zz <- d$studynum
right <- robu(effectsize ~ zz, data = d, studynum = studyid, var.eff.size = var, modelweights = "CORR", rho = 0.8, small = TRUE)
t6 <- data.frame(study = d$studyid, yi = sprintf("%.17g", d$effectsize), vi = sprintf("%.17g", d$var), studynum = d$studynum)
# Rows 16/56: one study alone identifies a coefficient (CORR).
d$dm <- as.numeric(d$studyid == unique(d$studyid)[2])
dummy <- suppressWarnings(robu(effectsize ~ dm, data = d, studynum = studyid, var.eff.size = var, modelweights = "CORR", rho = 0.8, small = TRUE))
t16 <- data.frame(study = d$studyid, yi = sprintf("%.17g", d$effectsize), vi = sprintf("%.17g", d$var), dm = d$dm)
# Row 18: one negative variance is accepted by robumeta.
d$v2 <- d$var; d$v2[3] <- -0.03
neg <- suppressWarnings(robu(effectsize ~ 1, data = d, studynum = studyid, var.eff.size = v2, modelweights = "CORR", rho = 0.8, small = TRUE))
cat('{"robumeta_version":"', ver, '","R_version":"', R.version.string, '",',
    '"row6":{"text":"', csv(t6), '","robumeta_covariate_named_studynum":', tab(wrong), ',"robumeta_same_covariate_renamed":', tab(right), '},',
    '"row16":{"text":"', csv(t16), '","robumeta":', tab(dummy), '},',
    '"row18":{"robumeta_with_one_negative_variance":', tab(neg), '}}\n', sep = "")
