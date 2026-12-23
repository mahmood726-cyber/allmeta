# B3 recheck: every adjusted estimate quoted in the B3 text, with the matching unadjusted estimator.
suppressMessages({library(metafor); library(metadat); library(meta); library(metasens); library(puniform)})
options(digits=10)
args <- commandArgs(FALSE); here <- dirname(sub("--file=","",args[grep("--file=",args)]))
cat("R", as.character(getRversion()), " metafor", as.character(packageVersion("metafor")), " meta", as.character(packageVersion("meta")),
    " metasens", as.character(packageVersion("metasens")), " puniform", as.character(packageVersion("puniform")), "\n")
h <- dat.hackshaw1998
ed <- read.csv(file.path(here,"hackshaw_extdata.csv"), header=FALSE, col.names=c("i","yi","se"))
cat("metadat vs B3 Extended Data: max |yi diff|", max(abs(h$yi-ed$yi)), " max |sqrt(vi)-se|", max(abs(sqrt(h$vi)-ed$se)), " k", nrow(h), "\n")
yi <- ed$yi; se <- ed$se; vi <- se^2
sec <- function(x) cat("\n=====", x, "=====\n")
sec("Unadjusted estimators")
rem <- rma(yi,vi,method="REML",control=list(tol=1e-12,maxiter=1000)); dl <- rma(yi,vi,method="DL"); ml <- rma(yi,vi,method="ML"); fe <- rma(yi,vi,method="FE")
cat(sprintf("REML %.5f (tau2 %.7f) | DL %.5f (tau2 %.7f) | ML %.5f (tau2 %.7f) | FE %.5f\n", coef(rem),rem$tau2,coef(dl),dl$tau2,coef(ml),ml$tau2,coef(fe)))
sec("limitmeta (metasens), DL and REML")
for (tm in c("DL","REML")) {
  m <- metagen(yi, se, method.tau=tm, method.random.ci="classic")
  for (ad in c("beta0","betalim","mulim")) { l <- limitmeta(m, method.adjust=ad)
    cat(sprintf("tau %-4s adjust %-7s adjusted (limit) estimate %.7f (SE %.7f)  unadjusted random-effects %.7f\n", tm, ad, l$TE.adjust, l$seTE.adjust, l$TE.random)) } }
sec("Copas (metasens::copas, ngrid 20, REML)")
mc <- metagen(yi, se, method.tau="REML"); cp <- copas(mc, ngrid=20)  # package default ranges
cat(sprintf("Copas adjusted %.7f (SE %.7f)  CI %.5f to %.5f  p-RSB %.5f  unadjusted RE %.7f\n", cp$TE.adjust, cp$seTE.adjust, cp$lower.adjust, cp$upper.adjust, cp$pval.rsb.adj, cp$TE.random))
sec("Trim and fill, REML L0 (metafor) and FE")
tf <- trimfill(rem); cat(sprintf("REML L0: k0 %d  filled estimate %.7f (unadjusted REML %.5f)\n", tf$k0, coef(tf), coef(rem)))
tff <- trimfill(fe); cat(sprintf("FE L0: k0 %d  filled estimate %.7f (unadjusted FE %.5f)\n", tff$k0, coef(tff), coef(fe)))
sec("Step selection model, cut 0.025 (metafor selmodel; ML fit)")
sm <- selmodel(ml, type="stepfun", steps=0.025, alternative="greater")
cat(sprintf("selmodel mu %.7f  tau2 %.7f  delta %.7f ; unadjusted ML mu %.7f\n", coef(sm)[1], sm$tau2, sm$delta, coef(ml)))
sec("PET / PEESE (weights 1/vi)")
pet <- lm(yi~se, weights=1/vi); peese <- lm(yi~vi, weights=1/vi)
cat(sprintf("PET intercept %.7f (SE %.7f) ; PEESE intercept %.7f (SE %.7f) ; reference is the fixed-effect-weighted analysis, FE %.5f\n", coef(pet)[1], summary(pet)$coef[1,2], coef(peese)[1], summary(peese)$coef[1,2], coef(fe)))
sec("p-uniform on the seven significant p-values, z units (page script call)")
z <- yi/se; p <- 2*pnorm(-abs(z)); sig <- which(p<0.05); cat("n significant", length(sig), " all positive:", all(yi[sig]>0), "\n")
pz <- qnorm(p[sig]/2, lower.tail=FALSE); pu <- puniform(yi=pz, vi=rep(1,length(pz)), side="right", method="P")
cat(sprintf("p-uniform (z units) estimate %.4f  CI %.4f to %.4f\n", pu$est, pu$ci.lb, pu$ci.ub))
cat("Scale note: p-uniform here is on the z scale (each p-value turned into a z with unit variance); it is not a log odds ratio and cannot be placed beside the others.\n")
sec("Same p-uniform estimate re-expressed? not possible without effect sizes of the 7 -- puniform on yi,vi of the 7 for reference")
pu2 <- puniform(yi=yi[sig], vi=vi[sig], side="right", method="P"); cat(sprintf("p-uniform on log OR scale (7 significant studies, method P): %.4f CI %.4f to %.4f\n", pu2$est, pu2$ci.lb, pu2$ci.ub))
cat("\nDONE\n")
