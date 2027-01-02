# B3 validation: every numeric claim in B3.md that had no R run, re-computed in real R.
# Page values = values read off the page runs recorded in B3.md (22 Dec 2026 draft).
suppressMessages({library(metafor); library(meta); library(metasens)})
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "| meta",
    as.character(packageVersion("meta")), "| metasens", as.character(packageVersion("metasens")), "\n")
d <- read.csv("hackshaw1998.csv"); yi <- d$yi; sei <- d$sei; vi <- sei^2; k <- length(yi)
res <- data.frame(claim=character(), pkg=character(), page=numeric(), R=numeric(), tol=numeric(), stringsAsFactors=FALSE)
cmp <- function(claim, pkg, page, r, tol) { res[nrow(res)+1, ] <<- list(claim, pkg, page, as.numeric(r), tol) }

rml <- rma(yi, vi, method="REML"); dl <- rma(yi, vi, method="DL")
cmp("RE REML estimate","metafor::rma REML",0.219,coef(rml),5e-4)
cmp("RE DL estimate","metafor::rma DL",0.214,coef(dl),5e-4)
# Egger (generic) = lm regtest; Thompson-Sharp = rma-z regtest; Begg
rt_lm <- regtest(yi, vi, model="lm", predictor="sei")
cmp("Egger t/z","metafor::regtest lm",2.382,rt_lm$zval,5e-4); cmp("Egger p","metafor::regtest lm",0.023,rt_lm$pval,5e-4)
rt <- regtest(rml, model="rma", predictor="sei", test="z")
cmp("Thompson-Sharp z","metafor::regtest rma z",2.1055,rt$zval,5e-5); cmp("Thompson-Sharp p","metafor::regtest rma z",0.0352,rt$pval,5e-5)
cmp("Regtest slope","metafor::regtest",0.8447,rt$fit$beta[2],5e-5); cmp("Regtest slope SE","metafor::regtest",0.4012,rt$fit$se[2],5e-5)
cmp("Regtest limit est","metafor::regtest",0.0216,rt$est,5e-5); cmp("Regtest limit lb","metafor::regtest",-0.1774,rt$ci.lb,5e-5)
cmp("Regtest limit ub","metafor::regtest",0.2207,rt$ci.ub,5e-5); cmp("Regtest tau2","metafor::regtest",0.0152,rt$fit$tau2,5e-5)
rk <- ranktest(rml)
cmp("Kendall tau","metafor::ranktest",0.1441,rk$tau,5e-5); cmp("Kendall p","metafor::ranktest",0.2157,rk$pval,5e-5)
# Trim and fill
tf <- trimfill(rml, estimator="L0"); 
cmp("T&F k0","metafor::trimfill L0",7,tf$k0,0); cmp("T&F SE k0","metafor::trimfill",4.0399,tf$se.k0,5e-5)
cmp("T&F est","metafor::trimfill",0.1745,coef(tf),5e-5); cmp("T&F SE","metafor::trimfill",0.0484,tf$se,5e-5)
cmp("T&F p","metafor::trimfill",0.0003,tf$pval,5e-5); cmp("T&F tau2","metafor::trimfill",0.0245,tf$tau2,5e-5)
cmp("T&F I2","metafor::trimfill",28.8010,tf$I2,5e-3); cmp("T&F k after fill","metafor::trimfill",44,tf$k,0)
# PI with t_{k-1}: manual (df = 44-1 = 43)
pi_tf <- coef(tf) + c(-1,1)*qt(.975, tf$k-1)*sqrt(tf$tau2 + tf$se^2)
cmp("T&F PI lb (t,43df)","manual mu+-qt(.975,43)sqrt(tau2+se2)",-0.156,pi_tf[1],5e-4); cmp("T&F PI ub","manual",0.505,pi_tf[2],5e-4)
m_reml <- metagen(yi, sei, method.tau="REML"); tfm <- trimfill(m_reml)
cmp("meta::trimfill k0","meta::trimfill",7,tfm$k0,0)
# meta type L common-effect mean in the paper = TE.common
cmp("meta::trimfill est (type L, REML random)","meta::trimfill",0.1725,tfm$TE.random,5e-5)
cmp("meta::trimfill SE","meta::trimfill",0.0488,tfm$seTE.random,5e-5); cmp("meta::trimfill tau2","meta::trimfill",0.0254,tfm$tau2,5e-5)
# Selection model
rml_ml <- rma(yi, vi, method="ML"); sel <- selmodel(rml_ml, type="stepfun", steps=0.025)
cmp("Selmodel mu","metafor::selmodel stepfun",0.194401,sel$beta[1],5e-6); cmp("Selmodel mu SE","metafor::selmodel",0.0797834,sel$se[1],5e-6)
cmp("Selmodel tau2","metafor::selmodel",0.0166226,sel$tau2,5e-7); cmp("Selmodel delta2","metafor::selmodel",0.764394,sel$delta[2],5e-6)
cmp("Selmodel delta2 SE","metafor::selmodel",0.598937,sel$se.delta[2],5e-6)
cmp("Selmodel LRT chi2","metafor::selmodel",0.117053,sel$LRT,5e-6); cmp("Selmodel LRT p","metafor::selmodel",0.7323,sel$LRTp,5e-5)
cmp("Selmodel logLik","metafor::selmodel",-10.0901,as.numeric(logLik(sel)),5e-5)
# Fail-safe N, TES
fs <- fsn(yi, vi); cmp("Fail-safe N (Rosenthal)","metafor::fsn",393,fs$fsnum,0); cmp("fsn p","metafor::fsn",1.04e-8,fs$pval,5e-11)
te <- tes(yi, vi)
cmp("TES observed","metafor::tes",7,te$O,0); cmp("TES expected","metafor::tes",4.8080,te$E,5e-5)
cmp("TES ratio O/E","metafor::tes",1.4559,te$O/te$E,5e-5); cmp("TES chi2","metafor::tes",1.1486,te$X2,5e-5); cmp("TES p","metafor::tes",0.1419,te$pval,5e-5)
cmp("TES theta (FE)","metafor::tes",0.1858,te$theta,5e-5); cmp("TES theta limit","metafor::tes",0.1745,te$theta.lim,5e-5); cmp("TES power min","metafor::tes",0.0573,min(te$power),5e-5); cmp("TES power max","metafor::tes",0.4582,max(te$power),5e-5)
cmp("TES power median","metafor::tes",0.0970,median(te$power),5e-5)
# PET-PEESE
fe <- rma(yi, vi, method="FE"); cmp("FE estimate","metafor::rma FE",0.186,coef(fe),5e-4); cmp("FE SE","metafor",0.037,fe$se,5e-4)
pet <- summary(lm(yi ~ sei, weights=1/vi)); pee <- summary(lm(yi ~ I(vi), weights=1/vi))
# lm SEs are residual-scaled (as the stored R used lm); report them
cmp("PET intercept","stats::lm(te~se,w=1/se^2)",0.005,pet$coefficients[1,1],5e-4); cmp("PET SE","lm",0.086,pet$coefficients[1,2],5e-4)
cmp("PET p (2-sided)","lm",0.954,pet$coefficients[1,4],5e-4)
cmp("PET one-sided p","lm",0.4768,pet$coefficients[1,4]/2 ,5e-4)
cmp("PEESE intercept","stats::lm(te~se^2,w=1/se^2)",0.120,pee$coefficients[1,1],5e-4); cmp("PEESE SE","lm",0.052,pee$coefficients[1,2],5e-4); cmp("PEESE p","lm",0.027,pee$coefficients[1,4],5e-4)
tfe <- trimfill(fe, estimator="L0")
cmp("PET-PEESE page T&F FE k0","metafor::trimfill FE",7,tfe$k0,0); cmp("T&F FE est","metafor",0.156,coef(tfe),5e-4); cmp("T&F FE SE","metafor",0.036,tfe$se,5e-4)
# Limit meta-analysis (DL, beta0)
mdl <- metagen(yi, sei, method.tau="DL", method.random.ci="classic", method.tau.ci="")
l0 <- limitmeta(mdl, method.adjust="beta0")
cmp("Limit FE","meta",0.186,mdl$TE.common,5e-4); cmp("RE DL est (meta)","meta",0.214,mdl$TE.random,5e-4); cmp("RE DL SE","meta",0.047,mdl$seTE.random,5e-4)
cmp("Limit (beta0,DL) est","metasens::limitmeta",0.088,l0$TE.adjust,5e-4); cmp("Limit SE","metasens",0.078,l0$seTE.adjust,5e-4)
cmp("Limit CI lb","metasens",-0.065,l0$lower.adjust,5e-4); cmp("Limit CI ub","metasens",0.241,l0$upper.adjust,5e-4)
pi_dl <- mdl$TE.random + c(-1,1)*qt(.975,k-1)*sqrt(mdl$tau2 + mdl$seTE.random^2)
cmp("RE DL PI lb (t,36df)","manual",-0.068,pi_dl[1],5e-4); cmp("RE DL PI ub","manual",0.495,pi_dl[2],5e-4)
mre <- metagen(yi, sei, method.tau="REML")
# NOTE: metafor 5.2.1 / meta 8.5.0 default REML threshold (1e-5) stops at tau2 0.0223952; converged value is 0.0223945.
cat("[info] REML tau2 default threshold:", format(mre$tau2,digits=10), "\n")
mre_t <- metagen(yi, sei, method.tau="REML", control=list(threshold=1e-12, maxiter=1000))
cat("[info] REML tau2 threshold 1e-12:", format(mre_t$tau2,digits=10), "\n")
for (a in c("beta0","betalim","mulim")) { l <- limitmeta(mre_t, method.adjust=a)
  pg <- c(beta0=0.0965764, betalim=0.0622750, mulim=0.0871367)[[a]]
  cmp(paste("Limit REML",a,"est"),"metasens::limitmeta",pg,l$TE.adjust,5e-7) }
cmp("limit mulim p","metasens",0.0195,limitmeta(mre_t,method.adjust="mulim")$pval.adjust,5e-5)
cmp("limit tau2 REML (converged)","meta",0.0223945,mre_t$tau2,5e-8)
# Copas
cp <- copas(mre, ngrid=20, sign.rsb=0.1)
cmp("Copas unadj est","metasens::copas",0.219,cp$TE.random,5e-4); cmp("Copas unadj SE","metasens",0.049,cp$seTE.random,5e-4); cmp("Copas tau","metasens",0.150,cp$tau,5e-4)
cmp("Copas adj est","metasens",0.1801222895198125,cp$TE.adjust,1e-9); cmp("Copas adj SE","metasens",0.05004405868906473,cp$seTE.adjust,1e-9)
cmp("Copas adj CI lb","metasens",0.08203773684903688,cp$lower.adjust,1e-9); cmp("Copas adj CI ub","metasens",0.2782068421905881,cp$upper.adjust,1e-9)
cmp("Copas adj p","metasens",0.0003191065731982436,cp$pval.adjust,1e-9); cmp("Copas rsb p","metasens",0.11416235665646586,cp$pval.rsb.adj,1e-7)
cmp("Copas N unpubl","metasens",3.501457732420439,cp$N.unpubl.adj,1e-7); cmp("Copas slope","metasens",0.2839050350471941,cp$slope,1e-8)
pi_re <- coef(rml)+c(-1,1)*qt(.975,k-1)*sqrt(rml$tau2+rml$se^2)
cmp("Copas page unadj PI lb","manual t_{k-1}",-0.101,pi_re[1],5e-4); cmp("Copas page unadj PI ub","manual t_{k-1}",0.539,pi_re[2],5e-4)
# metafor predict(test=knha) cross-check of the same PI
pk <- predict(rma(yi, vi, method="REML", test="knha"))
cat("\n[info] predict(rma REML, test='knha') PI:", pk$pi.lb, pk$pi.ub, " (knha also changes the CI; not used for the check)\n")
# Funnel-plot page: Egger intercept
cmp("Funnel Egger intercept","lm(yi/sei ~ 1/sei)",0.902,coef(lm(I(yi/sei) ~ I(1/sei)))[1],5e-4)
cmp("Funnel Egger intercept SE","lm",0.379,summary(lm(I(yi/sei) ~ I(1/sei)))$coefficients[1,2],5e-4)
cmp("Funnel Egger t","lm",2.38,summary(lm(I(yi/sei) ~ I(1/sei)))$coefficients[1,3],5e-3)
# Narrative claim: 7 studies p<0.05 two-sided
z <- yi/sei; p2 <- 2*pnorm(-abs(z))
cmp("Studies with two-sided p<0.05","base R",7,sum(p2<0.05),0)
cmp("...of which positive direction","base R",7,sum(p2<0.05 & z>0),0)

res$diff <- abs(res$page - res$R); res$agree <- res$diff <= res$tol + 1e-12
print(res, digits=10, row.names=FALSE)
cat("\nAGREE", sum(res$agree), "of", nrow(res), "\n")
write.csv(res, "b3_validate_table.csv", row.names=FALSE)
