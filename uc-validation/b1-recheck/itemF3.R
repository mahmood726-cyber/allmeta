suppressMessages(library(metafor)); options(digits=8)
yi3 <- c(-0.3011050927839216,-0.23572233352106983,-0.15082288973458366); se3 <- c(0.06843594798443019,0.06778266535223057,0.06561928356745671)
for (me in c("DL","PM","REML","HS","EB")) { r <- rma(yi3, sei=se3, method=me); cat(me, "mu", coef(r), "se", r$se, "tau2", r$tau2, "I2", r$I2, "QE", r$QE, " ci", r$ci.lb, r$ci.ub, "\n") }
r <- rma(yi3, sei=se3, method="DL", test="knha"); cat("DL HK CI", r$ci.lb, r$ci.ub, " PI t(k-1)", coef(r)+c(-1,1)*qt(.975,2)*sqrt(r$tau2+r$se^2), "\n")
r <- rma(yi3, sei=se3, method="DL"); cat("DL PI t(k-1)", coef(r)+c(-1,1)*qt(.975,2)*sqrt(r$tau2+r$se^2), "\n")
cat("page/R-live (metafor 4.8): mu -0.227506 SE 0.0436818 CI -0.415454 -0.0395585 tau2 0.00120095 I2 20.9736 PI -0.467417 0.012405\n")
