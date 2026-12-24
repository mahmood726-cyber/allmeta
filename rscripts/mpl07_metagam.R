suppressPackageStartupMessages({library(metagam); library(mgcv); library(metafor)})
cat("metagam", as.character(packageVersion("metagam")), "mgcv", as.character(packageVersion("mgcv")), "metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
options(width=200); sg <- function(x, d=6) paste(format(signif(as.numeric(x), d)), collapse=" ")
T <- function(expr) tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e)))
set.seed(1)
mk <- function(n, off, f=function(x) sin(2*x), xr=c(0,3)) { x <- runif(n, xr[1], xr[2]); data.frame(x=x, y=off + f(x) + rnorm(n, sd=.5)) }
dl <- list(mk(200,0), mk(150,.5), mk(300,-.3))
g0 <- lapply(dl, function(d) gam(y ~ s(x, bs="cr"), data=d, method="REML")); fits <- lapply(g0, strip_rawdata)
cat("===== A. pointwise meta-analysis reproduces metafor on predict() output =====\n")
mg <- metagam(fits, grid_size=20); p <- mg$meta_models[[1]]$predictions; print(mg)
nd <- data.frame(x=p$x[7]); pr <- lapply(g0, function(m) predict(m, nd, type="iterms", se.fit=TRUE)); r <- rma(yi=sapply(pr, function(z) z$fit[1]), sei=sapply(pr, function(z) z$se.fit[1]), method="FE")
cat("grid row 7: metagam", sg(c(p$estimate[7], p$se[7])), " own rma FE", sg(c(r$b, r$se)), "\n")
cat("\n===== B. units of the response: estimate/s and se/s by method (max relative difference from s = 1 over the grid) =====\n")
for (meth in c("FE","DL","REML","ML","PM")) { ref <- metagam(fits, grid_size=20, method=meth)$meta_models[[1]]$predictions
  for (s in c(1e-4, 1e-2, 1e3)) { fs <- lapply(dl, function(d) { d$y <- d$y*s; strip_rawdata(gam(y ~ s(x, bs="cr"), data=d, method="REML")) })
    ps <- T(metagam(fs, grid_size=20, method=meth)$meta_models[[1]]$predictions)
    if (is.character(ps)) cat(meth, "s =", s, ps, "\n") else cat(sprintf("%-5s s = %-6g max rel diff estimate %.3g, se %.3g ; se/s at row 7: %s (s = 1: %s)\n", meth, s, max(abs(ps$estimate/s-ref$estimate)/abs(ref$estimate)), max(abs(ps$se/s-ref$se)/ref$se), sg(ps$se[7]/s), sg(ref$se[7]))) } }
cat("\n===== C. simulation p-value when the smooth is flat (null data, y unrelated to x) =====\n")
for (sd in 1:4) { set.seed(100+sd); dn <- lapply(c(200,150,300), function(n) data.frame(x=runif(n,0,3), y=rnorm(n)))
  fn <- lapply(dn, function(d) strip_rawdata(gam(y ~ s(x, bs="cr"), data=d, method="REML", select=TRUE)))
  m <- T(metagam(fn, grid_size=30, nsim=1000, ci_alpha=.05)); if (is.character(m)) cat(m, "\n") else { pp <- m$meta_models[[1]]$predictions; sc <- m$simulation_results[[1]]$meta_sim_ci
    cat("null data set", sd, ": reported p =", m$simulation_results[[1]]$pval, " | range of pooled smooth:", sg(range(pp$estimate),3), " pooled pointwise se range:", sg(range(pp$se),3), " cohort edf:", sg(sapply(fn, function(f) sum(f$edf)-1),3), " cohort smooth p:", sg(sapply(fn, function(f) f$s.table[1,4]),3), "\n") } }
set.seed(7); m <- metagam(fits, grid_size=30, nsim=1000); cat("non-null data (sin): reported p =", m$simulation_results[[1]]$pval, "\n")
cat("\n===== D. strip_rawdata on gamm fits: path and save_ranges =====\n")
gm <- gamm(y ~ s(x, bs="cr"), data=dl[[1]]); tf <- tempfile(fileext=".rds")
s1 <- strip_rawdata(gm, path=tf, save_ranges=FALSE); cat("gamm: file written:", file.exists(tf), " var.summary kept although save_ranges = FALSE:", !is.null(s1$var.summary), " x range stored:", sg(range(s1$var.summary$x)), "\n")
tf2 <- tempfile(fileext=".rds"); s2 <- strip_rawdata(g0[[1]], path=tf2, save_ranges=FALSE); cat("gam : file written:", file.exists(tf2), " var.summary kept:", !is.null(s2$var.summary), "\n")
cat("\n===== E. non-identity link: type = 'response' vs back-transformed type = 'link' =====\n")
set.seed(3); dp <- lapply(c(200,150,300), function(n) { x <- runif(n,0,3); data.frame(x=x, y=rpois(n, exp(0.3+sin(2*x)))) })
fp <- lapply(dp, function(d) strip_rawdata(gam(y ~ s(x, bs="cr"), data=d, family=poisson, method="REML")))
a <- metagam(fp, grid_size=10, type="response")$meta_models$predictions; b <- metagam(fp, grid_size=10, type="link")$meta_models$predictions
print(cbind(x=a$x, response.est=a$estimate, response.se=a$se, exp.link.est=exp(b$estimate), link.se=b$se))
