# B11 #2 everything-model and #4 living-meta (built-in BCG data) vs metafor.
suppressMessages(library(metafor)); cat("R", as.character(getRversion()), "| metafor", as.character(packageVersion("metafor")), "\n")
cmp <- function(tag, tab) { tab$absdiff <- abs(tab$page - tab$R); cat("\n", tag, "\n"); print(tab, digits=8, row.names=FALSE); cat("max |diff|:", format(max(tab$absdiff), digits=3), "\n") }
# ---------- everything-model ----------
d <- read.csv(text="study,time,outcome,yi,vi,rob
S1,2020,primary,-0.30,0.010,low
S1,2020,secondary,-0.20,0.012,low
S2,2020,primary,-0.25,0.011,low
S2,2020,secondary,-0.18,0.012,low
S3,2021,primary,-0.40,0.014,some
S3,2021,secondary,-0.30,0.015,some
S4,2022,primary,-0.20,0.011,low
S4,2022,secondary,-0.15,0.013,low
S5,2023,primary,-0.55,0.013,high
S5,2023,secondary,-0.45,0.014,high
S6,2024,primary,-0.42,0.012,low
S6,2024,secondary,-0.32,0.013,low")
d$time <- factor(d$time)
m <- rma.mv(yi, vi, mods=~0+outcome+time, random=~1|study, data=d, method="ML")
b <- coef(m); se <- sqrt(diag(vcov(m)))
tab <- data.frame(quantity=c("mu primary","SE primary","mu secondary","SE secondary","gamma 2021","gamma 2022","gamma 2023","gamma 2024","tau2","logLik (ML)"),
  page=c(-0.2763,0.0608,-0.1899,0.0630,-0.1171,0.0596,-0.2672,-0.1372,0.0000,15.20),
  R=c(b["outcomeprimary"],se["outcomeprimary"],b["outcomesecondary"],se["outcomesecondary"],b["time2021"],b["time2022"],b["time2023"],b["time2024"],m$sigma2,as.numeric(logLik(m))))
tab$R <- as.numeric(tab$R); cmp("everything-model: page (4 dp, loglik 2 dp) vs metafor rma.mv ML", tab)
ci <- cbind(m$ci.lb, m$ci.ub)[1:2,]; cat("CI primary R:", sprintf("%.3f, %.3f", ci[1,1], ci[1,2]), "(page -0.395, -0.157); CI secondary R:", sprintf("%.3f, %.3f", ci[2,1], ci[2,2]), "(page -0.313, -0.066)\n")
cat("full-precision R mu primary / secondary:", format(b["outcomeprimary"], digits=17), format(b["outcomesecondary"], digits=17), "\npage full precision (draft): -0.27625225642357243 / -0.18992923355118035\n")
# ---------- living-meta: built-in BCG (the page's rounded yi/vi), REML ----------
yi <- c(-0.8893,-1.5854,-1.3481,-1.4416,-0.2175,-0.7861,-1.6209,0.0120,-0.4694,-1.3713,-0.3394,0.4459,-0.0173)
vi <- c(0.3256,0.1946,0.4154,0.0200,0.0512,0.0069,0.2230,0.0040,0.0564,0.0730,0.0124,0.5325,0.0714)
r <- rma(yi, vi, method="REML"); k <- r$k; h <- qt(.975, k-1)*sqrt(r$tau2 + r$se^2); pr <- list(pi.lb=r$beta-h, pi.ub=r$beta+h)   # PI: t_{k-1}, by hand (default z-fit predict() would use qnorm)
eg <- regtest(r, model="lm")   # classical Egger: z = yi/sei regressed on 1/sei; intercept = bias
wf <- 1/vi; muf <- sum(wf*yi)/sum(wf); ystar <- (yi-muf)/sqrt(vi - 1/sum(wf)); bgn <- cor.test(ystar, vi, method="kendall", exact=FALSE, continuity=FALSE)   # Begg normal approximation, no continuity correction
bg <- list(tau=unname(bgn$estimate), pval=bgn$p.value); bgm <- ranktest(r)   # bgm = metafor ranktest() (reported separately)
tf <- trimfill(r, estimator="L0", side="right")
tab <- data.frame(quantity=c("estimate","CI lower","CI upper","SE","tau2","I2 (%)","Q","PI lower (t k-1)","PI upper (t k-1)","Egger intercept","Egger p","Begg tau","Begg p","trim-and-fill k0","trim-and-fill adjusted"),
  page=c(-0.7145,-1.0669,-0.3622,0.1798,0.3133,92.2,151.81,-1.9954,0.5663,-2.1000,0.1914,0.0256,0.9029,1,-0.6571),
  R=c(r$beta,r$ci.lb,r$ci.ub,r$se,r$tau2,r$I2,r$QE,pr$pi.lb,pr$pi.ub,as.numeric(eg$fit$coefficients["Xsei"]),eg$pval,as.numeric(bg$tau),bg$pval,tf$k0,as.numeric(tf$beta)))
tab$R <- as.numeric(tab$R); cmp("living-meta BCG (page's built-in rounded data): page vs metafor 5.2.1", tab)
cat("call details: Egger = regtest(r, model=\"lm\"); Begg = Kendall tau, normal approximation without continuity correction (cor.test exact=FALSE, continuity=FALSE); metafor ranktest(r) gives tau", sprintf("%.4f", bgm$tau), "p", sprintf("%.4f", bgm$pval), "(page 0.9029); regtest(r) default (weighted regression) intercept", sprintf("%.4f", regtest(r)$fit$coefficients["Xsei"]), "p", sprintf("%.4f", regtest(r)$pval), "\n")
# ---------- living-meta on unrounded dat.bcg (what the stored R fixture used) ----------
e <- escalc("RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg); r2 <- rma(e$yi, e$vi, method="REML"); eg2 <- regtest(r2, model="lm"); bg2 <- ranktest(r2)
cat(sprintf("\nunrounded dat.bcg REML: estimate %.6f, tau2 %.6f, I2 %.2f, Q %.3f, Egger %.3f (p %.4f), Begg tau %.5f (ranktest p %.4f)\n", r2$beta, r2$tau2, r2$I2, r2$QE, eg2$fit$coefficients["Xsei"], eg2$pval, bg2$tau, bg2$pval))
cat("stored fixture (draft): estimate -0.714532, tau2 0.313243, I2 92.22, Q 152.233, Egger -2.112 (p 0.1887), Begg 0.02564 (p 0.9029)\n")
cat("exp(estimate) RR:", sprintf("%.2f, CI %.2f-%.2f", exp(r$beta), exp(r$ci.lb), exp(r$ci.ub)), "(page text RR 0.49, 0.34-0.70)\n")
