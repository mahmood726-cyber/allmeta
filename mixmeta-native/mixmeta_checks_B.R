# Reproduction checks for the mixmeta 1.2.2 register, rows 13-26 (+ crash rows 27-47 quickly).
suppressMessages({library(mixmeta); library(metafor)})
mblup <- mixmeta:::blup.mixmeta
hdr <- function(n, t) cat("\n==== ROW", n, ":", t, "====\n")
res <- list()
rec <- function(row, reproduced, note) { res[[length(res)+1]] <<- data.frame(row=row, reproduced=reproduced, note=note); cat(sprintf("RESULT row %s reproduced=%s | %s\n", row, reproduced, note)) }
msg <- function(x) if (inherits(x,"try-error")) paste("ERROR:", conditionMessage(attr(x,"condition"))) else "no error"
S98 <- as.matrix(berkey98[5:7])

hdr(13, "mm and vc count covariance parameters wrongly")
mm <- mixmeta(cbind(PD,AL)~1, S=S98, data=berkey98, method="mm"); vc <- mixmeta(cbind(PD,AL)~1, S=S98, data=berkey98, method="vc"); rm <- mixmeta(cbind(PD,AL)~1, S=S98, data=berkey98, method="reml")
print(rbind(mm=unlist(mm$df), vc=unlist(vc$df), reml=unlist(rm$df)))
rec(13, mm$df$random==1 && vc$df$random==1 && rm$df$random==3, sprintf("df$random: mm %d, vc %d, reml %d; residual df mm %d, reml %d", mm$df$random, vc$df$random, rm$df$random, mm$df$df, rm$df$df))

hdr(14, "REML with one study / saturated model returns start value")
d1 <- bcg[1,]
f14 <- try(mixmeta(logrr~1, S=logrrvar, data=d1, method="reml")); 
if (!inherits(f14,"try-error")) cat("single study: tau2", as.numeric(f14$Psi), "converged", f14$converged, "\n")
f14m <- try(mixmeta(logrr~1, S=logrrvar, data=d1, method="ml")); if (!inherits(f14m,"try-error")) cat("single study ML: tau2", as.numeric(f14m$Psi), f14m$converged, "\n")
d3 <- bcg[1:3,]; f14s <- try(mixmeta(logrr~factor(trial), S=logrrvar, data=d3, method="reml")); if (!inherits(f14s,"try-error")) cat("saturated: tau2", as.numeric(f14s$Psi), "converged", f14s$converged, "\n") else cat(msg(f14s), "\n")
f14i <- try(mixmeta(logrr~1, S=logrrvar, data=d1, method="reml", control=list(initPsi=5))); if (!inherits(f14i,"try-error")) cat("single study, initPsi=5: tau2", as.numeric(f14i$Psi), "\n")
rec(14, !inherits(f14,"try-error") && isTRUE(f14$converged), sprintf("single study REML: tau2 %.4g converged %s; with initPsi=5: %s; saturated 3-study: %s", as.numeric(f14$Psi), f14$converged, if (inherits(f14i,"try-error")) msg(f14i) else signif(as.numeric(f14i$Psi),4), if (inherits(f14s,"try-error")) msg(f14s) else signif(as.numeric(f14s$Psi),4)))

hdr(15, "method of moments on a saturated model")
f15 <- try(mixmeta(logrr~factor(trial), S=logrrvar, data=d3, method="mm")); if (!inherits(f15,"try-error")) cat("mm saturated tau2", as.numeric(f15$Psi), "\n")
d4 <- bcg[1:4,]; d4$x1 <- c(1,0,0,0); d4$x2 <- c(0,1,0,0); d4$x3 <- c(0,0,1,0)
f15b <- try(mixmeta(logrr~x1+x2+x3, S=logrrvar, data=d4, method="mm")); if (!inherits(f15b,"try-error")) cat("mm saturated (4 studies, 4 coef) tau2", as.numeric(f15b$Psi), "\n") else cat(msg(f15b), "\n")
rec(15, (!inherits(f15,"try-error") && (abs(as.numeric(f15$Psi)) > 1e3 || !is.finite(as.numeric(f15$Psi)))) || (!inherits(f15b,"try-error") && abs(as.numeric(f15b$Psi)) > 1e3), sprintf("saturated mm tau2: %s / %s", if (inherits(f15,"try-error")) msg(f15) else signif(as.numeric(f15$Psi),4), if (inherits(f15b,"try-error")) msg(f15b) else signif(as.numeric(f15b$Psi),4)))

hdr(16, "hyphenated nested labels merge")
set.seed(7); a <- rep(c("a","a-b","c","c-d"), each=12); b <- rep(rep(c("b-x","x","d-y","y","z","w"), each=2), 4)
# 'a' + 'b-x' and 'a-b' + 'x' both paste to 'a-b-x'
dd <- data.frame(a=a, b=b, id=seq_along(a)); ua <- rnorm(4,0,1)[as.integer(factor(a))]; ub <- rnorm(24,0,1)[as.integer(interaction(a,b,drop=TRUE))]
dd$eff <- 1 + ua + ub + rnorm(48,0,0.1); dd$v <- 0.01
g16 <- mixmeta:::getGroups(list(~1|a, ~1|b), dd)
cat("true inner groups:", nlevels(interaction(dd$a, dd$b, drop=TRUE)), " mixmeta inner groups:", length(unique(g16[,2])), "\n")
m16 <- mixmeta(eff~1, S=v, random=~1|a/b, data=dd, method="reml")
dd$b2 <- as.integer(interaction(dd$a, dd$b, drop=TRUE)); dd$a2 <- as.integer(factor(dd$a))
m16b <- mixmeta(eff~1, S=v, random=~1|a2/b2, data=dd, method="reml")
cat("logLik hyphen labels", logLik(m16), " integer codes", logLik(m16b), "\n")
rec(16, length(unique(g16[,2])) < 24, sprintf("%d true inner groups became %d; REML logLik %.2f vs %.2f with integer codes", 24L, length(unique(g16[,2])), logLik(m16), logLik(m16b)))

hdr(17, "random=~1|factor(g) picks up workspace variable")
set.seed(9); dd <- data.frame(eff=rnorm(20), v=0.05, g=rep(1:5, each=4))
r17a <- try(mixmeta(eff~1, S=v, random=~1|factor(g), data=dd, method="reml"), silent=TRUE); cat("no workspace g:", msg(r17a), "\n")
g <- rep(1:3, length.out=20)
r17b <- try(mixmeta(eff~1, S=v, random=~1|factor(g), data=dd, method="reml"), silent=TRUE); cat("workspace g with 3 levels:", msg(r17b), if (!inherits(r17b,"try-error")) paste("groups m =", r17b$dim$m), "\n")
rm(g)
rec(17, !inherits(r17b,"try-error") && r17b$dim$m==3, sprintf("data has 5 groups; with a workspace g (3 levels) fit uses m=%s; without it: %s", if (!inherits(r17b,"try-error")) r17b$dim$m else NA, msg(r17a)))

hdr(18, "data column with the same name as the formula object")
d <- bcg; d$f <- 1:13; f <- logrr ~ ablat
r18 <- try(mixmeta(f, S=logrrvar, data=d, method="reml")); if (!inherits(r18,"try-error")) print(coef(r18))
d$f <- NULL; r18b <- mixmeta(f, S=logrrvar, data=d, method="reml"); print(coef(r18b))
rec(18, inherits(r18,"try-error") || length(coef(r18)) != 2 || !isTRUE(all.equal(coef(r18), coef(r18b))), sprintf("with column f: %s; without: coef %s", if (inherits(r18,"try-error")) msg(r18) else paste(names(coef(r18)), signif(coef(r18),4), collapse=" "), paste(names(coef(r18b)), signif(coef(r18b),4), collapse=" ")))

hdr(19, "logLik/AIC with inputna=TRUE")
b2 <- berkey98; b2$AL[2] <- NA; b2$var_AL[2] <- NA; b2$cov_PD_AL[2] <- NA
m19a <- mixmeta(cbind(PD,AL)~1, S=as.matrix(b2[5:7]), data=b2, method="reml")
m19b <- mixmeta(cbind(PD,AL)~1, S=as.matrix(b2[5:7]), data=b2, method="reml", control=list(inputna=TRUE))
cat("coef:", coef(m19a), "|", coef(m19b), "\nlogLik:", logLik(m19a), logLik(m19b), " AIC:", AIC(m19a), AIC(m19b), " nobs:", nobs(m19a), nobs(m19b), "\n")
rec(19, max(abs(coef(m19a)-coef(m19b))) < 1e-3 && abs(AIC(m19a)-AIC(m19b)) > 1, sprintf("same estimates (max coef gap %.1e), AIC %.3f default vs %.3f inputna", max(abs(coef(m19a)-coef(m19b))), AIC(m19a), AIC(m19b)))

hdr(20, "inputna residuals for never-observed outcome")
print(residuals(m19b)[1:3,]); print(residuals(m19a)[1:3,])
rec(20, !is.na(residuals(m19b)[2,2]), sprintf("residual AL study 2 (missing): inputna %.4f; default %s", residuals(m19b)[2,2], residuals(m19a)[2,2]))

hdr(21, "asymmetric covariance accepted")
Sl <- lapply(seq(nrow(berkey98)), function(i) xpndMat(unlist(berkey98[i,5:7]))); Sl2 <- Sl; Sl2[[1]][1,2] <- 999
Sa <- array(unlist(Sl), c(2,2,5)); Sa2 <- array(unlist(Sl2), c(2,2,5))
r21 <- try(mixmeta(cbind(PD,AL)~1, S=Sa2, data=berkey98, method="reml")); r21b <- mixmeta(cbind(PD,AL)~1, S=Sa, data=berkey98, method="reml")
r21l <- try(mixmeta(cbind(PD,AL)~1, S=Sl2, data=berkey98, method="reml"))
cat("array:", msg(r21), if(!inherits(r21,"try-error")) isTRUE(all.equal(coef(r21), coef(r21b))), " list:", msg(r21l), if(!inherits(r21l,"try-error")) isTRUE(all.equal(coef(r21l), coef(r21b))), "\n")
Sl3 <- Sl; Sl3[[1]][2,1] <- 999; r21c <- try(mixmeta(cbind(PD,AL)~1, S=array(unlist(Sl3), c(2,2,5)), data=berkey98, method="reml"), silent=TRUE); cat("999 below diagonal:", msg(r21c), "\n")
rec(21, !inherits(r21,"try-error") && isTRUE(all.equal(coef(r21), coef(r21b))), sprintf("999 planted at [1,2] of study 1: %s, coefficients identical to the symmetric input: %s; planted at [2,1]: %s", msg(r21), !inherits(r21,"try-error") && isTRUE(all.equal(coef(r21), coef(r21b))), msg(r21c)))

hdr(22, "Psifix with wrong level name")
r22 <- try(mixmeta(effect~1, random=~1|district/study, data=school, S=var, method="reml", bscov=c("fixed","unstr"), control=list(Psifix=list(study=0.5))), silent=TRUE)
cat(msg(r22), "\n"); if (!inherits(r22,"try-error")) print(r22$Psi)
r22b <- try(mixmeta(effect~1, random=~1|district/study, data=school, S=var, method="reml", bscov=c("fixed","unstr"), control=list(Psifix=list(nonsense=0.5))), silent=TRUE); cat(msg(r22b), "\n"); if (!inherits(r22b,"try-error")) print(r22b$Psi)
rec(22, !inherits(r22,"try-error") && abs(as.numeric(r22$Psi[[1]])-0.5)<1e-12, sprintf("Psifix named 'study' (and 'nonsense') was applied to district: Psi district = %s / %s", if(!inherits(r22,"try-error")) as.numeric(r22$Psi[[1]]) else msg(r22), if(!inherits(r22b,"try-error")) as.numeric(r22b$Psi[[1]]) else msg(r22b)))

hdr(23, "bdiagMat with an empty block")
b23 <- try(bdiagMat(list(matrix(0,0,0), diag(1,2)))); print(b23); b23b <- try(bdiagMat(list(diag(1,2), matrix(0,0,0)))); print(b23b)
rec(23, !inherits(b23,"try-error") && !isTRUE(all.equal(unname(b23), diag(1,2))), paste("bdiagMat(list(empty, diag(1,2))) =", paste(capture.output(print(b23)), collapse=" / ")))

hdr(24, "tiny p-values print as 0")
d <- data.frame(y=c(3.0,3.01,2.99,3.0)*10/10, v=rep(0.04,4)); m24 <- mixmeta(y~1, S=v, data=d, method="fixed"); s24 <- summary(m24)
print(s24$coefficients); d2 <- data.frame(y=c(-3,0,3,6), v=rep(0.01,4)); q24 <- qtest(mixmeta(y~1, S=v, data=d2, method="fixed")); print(unclass(q24)[1:3])
rec(24, s24$coefficients[1,"Pr(>|z|)"]==0 && q24$pvalue==0, sprintf("z = %.1f gives p = %g (true %.3g); Q = %.0f gives p = %g (true %.3g)", s24$coefficients[1,"z"], s24$coefficients[1,"Pr(>|z|)"], 2*pnorm(-abs(s24$coefficients[1,"z"])), q24$Q, q24$pvalue, pchisq(q24$Q, q24$df, lower.tail=FALSE)))

hdr(25, "confidence level labels")
m25 <- mixmeta(logrr~1, S=logrrvar, data=bcg, method="reml")
c1 <- colnames(summary(m25, ci.level=0.975)$coefficients); c2 <- colnames(summary(m25, ci.level=0.995)$coefficients); print(c1); print(c2)
rec(25, any(grepl("98%", c1)) && any(grepl("100%", c2)), paste("ci.level 0.975 ->", c1[5], "; 0.995 ->", c2[5]))

hdr(26, "inputcov accepts impossible or asymmetric correlations")
sdm <- matrix(1, 2, 3); R <- matrix(c(1,.9,.9,.9,1,-.9,.9,-.9,1),3,3)
i26 <- try(inputcov(sdm, R)); if (!inherits(i26,"try-error")) { print(i26); cat("min eigenvalue study 1:", min(eigen(xpndMat(i26[1,]))$values), "\n") }
Ra <- matrix(c(1,.1,.2,.7,1,.3,.2,.3,1),3,3); i26b <- try(inputcov(sdm, Ra)); cat("asymmetric:", msg(i26b), "\n"); if(!inherits(i26b,"try-error")) print(i26b[1,])
rec(26, !inherits(i26,"try-error") && min(eigen(xpndMat(i26[1,]))$values) < 0 && !inherits(i26b,"try-error"), sprintf("cor (.9,.9,-.9) accepted, min eigenvalue %.2f; asymmetric matrix accepted: %s", min(eigen(xpndMat(i26[1,]))$values), !inherits(i26b,"try-error")))

cat("\n==== crash rows (quick) ====\n")
mfx <- mixmeta(logrr~1, S=logrrvar, data=bcg, method="fixed"); cat("28 simulate fixed:", msg(try(simulate(mfx), silent=TRUE)), "\n")
m7 <- mixmeta(cbind(PD,AL)~1, data=berkey98, method="reml", control=list(addSlist=Sl)); cat("29 simulate addSlist:", msg(try(simulate(m7), silent=TRUE)), "\n")
cat("31 mixmetaSim non-PD:", { z <- try(mixmetaSim(y=cbind(rep(0,5),rep(0,5)), S=cbind(1,2,1), Psi=NULL, nsim=1), silent=TRUE); if (inherits(z,"try-error")) msg(z) else paste("any NaN:", any(is.nan(z))) }, "\n")
dd <- bcg; dd$x2 <- 2*dd$ablat; cat("33 collinear:", msg(try(mixmeta(logrr~ablat+x2, S=logrrvar, data=dd, method="reml"), silent=TRUE)), "\n")
b3 <- berkey98; b3$AL[2] <- NA; cat("37 checkPD with missing:", msg(try(mixmeta(cbind(PD,AL)~1, S=as.matrix(b2[5:7]), data=b2, method="reml", control=list(checkPD=TRUE)), silent=TRUE)), "\n")
Slm <- Sl; m38 <- try(mixmeta(cbind(PD,AL)~1, data=b3, method="reml", control=list(addSlist=lapply(seq(5), function(i) if (i==2) Sl[[i]][1,1,drop=FALSE] else Sl[[i]]))), silent=TRUE); cat("38 fit addSlist+missing:", msg(m38), "; blup:", if (!inherits(m38,"try-error")) msg(try(mblup(m38), silent=TRUE)), "\n")
cat("42 mm single study:", msg(try(mixmeta(logrr~1, S=logrrvar, data=bcg[1,], method="mm"), silent=TRUE)), "\n")
cat("43 vc maxiter=0:", msg(try(mixmeta(logrr~1, S=logrrvar, data=bcg, method="vc", control=list(maxiter=0)), silent=TRUE)), "\n")
m44 <- try(mixmeta(cbind(PD,AL)~1, S=S98[1,,drop=FALSE], data=berkey98[1,], method="fixed"), silent=TRUE); cat("44 one-row multivariate fit:", msg(m44), "; qtest:", if(!inherits(m44,"try-error")) msg(try(qtest(m44), silent=TRUE)), "; blup:", if(!inherits(m44,"try-error")) msg(try(mblup(m44), silent=TRUE)), "\n")
cat("45 1x1xn array:", msg(try(mixmeta(logrr~1, S=array(bcg$logrrvar, c(1,1,13)), data=bcg, method="reml"), silent=TRUE)), "\n")
dd <- bcg; dd$logrrvar[3] <- -0.1; cat("47 negative variance:", msg(try(mixmeta(logrr~1, S=logrrvar, data=dd, method="reml"), silent=TRUE)), "\n")
out <- do.call(rbind, res); write.csv(out, "results_B.csv", row.names=FALSE); print(out[,1:2])
