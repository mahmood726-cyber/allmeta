# Reference values for meta-bench-D-heterogeneity-metareg-factors.test.mjs.
# Register of faults reported for R package meta (9.0-0), rows 75, 76, 110-113: meta-regression with a categorical
# moderator and a chosen reference level, a moderator read from the right column, and test = "knha" really applied.
# Every block below is the R script that the meta-regression page's "Categorical moderators" panel exports
# (factor-panel.js rScript) for that input, unchanged, followed by a line collecting the results. So the file checks
# both the page's numbers and the R code it hands to the user (quoted level names included).
# Regenerate the blocks with: node meta-bench-D-heterogeneity-metareg-factors.test.mjs --write-r
# Run: Rscript meta-bench-D-heterogeneity-metareg-factors.R > ../fixtures/meta-bench-D-heterogeneity-metareg-factors.json
# (made with metafor 4.8-0 on R 4.5.1 in webR; META_BENCH_OUT=<file> writes the file instead of stdout).
suppressMessages(library(metafor))
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, js, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), vapply(x, js, "")), collapse = ","), "}"))
  }
  f <- function(v) if (is.character(v)) sprintf("\"%s\"", gsub("\"", "\\\\\"", v)) else if (is.logical(v)) ifelse(is.na(v), "null", ifelse(v, "true", "false")) else ifelse(is.na(v) | !is.finite(v), "null", sprintf("%.17g", v))
  if (length(x) == 1) return(f(x))
  paste0("[", paste(f(x), collapse = ","), "]")
}
OUT<-list()
OUT[["plain|z|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("a", "b", "c"))
))
res <- rma(yi, sei = sei, mods = ~ g, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["plain|z|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("a", "b", "c"))
))
res <- rma(yi, sei = sei, mods = ~ x + g, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["plain|knha|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("a", "b", "c"))
))
res <- rma(yi, sei = sei, mods = ~ g, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["plain|knha|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("a", "b", "c"))
))
res <- rma(yi, sei = sei, mods = ~ x + g, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["plain|adhoc|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("a", "b", "c"))
))
res <- rma(yi, sei = sei, mods = ~ g, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["plain|adhoc|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("a", "b", "c"))
))
res <- rma(yi, sei = sei, mods = ~ x + g, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["refb|z|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("b", "a", "c"))
))
res <- rma(yi, sei = sei, mods = ~ g, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["refb|z|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("b", "a", "c"))
))
res <- rma(yi, sei = sei, mods = ~ x + g, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["refb|knha|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("b", "a", "c"))
))
res <- rma(yi, sei = sei, mods = ~ g, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["refb|knha|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("b", "a", "c"))
))
res <- rma(yi, sei = sei, mods = ~ x + g, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["refb|adhoc|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("b", "a", "c"))
))
res <- rma(yi, sei = sei, mods = ~ g, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["refb|adhoc|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("b", "a", "c"))
))
res <- rma(yi, sei = sei, mods = ~ x + g, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["odd|z|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  grp = factor(c("low dose", "low dose", "low dose", "it's b", "it's b", "it's b", "TRUE", "TRUE", "TRUE"),
    levels = c("it's b", "low dose", "TRUE"))
))
res <- rma(yi, sei = sei, mods = ~ grp, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of grp
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["odd|z|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  grp = factor(c("low dose", "low dose", "low dose", "it's b", "it's b", "it's b", "TRUE", "TRUE", "TRUE"),
    levels = c("it's b", "low dose", "TRUE"))
))
res <- rma(yi, sei = sei, mods = ~ x + grp, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for grp
anova(res, btt = 3:4)   # all coefficients of grp
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["odd|knha|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  grp = factor(c("low dose", "low dose", "low dose", "it's b", "it's b", "it's b", "TRUE", "TRUE", "TRUE"),
    levels = c("it's b", "low dose", "TRUE"))
))
res <- rma(yi, sei = sei, mods = ~ grp, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of grp
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["odd|knha|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  grp = factor(c("low dose", "low dose", "low dose", "it's b", "it's b", "it's b", "TRUE", "TRUE", "TRUE"),
    levels = c("it's b", "low dose", "TRUE"))
))
res <- rma(yi, sei = sei, mods = ~ x + grp, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for grp
anova(res, btt = 3:4)   # all coefficients of grp
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["odd|adhoc|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  grp = factor(c("low dose", "low dose", "low dose", "it's b", "it's b", "it's b", "TRUE", "TRUE", "TRUE"),
    levels = c("it's b", "low dose", "TRUE"))
))
res <- rma(yi, sei = sei, mods = ~ grp, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of grp
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["odd|adhoc|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  grp = factor(c("low dose", "low dose", "low dose", "it's b", "it's b", "it's b", "TRUE", "TRUE", "TRUE"),
    levels = c("it's b", "low dose", "TRUE"))
))
res <- rma(yi, sei = sei, mods = ~ x + grp, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for grp
anova(res, btt = 3:4)   # all coefficients of grp
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["numcat|z|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  dose = factor(c("5", "5", "5", "10", "10", "10", "2.5", "2.5", "2.5"),
    levels = c("10", "2.5", "5"))
))
res <- rma(yi, sei = sei, mods = ~ dose, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of dose
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["numcat|z|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  dose = factor(c("5", "5", "5", "10", "10", "10", "2.5", "2.5", "2.5"),
    levels = c("10", "2.5", "5"))
))
res <- rma(yi, sei = sei, mods = ~ x + dose, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for dose
anova(res, btt = 3:4)   # all coefficients of dose
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["numcat|knha|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  dose = factor(c("5", "5", "5", "10", "10", "10", "2.5", "2.5", "2.5"),
    levels = c("10", "2.5", "5"))
))
res <- rma(yi, sei = sei, mods = ~ dose, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of dose
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["numcat|knha|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  dose = factor(c("5", "5", "5", "10", "10", "10", "2.5", "2.5", "2.5"),
    levels = c("10", "2.5", "5"))
))
res <- rma(yi, sei = sei, mods = ~ x + dose, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for dose
anova(res, btt = 3:4)   # all coefficients of dose
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["numcat|adhoc|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  dose = factor(c("5", "5", "5", "10", "10", "10", "2.5", "2.5", "2.5"),
    levels = c("10", "2.5", "5"))
))
res <- rma(yi, sei = sei, mods = ~ dose, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
anova(res, btt = 2:3)   # all coefficients of dose
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["numcat|adhoc|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  dose = factor(c("5", "5", "5", "10", "10", "10", "2.5", "2.5", "2.5"),
    levels = c("10", "2.5", "5"))
))
res <- rma(yi, sei = sei, mods = ~ x + dose, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for dose
anova(res, btt = 3:4)   # all coefficients of dose
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["two|z|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("c", "a", "b")),
  h = factor(c("u", "v", "u", "v", "u", "v", "u", "v", "u"),
    levels = c("u", "v"))
))
res <- rma(yi, sei = sei, mods = ~ g + h, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 2:3)   # generalised factor for g
anova(res, btt = 2:3)   # all coefficients of g
anova(res, btt = 4)   # all coefficients of h
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["two|z|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("c", "a", "b")),
  h = factor(c("u", "v", "u", "v", "u", "v", "u", "v", "u"),
    levels = c("u", "v"))
))
res <- rma(yi, sei = sei, mods = ~ x + g + h, data = dat, method = "REML", test = "z",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
anova(res, btt = 5)   # all coefficients of h
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["two|knha|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("c", "a", "b")),
  h = factor(c("u", "v", "u", "v", "u", "v", "u", "v", "u"),
    levels = c("u", "v"))
))
res <- rma(yi, sei = sei, mods = ~ g + h, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 2:3)   # generalised factor for g
anova(res, btt = 2:3)   # all coefficients of g
anova(res, btt = 4)   # all coefficients of h
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["two|knha|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("c", "a", "b")),
  h = factor(c("u", "v", "u", "v", "u", "v", "u", "v", "u"),
    levels = c("u", "v"))
))
res <- rma(yi, sei = sei, mods = ~ x + g + h, data = dat, method = "REML", test = "knha",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
anova(res, btt = 5)   # all coefficients of h
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["two|adhoc|false"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("c", "a", "b")),
  h = factor(c("u", "v", "u", "v", "u", "v", "u", "v", "u"),
    levels = c("u", "v"))
))
res <- rma(yi, sei = sei, mods = ~ g + h, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 2:3)   # generalised factor for g
anova(res, btt = 2:3)   # all coefficients of g
anova(res, btt = 4)   # all coefficients of h
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT[["two|adhoc|true"]] <- tryCatch({
dat <- data.frame(list(
  yi  = c(0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05),
  sei = c(0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18),
  x = c(-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58),
  g = factor(c("a", "a", "a", "b", "b", "b", "c", "c", "c"),
    levels = c("c", "a", "b")),
  h = factor(c("u", "v", "u", "v", "u", "v", "u", "v", "u"),
    levels = c("u", "v"))
))
res <- rma(yi, sei = sei, mods = ~ x + g + h, data = dat, method = "REML", test = "adhoc",
           control = list(threshold = 1.44e-12, tol = 1.44e-12, maxiter = 10000))
res
vif(res)   # variance inflation factors
vif(res, btt = 3:4)   # generalised factor for g
anova(res, btt = 3:4)   # all coefficients of g
anova(res, btt = 5)   # all coefficients of h
list(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))
OUT$provenance <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")))
json <- js(OUT)
o <- Sys.getenv("META_BENCH_OUT"); if (nzchar(o)) writeLines(json, o) else cat(json, "\n")
