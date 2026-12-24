# Third pasted audit (24 Dec 13:32Z): rows re-run in native R. Each block prints observed values.
suppressMessages({library(meta); library(metasens); library(weightr); library(puniform)})
for (p in c("meta","metasens","weightr","puniform")) cat(p, as.character(packageVersion(p)), "\n")
tc <- function(lab, expr) { cat("\n## ", lab, "\n", sep=""); r <- tryCatch(withCallingHandlers(expr, warning=function(w) { cat("  warning:", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error=function(e) { cat("  ERROR:", conditionMessage(e), "\n"); NULL }); invisible(r) }
set.seed(1)
k <- 12; se <- seq(.08,.45,length=k); te <- c(.05,.1,.02,.15,.2,.12,.3,.25,.4,.38,.55,.6)
tc("T3-1 lfkindex with one missing effect / one missing SE vs rows deleted", {
  cat("  full:", lfkindex(te, se)$lfkindex, "\n")
  te1 <- te; te1[4] <- NA; cat("  TE[4]=NA:", lfkindex(te1, se)$lfkindex, "  deleted:", lfkindex(te[-4], se[-4])$lfkindex, "\n")
  se1 <- se; se1[4] <- NA; cat("  seTE[4]=NA:", lfkindex(te, se1)$lfkindex, "  deleted:", lfkindex(te[-4], se[-4])$lfkindex, "\n") })
tc("T3-2 lfkindex sign symmetry", {
  cat("  te:", lfkindex(te, se)$lfkindex, "  -te:", lfkindex(-te, se)$lfkindex, "\n")
  ts <- c(-.3,-.2,-.1,0,.1,.2,.3); ss <- c(.3,.2,.1,.05,.1,.2,.3); cat("  exactly symmetric data:", lfkindex(ts, ss)$lfkindex, " (expected 0)\n")
  for (cc in c(.01,1,100)) cat("  scale", cc, ":", lfkindex(te*cc, se*cc)$lfkindex, "\n") })
v <- se^2
tc("T3-4 weightr v = 0", weightfunct(c(te,.2), c(v,0)))
tc("T3-5 weightr steps = 1", weightfunct(te, v, steps=1))
tc("T3-6 weightr fe=TRUE heading", { out <- capture.output(print(weightfunct(te, v, fe=TRUE))); cat(paste("  ", grep("Heterogeneity", out, value=TRUE)), sep="\n") })
yi <- c(.5,.6,.45,.7,.52,.33,.2); vi <- c(.04,.05,.03,.06,.04,.05,.06)
tc("T3-7 puni_star misspelled control name", { a <- puni_star(yi=yi, vi=vi, side="right", control=list(max.iter=5)); b <- puni_star(yi=yi, vi=vi, side="right", control=list(maxiter=5)); d <- puni_star(yi=yi, vi=vi, side="right"); cat("  est misspelled:", a$est, " default:", d$est, " maxiter=5:", b$est, "\n") })
tc("T3-8 puniform without recognised input", puniform(side="right"))
tc("T3-9 snapshot non-significant original", print(snapshot(ri=c(.1,.2), ni=c(30,80))))
tc("T3-10a hybrid two-study, flagged conventional non-significant", { r <- hybrid(ri=c(.1,.2), ni=c(30,80), conventional=c(1,0), side="right", control=list(implementation="two")); print(unlist(r[c("est.hy","ci.lb.hy","ci.ub.hy","x.hy","pval.hy")])) })
tc("T3-10b same, conventional omitted", { r <- hybrid(ri=c(.1,.2), ni=c(30,80), side="right", control=list(implementation="two")); print(unlist(r[c("est.hy","ci.lb.hy","ci.ub.hy")])) })
tc("T3-3 gm() n.com (code only; check object exists)", cat("  body mentions n.com:", any(grepl("n.com", deparse(metasens:::gm))), "\n"))
