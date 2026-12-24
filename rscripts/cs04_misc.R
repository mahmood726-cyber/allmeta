PRELUDE <- "# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists(\"/host/rh/load_cs.R\")) { source(\"/host/rh/load_cs.R\")
} else { suppressPackageStartupMessages({library(metafor); library(clubSandwich); library(robumeta); library(nlme)}); data(corrdat, package=\"robumeta\"); data(hierdat, package=\"robumeta\") }
options(width=220, digits=7)
sg <- function(x) format(signif(as.numeric(x),6))
"
if (file.exists("/host/scratch/rscripts/_prelude.R")) source("/host/scratch/rscripts/_prelude.R") else eval(parse(text=PRELUDE))
dat <- metadat::dat.konstantopoulos2011; set.seed(3); dat$z <- rnorm(nrow(dat)); dat$g <- factor(sample(c("a","b","c"), nrow(dat), TRUE))
show <- function(tag, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e)), warning=function(w) paste("WARNING:", conditionMessage(w))); cat("\n--", tag, "--\n"); print(r); invisible(r) }
cat("===== 1. EDT ignores null_constant =====\n")
f <- rma.mv(yi, vi, mods=~z+g, random=~1|district/school, data=dat)
for (nc in c(0, 0.5, 5)) { w <- Wald_test(f, constraints=constrain_zero(3:4), vcov="CR2", null_constant=nc, test="All"); cat("null_constant =", nc, ":", paste(w$test, sg(w$Fstat), sep="=", collapse="  "), "\n") }
cat("\n===== 2. Wald q=1 against coef_test (F should be t^2, HTZ df = Satterthwaite df) =====\n")
ct <- coef_test(f, vcov="CR2"); w <- Wald_test(f, constraints=constrain_zero(2), vcov="CR2", test="All")
cat("t^2 =", sg(ct$tstat[2]^2), " df_Satt =", sg(ct$df_Satt[2]), " p =", sg(ct$p_Satt[2]), "\n"); print(as.data.frame(w))
cat("\n===== 3. Row-order invariance (rows shuffled so clusters are not contiguous) =====\n")
set.seed(11); o <- sample(nrow(dat)); d2 <- dat[o,]
for (ty in c("CR0","CR1","CR2","CR3")) {
  a <- coef_test(rma.mv(yi, vi, mods=~z+g, random=~1|district/school, data=dat), vcov=ty, test="All")
  b <- coef_test(rma.mv(yi, vi, mods=~z+g, random=~1|district/school, data=d2), vcov=ty, test="All")
  a1 <- coef_test(rma(yi, vi, mods=~z+g, data=dat), vcov=ty, cluster=dat$district, test="All")
  b1 <- coef_test(rma(yi, vi, mods=~z+g, data=d2), vcov=ty, cluster=d2$district, test="All")
  a2 <- coef_test(rma(yi, vi, mods=~z+g, data=dat, weights=1/sqrt(vi)), vcov=ty, cluster=dat$district, test="All")
  b2 <- coef_test(rma(yi, vi, mods=~z+g, data=d2, weights=1/sqrt(vi)), vcov=ty, cluster=d2$district, test="All")
  mx <- function(a,b) max(abs(unlist(a[c("SE","df_Satt","p_Satt","p_saddle")])/unlist(b[c("SE","df_Satt","p_Satt","p_saddle")])-1))
  cat(ty, " max rel diff: rma.mv", sg(mx(a,b)), " rma.uni", sg(mx(a1,b1)), " rma.uni user weights", sg(mx(a2,b2)), "\n") }
r1 <- robu(effectsize ~ males + college, data=corrdat, studynum=studyid, var.eff.size=var, modelweights="CORR", small=TRUE)
set.seed(5); cd2 <- corrdat[sample(nrow(corrdat)),]
r2 <- robu(effectsize ~ males + college, data=cd2, studynum=studyid, var.eff.size=var, modelweights="CORR", small=TRUE)
for (ty in c("CR0","CR2","CR3")) { a <- coef_test(r1, vcov=ty); b <- coef_test(r2, vcov=ty); cat("robu CORR", ty, "sorted:", sg(a$SE), sg(a$df_Satt), "| shuffled:", sg(b$SE), sg(b$df_Satt), "\n") }
h1 <- robu(effectsize ~ binge, data=hierdat, studynum=studyid, var.eff.size=var, modelweights="HIER", small=TRUE)
set.seed(6); hd2 <- hierdat[sample(nrow(hierdat)),]
h2 <- robu(effectsize ~ binge, data=hd2, studynum=studyid, var.eff.size=var, modelweights="HIER", small=TRUE)
for (ty in c("CR0","CR2","CR3")) { a <- coef_test(h1, vcov=ty); b <- coef_test(h2, vcov=ty); cat("robu HIER", ty, "sorted:", sg(a$SE), sg(a$df_Satt), "| shuffled:", sg(b$SE), sg(b$df_Satt), "\n") }
cat("robu's own SE/df sorted vs shuffled:", sg(r1$reg_table$SE), sg(r1$reg_table$dfs), "|", sg(r2$reg_table$SE), sg(r2$reg_table$dfs), "\n")
cat("\n===== 4. Missing values =====\n")
dn <- dat; dn$yi[c(3,17,40)] <- NA; dn$z[c(5,22)] <- NA
fu <- rma(yi, vi, mods=~z, data=dn); dc <- dn[complete.cases(dn[c("yi","vi","z")]),]; fc <- rma(yi, vi, mods=~z, data=dc)
a <- show("rma.uni NA rows, cluster full length", coef_test(fu, vcov="CR2", cluster=dn$district))
b <- show("rma.uni complete-case refit", coef_test(fc, vcov="CR2", cluster=dc$district))
show("rma.uni NA rows, cluster already trimmed", coef_test(fu, vcov="CR2", cluster=dc$district))
fm <- rma.mv(yi, vi, mods=~z, random=~1|district/school, data=dn); fmc <- rma.mv(yi, vi, mods=~z, random=~1|district/school, data=dc)
show("rma.mv NA rows, default cluster", coef_test(fm, vcov="CR2")); show("rma.mv complete-case", coef_test(fmc, vcov="CR2"))
show("rma.mv NA rows, cluster full length", coef_test(fm, vcov="CR2", cluster=dn$district))
dk <- dat; dk$district[c(2,9)] <- NA
show("NA in cluster variable, rma.uni", coef_test(rma(yi, vi, mods=~z, data=dk), vcov="CR2", cluster=dk$district))
show("subset= in rma.uni, cluster full length", coef_test(rma(yi, vi, mods=~z, data=dat, subset=year>1980), vcov="CR2", cluster=dat$district))
show("subset= in rma.mv, cluster full length", coef_test(rma.mv(yi, vi, mods=~z, random=~1|district/school, data=dat, subset=year>1980), vcov="CR2", cluster=dat$district))
dns <- dn; fs <- rma.mv(yi, vi, mods=~z, random=~1|district/school, data=dns, subset=year>1980)
show("subset= AND NA rows in rma.mv, cluster full length", coef_test(fs, vcov="CR2", cluster=dns$district))
show("same, default cluster", coef_test(fs, vcov="CR2"))
cat("\n===== 5. Zero weights =====\n")
w0 <- 1/dat$vi; w0[c(1,2,30)] <- 0
fz <- rma(yi, vi, mods=~z, data=dat, weights=w0); fzc <- rma(yi, vi, mods=~z, data=dat[w0>0,], weights=w0[w0>0], tau2=fz$tau2)
show("zero weights, rma.uni", coef_test(fz, vcov="CR2", cluster=dat$district)); show("rows removed instead (tau2 fixed to the same value)", coef_test(fzc, vcov="CR2", cluster=dat$district[w0>0]))
cat("tau2 with zero-weight rows kept:", fz$tau2, " (metafor estimates tau2 from all rows)\n")
cat("\n===== 6. Few clusters / singletons / cluster-level dummy =====\n")
show("single cluster", coef_test(rma(yi, vi, data=dat), vcov="CR2", cluster=rep(1,nrow(dat))))
d2c <- dat[dat$district %in% c(11,12),]; show("two clusters", coef_test(rma(yi, vi, data=d2c), vcov="CR2", cluster=d2c$district, test="All"))
dat$only <- as.numeric(dat$district==dat$district[1])
show("dummy for ONE cluster, CR2 (rma.uni)", coef_test(rma(yi, vi, mods=~only, data=dat), vcov="CR2", cluster=dat$district, test="All"))
show("dummy for ONE cluster, CR3 (rma.uni)", coef_test(rma(yi, vi, mods=~only, data=dat), vcov="CR3", cluster=dat$district))
show("dummy for ONE cluster, CR2 (rma.mv)", coef_test(rma.mv(yi, vi, mods=~only, random=~1|district/school, data=dat), vcov="CR2"))
show("every row its own cluster, CR2 rma.uni", coef_test(rma(yi, vi, mods=~z, data=dat), vcov="CR2", cluster=seq_len(nrow(dat))))
cat("\n===== 7. p-value adjustment in Wald_test and linear_contrast =====\n")
cl <- constrain_pairwise(c("ga","gb","gc"), coefs=coef(rma.mv(yi, vi, mods=~0+g, random=~1|district/school, data=dat)))
fg <- rma.mv(yi, vi, mods=~0+g, random=~1|district/school, data=dat)
w0 <- Wald_test(fg, constraints=cl, vcov="CR2", test=c("HTZ","chi-sq")); wh <- Wald_test(fg, constraints=cl, vcov="CR2", test=c("HTZ","chi-sq"), adjustment_method="holm")
wt <- Wald_test(fg, constraints=cl, vcov="CR2", test=c("HTZ","chi-sq"), adjustment_method="holm", tidy=TRUE)
p0 <- sapply(w0, function(x) x$p_val); ph <- sapply(wh, function(x) x$p_val)
cat("raw p (rows = chi-sq, HTZ):\n"); print(p0); cat("holm, list form:\n"); print(ph); cat("expected holm per test:\n"); print(t(apply(p0, 1, p.adjust, "holm"))); cat("tidy form:\n"); print(as.data.frame(wt))
w1 <- Wald_test(fg, constraints=cl, vcov="CR2", test="HTZ", adjustment_method="holm"); cat("one test only, holm list form:", sg(sapply(w1, function(x) x$p_val)), " expected:", sg(p.adjust(p0[2,],"holm")), "\n")
cat("\n===== 8. coef_test options =====\n")
show("coefs subset by name + null_constants", coef_test(f, vcov="CR2", coefs=c("z","gb"), null_constants=c(0.1,-0.1), test="All"))
show("one-sided", rbind(coef_test(f, vcov="CR2", coefs="z", alternative="greater", test=c("Satterthwaite","saddlepoint","z")), coef_test(f, vcov="CR2", coefs="z", alternative="less", test=c("Satterthwaite","saddlepoint","z"))))
show("conf_int p_values with null (no null option)", conf_int(f, vcov="CR2", p_values=TRUE))
