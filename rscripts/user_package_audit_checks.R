# Reproduction checks for the R package audit (run 2026-12-24, R 4.3.3).
# Each section is self-contained and was run on its own; run sections one at a time.
# Versions: clubSandwich 0.7.1, metaplus 1.0-10, estmeansd 1.0.1, metamedian 1.2.2, pimeta 1.1.4, MAd 0.8-4, metagam 0.4.1, meta4diag 2.1.1


############################################################
# SECTION: mad1
############################################################
suppressMessages({library(MAd); library(metafor)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e))); cat("##", label, "\n"); print(r); cat("\n") }
t("r_to_d(-0.3,100) vs r_to_d(0.3,100) [sign]", c(r_to_d(-0.3,100), r_to_d(0.3,100), r_to_d(0,100)))
t("r_from_t(-2.5,40)", r_from_t(-2.5,40))
set.seed(1)
# robustSE clustering
d <- data.frame(id=rep(1:10, each=4)); d$u <- rep(rnorm(10,0,.5), each=4); d$x <- rep(rnorm(10), each=4); d$vi <- runif(40,.02,.06); d$yi <- .3 + .2*d$x + d$u + rnorm(40,0,sqrt(d$vi))
m <- rma(yi, vi, mods=~x, data=d)
t("robustSE no cluster", robustSE(m))
t("robustSE cluster=id (se should differ from no-cluster other than df)", robustSE(m, cluster=d$id))
t("metafor robust CR1 cluster", {r <- robust(m, cluster=d$id, adjust=TRUE); cbind(r$beta, r$se)})
# omni negative tau2
h <- data.frame(g=c(.30,.31,.29,.30,.32), v=c(.04,.05,.03,.06,.04))
o <- omni(g, v, data=h, method="random"); f <- omni(g, v, data=h, method="fixed")
t("omni random se vs fixed se with homogeneous data (random se < fixed => negative tau2)", c(random=o$se, fixed=f$se, metaforDL=rma(g,v,data=h,method="DL")$se))
t("wgts tau negative", unique(wgts(g, v, data=h)$tau))
# omni unweighted
set.seed(2); big <- data.frame(g=rnorm(400,.3,.3), v=rep(.02,400)); small <- big[1:20,]
t("omni unweighted se, k=20 vs k=400 (should shrink ~4.5x)", c(omni(g,v,data=small,type="unweighted")$se, omni(g,v,data=big,type="unweighted")$se, rma(g,v,data=big)$se))
t("omni bad method", omni(g,v,data=h,method="FE"))
# compute_dgs control.sd
dd <- data.frame(n.1=20,m.1=10,sd.1=2,n.2=20,m.2=8,sd.2=4)
t("compute_dgs control.sd var.d vs metafor SMD1 (Glass)", c(MAd=compute_dgs(n.1,m.1,sd.1,n.2,m.2,sd.2,data=dd,denom="control.sd")$var.d, compute_ds_d=compute_ds(n.1,m.1,sd.1,n.2,m.2,sd.2,data=dd,denom="control.sd")$d, metafor=escalc("SMD1",m1i=10,m2i=8,sd2i=4,n1i=20,n2i=20, correct=FALSE)$vi, mf_d=escalc("SMD1",m1i=10,m2i=8,sd2i=4,n1i=20,n2i=20,correct=FALSE)$yi))
t("compute_ds bad denom silently returns", names(compute_ds(n.1,m.1,sd.1,n.2,m.2,sd.2,data=dd,denom="pooled")))
# agg name capture
a <- data.frame(study=c(1,1,2,2,3), id=1:5, g=c(.1,.3,.5,.7,.2), vg=rep(.04,5), mod=c("a","b","a","b","a"))
t("agg BHHR id=study when data has other 'id' column (expect 3 rows)", agg(id=study, es=g, var=vg, data=a))
a2 <- a; a2$id <- NULL; a2$n1 <- 20; a2$n2 <- 20
t("agg GO1 mod=NULL but data has column 'mod' (expect 3 rows)", agg(id=study, es=g, var=vg, n.1=n1, n.2=n2, method="GO1", data=a2))
a3 <- a2; names(a3)[names(a3)=="mod"] <- "grp"
t("agg GO2 with mod", agg(id=study, es=g, var=vg, n.1=n1, n.2=n2, mod=grp, method="GO2", data=a3))
t("agg GO1 with mod", agg(id=study, es=g, var=vg, n.1=n1, n.2=n2, mod=grp, method="GO1", data=a3))
t("agg GO1 cor=1", agg(id=study, es=g, var=vg, n.1=n1, n.2=n2, method="GO1", cor=1, data=a3))
t("agg BHHR mod ignored", agg(id=study, es=g, var=vg, mod=grp, data=a3))
# p.ancova q unused
t("p.ancova_to_d2 q=1 vs q=10", c(p.ancova_to_d2(.03,10,10,.5,1)[1], p.ancova_to_d2(.03,10,10,.5,10)[1]))
# Kappa unequal levels
t("Kappa non-square", suppressWarnings(capture.output(k <- Kappa(c("a","b","a","c"), c("a","a","a","a")))[0]))
t("Kappa value non-square", {invisible(capture.output(k <- Kappa(c("a","b","b","c"), c("b","b","b","c")))); k})
t("Kappa value same w/ common levels (truth)", {l<-c("a","b","c"); f<-table(factor(c("a","b","b","c"),l),factor(c("b","b","b","c"),l)); po<-sum(diag(f))/4; pe<-sum(rowSums(f)*colSums(f))/16; (po-pe)/(1-pe)})
# macat with NA
b <- data.frame(g=c(.1,.3,NA,.7,.2,.4), v=rep(.04,6), m=c("a","a","a","b","b","b"))
t("macat with NA g", macat(g, v, m, data=b)$Model[,1:4])
# macatC name capture
cdat <- data.frame(es=c(.1,.3,.5,.7,.2,.9), v=rep(.04,6), grp=c("a","a","a","b","b","b"), g=c(5,5,5,5,5,5))
t("macatC g=es when data has column g=5 (diff should be ~.3)", macatC(1,2, g=es, var=v, mod=grp, data=cdat, method="fixed", type="planned"))
t("PubBias on wgts", PubBias(wgts(g,v,data=h)))
# plotcat diamonds
p <- plotcat(es, v, grp, data=cdat); bd <- ggplot2::ggplot_build(p)$data[[3]]
t("plotcat diamond y per group (should differ by group: .3 vs .6)", unique(bd[,c("x","y")]))
mm <- mareg(g~1, var=v, data=h); t("mareg R2 intercept only / tau2_empty=0", mm$R2)
t("summary.mareg knha label", colnames(summary(mareg(es~grp, var=v, data=cdat, test="knha"))$coef))


############################################################
# SECTION: est1
############################################################
suppressMessages(library(estmeansd))
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1)
t("qe.fit min.val=0: lnorm/gamma/weibull pars", {f <- qe.fit(min.val=0, med.val=5, max.val=20, n=100); list(f$lnorm.par, f$values)})
t("qe.fit min.val=0.01", {f <- qe.fit(min.val=0.01, med.val=5, max.val=20, n=100); list(f$lnorm.par, f$values)})
t("qe.mean.sd large scale (true normal sd ~741)", {f <- qe.mean.sd(q1.val=1500, med.val=2000, q3.val=2500, n=100); c(sel=f$selected.dist, mean=f$est.mean, sd=f$est.sd, norm.sd=f$normal.est.sd, weib.mean=f$weibull.est.mean)})
t("same /1000", {f <- qe.mean.sd(q1.val=1.5, med.val=2, q3.val=2.5, n=100); c(sel=f$selected.dist, mean=f$est.mean*1000, sd=f$est.sd*1000, norm.sd=f$normal.est.sd*1000)})
t("large scale skewed 800/1000/3000 (S2)", {f <- qe.mean.sd(q1.val=800, med.val=1000, q3.val=3000, n=100); c(sel=f$selected.dist, mean=f$est.mean, sd=f$est.sd, f$values)})
t("skewed scaled /100", {f <- qe.mean.sd(q1.val=8, med.val=10, q3.val=30, n=100); c(sel=f$selected.dist, mean=100*f$est.mean, sd=100*f$est.sd, f$values)})
t("bc negative quantile", bc.mean.sd(q1.val=-1, med.val=2, q3.val=5, n=50))
t("mln negative quantile", mln.mean.sd(q1.val=-1, med.val=2, q3.val=5, n=50))
t("bc equal quantiles", suppressWarnings(bc.mean.sd(q1.val=2, med.val=2, q3.val=5, n=50)))
t("mln equal quantiles", suppressWarnings(mln.mean.sd(q1.val=2, med.val=2, q3.val=5, n=50)))
t("qe equal quantiles", suppressWarnings(qe.mean.sd(q1.val=2, med.val=2, q3.val=5, n=50)))
b <- bc.mean.sd(q1.val=2, med.val=4, q3.val=9, n=50, avoid.mc=TRUE)
t("get_SE after avoid.mc=TRUE", get_SE(b, nboot=5)$est.se)
t("tryCatch(error=NULL) pattern", tryCatch(stop("x"), error=NULL))
t("vector input", bc.mean.sd(q1.val=c(2,3), med.val=c(4,5), q3.val=c(9,10), n=c(50,60)))
t("n=NULL", bc.mean.sd(q1.val=2, med.val=4, q3.val=9))
t("S3 vs partial NA: min given, max NA", {f<-qe.mean.sd(min.val=1,q1.val=2, med.val=4, q3.val=9, max.val=NA, n=50); f$scenario})
set.seed(3); r1 <- bc.mean.sd(q1.val=2, med.val=4, q3.val=9, n=10)$est.mean; r2 <- bc.mean.sd(q1.val=2, med.val=4, q3.val=9, n=10)$est.mean
t("bc MC variability two runs", c(r1,r2, exact=bc.mean.sd(q1.val=2, med.val=4, q3.val=9, n=10, avoid.mc=TRUE)$est.mean))
t("mln truncation sample size", length(mln.mean.sd(q1.val=2, med.val=4, q3.val=9, n=50)$mln.norm.rvs))
f <- qe.fit(q1.val=2, med.val=4, q3.val=9, n=50)
t("plot col length", {pdf(NULL); plot(f, distributions=c("normal","gamma"), col=c("red","blue")); "ok"})
t("plot beta-only when beta NA", {pdf(NULL); plot(f, distributions=c("beta")); "ok"})
t("qe S1 n=3", qe.mean.sd(min.val=1, med.val=2, max.val=4, n=3)$est.mean)
t("qe: quantile 0 in S2", {f<-qe.fit(q1.val=0, med.val=1, q3.val=3, n=40); f$lnorm.par})


############################################################
# SECTION: mm1
############################################################
suppressMessages(library(metamedian))
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1)
# pool.med exact off-by-one
y <- 1:10; r <- pool.med(y, norm.approx=FALSE, coverage.prob=0.95)
t("pool.med exact, yi=1:10 (expect symmetric order stats, e.g. 2 and 9)", unlist(r))
cov <- mean(replicate(20000, {y <- rnorm(10); r <- pool.med(y, norm.approx=FALSE); r$ci.lb <= 0 & 0 <= r$ci.ub}))
t("simulated coverage of exact CI n=10 (claimed 0.9785)", cov)
cov2 <- mean(replicate(20000, {y <- sort(rnorm(10)); y[2] <= 0 & 0 <= y[9]}))
t("coverage of [y(2), y(9)]", cov2)
t("weighted exact with equal weights", unlist(pool.med(1:10, wi=rep(1,10), norm.approx=FALSE)))
# qe scale dependence
a <- metamedian:::qe.study.level(q1.g1=1.5, med.g1=2, q3.g1=2.5, n.g1=100)
b <- metamedian:::qe.study.level(q1.g1=150, med.g1=200, q3.g1=250, n.g1=100)
t("qe.study.level var: x1 scaled by 100^2 vs x100 direct", c(a$var*100^2, b$var, a$selected.dist, b$selected.dist))
c1 <- metamedian:::qe.study.level(q1.g1=1500, med.g1=2000, q3.g1=2500, n.g1=100)
t("x1000", c(a$var*1000^2, c1$var, c1$selected.dist))
# describe_studies group 2 skew test
d <- data.frame(q1.g1=c(1,2,3), med.g1=c(2,3,4), q3.g1=c(3,4,5), n.g1=c(50,50,50), q1.g2=c(1,1,1), med.g2=c(1.2,1.3,1.1), q3.g2=c(9,8,9), n.g2=c(50,50,50))
ds <- describe_studies(d)
t("skew test g1 vs g2 (g2 is highly skewed; should differ)", list(ds$skew_test_g1, ds$skew_test_g2))
# S3 skew test left skew
d3 <- data.frame(min.g1=0, q1.g1=8, med.g1=9.5, q3.g1=10, max.g1=19, n.g1=100)
t("S3 skew test with T2=-0.5 (should reject)", describe_studies(d3)$skew_test_g1)
d3r <- data.frame(min.g1=0, q1.g1=9, med.g1=9.5, q3.g1=11, max.g1=19, n.g1=100)
t("mirror image T2=+0.5", describe_studies(d3r)$skew_test_g1)
t("describe_studies no quartiles", {d1 <- data.frame(min.g1=c(1,2), med.g1=c(3,4), max.g1=c(9,9), n.g1=c(30,30)); describe_studies(d1)$description[8:10,,drop=FALSE]})
# metamean yang with zero min
dy <- data.frame(min.g1=c(0,1), med.g1=c(3,4), max.g1=c(9,9), n.g1=c(30,30))
t("metamean yang with min=0", metamean(dy, mean_method="yang", pool_studies=FALSE))
t("metamean luo with min=0", metamean(dy, mean_method="luo", pool_studies=FALSE))
# cd precedence
t("cd: study with both mean/sd and med/IQR -> yi (median is 5, mean 9)", cd(q1=3, med=5, q3=8, n=40, mean=9, sd=6))
t("cd invalid method", cd(q1=c(3,4,5), med=c(5,6,7), q3=c(8,9,9), n=c(40,40,40), method="DL", pool_studies=TRUE))
t("cd single study pooled", cd(q1=3, med=5, q3=8, n=40, pool_studies=TRUE)[1:4])
t("cd C4 no n", cd(mean=c(5,6), sd=c(1,1)))
t("cd FE tausq", names(cd(q1=c(3,4,5), med=c(5,6,7), q3=c(8,9,9), n=c(40,40,40), method="FE", pool_studies=TRUE)))
# survival
ds <- data.frame(med.g1=c(10,12), med.ci.lb.g1=c(8,9), med.ci.ub.g1=c(13,16), med.g2=c(7,8), med.ci.lb.g2=c(5,6), med.ci.ub.g2=c(9,11))
t("metamedian_survival without ci.level columns", metamedian_survival(ds, estimand="difference_median", pool_studies=FALSE))
t("metamedian_survival no estimand", metamedian_survival(ds))
dw <- data.frame(med.g1=c(3,4,5), mean.g1=NA, n.g1=c(10,NA,30))
t("metamedian wm with NA n", metamedian(dw, median_method="wm"))
t("metamedian mm pool FALSE names", names(metamedian(dw, median_method="mm", pool_studies=FALSE)))
t("pool.med n=3 exact", pool.med(c(1,2,3), norm.approx=FALSE))
t("pool.med normal approx n=4: probs", unlist(pool.med(c(1,2,3,10))))


############################################################
# SECTION: mg1
############################################################
suppressMessages({library(metagam); library(mgcv)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1)
mk <- function(n, lo, hi, f=function(x) sin(x)) { d <- data.frame(x=runif(n, lo, hi), z=rnorm(n)); d$y <- f(d$x) + rnorm(n, 0, .5); d }
fitfun <- function(d) gam(y ~ s(x, bs="cr"), data=d)
dats <- list(mk(200,0,3), mk(200,2,6), mk(200,0,6))
mods <- lapply(dats, function(d) strip_rawdata(fitfun(d)))
# env leak
f <- tempfile(fileext=".rds"); saveRDS(mods[[1]], f)
out <- system2("Rscript", c("-e", shQuote(sprintf("m <- readRDS('%s'); e <- environment(m$formula); cat('env vars:', ls(e), '\n'); if (exists('d', e)) cat('raw data rows recovered:', nrow(get('d', e)), '\n'); e2 <- attr(m$terms,'.Environment'); cat('terms env vars:', ls(e2), '\n')", f))), stdout=TRUE)
t("raw data recoverable from saved stripped model fitted inside a function", out)
t("file size bytes (stripped, n=200)", file.size(f))
do <- mk(300,0,3); do$e <- runif(300, 1, 5)
mo <- strip_rawdata(gam(y ~ s(x, bs="cr") + offset(log(e)), data=do))
t("offset retained: length and first values vs raw", list(length(mo$offset), head(mo$offset,3), head(log(do$e),3)))
# gamm path ignored
gm <- gamm(y ~ s(x, bs="cr"), data=dats[[1]]); p <- tempfile(fileext=".rds")
invisible(capture.output(s <- strip_rawdata(gm, path=p, save_ranges=FALSE)))
t("strip_rawdata(gamm, path=) file written? / save_ranges=FALSE honoured (var.summary NULL)?", c(file.exists(p), is.null(s$var.summary)))
m <- metagam(mods, grid_size=30)
t("print", capture.output(print(m))[1])
m2 <- metagam(mods, grid_size=30, restrict_range=c(2,3))
t("restrict_range changes grid?", c(range(m$meta_models[[1]]$predictions$x), range(m2$meta_models[[1]]$predictions$x)))
t("each cohort extrapolated over pooled range: cohort1 data range 0-3, predictions to", range(m$cohort_estimates[[1]][[1]]$x))
mre <- metagam(mods, grid_size=30, method="REML")
p <- plot_between_study_sd(mre); t("plot_between_study_sd y equals tau2 (not sqrt)", all.equal(p$data$between_sd, sapply(mre$meta_models[[1]]$meta_models, function(z) z$tau2), check.attributes=FALSE))
t("unknown term message", metagam(mods, terms="s(q)"))
# pval for flat function
set.seed(5)
flat <- lapply(1:3, function(i) strip_rawdata(gam(y ~ s(x, bs="cr"), data=mk(300,0,6, f=function(x) 0*x), select=TRUE)))
pv <- replicate(1, {mf <- metagam(flat, grid_size=30, nsim=200); mf$simulation_results[[1]]$pval})
t("simultaneous p for a truly flat function", pv)
set.seed(6); res <- sapply(1:15, function(i) {fl <- lapply(1:3, function(j) strip_rawdata(gam(y ~ s(x, bs="cr"), data=mk(200,0,6, f=function(x) 0*x), select=TRUE))); metagam(fl, grid_size=30, nsim=200)$simulation_results[[1]]$pval})
t("15 null replications: p-values", res)
t("print with pvals", capture.output(print(metagam(mods, grid_size=20, nsim=100))))
ph <- plot_heterogeneity(m, type="Q"); t("heterogeneity Q ribbon: any non-finite or inverted", c(nonfinite=sum(!is.finite(ph$data$ymin)), inverted=sum(ph$data$ymin > ph$data$ymax, na.rm=TRUE), n=nrow(ph$data)))
# different terms across models
d2 <- mk(200,0,6); mdiff <- strip_rawdata(gam(y ~ s(z, bs="cr"), data=d2))
t("models with different terms", class(tryCatch(metagam(c(mods[1:2], list(mdiff)), grid_size=10), error=function(e) e))[1])
# by-variable grep
d3 <- mk(300,0,6); d3$g <- factor(sample(c("a","b"),300,TRUE))
mb <- strip_rawdata(gam(y ~ g + s(x, bs="cr") + s(x, by=g, bs="cr", m=1), data=d3))
t("coef columns matched for term s(x) in getmasd grep", {V <- vcov(mb); term <- "s(x)"; length(grep(gsub(")", "\\)", gsub("(", "\\(", term, fixed = TRUE), fixed = TRUE), colnames(V)))}); t("true number of s(x) coefs", sum(grepl("^s\\(x\\)\\.", names(coef(mb)))))


############################################################
# SECTION: mg2
############################################################
suppressMessages({library(metagam); library(mgcv)})
set.seed(1)
mk <- function(n, lo, hi, f=function(x) sin(x)) { d <- data.frame(x=runif(n, lo, hi), z=rnorm(n)); d$y <- f(d$x) + rnorm(n, 0, .5); d }
fitfun <- function(d) { secret <- d; gam(y ~ s(x, bs="cr"), data=d) }
g <- fitfun(mk(20000,0,6)); s <- strip_rawdata(g)
cat("formula env is global:", identical(environment(s$formula), globalenv()), "| terms env global:", identical(attr(s$terms,".Environment"), globalenv()), "| pterms env global:", identical(attr(s$pterms,".Environment"), globalenv()), "\n")
cat("vars in terms env:", ls(attr(s$terms,".Environment")), "\n")
f <- tempfile(); saveRDS(s, f); cat("saved size (n=20000):", file.size(f), "\n")
for (nm in names(s)) { sz <- length(serialize(s[[nm]], NULL)); if (sz > 50000) cat("large element:", nm, sz, "\n") }
fitfun2 <- function(d) { fm <- y ~ s(x, bs="cr"); gam(fm, data=d) }
s2 <- strip_rawdata(fitfun2(mk(20000,0,6))); f2 <- tempfile(); saveRDS(s2, f2); cat("formula object built inside function, saved size:", file.size(f2), "\n")
for (nm in names(s2)) { sz <- length(serialize(s2[[nm]], NULL)); if (sz > 50000) cat("large element:", nm, sz, "\n") }
e <- environment(s2$formula); cat("env of formula has:", ls(e), "\n")
# null p-values diagnosis
set.seed(6); k <- 0
for (i in 1:6) { fl <- lapply(1:3, function(j) strip_rawdata(gam(y ~ s(x, bs="cr"), data=mk(200,0,6, f=function(x) 0*x), select=TRUE)))
  m <- suppressWarnings(metagam(fl, grid_size=30, nsim=200)); sr <- m$simulation_results[[1]]; ci <- sr$meta_sim_ci
  gap <- max(ci$estimate - ci$se) - min(ci$estimate + ci$se)
  cat(sprintf("rep %d: p = %s | 95%% band admits a horizontal line: %s | est range %.2e\n", i, sr$pval, gap < 0, diff(range(ci$estimate)))) }
w <- NULL; withCallingHandlers(metagam(fl, grid_size=30, nsim=200), warning=function(x) {w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning")}); print(table(substr(w,1,90)))
# different terms
set.seed(1); dats <- list(mk(200,0,3), mk(200,2,6)); mods <- lapply(dats, function(d) strip_rawdata(gam(y ~ s(x, bs="cr"), data=d)))
mdiff <- strip_rawdata(gam(y ~ s(z, bs="cr"), data=mk(200,0,6)))
mm <- suppressWarnings(metagam(c(mods, list(mdiff)), grid_size=5)); print(mm$cohort_estimates[[3]][[1]][, c("fit","se.fit")])


############################################################
# SECTION: pi1
############################################################
suppressMessages({library(pimeta); library(metafor)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1)
# REML / ML vs metafor
mx <- c(reml=0, ml=0, pm=0, eb=0, sj=0, hs=0, hm=0, dl=0); worst <- list()
for (i in 1:400) { k <- sample(3:20,1); se <- runif(k, .05, .6)*sample(c(.2,1,3),1); tau <- sample(c(0,.05,.2,.6),1); y <- rnorm(k, 0, sqrt(se^2+tau^2))
  f <- function(m, mm) { a <- tryCatch(pimeta::tau2h(y, se, method=m)$tau2h, error=function(e) NA); b <- tryCatch(rma(y, sei=se, method=mm, control=list(maxiter=1000, stepadj=.5))$tau2, error=function(e) NA); if (is.na(a)||is.na(b)) return(NA); abs(a-b)/max(b, 1e-3) }
  d <- c(f("REML","REML"), f("ML","ML"), f("PM","PM"), f("EB","EB"), f("SJ","SJ"), f("HS","HS"), f("HM","HE")*0, f("DL","DL"))
  for (j in 1:8) if (!is.na(d[j]) && d[j] > mx[j]) { mx[j] <- d[j]; worst[[names(mx)[j]]] <- list(y=y, se=se) } }
t("max relative difference in tau2 vs metafor over 400 random data sets", round(mx, 5))
w <- worst$reml; t("worst REML case: pimeta vs metafor", c(pimeta=tau2h(w$y, w$se, method="REML")$tau2h, metafor=rma(w$y, sei=w$se, method="REML")$tau2))
w <- worst$ml; t("worst ML case: pimeta vs metafor", c(pimeta=tau2h(w$y, w$se, method="ML")$tau2h, metafor=rma(w$y, sei=w$se, method="ML")$tau2))
# HK truncation
y <- c(.30,.31,.29,.30,.32,.28); se <- c(.2,.22,.18,.25,.2,.21)
p <- pima(y, se, method="HK"); m <- rma(y, sei=se, method="REML", test="knha")
t("HK CI: pimeta vs metafor knha (homogeneous data)", c(p$lci, p$uci, m$ci.lb, m$ci.ub))
c1 <- cima(y, se, method="DL"); md <- rma(y, sei=se, method="DL")
t("cima DL CI vs metafor DL (z) CI", c(c1$lci, c1$uci, md$ci.lb, md$ci.ub))
t("names(pima) duplicated", names(p)[duplicated(names(p))])
t("pima k=2", suppressWarnings(unlist(pima(c(.1,.5), c(.2,.2), method="HTS")[c("lpi","upi")])))
t("pima se=0", suppressWarnings(unlist(pima(c(.1,.5,.3), c(0,.2,.2), method="HTS")[c("muhat","lpi","upi")])))
t("tau2h methodci=NA explicit", tau2h(y, se, methodci=NA)$tau2h)
t("tau2h SJ identical y", tau2h(c(1,1,1), c(.1,.2,.3), method="SJ")$tau2h)
t("alpha vector", pima(y, se, alpha=c(.05,.1), method="HTS")$lpi)
t("convert_bin m1>n1", convert_bin(12, 10, 3, 10))
t("convert_bin logOR vs metafor no-zero table (always +0.5)", c(convert_bin(10,100,20,100)$y, escalc("OR", ai=10,n1i=100,ci=20,n2i=100)$yi))
t("convert_bin RD se vs metafor", c(convert_bin(10,100,20,100, type="RD")$se, sqrt(escalc("RD", ai=10,n1i=100,ci=20,n2i=100)$vi)))
t("se and v both", unlist(pima(y, se=se, v=(2*se)^2, method="HTS")[c("lpi","upi")]))
set.seed(42); r0 <- runif(1); set.seed(42); invisible(pima(y, se, B=5000, seed=1)); t("seed= resets global RNG stream (TRUE = side effect)", !identical(runif(1), r0) )
a <- pima(y, se, B=5000, seed=7, parallel=2)$lpi; b <- pima(y, se, B=5000, seed=7, parallel=2)$lpi; t("reproducible with seed and 2 threads", c(a,b))
pp <- pima(y, se, alpha=.10, method="HTS"); pdf(NULL); g <- tryCatch({plot(pp)}, error=function(e) conditionMessage(e))
t("plot label at alpha=0.10", grep("CI|PI", ggplot2::ggplot_build(ggplot2::last_plot())$layout$panel_params[[1]]$y$get_labels(), value=TRUE))
t("print uses x$tau2 partial match", capture.output(print(pp))[14:15])


############################################################
# SECTION: pi2
############################################################
suppressMessages({library(pimeta); library(metafor)})
set.seed(1); found <- list(); nML <- 0; nEB <- 0; nREML <- 0; N <- 1500
ll <- function(t2, y, se) { w <- 1/(se^2+t2); mu <- sum(w*y)/sum(w); -0.5*sum(log(se^2+t2)) - 0.5*sum(w*(y-mu)^2) }
rll <- function(t2, y, se) { w <- 1/(se^2+t2); ll(t2,y,se) - 0.5*log(sum(w)) }
for (i in 1:N) { k <- sample(3:20,1); se <- runif(k, .05, .6)*sample(c(.2,1,3),1); tau <- sample(c(0,.05,.2,.6),1); y <- rnorm(k, 0, sqrt(se^2+tau^2))
  a <- tau2h(y, se, method="ML")$tau2h; o <- optimize(ll, c(0, 50*max(var(y), max(se^2))), y=y, se=se, maximum=TRUE, tol=1e-10); best <- if (ll(0,y,se) >= o$objective) 0 else o$maximum
  if (ll(best,y,se) - ll(a,y,se) > 1e-3) { nML <- nML + 1; if (is.null(found$ml)) found$ml <- list(y=y, se=se, pimeta=a, true=best) }
  a <- tau2h(y, se, method="REML")$tau2h; o <- optimize(rll, c(0, 50*max(var(y), max(se^2))), y=y, se=se, maximum=TRUE, tol=1e-10); best <- if (rll(0,y,se) >= o$objective) 0 else o$maximum
  if (rll(best,y,se) - rll(a,y,se) > 1e-3) { nREML <- nREML + 1; if (is.null(found$reml)) found$reml <- list(y=y, se=se, pimeta=a, true=best) }
  a <- tau2h(y, se, method="EB")$tau2h; b <- tau2h(y, se, method="PM")$tau2h; if (abs(a-b) > 1e-3 + .05*b) { nEB <- nEB + 1; if (is.null(found$eb)) found$eb <- list(y=y, se=se, eb=a, pm=b, metaforEB=tryCatch(rma(y, sei=se, method="EB", control=list(maxiter=5000, stepadj=.3))$tau2, error=function(e) NA)) } }
cat("ML: pimeta estimate is not the likelihood maximiser in", nML, "of", N, "\nREML:", nREML, "of", N, "\nEB differs from PM (same estimating equation) in", nEB, "of", N, "\n")
str(found$ml); if (!is.null(found$ml)) with(found$ml, cat("loglik at pimeta:", ll(pimeta,y,se), " at optimum:", ll(true,y,se), " metafor ML:", rma(y, sei=se, method="ML")$tau2, "\n"))
str(found$reml); str(found$eb)
dput(found, "pi_found.txt")


############################################################
# SECTION: mp1
############################################################
suppressMessages({library(metaplus); library(metafor)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", substr(conditionMessage(e),1,150))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1); k <- 20; sei <- runif(k,.1,.3); yi <- rnorm(k, .3, sqrt(sei^2+.04)); x <- rnorm(k)
# EM M-step no-op
cnt <- new.env(); cnt$n <- 0; cnt$moved <- 0
orig <- stats::nlminb
mynlminb <- function(start, objective, ...) { r <- orig(start, objective, ...); if (!is.null(list(...)$prop)) { cnt$n <- cnt$n + 1; if (max(abs(r$par - start)) > 1e-8) cnt$moved <- cnt$moved + 1 }; r }
f <- metaplus:::profilemix.metaplus; e <- new.env(parent=environment(f)); e$nlminb <- mynlminb; environment(f) <- e
r <- suppressWarnings(f(yi, sei, justfit=TRUE, cores=1, notrials=20, start.vals=c(.1, .01, .5, log(.05/.95))))
t("EM M-step calls / calls in which muhat,tau2,tau2out moved at all", c(calls=cnt$n, moved=cnt$moved))
# print.summary.outlierProbsMeta recursion
m <- suppressWarnings(metaplus(yi, sei, random="mixture", justfit=TRUE, cores=1))
t("print(summary(outlierProbsMeta()))", {s <- summary(outlierProbsMeta(m)); capture.output(print(s))[1]})
# t-dist with uncentred moderator
yr <- 1995 + 1:k; y2 <- .3 + .02*(yr-2005) + rnorm(k, 0, sqrt(sei^2+.04))
a <- suppressWarnings(metaplus(y2, sei, mods=yr, random="t-dist", justfit=TRUE)); b <- suppressWarnings(metaplus(y2, sei, mods=yr-2005, random="t-dist", justfit=TRUE)); n1 <- suppressWarnings(metaplus(y2, sei, mods=yr, random="normal", justfit=TRUE))
t("t-dist logLik: moderator = year vs year-2005 (same model; should be equal) and normal model", c(year=as.numeric(logLik(a)), centred=as.numeric(logLik(b)), normal=as.numeric(logLik(n1))))
t("coefs year", a$results); t("coefs centred", b$results)
# scale dependence
s1 <- suppressWarnings(metaplus(yi, sei)); s2 <- suppressWarnings(metaplus(yi/1000, sei/1000))
t("normal model: CI x1 vs (x/1000)*1000", rbind(s1$results[1,1:3], s2$results[1,1:3]*1000)); t("tau2 x1 vs scaled back", c(s1$results[2,1], s2$results[2,1]*1e6))
# factor moderator
g <- factor(rep(c("a","b","c","d"), 5))
t("factor moderator: coefficient rows", rownames(suppressWarnings(metaplus(yi, sei, mods=g, justfit=TRUE))$results))
dfm <- data.frame(`age (years)`=x, check.names=FALSE)
t("non-syntactic moderator name", rownames(suppressWarnings(metaplus(yi, sei, mods=dfm))$results))
yna <- yi; yna[3] <- NA
t("NA in yi", rownames(suppressWarnings(metaplus(yna, sei))$results))
t("print returns", is.null(withVisible({capture.output(z <- print(s1)); z})$value))
t("results normal vs metafor ML", rbind(s1$results[1:2,1], c(rma(yi, sei=sei, method="ML")$b, rma(yi, sei=sei, method="ML")$tau2)))


############################################################
# SECTION: mp2
############################################################
suppressMessages({library(metaplus); library(metafor)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", substr(conditionMessage(e),1,150))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(3); k <- 30; sei <- runif(k,.05,.15); yr <- 1990 + 1:k
y2 <- .3 + .02*(yr-2005) + .15*rt(k, 2) + rnorm(k, 0, sei)
a <- suppressWarnings(metaplus(y2, sei, mods=yr, random="t-dist", justfit=TRUE)); b <- suppressWarnings(metaplus(y2, sei, mods=yr-2005, random="t-dist", justfit=TRUE))
t("heavy-tailed data, t-dist logLik: moderator = year vs year-2005 (identical model)", c(year=as.numeric(logLik(a)), centred=as.numeric(logLik(b))))
t("coefs year", a$results); t("coefs centred", b$results)
set.seed(1); k <- 20; sei <- runif(k,.1,.3); yi <- rnorm(k, .3, sqrt(sei^2+.04)); g <- factor(rep(c("a","b","c","d"), 5))
t("factor moderator", suppressWarnings(metaplus(yi, sei, mods=g, justfit=TRUE))$results)
t("metafor with factor", round(coef(rma(yi, sei=sei, mods=~g, method="ML")),4))
yna <- yi; yna[3] <- NA
t("NA in yi", suppressWarnings(metaplus(yna, sei, justfit=TRUE))$results); t("complete-case", suppressWarnings(metaplus(yi[-3], sei[-3], justfit=TRUE))$results)
m <- suppressWarnings(metaplus(yi, sei, mods=rnorm(k))); pdf(NULL); t("plot with mods: polygon value = intercept", {plot(m); m$results[1,1:3]})


############################################################
# SECTION: cs2
############################################################
suppressMessages({library(clubSandwich); library(metafor); library(robumeta)})
set.seed(2); k <- 40; dm <- data.frame(study=rep(1:10, each=4), x=rnorm(k)); dm$vi <- runif(k,.01,.05); dm$yi <- .2 + .1*dm$x + rep(rnorm(10,0,.2), each=4) + rnorm(k,0,sqrt(dm$vi))
ref <- NULL
for (s in c(1, 1e-2, 7e-3, 5e-3, 4e-3, 3e-3, 2e-3, 1e-3, 1e-4)) { ds <- dm; ds$yi <- dm$yi*s; ds$vi <- dm$vi*s^2
  r <- rma.uni(yi, vi, mods=~x, data=ds); r2 <- rma.mv(yi, vi, mods=~x, random=~1|study, data=ds)
  a <- sqrt(diag(vcovCR(r, cluster=ds$study, type="CR2")))/s; b <- sqrt(diag(vcovCR(r2, type="CR2")))/s
  rb <- tryCatch({m <- robu(yi ~ x, data=ds, studynum=study, var.eff.size=vi, small=FALSE); sqrt(diag(vcovCR(m, type="CR2")))/s}, error=function(e) c(NA,NA))
  w <- tryCatch(Wald_test(r2, constrain_zero(2), vcov="CR2")$p_val, error=function(e) NA)
  cat(sprintf("scale %-6g (vi about %.0e) | rma.uni CR2: %s | rma.mv CR2: %s | robu CR2: %s | rma.mv Wald p: %s\n", s, mean(ds$vi), paste(signif(a,4), collapse=" "), paste(signif(b,4), collapse=" "), paste(signif(rb,4), collapse=" "), signif(w,3))) }


############################################################
# SECTION: cs3
############################################################
suppressMessages({library(clubSandwich)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", substr(conditionMessage(e),1,170))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1); J <- 20; n <- 6
d <- data.frame(id=rep(1:J, each=n), t=rep(1:n, J)); d$x <- rnorm(J*n); d$tr <- rep(rbinom(J,1,.5), each=n); d$u <- rep(rnorm(J), each=n)
d$y <- 1 + .5*d$x + .3*d$tr + d$u + rnorm(J*n)
# glm binomial large denominators
for (N in c(1e2, 1e4, 1e6, 1e8)) { dd <- d; dd$N <- N; p <- plogis(-4 + .3*dd$x + .5*dd$u); dd$s <- round(N*p)
  g <- glm(cbind(s, N - s) ~ x + tr, family=binomial, data=dd)
  cat(sprintf("binomial denominators %g: CR0 SE %s | CR2 SE %s\n", N, paste(signif(sqrt(diag(vcovCR(g, cluster=dd$id, type="CR0"))),3), collapse=" "), paste(signif(sqrt(diag(vcovCR(g, cluster=dd$id, type="CR2"))),3), collapse=" "))) }
# 2 na.exclude
dn <- d; dn$x[c(3, 40, 77)] <- NA
m1 <- lm(y ~ x + tr, data=dn); m2 <- lm(y ~ x + tr, data=dn, na.action=na.exclude)
t("lm na.omit CR2 SE", sqrt(diag(vcovCR(m1, cluster=dn$id, type="CR2"))))
t("lm na.exclude, full-length cluster", sqrt(diag(vcovCR(m2, cluster=dn$id, type="CR2"))))
t("lm na.exclude, complete-case cluster", suppressWarnings(sqrt(diag(vcovCR(m2, cluster=dn$id[!is.na(dn$x)], type="CR2")))))
# 3 lme with dotted group names, 2 levels
d$school.id <- rep(1:5, each=4*n); d$class.id <- d$id; d$school <- d$school.id; d$class <- d$class.id
ma <- nlme::lme(y ~ x + tr, random=~1|school/class, data=d); mb <- nlme::lme(y ~ x + tr, random=~1|school.id/class.id, data=d)
t("lme nested, plain names: CR2 SE", sqrt(diag(vcovCR(ma, type="CR2"))))
t("lme nested, dotted names (same model): CR2 SE", sqrt(diag(vcovCR(mb, type="CR2"))))
t("CR0 plain vs dotted", rbind(sqrt(diag(vcovCR(ma, type="CR0"))), tryCatch(sqrt(diag(vcovCR(mb, type="CR0"))), error=function(e) NA)))
# 4 gls subset without nlme attached
g1 <- nlme::gls(y ~ x + tr, correlation=nlme::corCompSymm(form=~1|id), data=d, subset = t > 1)
t("gls with subset, nlme not attached", sqrt(diag(vcovCR(g1, type="CR2"))))
suppressMessages(library(nlme))
t("gls with subset, nlme attached", sqrt(diag(vcovCR(g1, type="CR2"))))
dn2 <- d; dn2$x[c(2, 50)] <- NA
g2 <- gls(y ~ x + tr, correlation=corCompSymm(form=~1|id), data=dn2, subset = t > 1, na.action=na.omit)
t("gls with subset + NA rows", sqrt(diag(vcovCR(g2, type="CR2"))))
g2b <- gls(y ~ x + tr, correlation=corCompSymm(form=~1|id), data=droplevels(subset(dn2, t > 1 & !is.na(x))))
t("  reference (pre-filtered data)", sqrt(diag(vcovCR(g2b, type="CR2"))))
# 13 data modified after fit
d3 <- d; g3 <- gls(y ~ x + tr, correlation=corCompSymm(form=~1|id), data=d3); ref <- sqrt(diag(vcovCR(g3, type="CR2"))); d3 <- d3[sample(nrow(d3)),]
t("gls: SE before and after the data frame was re-sorted post-fit", rbind(ref, sqrt(diag(vcovCR(g3, type="CR2")))))
# 7 EDT null constant
l <- lm(y ~ x + tr, data=d); b <- coef(l)
w0 <- Wald_test(l, constrain_zero(2:3), vcov="CR2", cluster=d$id, test=c("HTZ","EDT","chi-sq"))
w1 <- Wald_test(l, constrain_zero(2:3), vcov="CR2", cluster=d$id, test=c("HTZ","EDT","chi-sq"), null_constant=b[2:3])
t("Wald tests, H0: beta = 0", as.data.frame(w0)[,c("test","Fstat","p_val")]); t("Wald tests, H0: beta = estimate (all F should be 0)", as.data.frame(w1)[,c("test","Fstat","p_val")])
# 8 single coefficient non-inverse-var
d$w <- runif(nrow(d), .5, 2); l1 <- lm(y ~ 1, data=d, weights=w)
t("Wald_test intercept-only weighted lm", Wald_test(l1, matrix(1,1,1), vcov="CR2", cluster=d$id)$p_val)
t("coef_test same model", coef_test(l1, vcov="CR2", cluster=d$id)$p_Satt)
# 9 aliased coefs
d$x2 <- 2*d$x; la <- lm(y ~ x + x2 + tr + factor(t), data=d)
t("constrain_zero with aliased coef", Wald_test(la, constrain_zero("^factor", reg_ex=TRUE), vcov="CR2", cluster=d$id)$p_val)
t("constrain_pairwise with aliased coef", class(Wald_test(la, constrain_pairwise("^factor", reg_ex=TRUE), vcov="CR2", cluster=d$id)))
t("linear_contrast constrain_pairwise with aliased coef", class(linear_contrast(la, vcov="CR2", cluster=d$id, contrasts=constrain_pairwise("^factor", reg_ex=TRUE))))
# 11 glm zero weights
d$w0 <- 1; d$w0[5] <- 0; d$b <- rbinom(nrow(d),1,plogis(d$y-1)); gz <- glm(b ~ x + tr, family=binomial, data=d, weights=w0)
t("glm with a zero prior weight", sqrt(diag(vcovCR(gz, cluster=d$id, type="CR2"))))
t("invalid type", vcovCR(l, cluster=d$id, type="CR5")); t("invalid form", vcovCR(l, cluster=d$id, type="CR2", form="bread"))
t("naive-tp with J<=p", {ds <- d[d$id <= 3,]; coef_test(lm(y ~ x + tr, data=ds), vcov="CR1", cluster=ds$id, test="naive-tp")$p_tp})
t("NA in cluster", vcovCR(l, cluster=replace(d$id, 3, NA), type="CR2")[1])


############################################################
# SECTION: cs4
############################################################
suppressMessages({library(clubSandwich); library(geepack); library(plm)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", substr(conditionMessage(e),1,170))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1); J <- 30
nj <- sample(3:7, J, TRUE); d <- data.frame(id=rep(1:J, nj)); d$t <- unlist(lapply(nj, function(n) sort(sample(1:10, n)))); d$x <- rnorm(nrow(d)); d$u <- rep(rnorm(J), nj); d$y <- 1 + .5*d$x + d$u + rnorm(nrow(d))
# geeglm AR1 with waves, unbalanced
ga <- geeglm(y ~ x, id=id, waves=t, corstr="ar1", data=d)
t("geeglm ar1+waves (unbalanced): geepack robust SE vs clubSandwich CR0", rbind(geepack=summary(ga)$coefficients[,2], CR0=tryCatch(sqrt(diag(vcovCR(ga, type="CR0"))), error=function(e) NA)))
db <- data.frame(id=rep(1:J, each=5), t=rep(c(1,2,4,7,8), J)); db$x <- rnorm(nrow(db)); db$y <- 1 + .5*db$x + rep(rnorm(J), each=5) + rnorm(nrow(db))
gb <- geeglm(y ~ x, id=id, waves=t, corstr="ar1", data=db)
t("geeglm ar1+waves (balanced): geepack vs CR0", rbind(geepack=summary(gb)$coefficients[,2], CR0=sqrt(diag(vcovCR(gb, type="CR0")))))
ge <- geeglm(y ~ x, id=id, corstr="exchangeable", data=d)
t("geeglm exchangeable CR2, inverse_var=FALSE", sqrt(diag(vcovCR(ge, type="CR2", inverse_var=FALSE))))
t("geeglm exchangeable CR2 default", sqrt(diag(vcovCR(ge, type="CR2"))))
# plm fd unbalanced
dp <- d; pf <- plm(y ~ x, data=dp, index=c("id","t"), model="fd")
t("plm fd, unbalanced panel", sqrt(diag(vcovCR(pf, type="CR2"))))
pbal <- plm(y ~ x, data=db, index=c("id","t"), model="fd"); t("plm fd, balanced", sqrt(diag(vcovCR(pbal, type="CR2"))))
# estimatr numeric FE without fixest
if (requireNamespace("estimatr", quietly=TRUE)) { library(estimatr)
  cat("fixest installed:", requireNamespace("fixest", quietly=TRUE), "\n")
  db$fid <- db$id; db$ffac <- factor(db$id); db$g <- rep(1:6, each=25)
  r1 <- lm_robust(y ~ x, fixed_effects = ~ fid, clusters = g, data=db, se_type="CR2"); r2 <- lm_robust(y ~ x, fixed_effects = ~ ffac, clusters = g, data=db, se_type="CR2")
  t("lm_robust FE numeric id vs factor id: estimatr's own CR2 SE", c(numeric=r1$std.error, factor=r2$std.error))
  t("clubSandwich CR2 SE, numeric id vs factor id (same model)", c(numeric=tryCatch(sqrt(diag(vcovCR(r1, type="CR2"))), error=function(e) NA), factor=sqrt(diag(vcovCR(r2, type="CR2")))))
  t("CR0: numeric vs factor", c(numeric=tryCatch(sqrt(diag(vcovCR(r1, type="CR0"))), error=function(e) conditionMessage(e)), factor=sqrt(diag(vcovCR(r2, type="CR0")))))
  f <- y ~ x; r3 <- lm_robust(f, fixed_effects = ~ ffac, clusters = g, data=db, se_type="CR2"); t("lm_robust with formula passed as a variable", sqrt(diag(vcovCR(r3, type="CR2"))))
} else cat("estimatr not installed\n")
# impute_covariance_matrix r ordering
suppressWarnings({vi <- c(.1,.1,.2,.2); cl <- c("b","b","a","a"); V <- impute_covariance_matrix(vi, cl, r=c(.9, .1))})
t("impute_covariance_matrix(cluster=c(b,b,a,a), r=c(.9,.1)): correlation in first-listed cluster b", cov2cor(as.matrix(V))[1,2])
t("pattern_covariance_matrix deprecation message names", tryCatch({options(lifecycle_verbosity="error"); pattern_covariance_matrix(vi, cl, pattern_level=c("x","y","x","y"), r_pattern=matrix(.5,2,2,dimnames=list(c("x","y"),c("x","y"))))}, error=function(e) substr(conditionMessage(e),1,90)))


############################################################
# SECTION: cs5
############################################################
suppressMessages({library(clubSandwich); library(geepack); library(estimatr)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", substr(conditionMessage(e),1,170))); cat("##", label, "\n"); print(r); cat("\n") }
set.seed(1); J <- 30
db <- data.frame(id=rep(1:J, each=5), t=rep(c(1,2,4,7,8), J), t0=rep(1:5, J)); db$x <- rnorm(nrow(db)); db$z <- rnorm(nrow(db)); db$y <- 1 + .5*db$x + rep(rnorm(J), each=5) + rnorm(nrow(db))
g0 <- geeglm(y ~ x, id=id, corstr="ar1", data=db); g1 <- geeglm(y ~ x, id=id, waves=t0, corstr="ar1", data=db); g2 <- geeglm(y ~ x, id=id, waves=t, corstr="ar1", data=db)
t("ar1 no waves: geepack vs CR0", rbind(summary(g0)$coefficients[,2], sqrt(diag(vcovCR(g0, type="CR0")))))
t("ar1 waves 1:5: geepack vs CR0", rbind(summary(g1)$coefficients[,2], sqrt(diag(vcovCR(g1, type="CR0")))))
t("ar1 waves 1,2,4,7,8: geepack vs CR0", rbind(summary(g2)$coefficients[,2], sqrt(diag(vcovCR(g2, type="CR0")))))
t("alpha / coefficients no-waves vs gapped waves", rbind(c(g0$geese$alpha, coef(g0)), c(g2$geese$alpha, coef(g2))))
# what working correlation does geepack use with gapped waves? check estimating equation at solution under both candidate structures
chk <- function(g, R) { X <- model.matrix(g); e <- residuals(g, "response"); s <- 0; for (i in unique(db$id)) { ix <- db$id == i; s <- s + t(X[ix,]) %*% solve(R) %*% e[ix] }; max(abs(s)) }
a <- g2$geese$alpha; tt <- c(1,2,4,7,8)
t("score at geepack solution: R = alpha^|t_i-t_j| vs R = alpha^|i-j| (the one near 0 is what geepack used)", c(gap=chk(g2, a^abs(outer(tt,tt,"-"))), consecutive=chk(g2, a^abs(outer(1:5,1:5,"-")))))
db$fid <- db$id; db$ffac <- factor(db$id); db$g <- rep(1:6, each=25)
r1 <- lm_robust(y ~ x + z, fixed_effects = ~ fid, clusters = g, data=db, se_type="CR2"); r2 <- lm_robust(y ~ x + z, fixed_effects = ~ ffac, clusters = g, data=db, se_type="CR2")
t("estimatr CR2 SE numeric-id FE / factor-id FE", rbind(r1$std.error, r2$std.error))
t("clubSandwich CR2 SE numeric-id FE / factor-id FE (no fixest)", suppressMessages(rbind(sqrt(diag(vcovCR(r1, type="CR2"))), sqrt(diag(vcovCR(r2, type="CR2"))))))
t("clubSandwich CR0 SE numeric / factor", suppressMessages(rbind(sqrt(diag(vcovCR(r1, type="CR0"))), sqrt(diag(vcovCR(r2, type="CR0"))))))
r0 <- lm_robust(y ~ x + z, fixed_effects = ~ ffac, clusters = g, data=db, se_type="CR0"); t("estimatr CR0", r0$std.error)


############################################################
# SECTION: cs6
############################################################
suppressMessages({library(clubSandwich); library(metafor)})
set.seed(2); k <- 40; dm <- data.frame(study=rep(1:10, each=4), x=rnorm(k)); dm$vi <- runif(k,.01,.05); dm$yi <- .2 + .1*dm$x + rep(rnorm(10,0,.2), each=4) + rnorm(k,0,sqrt(dm$vi))
s <- 4e-3; r2 <- rma.mv(yi*s, vi*s^2, mods=~x, random=~1|study, data=dm)
cat("as shipped, CR2 SE/scale:", signif(sqrt(diag(vcovCR(r2, type="CR2")))/s, 4), "\n")
mp <- function(x, p, symmetric = TRUE, tol = -12) { eig <- eigen(x, symmetric = symmetric); val_p <- with(eig, ifelse(values > max(values) * 10^tol, values^p, 0)); with(eig, vectors %*% (val_p * t(vectors))) }
assignInNamespace("matrix_power", mp, "clubSandwich")
cat("relative tolerance in matrix_power, CR2 SE/scale:", signif(sqrt(diag(vcovCR(r2, type="CR2")))/s, 4), " (correct: 0.08144 0.04207)\n")


############################################################
# SECTION: m4
############################################################
# meta4diag refuses to run unless a package called INLA is attached; these checks used an empty stand-in package installed in ./stublib
.libPaths(c("stublib", .libPaths())); suppressMessages({library(INLA); library(meta4diag)})
t <- function(label, expr) { r <- tryCatch(expr, error=function(e) paste("ERROR:", substr(conditionMessage(e),1,160))); cat("##", label, "\n"); print(r); cat("\n") }
d <- data.frame(TP=c(10,20,30,15), FN=c(2,3,4,5), FP=c(3,2,5,1), TN=c(40,50,60,30), age=c(50,60,55,65), yr=c(1,2,3,4), grp=factor(c("low","high","low","mid")), mod=c("PET","PET-CT","PET","PET-CT"))
t("two covariates", names(makeData(d, covariates=c("age","yr"))$internaldata))
t("one covariate", names(makeData(d, covariates="age")$internaldata))
t("factor covariate -> values used", makeData(d, covariates="grp")$internaldata$alpha.grp)
dn <- d; dn$mod[2] <- NA; t("NA in modality: rows in / rows out", suppressWarnings(c(nrow(dn), nrow(makeData(dn, modality="mod")$internaldata)/2)))
dz <- d; dz$TP[1] <- NA; t("NA count", makeData(dz)$model.type)
md <- makeData(d, modality="mod"); vn <- setdiff(names(md$internaldata), c("studynames","Y","id","Ntrials")); t("design columns", vn)
um <- "PET"; t("columns runModel sums for the pooled 'PET' sensitivity (agrep substring match)", vn[agrep(paste0("mu.", um), vn, max.distance=0)])
vn2 <- c("mu","nu","alpha.tumor","beta.tumor"); t("covariate 'tumor': columns matched as the 'mu' intercept", vn2[agrep("mu", vn2, max.distance=0)])
t("zero diseased allowed", {d0 <- d; d0$TP[1] <- 0; d0$FN[1] <- 0; makeData(d0)$internaldata$Ntrials[1]})
t("link not validated before fitting", tryCatch(meta4diag(d, link="log"), error=function(e) substr(conditionMessage(e),1,80)))
