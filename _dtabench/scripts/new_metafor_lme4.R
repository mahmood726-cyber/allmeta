## Part 3: metafor bivariate DTA via rma.mv (UN, long format) and lme4 glmer bivariate binomial-normal
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages(library(lme4))
source(file.path(BENCH, "scripts", "lik_tools.R"))
PKM <- "metafor"; VM <- as.character(packageVersion("metafor")); PKL <- "lme4"; VL <- as.character(packageVersion("lme4"))
long_mv <- function(d) { D <- rs_data(d); k <- nrow(d); data.frame(study = rep(1:k, 2), outcome = factor(rep(c("sens", "fpr"), each = k)), yi = c(D$y1, D$y2), vi = c(D$v1, D$v2)) }
fit_mv <- function(dl) suppressWarnings(rma.mv(yi, V = vi, mods = ~ 0 + outcome, random = ~ 0 + outcome | study, struct = "UN", data = dl, method = "ML"))
fit_mv_reml <- function(dl) suppressWarnings(rma.mv(yi, V = vi, mods = ~ 0 + outcome, random = ~ 0 + outcome | study, struct = "UN", data = dl, method = "REML"))
## ---- consistency of rma.mv with the direct likelihood and with reitsma (sanity, not a defect)
d <- AuditC[, c("TP","FN","FP","TN")]; dl <- long_mv(d); m <- fit_mv(dl); rr <- reitsma(d, method = "ml")
chk("sanity", PKM, "rma.mv", "AuditC ML estimates equal mada::reitsma ML (same model)", max(abs(coef(m)[c("outcomesens", "outcomefpr")] - coef(rr))) > 1e-3, c(mv = coef(m), mada = coef(rr)))
## ---- (a) order invariance: shuffle studies, shuffle long rows
set.seed(9); mx <- 0
for (s in 1:15) { dd <- dl[sample(nrow(dl)), ]; mm <- fit_mv(dd); mx <- max(mx, max(abs(coef(mm)[c("outcomesens", "outcomefpr")] - coef(m)[c("outcomesens", "outcomefpr")])), abs(as.numeric(logLik(mm)) - as.numeric(logLik(m)))) }
chk("a_order", PKM, "rma.mv", "shuffle long-format rows (15x)", mx > 1e-4, mx)
mx <- 0; for (s in 1:15) { dd <- long_mv(shuffle_rows(d)); mm <- fit_mv(dd); mx <- max(mx, abs(as.numeric(logLik(mm)) - as.numeric(logLik(m))), max(abs(coef(mm) - coef(m)))) }
chk("a_order", PKM, "rma.mv", "shuffle studies (15x)", mx > 1e-4, mx)
## ---- (d) swap
swap <- function(d) data.frame(TP = d$TN, FN = d$FP, FP = d$FN, TN = d$TP)
ms <- fit_mv(long_mv(swap(d)))
chk("d_swap", PKM, "rma.mv", "swap roles: sens' = -logit fpr, fpr' = -logit sens", max(abs(c(coef(ms)["outcomesens"], coef(ms)["outcomefpr"]) - c(-coef(m)["outcomefpr"], -coef(m)["outcomesens"]))) > 1e-3, c(orig = coef(m), swapped = coef(ms)))
## ---- (b) zero cells: yi=Inf when no correction
d0 <- d; dd <- d0; dl0 <- data.frame(study = rep(1:nrow(dd), 2), outcome = factor(rep(c("sens", "fpr"), each = nrow(dd))), yi = c(qlogis(dd$TP / (dd$TP + dd$FN)), qlogis(dd$FP / (dd$FP + dd$TN))), vi = c(1 / dd$TP + 1 / dd$FN, 1 / dd$FP + 1 / dd$TN))
r <- try_(fit_mv(dl0)); chk("b_zero", PKM, "rma.mv", "uncorrected logits with +/-Inf yi: error message", !is_err(r) || !grepl("Inf|infinite|finite", unclass(r)), if (is_err(r)) unclass(r) else "fit returned with Inf yi", severity = "Medium")
## ---- (e) NA in one yi: dropped silently?
dn <- dl; dn$yi[3] <- NA; r <- try_(fit_mv(dn)); chk("e_NA", PKM, "rma.mv", "NA in one outcome: study kept with the other outcome?", is_err(r), if (is_err(r)) unclass(r) else c(k_rows = r$k, studies = r$s.nlevels), severity = "Low")
## ---- (f) k = 1,2,3
for (kk in 1:3) { r <- try_(fit_mv(long_mv(d[1:kk, ]))); chk("f_smallk", PKM, "rma.mv", paste("k =", kk), is_err(r), if (is_err(r)) unclass(r) else paste("converged-ish; tau2:", paste(round(r$tau2, 4), collapse = ","), "rho:", round(r$rho, 3)), severity = "Low") }
## ---- (g) boundary: rho +-0.99
set.seed(77)
sim_nn <- function(k, mu, tau, rho, n = 100) { S <- matrix(c(tau[1]^2, rho * prod(tau), rho * prod(tau), tau[2]^2), 2); th <- MASS::mvrnorm(k, mu, S); tp <- rbinom(k, n, plogis(th[, 1])); tn <- rbinom(k, n, plogis(th[, 2])); data.frame(TP = tp, FN = n - tp, FP = n - tn, TN = tn) }
bad <- 0; for (i in 1:30) { dd <- sim_nn(15, c(1.5, 2), c(1, 1), 0.99); r <- try_(fit_mv(long_mv(dd))); if (is_err(r) || !all(is.finite(r$se))) bad <- bad + 1 }
chk("g_boundary", PKM, "rma.mv", "true rho 0.99, k=15 (30 datasets)", bad > 3, bad)
## ---- lme4 ----
g0 <- glmer_fit(d); p0 <- glmer_par(g0$fit)
## (a)
mx <- 0; set.seed(10)
for (s in 1:10) { gg <- glmer_fit(shuffle_rows(d)); mx <- max(mx, abs(as.numeric(logLik(gg$fit)) - as.numeric(logLik(g0$fit))), max(abs(fixef(gg$fit) - fixef(g0$fit)))) }
chk("a_order", PKL, "glmer", "shuffle studies (10x): max |logLik diff|, |fixef diff|", mx > 1e-3, mx)
## (d) swap: fixef (mu_se, mu_sp) -> (mu_sp, mu_se) exactly
gs <- glmer_fit(swap(d)); chk("d_swap", PKL, "glmer", "swap roles: (mu_se, mu_sp) swap", max(abs(fixef(gs$fit)[c("se", "sp")] - fixef(g0$fit)[c("sp", "se")])) > 1e-3, c(orig = fixef(g0$fit), swapped = fixef(gs$fit)), "", "ran", "Medium")
## (b) zero cell in one study; zero in every study
dz <- d; dz$FN[] <- 0; gz <- glmer_fit(dz); chk("b_zero", PKL, "glmer", "FN=0 in every study: separation, messages?", FALSE, c(fixef(gz$fit), n_messages = length(gz$msgs)))
## (e) NA in one count
dn <- d; dn$TP[3] <- NA; r <- try_(glmer_fit(dn)); chk("e_NA", PKL, "glmer", "NA in a count (cbind response row): lme4 identifiability check after na.omit (expected, not a defect)", FALSE, if (is_err(r)) unclass(r) else if (is.null(r$fit)) paste("glmer error; messages:", paste(r$msgs, collapse = "|")) else paste("fitted; nobs:", stats::nobs(r$fit)), "", "ran", "Low")
## (f) k = 2,3
for (kk in 2:3) { r <- try_(glmer_fit(d[1:kk, ])); chk("f_smallk", PKL, "glmer", paste("k =", kk), FALSE, if (is_err(r)) unclass(r) else c(mu = fixef(r$fit), msgs = length(r$msgs), sing = isSingular(r$fit))) }
## (g) rho 0.99
bad <- 0; flagged <- 0; for (i in 1:30) { dd <- sim_nn(15, c(1.5, 2), c(1, 1), 0.99); r <- try_(glmer_fit(dd)); if (is_err(r) || is.null(r$fit)) bad <- bad + 1 else if (length(r$msgs) > 0) flagged <- flagged + 1 }
chk("g_boundary", PKL, "glmer", "true rho 0.99, k=15 (30 datasets): fit failures, flagged", bad > 3, c(failures = bad, flagged_by_message = flagged))
save_bat("metafor_lme4"); cat("DONE\n")
