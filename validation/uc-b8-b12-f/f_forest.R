# F: SGLT2 demonstration chain, pooling steps vs metafor (R run natively, not WebR).
# Page values: as recorded in the use case from the page run (forest-plot, webr-validator, paper, review-project, grade-sof pages) - the pages were not re-driven here for F.
suppressMessages(library(metafor)); cat("R", as.character(getRversion()), "| metafor", as.character(packageVersion("metafor")), "\n")
cmp <- function(tag, tab) { tab$absdiff <- abs(tab$page - tab$R); cat("\n", tag, "\n"); print(tab, digits=9, row.names=FALSE); cat("max |diff|:", format(max(tab$absdiff), digits=3), "\n") }
# extraction page output: HR (95% CI) -> log HR, SE
hr <- c(0.74, 0.79, 0.86); lo <- c(0.65, 0.69, 0.75); hi <- c(0.85, 0.90, 0.97)
yi <- log(hr); sei <- (log(hi) - log(lo)) / (2 * qnorm(0.975))
cmp("ma-studies-v1 values (page, full precision, Extended Data 3) vs R from HR and CI",
  data.frame(quantity=c("yi DAPA-HF","yi EMPEROR-P","yi CANVAS","sei DAPA-HF","sei EMPEROR-P","sei CANVAS"),
   page=c(-0.3011050927839216,-0.23572233352106983,-0.15082288973458366,0.06843594798443019,0.06778266535223057,0.06561928356745671), R=c(yi, sei)))
# the page's exported scripts, run here: PM tau2 (tight), HKSJ-type "adhoc" test, PI with t_{k-1}
res <- rma(yi, sei=sei, method="PM", test="adhoc", control=list(tol=1e-12, maxiter=10000))
h <- qt(.975, res$k-1) * sqrt(res$tau2 + res$se^2)
cmp("forest-plot 'R live' / webr-validator quantities (page values from WebR, metafor 4.8-0; 6-digit)",
  data.frame(quantity=c("estimate","SE","CI lower","CI upper","tau2","I2","QE","PI lower (t k-1)","PI upper (t k-1)"),
   page=c(-0.227506,0.0436818,-0.415454,-0.0395585,0.00120095,20.9736,2.536775,-0.467417,0.012405),
   R=c(as.numeric(res$b), res$se, res$ci.lb, res$ci.ub, res$tau2, res$I2, res$QE, as.numeric(res$b)-h, as.numeric(res$b)+h)))
cat("pooled HR to GRADE (page ma-pooled-v1): 0.79651750390186 [0.6600406705753733, 0.9612136983452746]; R:", sprintf("%.14f [%.13f, %.13f]", exp(res$b), exp(res$ci.lb), exp(res$ci.ub)), "\n")
# forest-plot headline: fixed effect and RE-HKSJ shown to 2 dp
fe <- rma(yi, sei=sei, method="FE"); hk <- rma(yi, sei=sei, method="PM", test="knha")
cat(sprintf("fixed effect: %.4f [%.4f, %.4f] (page -0.23 [-0.30, -0.15]); PM + knha (no floor): %.4f [%.4f, %.4f]; PM + adhoc: %.4f [%.4f, %.4f] (page RE HKSJ -0.23 [-0.42, -0.04])\n", fe$b, fe$ci.lb, fe$ci.ub, hk$b, hk$ci.lb, hk$ci.ub, res$b, res$ci.lb, res$ci.ub))
# paper page (I2 21.7%, tau2 0.001) and review-project (RE-REML -0.228 [-0.314,-0.142], PI -0.470 to 0.0150, I2 22%, Q 2.54): which estimator reproduces which?
dl <- rma(yi, sei=sei, method="DL"); rm <- rma(yi, sei=sei, method="REML"); hm <- qt(.975, 2) * sqrt(rm$tau2 + rm$se^2)
cat(sprintf("DL:   mu %.4f tau2 %.5f I2 %.2f Q %.3f\n", dl$b, dl$tau2, dl$I2, dl$QE))
cat(sprintf("REML: mu %.4f [%.4f, %.4f] tau2 %.5f I2 %.2f Q %.3f PI(t k-1) %.4f, %.4f\n", rm$b, rm$ci.lb, rm$ci.ub, rm$tau2, rm$I2, rm$QE, rm$b-hm, rm$b+hm))
cat("page (review-project): RE-REML -0.228 [-0.314, -0.142], PI -0.470 to 0.0150, I2 22%, Q 2.54;  page (paper): I2 21.7%, tau2 0.001, per-study HR 0.740, 0.790, 0.860\n")
# the paper page's I2 21.7: with which tau2 / formula?
cat(sprintf("I2 by estimator: DL %.1f, REML %.1f, PM %.1f, ML %.1f, EB %.1f, HE %.1f, SJ %.1f\n", rma(yi,sei=sei,method="DL")$I2, rm$I2, res$I2, rma(yi,sei=sei,method="ML")$I2, rma(yi,sei=sei,method="EB")$I2, rma(yi,sei=sei,method="HE")$I2, rma(yi,sei=sei,method="SJ")$I2))
# grade-sof 'Load pooled': HR 0.7965 (0.66 to 0.9612) as shown
cat("grade-sof appended outcome shows HR 0.7965 (0.66 to 0.9612); R exp(PM estimate) =", sprintf("%.4f (%.4f to %.4f)", exp(res$b), exp(res$ci.lb), exp(res$ci.ub)), "\n")
