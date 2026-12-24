# Reproduction checks for the mixmeta 1.2.2 register, rows 1-12. Uses only mixmeta's bundled data (+ metafor as an independent comparator).
suppressMessages({library(mixmeta); library(metafor)})
mblup <- mixmeta:::blup.mixmeta  # metafor masks the blup generic
`%||%` <- function(a,b) if (is.null(a)) b else a
hdr <- function(n, t) cat("\n==== ROW", n, ":", t, "====\n")
res <- list()
rec <- function(row, reproduced, note) { res[[length(res)+1]] <<- data.frame(row=row, reproduced=reproduced, note=note); cat(sprintf("RESULT row %s reproduced=%s | %s\n", row, reproduced, note)) }

hdr(1, "structured covariance false optimum, fibrinogen bscov=id ML")
S <- as.matrix(fibrinogen[6:15])
f_id <- mixmeta(cbind(b2,b3,b4,b5)~1, S=S, data=fibrinogen, method="ml", bscov="id")
cat("reported tau2:", f_id$Psi[1,1], " logLik:", logLik(f_id), " converged:", f_id$converged, "\n")
ll_at <- function(t2) as.numeric(logLik(mixmeta(cbind(b2,b3,b4,b5)~1, S=S, data=fibrinogen, method="ml", bscov="fixed", control=list(Psifix=diag(t2,4)))))
grid <- 10^seq(-9, 0, length=181); llg <- sapply(grid, ll_at)
op <- optimize(function(l) -ll_at(exp(l)), c(log(1e-6), log(1)))
cat("grid max logLik:", max(llg), "at tau2", grid[which.max(llg)], "; optimize: tau2", exp(op$minimum), "logLik", -op$objective, "; logLik at 1e-9:", ll_at(1e-9), "\n")
rec(1, (-op$objective - as.numeric(logLik(f_id))) > 1 && isTRUE(f_id$converged), sprintf("id: reported tau2 %.3g logLik %.3f converged %s; profile max tau2 %.4f logLik %.3f", f_id$Psi[1,1], logLik(f_id), f_id$converged, exp(op$minimum), -op$objective))
for (meth in c("ml","reml")) for (bs in c("id","cs","hcs","ar1","har1","diag","unstr")) {
  ff <- try(mixmeta(cbind(b2,b3,b4,b5)~1, S=S, data=fibrinogen, method=meth, bscov=bs), silent=TRUE)
  if (inherits(ff,"try-error")) cat(meth, bs, "ERROR", conditionMessage(attr(ff,"condition")), "\n") else
  cat(sprintf("%s %-5s logLik %.4f conv %s diag(Psi) %s\n", meth, bs, logLik(ff), ff$converged, paste(signif(diag(ff$Psi),3), collapse=" ")))
}
# REML id profile
llr_at <- function(t2) as.numeric(logLik(mixmeta(cbind(b2,b3,b4,b5)~1, S=S, data=fibrinogen, method="reml", bscov="fixed", control=list(Psifix=diag(t2,4)))))
opr <- optimize(function(l) -llr_at(exp(l)), c(log(1e-6), log(1))); cat("REML id profile max: tau2", exp(opr$minimum), "logLik", -opr$objective, "\n")

hdr(2, "BLUP with missing outcome whose variance is supplied")
b <- berkey98; b$AL[2] <- NA
Sb <- as.matrix(b[5:7])
m2 <- mixmeta(cbind(PD,AL)~1, S=Sb, data=b, method="reml")
bl_bug <- mblup(m2)
b2 <- b; b2$var_AL[2] <- NA; b2$cov_PD_AL[2] <- NA
m2b <- mixmeta(cbind(PD,AL)~1, S=as.matrix(b2[5:7]), data=b2, method="reml")
bl_ok <- mblup(m2b)
# direct algebra: conditional mean of AL random effect given observed PD only
Psi <- m2$Psi; beta <- coef(m2); beta <- c(beta)
dir <- beta[2] + Psi[2,1]/(Psi[1,1]+b$var_PD[2])*(b$PD[2]-beta[1])
cat("coef equal across fits:", all.equal(c(coef(m2)), c(coef(m2b))), "\n")
cat("blup AL study 2: S supplied", bl_bug[2,2], "; S also NA", bl_ok[2,2], "; direct algebra", dir, "\n")
rec(2, abs(bl_bug[2,2]-dir) > 0.05 && abs(bl_ok[2,2]-dir) < 1e-3, sprintf("blup AL study2 %.4f with variance supplied vs %.4f direct algebra (%.4f when S also NA)", bl_bug[2,2], dir, bl_ok[2,2]))

hdr(3, "inputna=TRUE fit")
m3 <- mixmeta(cbind(PD,AL)~1, S=Sb, data=b, method="reml", control=list(inputna=TRUE))
m3b <- mixmeta(cbind(PD,AL)~1, S=as.matrix(b2[5:7]), data=b2, method="reml", control=list(inputna=TRUE))
cat("pooled AL: default", coef(m2)[2], " inputna (S supplied)", coef(m3)[2], " inputna (S NA)", coef(m3b)[2], "\n")
rec(3, abs(coef(m3)[2]-coef(m2)[2]) > 0.02, sprintf("pooled AL %.4f with inputna=TRUE and variance supplied vs %.4f default (%.4f inputna with S NA)", coef(m3)[2], coef(m2)[2], coef(m3b)[2]))

hdr(4, "outer-level BLUP ignores inner variance (school)")
m4 <- mixmeta(effect~1, random=~1|district/study, data=school, S=var, method="reml")
bl1 <- mblup(m4, level=1)
ps <- m4$Psi; p1 <- as.numeric(ps[[1]]); p2 <- as.numeric(ps[[2]]); be <- as.numeric(coef(m4))
dirb <- sapply(split(school, school$district), function(d) { n <- nrow(d); V <- p1*matrix(1,n,n) + diag(p2 + d$var, n); be + p1*sum(solve(V, d$effect - be)) })
mf <- rma.mv(effect, var, random=~1|district/study, data=school, method="REML")
rf <- ranef(mf)$district
cat("psi district", p1, "psi study", p2, " metafor sigma2", mf$sigma2, "\n")
out4 <- cbind(mixmeta=tapply(bl1, school$district, function(x) x[1]), direct=dirb, metafor=as.numeric(coef(mf))+rf$intrcpt); print(round(out4,4))
rec(4, max(abs(out4[,1]-out4[,2])) > 0.005 && max(abs(out4[,2]-out4[,3])) < 1e-3, sprintf("district 11: mixmeta %.4f, direct %.4f, metafor %.4f; max |mixmeta-direct| %.4f", out4[1,1], out4[1,2], out4[1,3], max(abs(out4[,1]-out4[,2]))))

hdr(5, "BLUP SE too wide (BCG)")
for (yy in c("logor","logrr")) {
  d <- bcg; d$yi <- d[[yy]]; d$vi <- d[[paste0(yy,"var")]]
  m5 <- mixmeta(yi~1, S=vi, data=d, method="reml")
  bm <- mblup(m5, se=TRUE)
  r5 <- rma(yi, vi, data=d, method="REML"); br <- blup(r5)
  # direct: var(b_i - theta_i)
  t2 <- as.numeric(m5$Psi); w <- 1/(d$vi+t2); lam <- t2/(t2+d$vi); vb <- 1/sum(w)
  se_dir <- sqrt(lam*d$vi + (1-lam)^2*vb)
  cat(yy, "trial 8: mixmeta se", bm[8,"se"], " metafor se", br$se[8], " direct", se_dir[8], "; blup", bm[8,"blup"], br$pred[8], "\n")
  cat("  ratio mixmeta/direct range:", range(bm[,"se"]/se_dir), "\n")
  if (yy=="logrr") rec(5, bm[8,"se"]/se_dir[8] > 1.5 && abs(br$se[8]-se_dir[8])<1e-3, sprintf("BCG (%s) trial 8 BLUP SE: mixmeta %.4f, metafor %.4f, direct %.4f; ratio range %.2f-%.2f", yy, bm[8,"se"], br$se[8], se_dir[8], min(bm[,"se"]/se_dir), max(bm[,"se"]/se_dir)))
}
# simulation with known tau2: coverage of mixmeta PI vs direct
set.seed(1); t2 <- 0.3; vi <- bcg$logrrvar; cm <- cd <- 0; n <- 0
for (s in 1:400) { th <- rnorm(13, -0.7, sqrt(t2)); y <- rnorm(13, th, sqrt(vi)); dd <- data.frame(y=y, v=vi)
  ms <- try(mixmeta(y~1, S=v, data=dd, method="reml"), silent=TRUE); if (inherits(ms,"try-error")) next
  bb <- mblup(ms, se=TRUE); t2h <- as.numeric(ms$Psi); lam <- t2h/(t2h+vi); sed <- sqrt(lam*vi + (1-lam)^2/sum(1/(vi+t2h)))
  cm <- cm + sum(abs(bb[,1]-th) < 1.96*bb[,2]); cd <- cd + sum(abs(bb[,1]-th) < 1.96*sed); n <- n+13 }
cat("simulated coverage of 95% BLUP interval: mixmeta", cm/n, " direct formula", cd/n, "\n")

hdr(6, "Q and I2 ignore offset")
d <- bcg; d$off <- 0.03*d$ablat
m6a <- mixmeta(logrr ~ 1 + offset(off), S=logrrvar, data=d, method="reml")
d$yadj <- d$logrr - d$off
m6b <- mixmeta(yadj ~ 1, S=logrrvar, data=d, method="reml")
qa <- qtest(m6a); qb <- qtest(m6b)
cat("coef:", coef(m6a), coef(m6b), " Q offset:", qa$Q, " Q subtracted:", qb$Q, "\n")
rec(6, abs(coef(m6a)-coef(m6b))<1e-6 && abs(qa$Q-qb$Q) > 1, sprintf("same model two ways: coef %.4f / %.4f, Q %.2f (offset) vs %.2f (subtracted)", coef(m6a), coef(m6b), qa$Q, qb$Q))

hdr(7, "outcome-specific Q with addSlist")
Sl <- lapply(seq(nrow(berkey98)), function(i) xpndMat(unlist(berkey98[i,5:7])))
m7 <- mixmeta(cbind(PD,AL)~1, data=berkey98, method="reml", control=list(addSlist=Sl))
m7b <- mixmeta(cbind(PD,AL)~1, S=berkey98[5:7], data=berkey98, method="reml")
q7 <- try(qtest(m7)); q7b <- qtest(m7b)
print(q7$Q); print(q7$pvalue); print(q7b$Q)
rec(7, !inherits(q7,"try-error") && all(abs(q7$Q[2:3]) < 1e-8) && all(q7b$Q[2:3] > 1), sprintf("addSlist outcome Q %s (p %s) vs S-argument %s", paste(signif(q7$Q[2:3],4),collapse=", "), paste(signif(q7$pvalue[2:3],3),collapse=", "), paste(signif(q7b$Q[2:3],4),collapse=", ")))

hdr(8, "outcome-specific Q NA with a missing value")
q8 <- qtest(m2b); print(q8$Q); print(q8$df)
ALok <- !is.na(b2$AL); bAL <- coef(mixmeta(AL~1, S=var_AL, data=b2[ALok,], method="fixed"))
# what the outcome-specific Q would be with na.rm (using the multivariate fixed-effect coef)
rec(8, is.na(q8$Q["AL"]), sprintf("Q for AL = %s on %s df with one AL missing", q8$Q["AL"], q8$df["AL"]))

hdr(9, "simulate() with response called y")
set.seed(42); k <- 40; x <- rnorm(k); v <- rep(0.01, k); y <- 1 + 2*x + rnorm(k, 0, sqrt(0.3 + v)); S <- v
dd <- data.frame(y=y, x=x, v=v)
m9 <- mixmeta(y ~ x, S=v, data=dd, method="reml")
sims <- simulate(m9, nsim=2000, seed=1); sm <- sapply(sims, function(s) s)
mean_sim <- rowMeans(sm)
cat("cor(mean sim, observed y)", cor(mean_sim, y), " max|mean sim - fitted|", max(abs(mean_sim-fitted(m9))), " max|mean sim - observed y|", max(abs(mean_sim - y)), "\n")
dd2 <- data.frame(eff=y, x=x, v=v); m9b <- mixmeta(eff ~ x, S=v, data=dd2, method="reml")
sm2 <- sapply(simulate(m9b, nsim=2000, seed=1), function(s) s)
cat("renamed response: max|mean sim - fitted|", max(abs(rowMeans(sm2)-fitted(m9b))), "\n")
# refit variance
t2s <- sapply(1:200, function(i) { d3 <- dd; d3$ys <- sm[,i]; as.numeric(mixmeta(ys ~ x, S=v, data=d3, method="reml")$Psi) })
cat("fitted tau2", as.numeric(m9$Psi), "; mean tau2 refitted to simulations", mean(t2s), "\n")
rec(9, max(abs(mean_sim - y)) < 0.1 && max(abs(mean_sim-fitted(m9))) > 0.3, sprintf("response named y: mean of 2000 simulations tracks observed y (max gap %.3f) not fitted values (max gap %.3f); renamed response gap to fitted %.3f; tau2 fitted %.3f, refit to simulations %.3f", max(abs(mean_sim - y)), max(abs(mean_sim-fitted(m9))), max(abs(rowMeans(sm2)-fitted(m9b))), as.numeric(m9$Psi), mean(t2s)))
# covariate named S
dd3 <- data.frame(eff=y, S=x, v=v); m9c <- try(mixmeta(eff ~ S, S=v, data=dd3, method="reml"))
s9c <- try(simulate(m9c, nsim=500, seed=1), silent=TRUE)
if (!inherits(s9c,"try-error")) cat("covariate named S: sd of residual sims", sd(sapply(s9c, function(s) s) - fitted(m9c)), "expected about", sqrt(as.numeric(m9c$Psi)+0.01), "\n") else cat("covariate named S: ", s9c)

hdr(10, "simulate() scrambles names when groups unsorted")
set.seed(3); g <- c(3,1,2,3,1,2,5,4,5,4,1,2,3,4,5); dd <- data.frame(eff=rnorm(15, g), v=0.01, g=g, row.names=paste0("r",1:15))
m10 <- mixmeta(eff ~ 1, S=v, random=~1|g, data=dd, method="reml")
s10 <- simulate(m10, nsim=1, seed=1); print(names(s10) %||% rownames(s10))
nm10 <- if (is.null(names(s10))) rownames(s10) else names(s10)
rec(10, !identical(nm10, rownames(dd)), paste("names returned:", paste(nm10, collapse=" ")))

hdr(11, "extractAIC ignores k")
m11 <- mixmeta(logrr ~ ablat, S=logrrvar, data=bcg, method="ml")
e2 <- extractAIC(m11); ek <- extractAIC(m11, k=log(13))
cat("extractAIC k=2:", e2, " k=log(13):", ek, " AIC:", AIC(m11), " BIC:", BIC(m11), "\n")
d1 <- try(drop1(m11, test="Chisq", k=log(13))); print(d1)
m11b <- mixmeta(logrr ~ 1, S=logrrvar, data=bcg, method="ml"); cat("true LRT:", 2*(logLik(m11)-logLik(m11b)), "\n")
rec(11, isTRUE(all.equal(e2, ek)), sprintf("extractAIC(k=2) = %.4f and extractAIC(k=log n) = %.4f (BIC is %.4f)", e2[2], ek[2], BIC(m11)))

hdr(12, "predict(newdata) drops offset given as argument")
d <- bcg; d$off <- 0.05*d$ablat
m12 <- mixmeta(logrr ~ year, S=logrrvar, data=d, offset=off, method="reml")
p_in <- predict(m12)[1]; p_new <- try(predict(m12, newdata=d[1,,drop=FALSE]))
l12 <- lm(logrr ~ year, data=d, offset=off); cat("mixmeta in-sample", p_in, " newdata", p_new, " | lm in-sample", predict(l12)[1], " newdata", predict(l12, newdata=d[1,,drop=FALSE]), "\n")
rec(12, !inherits(p_new,"try-error") && abs(p_in - p_new[1]) > 0.1, sprintf("row 1: in-sample %.3f vs newdata %.3f (offset %.3f); lm gives the same both ways", p_in, p_new[1], d$off[1]))
out <- do.call(rbind, res); write.csv(out, "results_A.csv", row.names=FALSE); print(out[,1:2])
