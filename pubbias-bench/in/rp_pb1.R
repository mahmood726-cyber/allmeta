suppressPackageStartupMessages({library(PublicationBias); library(metafor); library(robumeta)})
options(width=200, digits=7)
pdf(NULL)
T <- function(label, expr) {
  cat("\n---", label, "---\n")
  r <- tryCatch(withCallingHandlers(expr, warning=function(w){cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")},
                message=function(m){cat("  [message]", conditionMessage(m)); invokeRestart("muffleMessage")}),
                error=function(e){cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
  invisible(r)
}
Q <- function(expr) suppressMessages(suppressWarnings(expr))
st <- function(o) as.data.frame(o$stats)
cat("PublicationBias", as.character(packageVersion("PublicationBias")), "metabias", as.character(packageVersion("metabias")), "robumeta", as.character(packageVersion("robumeta")), R.version.string, "\n")
set.seed(1)
mk <- function(k, mu=.3, tau=.2, sel=TRUE) { y <- v <- numeric(0); while (length(y) < k) { vv <- runif(1,.01,.15); yy <- rnorm(1, mu, sqrt(vv+tau^2)); aff <- yy/sqrt(vv) > 1.96; if (!sel || aff || runif(1) < .3) { y <- c(y,yy); v <- c(v,vv) } }; data.frame(yi=y, vi=v) }
d <- mk(30); cat("data: k=30, affirmative:", sum(d$yi/sqrt(d$vi) > qnorm(.975)), "\n")

cat("\n==================== PASTE ROW 1: values$k overwritten (fixed) ====================\n")
T("fixed small=TRUE", {o <- Q(pubbias_svalue(d$yi, d$vi, model_type="fixed")); cat("values$k =", o$values$k, " (true k = 30; qt(.975,29) =", qt(.975,29), ")\n"); print(st(o))})
T("fixed small=FALSE", {o <- Q(pubbias_svalue(d$yi, d$vi, model_type="fixed", small=FALSE)); cat("values$k =", o$values$k, "\n")})
T("robust", {o <- Q(pubbias_svalue(d$yi, d$vi, model_type="robust")); cat("values$k =", o$values$k, "\n"); print(st(o))})

cat("\n==================== PASTE ROW 2: alpha_select ignored in robust S-value search ====================\n")
brute <- function(yi, vi, q, param, grid, ...) { f <- sapply(grid, function(e) Q(pubbias_meta(yi, vi, selection_ratio=e, ...))$stats[[param]]); i <- which(f <= q)[1]; if (is.na(i)) return(NA); if (i == 1) return(grid[1]); e0 <- grid[i-1]; e1 <- grid[i]; uniroot(function(e) Q(pubbias_meta(yi, vi, selection_ratio=e, ...))$stats[[param]] - q, c(e0, e1), tol=1e-8)$root }
grid <- c(seq(1, 20, by=.25), seq(21, 200, by=1))
for (as in c(.05, .01, .10)) { cat("\nalpha_select =", as, " k_affirmative =", sum(2*pnorm(-abs(d$yi)/sqrt(d$vi)) < as & d$yi > 0), "\n")
  for (q in c(0, .1)) T(paste("robust, q =", q), { o <- Q(pubbias_svalue(d$yi, d$vi, q=q, model_type="robust", alpha_select=as)); print(st(o))
    cat("   brute force (pubbias_meta with alpha_select =", as, "): sval_est =", brute(d$yi, d$vi, q, "estimate", grid, model_type="robust", alpha_select=as), " sval_ci =", brute(d$yi, d$vi, q, "ci_lower", grid, model_type="robust", alpha_select=as), "\n")
    cat("   brute force (pubbias_meta with alpha_select = .05)   : sval_est =", brute(d$yi, d$vi, q, "estimate", grid, model_type="robust", alpha_select=.05), " sval_ci =", brute(d$yi, d$vi, q, "ci_lower", grid, model_type="robust", alpha_select=.05), "\n") })
  for (q in c(0, .1)) T(paste("fixed, q =", q), { o <- Q(pubbias_svalue(d$yi, d$vi, q=q, model_type="fixed", alpha_select=as)); print(st(o))
    cat("   brute force fixed: sval_est =", brute(d$yi, d$vi, q, "estimate", grid, model_type="fixed", alpha_select=as), " sval_ci =", brute(d$yi, d$vi, q, "ci_lower", grid, model_type="fixed", alpha_select=as), "\n") }) }

cat("\n==================== PASTE ROW 3: robust worst-case CI always 95%; 1 nonaffirmative uses z ====================\n")
for (cl in c(.80, .95, .99)) T(paste("pubbias_meta robust return_worst_meta, ci_level", cl), { o <- Q(pubbias_meta(d$yi, d$vi, selection_ratio=4, ci_level=cl, return_worst_meta=TRUE)); print(st(o))
  dn <- d[!(d$yi/sqrt(d$vi) > qnorm(.975)),]; t2 <- rma.uni(d$yi, d$vi)$tau2; r <- robu(yi ~ 1, studynum=1:nrow(dn), data=dn, userweights=1/(dn$vi+t2), var.eff.size=dn$vi, small=TRUE)$reg_table
  cat("   expected worst-case CI at level", cl, ":", r$b.r - qt(1-(1-cl)/2, r$dfs)*r$SE, r$b.r + qt(1-(1-cl)/2, r$dfs)*r$SE, " (95%:", r$CI.L, r$CI.U, ")\n") })
for (cl in c(.80, .99)) T(paste("fixed worst meta ci_level", cl), print(st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=4, ci_level=cl, model_type="fixed", return_worst_meta=TRUE)))))
# effect on "Not possible" decision: find data where worst-case lower CI limit is > q at the requested level but < q at 95% or vice versa
set.seed(33); found <- 0
for (i in 1:400) { dd <- mk(12, mu=.35, tau=.1); aff <- dd$yi/sqrt(dd$vi) > qnorm(.975); if (sum(!aff) < 3 || sum(aff) < 1) next
  dn <- dd[!aff,]; t2 <- rma.uni(dd$yi, dd$vi)$tau2; r <- tryCatch(robu(yi ~ 1, studynum=1:nrow(dn), data=dn, userweights=1/(dn$vi+t2), var.eff.size=dn$vi, small=TRUE)$reg_table, error=function(e) NULL); if (is.null(r)) next
  lo95 <- r$b.r - qt(.975, r$dfs)*r$SE; lo60 <- r$b.r - qt(.80, r$dfs)*r$SE
  if (lo95 < 0 && lo60 > 0.02) { found <- found+1; o <- Q(pubbias_svalue(dd$yi, dd$vi, q=0, ci_level=.60)); 
    cat(sprintf("dataset %d: worst-case lower limit 60%% = %.4f (>0 so CI cannot be shifted to 0: expected 'Not possible'), 95%% = %.4f; pubbias_svalue(ci_level=.60) sval_ci = %s ; brute-force scan to 200 of 60%% ci_lower: min = %.4f\n", i, lo60, lo95, format(o$stats$sval_ci), min(sapply(c(1,2,5,10,20,50,100,200), function(e) Q(pubbias_meta(dd$yi, dd$vi, selection_ratio=e, ci_level=.60))$stats$ci_lower))))
    if (found >= 3) break } }
d1 <- data.frame(yi=c(.5,.6,.45,.7,.05), vi=c(.02,.03,.02,.05,.01))
T("1 nonaffirmative, robust small=TRUE worst meta", { o <- Q(pubbias_meta(d1$yi, d1$vi, selection_ratio=3, return_worst_meta=TRUE)); print(st(o)); cat("   z-interval:", .05 + c(-1,1)*qnorm(.975)*.1, "\n") })
T("1 nonaffirmative svalue robust", print(st(Q(pubbias_svalue(d1$yi, d1$vi)))))
T("1 nonaffirmative svalue fixed", print(st(Q(pubbias_svalue(d1$yi, d1$vi, model_type="fixed")))))

cat("\n==================== PASTE ROW 4: naive-CI-contains-q check vs favor_positive ====================\n")
# pooled estimate negative, favor_positive = TRUE, q = -0.1 (closer to zero than estimate)
set.seed(4); dn <- data.frame(yi=c(-.5,-.4,-.6,-.3,-.45,-.2,.3,.35), vi=c(.01,.02,.02,.01,.015,.02,.01,.012))
for (mt in c("fixed","robust")) T(paste("est<0, favor_positive=TRUE, q=-0.1,", mt), { m0 <- Q(pubbias_meta(dn$yi, dn$vi, selection_ratio=1, model_type=mt)); print(st(m0)); o <- pubbias_svalue(dn$yi, dn$vi, q=-.1, model_type=mt, favor_positive=TRUE); print(st(o))
   cat("   naive CI [", m0$stats$ci_lower, ",", m0$stats$ci_upper, "] contains q=-0.1 ?", m0$stats$ci_lower < -.1 & m0$stats$ci_upper > -.1, "; code tests ci_upper > -q = +0.1 :", m0$stats$ci_upper > .1, "\n") })
dp <- transform(dn, yi=-yi)
for (mt in c("fixed","robust")) T(paste("est>0, favor_positive=FALSE, q=+0.1,", mt), { m0 <- Q(pubbias_meta(dp$yi, dp$vi, selection_ratio=1, model_type=mt, favor_positive=FALSE)); print(st(m0)); o <- pubbias_svalue(dp$yi, dp$vi, q=.1, model_type=mt, favor_positive=FALSE); print(st(o)) })
# case where naive CI DOES contain q but check misses: est<0 wide CI
dw <- data.frame(yi=c(-.3,-.1,.05,-.25,.4), vi=c(.02,.02,.03,.02,.01))
for (mt in c("fixed","robust")) T(paste("wide CI: est<0, favor_positive=TRUE, q=-0.05,", mt), { m0 <- Q(pubbias_meta(dw$yi, dw$vi, selection_ratio=1, model_type=mt)); print(st(m0)); o <- pubbias_svalue(dw$yi, dw$vi, q=-.05, model_type=mt, favor_positive=TRUE); print(st(o)) })

cat("\n==================== PASTE ROW 5: favor_positive=FALSE scale of results; values$q ====================\n")
dm <- transform(d, yi=-yi)
T("pubbias_meta mirror fixed", { a <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=4, model_type="fixed"))); b <- st(Q(pubbias_meta(dm$yi, dm$vi, selection_ratio=4, model_type="fixed", favor_positive=FALSE))); print(a); print(b) })
T("pubbias_meta mirror robust", { a <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=4))); b <- st(Q(pubbias_meta(dm$yi, dm$vi, selection_ratio=4, favor_positive=FALSE))); print(a); print(b) })
for (mt in c("fixed","robust")) T(paste("svalue mirror", mt, "q=.1 / -.1"), { a <- Q(pubbias_svalue(d$yi, d$vi, q=.1, model_type=mt, return_worst_meta=TRUE)); b <- Q(pubbias_svalue(dm$yi, dm$vi, q=-.1, model_type=mt, favor_positive=FALSE, return_worst_meta=TRUE)); print(st(a)); print(st(b)); cat("   values$q: favor_positive=TRUE:", a$values$q, " favor_positive=FALSE (user passed -0.1):", b$values$q, "\n"); cat("   data yi head (returned): ", head(b$data$yi,3), " original:", head(dm$yi,3), "\n") })

cat("\n==================== PASTE ROW 6: significance_funnel pooled estimates ====================\n")
T("est_all only supplied", { p <- significance_funnel(d$yi, d$vi, est_all=.25); pts <- p$layers[[1]]$data; print(pts); b <- ggplot2::ggplot_build(p); cat("   layers:", length(p$layers), "\n") })
T("none supplied", { p <- significance_funnel(d$yi, d$vi); print(p$layers[[1]]$data); cat("   FE all =", as.numeric(rma(d$yi, d$vi, method="FE")$b), "\n") })
T("plot_pooled=FALSE: layers (is the just-significant line there?)", { p <- significance_funnel(d$yi, d$vi, plot_pooled=FALSE); print(sapply(p$layers, function(l) class(l$geom)[1])) })
T("plot_pooled=TRUE: layers", { p <- significance_funnel(d$yi, d$vi, plot_pooled=TRUE); print(sapply(p$layers, function(l) class(l$geom)[1])) })
T("funnel favor_positive=FALSE with all yi mirrored", { p <- significance_funnel(dm$yi, dm$vi, favor_positive=FALSE); print(table(p$data$affirm)); print(p$layers[[1]]$data) })
T("funnel: alpha_select .01", { p <- significance_funnel(d$yi, d$vi, alpha_select=.01); print(table(p$data$affirm)); print(sum(2*pnorm(-abs(d$yi)/sqrt(d$vi))<.01 & d$yi>0)) })
T("pval_plot data", { p <- pval_plot(d$yi, d$vi); print(summary(p$data$pval)); print(summary(pnorm(-d$yi/sqrt(d$vi)))) })

cat("\n==================== PASTE ROW 7: deprecations / invalid selection_tails ====================\n")
T("selection_tails = 3", pubbias_meta(d$yi, d$vi, selection_ratio=2, selection_tails=3))
T("robust default (warnings shown)", print(st(pubbias_meta(d$yi, d$vi, selection_ratio=2))))

cat("\n==================== NEW: hand formulas / robumeta ====================\n")
aff <- d$yi/sqrt(d$vi) > qnorm(.975)
for (eta in c(1, 2, 10, 200, 1e6)) { w <- ifelse(aff, 1, eta)/d$vi; est <- sum(w*d$yi)/sum(w); se <- sqrt(sum(w^2*d$vi))/sum(w)
  o <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=eta, model_type="fixed", small=FALSE))); o2 <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=eta, model_type="fixed", small=TRUE)))
  cat(sprintf("fixed eta=%g: pkg est %.8f se %.8f ci [%.6f, %.6f] p %.3g | hand est %.8f se %.8f z-ci [%.6f, %.6f] | small=TRUE ci [%.6f, %.6f] hand t(k-1) [%.6f, %.6f]\n", eta, o$estimate, o$se, o$ci_lower, o$ci_upper, o$p_value, est, se, est-qnorm(.975)*se, est+qnorm(.975)*se, o2$ci_lower, o2$ci_upper, est-qt(.975,29)*se, est+qt(.975,29)*se)) }
cat("FE (metafor) :", unlist(rma(d$yi, d$vi, method="FE")[c("b","se","ci.lb","ci.ub")]), "\n")
t2 <- rma.uni(d$yi, d$vi)$tau2
for (eta in c(1, 4, 50)) { r <- robu(yi ~ 1, studynum=1:30, data=d, userweights=ifelse(aff,1,eta)/(d$vi+t2), var.eff.size=d$vi, small=TRUE)$reg_table; o <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=eta)))
  cat(sprintf("robust eta=%g: pkg %.8f %.8f [%.6f, %.6f] p=%.4g | robu direct %.8f %.8f [%.6f, %.6f] p=%.4g\n", eta, o$estimate, o$se, o$ci_lower, o$ci_upper, o$p_value, r$b.r, r$SE, r$CI.L, r$CI.U, r$prob)) }
T("eta=1 robust vs rma + robust()", { r <- robust(rma(d$yi, d$vi, method="REML"), cluster=1:30, adjust=TRUE); cat("metafor RE REML + CR1:", r$b, r$se, r$ci.lb, r$ci.ub, "\n"); r2 <- robust(rma(d$yi, d$vi, method="REML"), cluster=1:30, clubSandwich=FALSE); print(st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=1)))) })
T("selection_ratio < 1", pubbias_meta(d$yi, d$vi, selection_ratio=.5))
T("sei instead of vi", print(all.equal(st(Q(pubbias_meta(d$yi, sei=sqrt(d$vi), selection_ratio=3))), st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=3))))))
T("svalue with sei only", print(st(Q(pubbias_svalue(d$yi, sei=sqrt(d$vi))))))
T("positional: pubbias_meta(yi, sei=) both vi & sei given (vi wins?)", print(st(Q(pubbias_meta(d$yi, d$vi, sqrt(d$vi)*2, selection_ratio=3)))))

cat("\n==================== NEW: invariances ====================\n")
for (mt in c("fixed","robust")) { cat("\nmodel", mt, "\n")
  base <- Q(pubbias_svalue(d$yi, d$vi, q=.1, model_type=mt)); bm <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=5, model_type=mt)))
  cat("base sval:", format(base$stats$sval_est), format(base$stats$sval_ci), " meta eta=5:", unlist(bm[2:5]), "\n")
  for (c in c(1e-4, 1e-2, 10, 1e3)) { o <- tryCatch(Q(pubbias_svalue(d$yi*c, d$vi*c^2, q=.1*c, model_type=mt)), error=function(e) list(stats=list(sval_est=conditionMessage(e), sval_ci=NA))); m <- tryCatch(st(Q(pubbias_meta(d$yi*c, d$vi*c^2, selection_ratio=5, model_type=mt))), error=function(e) NULL)
    cat(sprintf("  c=%g: sval_est %s sval_ci %s | meta/c: %s\n", c, format(o$stats$sval_est), format(o$stats$sval_ci), if (is.null(m)) "ERR" else paste(signif(unlist(m[2:5])/c, 8), collapse=" "))) }
  p <- sample(30); o <- Q(pubbias_svalue(d$yi[p], d$vi[p], q=.1, model_type=mt)); m <- st(Q(pubbias_meta(d$yi[p], d$vi[p], selection_ratio=5, model_type=mt)))
  cat("  row-permuted: sval", format(o$stats$sval_est), format(o$stats$sval_ci), " meta:", unlist(m[2:5]), "\n")
  dna <- rbind(d, data.frame(yi=c(NA,.2), vi=c(.02,NA)))
  T(paste(mt, "NA rows meta"), print(st(pubbias_meta(dna$yi, dna$vi, selection_ratio=5, model_type=mt))))
  T(paste(mt, "NA rows svalue"), print(st(pubbias_svalue(dna$yi, dna$vi, q=.1, model_type=mt))))
}
cat("\n==================== NEW: edge cases ====================\n")
T("all affirmative", pubbias_meta(c(.5,.6,.7), c(.01,.01,.01), selection_ratio=2))
T("none affirmative", pubbias_meta(c(.05,.06,-.07), c(.01,.01,.01), selection_ratio=2))
T("alpha_select=.5 in svalue where at .05 no affirmative (m0 uses .05)", print(st(pubbias_svalue(c(.1,.12,-.07,.11,.02), c(.01,.01,.01,.01,.01), alpha_select=.5, model_type="fixed"))))
T("alpha_select=.001 in svalue where at .05 all are affirmative (m0 uses .05)", print(st(pubbias_svalue(c(.3,.32,.27,.31,.25), c(.01,.01,.01,.01,.01), alpha_select=.001, model_type="fixed"))))
T("k=2 (1 aff, 1 non) robust", print(st(pubbias_meta(c(.5,.05), c(.01,.01), selection_ratio=2))))
T("k=2 fixed", print(st(pubbias_meta(c(.5,.05), c(.01,.01), selection_ratio=2, model_type="fixed"))))
T("k=2 svalue fixed", print(st(pubbias_svalue(c(.5,.05), c(.01,.01), model_type="fixed"))))
T("k=2 svalue robust", print(st(pubbias_svalue(c(.5,.05), c(.01,.01), model_type="robust"))))
T("z exactly 1.96 (p == alpha?)", { y <- c(qnorm(.975)*.1, .5, .02, .1); print(Q(pubbias_meta(y, rep(.01,4), selection_ratio=2, model_type="fixed"))$data) })
T("huge z: p underflows to 0", print(Q(pubbias_meta(c(5, .5, .02, .1), c(.01,.01,.01,.01), selection_ratio=2, model_type="fixed"))$stats))
T("huge selection ratio 1e8 fixed vs worst", print(st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=1e8, model_type="fixed", return_worst_meta=TRUE)))))
T("huge selection ratio 1e8 robust vs worst", print(st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=1e8, return_worst_meta=TRUE)))))
T("tiny SE 1e-6", print(st(Q(pubbias_meta(c(.3,.31,.01), c(1e-12,.01,.01), selection_ratio=2, model_type="fixed")))))
T("zero variance", print(st(pubbias_meta(c(.3,.31,.01), c(0,.01,.01), selection_ratio=2, model_type="fixed"))))
T("fixed p-value for huge t (1-pt cancellation)", print(st(Q(pubbias_meta(d$yi*10, d$vi, selection_ratio=1, model_type="fixed")))))
T("selection_tails=2 mirror", { a <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=4, selection_tails=2, model_type="fixed"))); b <- st(Q(pubbias_meta(-d$yi, d$vi, selection_ratio=4, selection_tails=2, model_type="fixed"))); print(a); print(b) })
T("corrected_meta deprecated wrapper", print(st(Q(corrected_meta(d$yi, d$vi, eta=4, model="fixed", favor.positive=TRUE)))))
T("svalue deprecated wrapper", print(st(Q(svalue(d$yi, d$vi, q=0, model="fixed", favor.positive=TRUE)))))
cl <- rep(1:10, each=3)
T("clustered robust", { o <- Q(pubbias_meta(d$yi, d$vi, cluster=cl, selection_ratio=4)); print(st(o)); r <- robu(yi ~ 1, studynum=cl, data=d, userweights=ifelse(aff,1,4)/(d$vi+t2), var.eff.size=d$vi, small=TRUE)$reg_table; print(r[,c("b.r","SE","dfs","CI.L","CI.U")]) })
T("clustered robust, cluster as unsorted labels (robu sorts by studynum?)", { cl2 <- sample(letters[1:10], 30, TRUE); o <- Q(pubbias_meta(d$yi, d$vi, cluster=cl2, selection_ratio=4)); print(st(o)); oo <- order(cl2); o2 <- Q(pubbias_meta(d$yi[oo], d$vi[oo], cluster=cl2[oo], selection_ratio=4)); print(st(o2)) })
T("clustered svalue", print(st(Q(pubbias_svalue(d$yi, d$vi, cluster=cl, q=.1)))))
cat("\nDONE\n")
