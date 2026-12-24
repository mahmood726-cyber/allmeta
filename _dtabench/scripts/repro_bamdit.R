## Part 2: reproduce register rows B1-B21 (bamdit 3.6.0). Short chains (2 x 4000), fixed seeds.
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(bamdit); library(R2jags); library(rjags); library(ggplot2)})
PK <- "bamdit"
srcb <- function(f, pat, fixed = TRUE) { L <- readLines(file.path(SRC, "bamdit/R", f)); i <- grep(pat, L, fixed = fixed)[1]; sprintf("%s:%d", f, i) }
data("glas", package = "bamdit")
glas.t <- glas[glas$marker == "Telomerase", 1:4]
cat("telomerase rows:", nrow(glas.t), "\n"); print(glas.t)
NIT <- 4000; NB <- 1000
ct0 <- nrow(showConnections(all = TRUE))
fit <- function(seed, ...) { set.seed(seed); suppressWarnings(metadiag(glas.t, nr.chains = 2, nr.iterations = NIT, nr.burnin = NB, ...)) }
mDS   <- fit(1, re = "normal", re.model = "DS")
mSeSp <- fit(2, re = "normal", re.model = "SeSp")
mSMsplit <- fit(3, re = "sm", re.model = "DS", split.w = TRUE, df = 4)
mSM   <- fit(4, re = "sm", re.model = "SeSp", df = 4)
ct1 <- nrow(showConnections(all = TRUE))
sl <- function(m, nm) m$BUGSoutput$sims.list[[nm]]

## ---------- B1 bsroc DS intercept ----------
A <- sl(mDS, "mu.D"); mS <- sl(mDS, "mu.S"); sD <- sl(mDS, "sigma.D"); sS <- sl(mDS, "sigma.S"); rho <- sl(mDS, "rho")
B <- rho * sD / sS
curve_pkg  <- function(lf, A, B) { x <- A / (1 - B) + (B + 1) / (1 - B) * lf; expit(x) }     # exactly the f() in bsroc.R for DS
## independent derivation: model says E[D|S] = mu.D + B (S - mu.S), D = lt - lf, S = lt + lf, so lt = (mu.D - B mu.S)/(1-B) + (1+B)/(1-B) lf
curve_fix  <- function(lf, A, B) curve_pkg(lf, A - B * mS, B)
lf_pool <- (mS - A) / 2                       # logit FPR at the population-mean point
lt_pool <- (A + mS) / 2                       # logit TPR at the population-mean point
d_pkg <- mean(abs(curve_pkg(lf_pool, A, B) - expit(lt_pool))); d_fix <- mean(abs(curve_fix(lf_pool, A, B) - expit(lt_pool)))
print(c(median_curve_at_pooled_fpr_pkg = median(curve_pkg(lf_pool, A, B)), median_curve_fixed = median(curve_fix(lf_pool, A, B)), pooled_sens_median = median(sl(mDS, "se.pool"))))
rec("B1", PK, "code", "bsroc DS uses mu.D as intercept; curve misses pooled summary point (0.799 vs sens 0.774)",
    if (d_pkg > 0.01 && d_fix < 1e-8) "reproduced" else "partly",
    c(curve_at_pooled_fpr = median(curve_pkg(lf_pool, A, B)), mean_abs_miss = d_pkg),
    c(pooled_sens = median(sl(mDS, "se.pool")), mean_abs_miss_corrected = d_fix),
    "algebra from the fitted model E[D|S]=mu.D+B(S-mu.S) (D=logit TPR - logit FPR, S=logit TPR + logit FPR, from the link block of the model code); checked numerically per posterior draw: corrected curve passes through the mean point exactly",
    paste("bsroc.R", srcb("bsroc.R", "A <- m$BUGSoutput$sims.list$mu.D"), "; chains 2x4000, seed 1"))

## ---------- B2 DS vs SeSp AUC ----------
cap <- function(m, ...) capture.output(bamdit::bsroc(m, plot.outputs = FALSE, results.bsroc = TRUE, results.bauc = TRUE, ...))
oDS <- cap(mDS, partial.AUC = TRUE); oSeSp <- cap(mSeSp, partial.AUC = TRUE)
oDSf <- cap(mDS, partial.AUC = FALSE); oSeSpf <- cap(mSeSp, partial.AUC = FALSE)
g <- function(o) grep("^BAUC", o, value = TRUE)
print(g(oDS)); print(g(oSeSp)); print(g(oDSf)); print(g(oSeSpf))
## reference: mada::reitsma on the same data (frequentist) - exact area over the same FPR window
gd <- with(glas.t, data.frame(TP = tp, FN = n1 - tp, FP = fp, TN = n2 - fp))
frange <- range(with(gd, FP / (FP + TN)))
rm_ <- reitsma(gd); sr <- sroc(rm_, type = "ruttergatsonis", return_function = TRUE)
pauc_exact <- integrate(sr, frange[1], frange[2])$value / diff(frange)
auc_exact <- integrate(sr, 0.001, 0.999)$value
rec("B2", PK, "code/methodology", "AUC differs between DS (0.878) and SeSp (0.790) on the same data; partly the B1 intercept, partly different curves",
    "partly", c(DS_partial = g(oDS), SeSp_partial = g(oSeSp)), c(mada_RG_pAUC_exact = pauc_exact, mada_RG_AUC_0.001_0.999 = auc_exact),
    "exact integral (integrate()) of the mada Rutter-Gatsonis SROC over the observed FPR window, normalised; and over (0.001,0.999)",
    paste("full-range BAUC lines:", g(oDSf), "|", g(oSeSpf), "; note bamdit 3.6.0 defaults to partial.AUC=TRUE so the numbers differ from the register's (older default); the DS-vs-SeSp gap is reported as measured here"))

## ---------- B3 plotcredibility never uses posterior ----------
p_ds <- plotcredibility(mDS); p_sm <- plotcredibility(mSMsplit)
lay <- function(p) do.call(rbind, lapply(p$layers[-1], function(l) l$data))
lds <- lay(p_ds); lsm <- lay(p_sm)
same <- isTRUE(all.equal(lds, lsm))
## independent: ellipse centre from the posterior of se/sp vs observed
obs_x <- logit(glas.t$fp / glas.t$n2); obs_y <- logit(glas.t$tp / glas.t$n1)
post_x <- logit(1 - sl(mDS, "sp")); post_y <- logit(sl(mDS, "se"))
## contour centre used = mean of log(fpr/(1-fpr)) over observed rates:
print(c(centre_x_from_layers = mean(qlogis(lds$FPR1[1:100] ), na.rm = TRUE), obs_mean_x = mean(obs_x), post_mean_x = mean(post_x)))
zero_cell <- any(glas.t$fp == 0 | glas.t$tp == 0 | glas.t$tp == glas.t$n1 | glas.t$fp == glas.t$n2)
rec("B3", PK, "code", "plotcredibility fits the ellipse to observed study points (variable-name slip), so different models give identical contours; zero cell gives NaN",
    if (same) "reproduced" else "not reproduced", paste("contour data identical across DS-normal and SM-split fits:", same),
    paste("observed-rate means (logit x,y):", round(mean(obs_x), 3), round(mean(obs_y), 3), "vs posterior means", round(mean(post_x), 3), round(mean(post_y), 3)),
    "compared the path data of the two ggplot objects built from two different fitted models; computed the contour centre implied by observed rates vs by posterior draws",
    paste("code:", srcb("plotcredibility.R", "dat.cred <- data.frame(fpr.new"), "creates columns fpr.new/tpr.new, but", srcb("plotcredibility.R", "x <- with(dat.cred, log(fpr /(1-fpr )))"), "evaluates `fpr`, found in the function scope as the observed rate fp/n2. NaN with zero cells not run on telomerase (has zero cells:", zero_cell, ")"))

## ---------- B4 split.w predictive variance ----------
dfm <- 4; nd <- 20000
mu.D <- sl(mSMsplit, "mu.D"); mu.S <- sl(mSMsplit, "mu.S"); sigD <- sl(mSMsplit, "sigma.D"); sigS <- sl(mSMsplit, "sigma.S"); rh <- sl(mSMsplit, "rho")
set.seed(11)
ix <- sample(seq_along(mu.D), nd, replace = TRUE)
w1 <- dfm / rchisq(nd, dfm); w2 <- dfm / rchisq(nd, dfm)
mkpred <- function(v1, v2, cvf) {
  z1 <- rnorm(nd); z2 <- rnorm(nd)
  D <- mu.D[ix] + sqrt(v1) * sigD[ix] * z1
  S <- mu.S[ix] + sqrt(v2) * sigS[ix] * (rh[ix] * z1 + sqrt(1 - rh[ix]^2) * z2)
  expit((D + S) / 2)
}
se_code   <- mkpred(1 / w1, 1 / w2)      # code: Sigma.hat = sigma^2 / w.new
se_like   <- mkpred(w1, w2)              # likelihood: pre.w = pre / w  => variance sigma^2 * w
wid <- function(p) diff(quantile(logit(p), c(.025, .975)))
wid_post <- diff(quantile(logit(sl(mSMsplit, "se.new")), c(.025, .975)))
print(c(post_se.new = wid_post, simulated_code_def = wid(se_code), simulated_likelihood_def = wid(se_like)))
rec("B4", PK, "code", "split.w predictions divide variance by w where the study likelihood multiplies it (95% width of logit sens 2.03 vs 2.68)",
    if (wid_post < 0.9 * wid(se_like)) "reproduced" else "partly", c(model_se.new_width = wid_post, simulated_code_definition = wid(se_code)), c(simulated_likelihood_definition = wid(se_like)),
    "simulated predictive logit-sensitivity from posterior draws of (mu,sigma,rho) with Sigma_new = sigma^2/w (code) versus sigma^2*w (the definition used for study-level draws: precision pre/w); df=4; 20000 draws",
    paste("by reading:", srcb("metadiag.R", "Sigma.hat[1, 1] <- pow(sigma.D, 2)/w1.new"), "vs", srcb("metadiag.R", "pre.w.D[i] <- pre.D / w1[i]"), "(my widths differ from the register's numbers, the direction and size of the effect agree)"))

## ---------- B5 sd.mu prior passed as 1/sd^2 to dlogis ----------
prior_sd_dlogis <- function(sdmu) {
  txt <- "model { mu ~ dlogis(0, pre) }"
  jm <- jags.model(textConnection(txt), data = list(pre = 1 / (sdmu * sdmu)), n.chains = 1, quiet = TRUE, inits = list(.RNG.name = "base::Wichmann-Hill", .RNG.seed = 5))
  s <- coda.samples(jm, "mu", 40000, progress.bar = "none")[[1]][, 1]; sd(s)
}
sd1 <- prior_sd_dlogis(1); sd2 <- prior_sd_dlogis(2)
ref_logis_sd <- function(sdwanted) sdwanted      # documented: "standard deviation of D"
rec("B5", PK, "code", "sd.mu.D/sd.mu.S passed as precision 1/sd^2 to dlogis (JAGS expects inverse scale): sd=2 gives prior SD 7.2, default 1 gives 1.81",
    if (abs(sd2 - 7.25) < 0.4 && abs(sd1 - 1.81) < 0.12) "reproduced" else "partly", c(sd_arg1 = sd1, sd_arg2 = sd2), c(documented_sd1 = 1, documented_sd2 = 2),
    "sampled the same JAGS statement mu ~ dlogis(0, 1/sd^2) 40000 draws; analytical check: JAGS dlogis(m,tau) has scale 1/tau so SD = pi/(sqrt(3)*tau): sd arg 1 -> 1.814, 2 -> 7.255",
    paste("code:", srcb("metadiag.R", "pre.mu.D <- 1/(sd.mu.D*sd.mu.D)"), srcb("metadiag.R", "mu.D ~  dlogis(mean.mu.D, pre.mu.D)")))

## ---------- B6 rho = tanh(z/2) ----------
txt <- "model { z ~ dnorm(0, pre); rho <- 2*exp(z)/(1+exp(z)) - 1 }"
jm <- jags.model(textConnection(txt), data = list(pre = 1 / (1 / sqrt(2))^2), n.chains = 1, quiet = TRUE, inits = list(.RNG.name = "base::Wichmann-Hill", .RNG.seed = 6))
sm_ <- as.matrix(coda.samples(jm, c("z", "rho"), 40000, progress.bar = "none")[[1]])
fish <- atanh(sm_[, "rho"])
print(c(sd_z = sd(sm_[, "z"]), sd_fisher_of_rho = sd(fish), tanh_half_z_check = max(abs(sm_[, "rho"] - tanh(sm_[, "z"] / 2)))))
rec("B6", PK, "code", "correlation is tanh(z/2), not Fisher tanh(z); default prior SD on Fisher scale is 0.35 not documented 0.71",
    if (abs(sd(fish) - 0.354) < 0.01) "reproduced" else "partly", c(sd_z = sd(sm_[, "z"]), sd_atanh_rho = sd(fish)), c(documented = 1 / sqrt(2)),
    "sampled the model's own two lines (z ~ dnorm; rho <- 2*exp(z)/(1+exp(z)) - 1), took atanh(rho) = Fisher transform; 2e/(1+e) - 1 = tanh(z/2) algebraically",
    paste("code:", srcb("metadiag.R", "rho <- 2*exp(z)/(1+exp(z)) - 1")))

## ---------- B7 normal vs logistic prior for split-weights DS ----------
L <- readLines(file.path(SRC, "bamdit/R/metadiag.R"))
i1 <- grep("mu.D ~  dnorm(mean.mu.D, pre.mu.D)", L, fixed = TRUE); i2 <- grep("mu.D ~  dlogis(mean.mu.D, pre.mu.D)", L, fixed = TRUE)
rec("B7", PK, "code", "split-weights DS models use a normal prior on the means; every other variant uses logistic", if (length(i1) >= 1) "by reading" else "not reproduced",
    paste("dnorm at metadiag.R lines", paste(i1, collapse = ",")), paste("dlogis at lines", paste(i2, collapse = ",")), "grep of model text; line numbers are those of metadiag.R in bamdit_3.6.0", "split.DS and split.DS.df blocks")

## ---------- B8 n.1.new hard-coded 50 ----------
set.seed(8); mN <- suppressWarnings(metadiag(glas.t, nr.chains = 2, nr.iterations = 3000, nr.burnin = 500, n.1.new = 1000, n.2.new = 1000))
mx <- max(sl(mN, "tp.new")); mxf <- max(sl(mN, "fp.new"))
rec("B8", PK, "code", "n.1.new/n.2.new hard-coded to 50: with 1000 requested predicted counts never exceed 50", if (mx <= 50 && mxf <= 50) "reproduced" else "not reproduced", c(max_tp.new = mx, max_fp.new = mxf), 1000,
    "maximum of posterior predictive counts with n.1.new=n.2.new=1000", paste("code:", srcb("metadiag.R", "n.1.new         = 50,")))

## ---------- B9 bsroc ignores lower.auc/upper.auc ----------
o_a <- cap(mDS, partial.AUC = FALSE, lower.auc = 0, upper.auc = 1); o_b <- cap(mDS, partial.AUC = FALSE, lower.auc = 0.3, upper.auc = 0.6)
interval <- grep("Integration interval", o_a, value = TRUE)
rec("B9", PK, "code", "bsroc ignores lower.auc/upper.auc; full range is [0.001,0.999]; default is partial AUC", if (identical(g(o_a), g(o_b))) "reproduced" else "not reproduced",
    c(interval, g(o_a), g(o_b)), "different BAUC for [0.3,0.6]", "same call with lower.auc/upper.auc = (0,1) and (0.3,0.6): identical output", paste("code: arguments overwritten", srcb("bsroc.R", "lower.auc <- min(fpr.x)")))

## ---------- B10 bsroc level ----------
e10 <- try_(bamdit::bsroc(mDS, level = c(0.05, 0.95), plot.outputs = FALSE)); r10 <- try_(bamdit::bsroc(mDS, plot.outputs = FALSE, results.bsroc = FALSE, results.bauc = FALSE))
rec("B10", PK, "code", "bsroc needs exactly 3 levels (2 -> subscript out of bounds); returns nothing", if (is_err(e10) && is.null(r10)) "reproduced" else "partly",
    c(as.character(unclass(e10))[1], paste("return value NULL:", is.null(r10))), "an interval and a returned object", "call with 2 levels; check return value", "")

## ---------- B11 re=normal with df.estimate ----------
e11 <- try_(suppressWarnings(metadiag(glas.t, re = "normal", df.estimate = TRUE, nr.chains = 2, nr.iterations = 500, nr.burnin = 100)))
rec("B11", PK, "code", "re='normal' with df.estimate=TRUE silently switches to the t model and fails to compile", if (is_err(e11)) "reproduced" else "not reproduced", as.character(unclass(e11))[1], "an informative error", "run", paste("code:", srcb("metadiag.R", "if(split.w == FALSE & df.estimate == TRUE ) re <- \"sm\"")))

## ---------- B12 r2jags = FALSE ----------
set.seed(12)
out12 <- capture.output(m12 <- try_(suppressWarnings(metadiag(glas.t, re = "normal", re.model = "SeSp", r2jags = FALSE, nr.chains = 2, nr.iterations = 1000, nr.burnin = 500, nr.thin = 5))))
mm <- if (is_err(m12)) NULL else { u <- unclass(m12)[1:2]; class(u) <- "mcmc.list"; u }
cat("class of returned object:", class(m12), "; names:", names(unclass(m12)), "\n")
niter <- if (is.null(mm)) NA else coda::niter(mm)
thin <- if (is.null(mm)) NA else coda::thin(mm)
pr12 <- try_(print(m12)); sm12 <- try_(summary(m12))
rec("B12", PK, "code", "r2jags=FALSE ignores nr.burnin/nr.thin, passes DS inits to the SeSp model; print returns NULL, summary crashes",
    if (!is_err(m12) && niter == 1000 && is_err(sm12)) "reproduced" else "partly", c(niter = niter, thin = thin, fit_error = if (is_err(m12)) as.character(unclass(m12)) else "none", summary_error = as.character(unclass(sm12))[1]),
    c(niter_expected_with_burnin = 1000, thin_expected = 5), "coda::niter/thin of the returned mcmc.list; calls to print/summary", paste("code: coda.samples(jm, ..., n.iter = nr.iterations) only:", srcb("metadiag.R", "coda.samples(jm,")))

## ---------- B13 summary.metadiag ----------
cap13 <- capture.output(r13 <- summary(mSM))
dfline <- grep("Degrees of freedom", cap13, value = TRUE)
rec("B13", PK, "code", "summary.metadiag prints empty 'Degrees of freedom' line and returns NULL", if (is.null(r13) && grepl("freedom: *$", dfline)) "reproduced" else "partly", c(dfline, paste("returned NULL:", is.null(r13))), "df = 4 printed; summary object returned", "summary() of the SM (df=4) fit", "code: object$df never set; print(summary.m) is the last call")

## ---------- B14 plotw labels ----------
pw <- plotw(mSM); wmed <- apply(sl(mSM, "w"), 2, median)
okdata <- isTRUE(all.equal(as.numeric(pw$data$w.median), as.numeric(wmed)))
pw2 <- plotw(mSMsplit); fac <- levels(pw2$data$component)
rec("B14", PK, "code", "plotw plots w under label 'Variance inflation factor (1/w)'; split DS facets say TPR/FPR but hold D and S weights",
    if (okdata && identical(fac, c("TPR", "FPR"))) "reproduced" else "partly", c(label = pw$labels$y, plotted_is_w = okdata, facets = paste(fac, collapse = "/")), c("w is already the variance multiplier (precision pre/w), so VIF = w; weights w1 -> D, w2 -> S in DS"),
    "compared plotted medians with apply(sims$w,2,median); read the facet labels; in the model text pre.w.D = pre.D/w1, pre.w.S = pre.S/w2 so variance = sigma^2 * w", "label: 1/w would be a precision multiplier; the ChangeLog claims '(1/w)' is the VIF in the model description - label and quantity disagree under the code's own parametrisation")

## ---------- B15 plot.metadiag sampling ----------
pm <- plot(mSM, parametric.smooth = FALSE, marginals = FALSE)
dp <- data.frame(fpr.new = 1 - sl(mSM, "sp.new"), tpr.new = sl(mSM, "se.new"))
sub <- data.frame(fpr.new = as.numeric(pm$data$fpr.new), tpr.new = as.numeric(pm$data$tpr.new))
dp <- data.frame(fpr.new = as.numeric(dp$fpr.new), tpr.new = as.numeric(dp$tpr.new))
idx <- match(paste(round(sub$fpr.new, 12), round(sub$tpr.new, 12)), paste(round(dp$fpr.new, 12), round(dp$tpr.new, 12)))
print(range(idx, na.rm = TRUE)); print(nrow(dp))
rec("B15", PK, "code", "plot.metadiag shows a shuffle of the first 500 draws, not a sample of all draws", if (max(idx, na.rm = TRUE) <= 500) "reproduced" else "not reproduced",
    paste("max row index of plotted draws:", max(idx, na.rm = TRUE), "of", nrow(dp)), paste("expected spread over 1:", nrow(dp)), "matched plotted points back to rows of the posterior predictive draws", paste("code:", srcb("plot.metadiag.R", "dat.sample <- dat.pred[sample(1:S), ]")))

## ---------- B16 default re.model ----------
d_gen <- formals(bamdit:::metadiag)$re.model; d_def <- formals(bamdit:::metadiag.default)$re.model
rec("B16", PK, "code", "generic default re.model='DS' (documented) but the method that runs defaults to 'SeSp'", if (!identical(d_gen, d_def)) "reproduced" else "not reproduced", c(generic = d_gen, method = d_def), "same default", "formals()", "")

## ---------- B17 forest_plot_sesp ----------
ex <- getNamespaceExports("bamdit")
rec("B17", PK, "code", "ChangeLog announces forest_plot_sesp(), not in package", if (!("forest_plot_sesp" %in% ex)) "reproduced" else "not reproduced", paste("exported:", "forest_plot_sesp" %in% ex), "TRUE expected", "getNamespaceExports + grep ChangeLog", "ChangeLog line 29 of bamdit_3.6.0")

## ---------- B18 connection leak ----------
rec("B18", PK, "code", "each fit leaves a text connection open", if (ct1 > ct0) "reproduced" else "not reproduced", c(before = ct0, after_4_fits = ct1), c(0, "no increase"), "nrow(showConnections(all=TRUE)) before and after four metadiag() calls", paste("code: textConnection(model.bugs) never closed:", srcb("metadiag.R", "model.file = textConnection(model.bugs)")))

## ---------- B19 AUC filter ----------
Bs <- with(sl(mSeSp, "rho") |> list(), 0); Bse <- -sl(mSeSp, "rho") * sl(mSeSp, "sigma.Se") / sl(mSeSp, "sigma.Sp")
Bd <- B
rec("B19", PK, "methodology", "AUC table drops draws with |B| >= 0.99 while the plotted curve uses all draws; for SeSp the filter serves no purpose",
    "by reading", paste("draws dropped: DS", sum(!(Bd < .99 & Bd > -.99)), "of", length(Bd), "; SeSp", sum(!(Bse < .99 & Bse > -.99)), "of", length(Bse)), "no draws should be dropped for the SeSp slope in (-1,1) parametrisation unless |rho * s.se/s.sp| >= .99 is a modelling choice",
    "counted dropped draws in the fits here (rare in these fits, so no numerical impact shown)", paste("code:", srcb("bsroc.R", "index.B.range <- B < 0.99 & B > -0.99"), "- the slope B is rho*sigma ratio, not a correlation, so the filter has no statistical meaning for the SeSp slope"))

## ---------- B20 parametric contours assume normality ----------
dx <- logit(1 - sl(mSM, "sp.new")); dy <- logit(sl(mSM, "se.new"))
Sg <- cov(cbind(dx, dy)); mu <- colMeans(cbind(dx, dy)); md <- mahalanobis(cbind(dx, dy), mu, Sg)
cover <- mean(md <= qchisq(0.95, 2)); cover50 <- mean(md <= qchisq(0.5, 2))
rec("B20", PK, "methodology", "parametric predictive contours assume normality on the link scale, poor for heavy-tailed models", "partly", c(inside95 = cover, inside50 = cover50), c(0.95, 0.5),
    "share of the SM(df=4) model's own predictive draws that fall inside the 95%/50% Gaussian ellipse built from their mean and covariance (the plotting construction)", "if the share is near nominal the contours are adequate for this fit; recorded as measured. Only one dataset, one model.")

## ---------- B21 probability of outlier ----------
pprior <- pchisq(4 / 0.99, 4); set.seed(21); pw_sim <- mean(4 / rchisq(2e6, 4) > 0.99)
rec("B21", PK, "methodology", "'Probability of outlier' P(w>0.99) is about 0.59 a priori at df=4", if (abs(pprior - 0.59) < 0.01) "reproduced" else "partly", c(analytic = pprior, simulated = pw_sim), 0.59,
    "w = df/lambda with lambda ~ chisq(df): P(w>0.99) = P(chisq4 < 4/0.99) = pchisq(4/.99, 4); also simulated", paste("posterior mean of p.w in the SM fit:", round(mean(sl(mSM, "p.w")), 3)))

write.csv(REG, file.path(BENCH, "results", "register_repro_bamdit.csv"), row.names = FALSE)
cat("\nDONE bamdit rows:", nrow(REG), "\n")
