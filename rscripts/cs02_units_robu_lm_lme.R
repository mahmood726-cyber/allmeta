PRELUDE <- "# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists(\"/host/rh/load_cs.R\")) { source(\"/host/rh/load_cs.R\")
} else { suppressPackageStartupMessages({library(metafor); library(clubSandwich); library(robumeta); library(nlme)}); data(corrdat, package=\"robumeta\"); data(hierdat, package=\"robumeta\") }
options(width=220, digits=7)
sg <- function(x) format(signif(as.numeric(x),6))
"
if (file.exists("/host/scratch/rscripts/_prelude.R")) source("/host/scratch/rscripts/_prelude.R") else eval(parse(text=PRELUDE))
scales <- c(1,1e-1,1e-2,3e-3,1e-3,1e-4,1e-6,10,1e3,1e5,1e6,1e7,1e8)
cat("\n== robu (CORR, HIER) and lm/WLS: SE/s and df for CR2 ==\n")
for (s in scales) { d <- corrdat; d$effectsize <- d$effectsize*s; d$var <- d$var*s^2
  r <- tryCatch({ f <- robu(effectsize ~ males, data=d, studynum=studyid, var.eff.size=var, modelweights="CORR", small=TRUE)
    ct <- coef_test(f, vcov="CR2"); c(ct$SE/s, ct$df_Satt, f$reg_table$SE/s, f$reg_table$dfs) }, error=function(e) rep(NA,8))
  l <- tryCatch({ f <- lm(effectsize ~ males, data=d, weights=1/var)
    ct <- coef_test(f, vcov="CR2", cluster=d$studyid); c(ct$SE/s, ct$df_Satt) }, error=function(e) rep(NA,4))
  l2 <- tryCatch({ f <- lm(effectsize ~ males, data=d, weights=1/var)
    ct <- coef_test(f, vcov="CR2", cluster=d$studyid, target=d$var); c(ct$SE/s, ct$df_Satt) }, error=function(e) rep(NA,4))
  cat("s=",s," robu CS:", sg(r[1:4]), "| robu own:", sg(r[5:8]), "| lm wls:", sg(l), "| lm target=var:", sg(l2), "\n")
}
cat("\n== lme / gls (raw-data models), outcome rescaled ==\n")
data(Orthodont, package="nlme")
for (s in c(1,1e-3,1e-4,1e-6,1e3,1e6,1e8)) { d <- as.data.frame(Orthodont); d$distance <- d$distance*s
  a <- tryCatch({ f <- lme(distance ~ age, random=~1|Subject, data=d, control=lmeControl(returnObject=TRUE))
    ct <- coef_test(f, vcov="CR2"); c(ct$SE/s, ct$df_Satt)}, error=function(e) {cat("lme err:",conditionMessage(e),"\n"); rep(NA,4)})
  b <- tryCatch({ f <- gls(distance ~ age, correlation=corCompSymm(form=~1|Subject), data=d)
    ct <- coef_test(f, vcov="CR2"); c(ct$SE/s, ct$df_Satt)}, error=function(e) {cat("gls err:",conditionMessage(e),"\n"); rep(NA,4)})
  cat("s=",s," lme:", sg(a), "| gls:", sg(b), "\n") }
