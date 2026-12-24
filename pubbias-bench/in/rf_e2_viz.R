# rf lane: metaviz 0.4.0 funnel helpers vs metafor 5.2-1, pc2
library(metafor); library(metaviz); library(ggplot2)
cat("metaviz", as.character(packageVersion("metaviz")), "metafor", as.character(packageVersion("metafor")), "ggplot2", as.character(packageVersion("ggplot2")), R.version.string, "\n")
BODY <- r"---(
tc <- function(expr) withCallingHandlers(tryCatch(expr, error=function(e) {cat("  ERROR:", conditionMessage(e), "\n"); NULL}), warning=function(w) {cat("  WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")})
sec <- function(s) cat("\n==================== ", s, " ====================\n")
pdf(NULL)
layers <- function(p) sapply(p$layers, function(l) class(l$geom)[1])
d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg); d$sei <- sqrt(d$vi)
dh <- dat.hackshaw1998; dh$sei <- sqrt(dh$vi)

sec("E1 rma object with one categorical moderator (documented input)")
rmod <- rma(yi, vi, mods=~factor(alloc), data=d)
cat("viz_funnel: "); p <- tc(viz_funnel(rmod)); cat(if (is.null(p)) "failed" else "ok", "\n")
cat("funnelinf: "); p <- tc(funnelinf(rmod, n=4)); cat(if (is.null(p)) "failed" else "ok", "\n")
cat("viz_forest: "); p <- tc(viz_forest(rmod)); cat(if (is.null(p)) "failed" else "ok", "\n")
cat("viz_sunset: "); p <- tc(viz_sunset(rmod)); cat(if (is.null(p)) "failed" else "ok", "\n")
rmod2 <- rma(yi, vi, mods=~I(as.numeric(alloc=="random")), data=d); cat("viz_funnel, single 0/1 dummy: "); p <- tc(viz_funnel(rmod2)); cat(if (is.null(p)) "failed" else "ok", "\n")
cat("intercept-only rma object: "); p <- tc(viz_funnel(rma(yi, vi, data=d))); cat(if (is.null(p)) "failed" else "ok", "\n")

sec("E2 Egger line vs metafor regtest(model='lm')")
for (nm in c("bcg","hackshaw")) { dd <- if (nm=="bcg") d else dh; p <- viz_funnel(dd[,c("yi","sei")], egger=TRUE); b <- ggplot_build(p); i <- which(layers(p)=="GeomAbline"); ab <- b$data[[i]]
  rt <- regtest(dd$yi, dd$vi, model="lm"); f <- coef(lm(yi ~ sei, weights=1/vi, data=dd))
  # line drawn in (x = effect, y = -se because of scale_y_reverse): y_drawn = intercept + slope*x  -> se = -(intercept + slope*x)
  x0 <- -ab$intercept/ab$slope; dxdse <- -1/ab$slope
  cat(nm, ": abline intercept", ab$intercept, "slope", ab$slope, " => effect at se=0:", x0, " change in effect per unit se:", dxdse, " | Egger regression: limit estimate", f[1], rt$est, " slope", f[2], "\n") }

sec("E3 trim-and-fill overlay vs metafor::trimfill (L0)")
cmp <- function(dd, method, side) { p <- tc(viz_funnel(dd[,c("yi","sei")], method=method, trim_and_fill=TRUE, trim_and_fill_side=side)); if (is.null(p)) return(invisible())
  ly <- layers(p); b <- ggplot_build(p); ip <- which(ly=="GeomPoint"); iv <- which(ly=="GeomVline")
  tf <- trimfill(rma(yi, vi, data=dd, method=method), side=side); filled_mf <- sort(c(tf$yi)[tf$fill])
  if (length(ip) >= 2) { filled_mv <- sort(b$data[[ip[1]]]$x); dash <- if (length(iv) >= 2) unique(b$data[[iv[2]]]$xintercept) else NA } else { filled_mv <- numeric(0); dash <- NA }
  cat(sprintf("%s side=%s: k0 metaviz %d, metafor %d; max |filled diff| %s; metaviz dashed line %.5f | metafor adjusted estimate %.5f (unadjusted %.5f)\n", method, side, length(filled_mv), tf$k0, if (length(filled_mv)==length(filled_mf) && length(filled_mf) > 0) format(max(abs(filled_mv-filled_mf)), digits=3) else "n/a", dash, tf$beta[1], rma(yi, vi, data=dd, method=method)$beta[1])) }
for (m in c("FE","DL","REML")) { cmp(dh, m, "left"); cmp(d, m, "right") }
set.seed(2); k <- 30; v <- runif(k,.01,.3); y <- rnorm(k,.3,sqrt(v+.1)); keep <- y/sqrt(v) > rnorm(k,.3,1); ds <- data.frame(yi=y[keep], vi=v[keep]); ds$sei <- sqrt(ds$vi); for (m in c("FE","DL","REML")) cmp(ds, m, "left")
cat("rma object input: "); p <- tc(viz_funnel(rma(yi, vi, data=dh, method="DL"), trim_and_fill=TRUE)); if (!is.null(p)) { b <- ggplot_build(p); iv <- which(layers(p)=="GeomVline"); cat("solid line", unique(b$data[[iv[1]]]$xintercept), " dashed", unique(b$data[[iv[2]]]$xintercept), "\n") }
cat("unit dependence of the 0.01 stopping rule (effects*1000, se*1000): "); dk <- ds; dk$yi <- dk$yi*1000; dk$sei <- dk$sei*1000; dk$vi <- dk$vi*1e6; cmp(dk, "FE", "left")

sec("E4 trim-and-fill loop when the Duval-Tweedie iteration cycles")
tfseq <- function(yi, vi) { o <- order(yi); yi <- yi[o]; vi <- vi[o]; k <- length(yi); k0 <- 0; seen <- c(); for (it in 1:60) { w <- 1/vi[1:(k-k0)]; b <- sum(w*yi[1:(k-k0)])/sum(w); dd <- yi-b; Tn <- sum(rank(abs(dd))[dd>0]); k1 <- round(max((4*Tn-k*(k+1))/(2*k-1),0)); seen <- c(seen, k1); if (k1==k0) return(list(conv=TRUE, seq=seen)); k0 <- k1 }; list(conv=FALSE, seq=seen) }
set.seed(123); found <- NULL; ntry <- 0
while (is.null(found) && ntry < 200000) { ntry <- ntry+1; k <- sample(6:14,1); v <- exp(runif(k, log(.002), log(.5))); y <- rnorm(k, 0, sqrt(v)) + sqrt(v)*runif(1,0,2); r <- tfseq(y, v); if (!r$conv) found <- list(y=y, v=v, seq=r$seq) }
cat("datasets tried:", ntry, " cycling dataset found:", !is.null(found), "\n")
if (!is.null(found)) { cat("yi <- c(", paste(signif(found$y,6), collapse=","), ")\nvi <- c(", paste(signif(found$v,6), collapse=","), ")\n k0 sequence:", head(found$seq, 14), "...\n")
  y <- signif(found$y,6); v <- signif(found$v,6); cat("still cycles after rounding:", !tfseq(y, v)$conv, "\n")
  cat("metafor::trimfill(side='left', EE): "); t <- tc(trimfill(rma(y, v, method="EE"), side="left")); if (!is.null(t)) cat("k0", t$k0, "\n")
  cat("metaviz::viz_funnel(trim_and_fill=TRUE) with a 30 s time limit: "); t0 <- proc.time()[3]; r <- tryCatch({ setTimeLimit(elapsed=30, transient=TRUE); p <- viz_funnel(data.frame(y, sqrt(v)), trim_and_fill=TRUE); "returned" }, error=function(e) paste("stopped:", conditionMessage(e))); setTimeLimit(elapsed=Inf); cat(r, " after", round(proc.time()[3]-t0,1), "s\n") }

sec("E5 contours; method; contours_type")
p <- viz_funnel(d[,c("yi","sei")]); b <- ggplot_build(p); ly <- layers(p); ipo <- which(ly=="GeomPolygon"); ipa <- which(ly=="GeomPath"); maxse <- max(d$sei) + diff(range(d$sei))*.1
cat("sig contour x at max se:", sort(unique(round(b$data[[ipo[1]]]$x, 6))), " hand:", round(c(-qnorm(.995), -qnorm(.975), 0, qnorm(.975), qnorm(.995))*maxse, 6), "\n")
fe <- rma(yi, vi, data=d, method="FE"); dl <- rma(yi, vi, data=d, method="DL")
fd <- b$data[[ipa[2]]]; cat("FE funnel contour x:", round(fd$x, 5), " hand:", round(c(fe$beta - 1.959964*maxse, fe$beta, fe$beta, fe$beta + 1.959964*maxse), 5), "\n")
p <- viz_funnel(d[,c("yi","sei")], method="DL", contours_type="REM"); b <- ggplot_build(p); fd <- b$data[[which(layers(p)=="GeomPath")[2]]]; cat("DL + REM contour x:", round(fd$x, 5), " hand:", round(c(dl$beta - 1.959964*sqrt(maxse^2+dl$tau2), dl$beta - 1.959964*sqrt(dl$tau2), dl$beta + 1.959964*sqrt(dl$tau2), dl$beta + 1.959964*sqrt(maxse^2+dl$tau2)), 5), "\n")
p <- viz_funnel(d[,c("yi","sei")], contours_type="REM"); b <- ggplot_build(p); fd <- b$data[[which(layers(p)=="GeomPath")[2]]]; cat("default method (FE) + contours_type='REM' contour x:", round(fd$x, 5), " (tau2 used = 0; DL tau2 =", dl$tau2, ")\n")
p <- viz_funnel(d[,c("yi","sei")], method="DL"); b <- ggplot_build(p); cat("vline method=DL:", unique(b$data[[which(layers(p)=="GeomVline")[1]]]$xintercept), " rma DL:", dl$beta, " FE:", fe$beta, "\n")
p <- viz_funnel(rma(yi, vi, data=d, method="REML"), method="FE"); b <- ggplot_build(p); cat("rma REML object + method='FE' argument: vline", unique(b$data[[which(layers(p)=="GeomVline")[1]]]$xintercept), " REML est", rma(yi, vi, data=d)$beta, "\n")
cat("invalid contours_type: "); p <- tc(viz_funnel(d[,c("yi","sei")], contours_type="RE")); cat(if (is.null(p)) "failed" else "ok", "\n")
cat("y_axis='precision': "); p <- tc(viz_funnel(d[,c("yi","sei")], y_axis="precision", egger=TRUE, trim_and_fill=TRUE, trim_and_fill_side="right")); if (!is.null(p)) { b <- ggplot_build(p); cat("layers:", layers(p), "; point y range", range(b$data[[which(layers(p)=="GeomPoint")[2]]]$y), " 1/se range", range(1/d$sei), "\n") }
cat("group with NA: "); g <- as.character(d$alloc); g[2] <- NA; p <- tc(viz_funnel(d[,c("yi","sei")], group=g)); if (!is.null(p)) { b <- tc(ggplot_build(p)); cat("points drawn:", nrow(b$data[[which(layers(p)=="GeomPoint")[1]]]), "of", nrow(d), "\n") }
cat("NA in effect with group: "); d2 <- d[,c("yi","sei")]; d2$yi[3] <- NA; p <- tc(viz_funnel(d2, group=d$alloc)); if (!is.null(p)) { b <- ggplot_build(p); cat("points drawn:", nrow(b$data[[which(layers(p)=="GeomPoint")[1]]]), "\n") }
cat("addev_contours FE: sign convention check: "); p <- tc(viz_funnel(dh[,c("yi","sei")], addev_contours=TRUE, detail_level=.2)); cat(if (is.null(p)) "failed" else "ok", "\n")

sec("E6 funnelinf")
set.seed(1); p <- tc(funnelinf(d[,c("yi","sei")], n=6, egger=TRUE, trim_and_fill=TRUE, trim_and_fill_side="right")); if (!is.null(p)) { b <- tc(ggplot_build(p)); cat("layers:", layers(p), "\n"); pts <- b$data[[tail(which(layers(p)=="GeomPoint"),1)]]; cat("panels:", length(unique(pts$PANEL)), " points per panel:", unique(table(pts$PANEL)), "\n") }
set.seed(1); p <- tc(funnelinf(d[,c("yi","sei")], n=20, null_model="REM")); if (!is.null(p)) { b <- ggplot_build(p); pts <- b$data[[tail(which(layers(p)=="GeomPoint"),1)]]; sds <- tapply(pts$x, pts$PANEL, sd); cat("REM null: sd of effects per panel (min, median, max):", round(range(sds)[1],3), round(median(sds),3), round(range(sds)[2],3), " observed sd:", round(sd(d$yi),3), "\n") }
set.seed(1); p <- tc(funnelinf(d[,c("yi","sei")], n=20, null_model="FEM")); if (!is.null(p)) { b <- ggplot_build(p); pts <- b$data[[tail(which(layers(p)=="GeomPoint"),1)]]; sds <- tapply(pts$x, pts$PANEL, sd); cat("FEM null: sd per panel (min, median, max):", round(range(sds)[1],3), round(median(sds),3), round(range(sds)[2],3), "\n") }

sec("E7 viz_sunset power")
pw <- function(se, te, a=.05) 1 - pnorm(qnorm(1-a/2)*se, abs(te), se) + pnorm(qnorm(a/2)*se, abs(te), se)
p <- viz_sunset(dh[,c("yi","sei")]); b <- ggplot_build(p); rc <- b$data[[which(layers(p)=="GeomRect")[1]]]; fe <- rma(yi, vi, data=dh, method="FE")$beta[1]
bnd <- sort(unique(c(abs(rc$ymin), abs(rc$ymax)))); cat("true effect (FE):", fe, "\nband boundaries (se):", round(bnd, 4), "\npower at boundaries:", round(pw(bnd, fe), 3), "\n")
p <- viz_sunset(dh[,c("yi","sei")], true_effect=.5); b <- ggplot_build(p); rc <- b$data[[which(layers(p)=="GeomRect")[1]]]; bnd <- sort(unique(c(abs(rc$ymin), abs(rc$ymax)))); cat("true_effect=.5: boundaries:", round(bnd,4), " power:", round(pw(bnd, .5),3), "\n")
p <- viz_sunset(dh[,c("yi","sei")], true_effect=-.5); b <- ggplot_build(p); rc <- b$data[[which(layers(p)=="GeomRect")[1]]]; cat("true_effect=-.5: boundaries:", round(sort(unique(c(abs(rc$ymin), abs(rc$ymax)))),4), "\n")
p <- viz_sunset(dh[,c("yi","sei")], true_effect=.5, sig_level=.01); b <- ggplot_build(p); rc <- b$data[[which(layers(p)=="GeomRect")[1]]]; bnd <- sort(unique(c(abs(rc$ymin), abs(rc$ymax)))); cat("sig_level=.01: boundaries:", round(bnd,4), " power:", round(pw(bnd, .5, .01),3), "\n")
p <- viz_sunset(dh[,c("yi","sei")], true_effect=.5, method="DL", power_stats=TRUE); cap <- p$labels$caption; cat("caption:", paste(deparse(cap), collapse=" "), "\n")
sp <- pw(dh$sei, .5); O <- sum(2*pnorm(-abs(dh$yi/dh$sei)) <= .05); E <- sum(sp); cat("hand: median power", round(median(sp)*100,1), " E", round(E,2), " O", O, " TES chi2 p", round(pchisq((O-E)^2/E + (O-E)^2/(length(sp)-E), 1, lower.tail=FALSE),3), " R-index", round((2*median(sp) - O/length(sp))*100,1), "\n")
tt <- tes(dh$yi, dh$vi, theta=.5, test="chi2", tes.alternative="two.sided"); cat("metafor tes (two-sided chi2): O", tt$O, "E", round(tt$E,2), "p", round(tt$pval,3), "\n")
f33 <- function(x) median(pw(dh$sei, x)) - .33; cat("d33 by hand:", round(uniroot(f33, c(0,10), tol=1e-10)$root, 2), " d66:", round(uniroot(function(x) median(pw(dh$sei, x)) - .66, c(0,10), tol=1e-10)$root, 2), "\n")
cat("true_effect=0: "); p <- tc(viz_sunset(dh[,c("yi","sei")], true_effect=0)); cat(if (is.null(p)) "failed" else "ok", "\n")
cat("y_axis precision: "); p <- tc(viz_sunset(dh[,c("yi","sei")], y_axis="precision", true_effect=.3)); if (!is.null(p)) { b <- ggplot_build(p); rc <- b$data[[which(layers(p)=="GeomRect")[1]]]; bnd <- sort(unique(c(rc$ymin, rc$ymax))); cat("boundaries (1/se):", round(bnd,3), " power:", round(pw(1/bnd, .3),3), "\n") }
cat("\nDONE\n")

)---"
for (.e in parse(text=BODY, keep.source=FALSE)) tryCatch(eval(.e, globalenv()), error=function(err) cat("  STATEMENT ERROR:", conditionMessage(err), "\n"))
cat("\nEND OF SCRIPT\n")
