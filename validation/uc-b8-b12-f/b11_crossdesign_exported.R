# Cross-design synthesis (allmeta): R check of the three rows on the page.
# Needs the metafor package. Studies and alpha are those on screen when this code was written.
library(metafor)
label <- c("Honkanen 1999 (trial by birth year)", "Maruyama 2010 (RCT)", "Ortqvist 1998 (RCT)", "Hechter 2012 (cohort)", "Jackson 2003 (cohort)", "Ochoa-Gondar 2014 (cohort)", "Tsai 2015 (cohort)", "Vila-Corcoles 2006 (cohort)", "Dominguez 2005 (case-control)", "Leventer-Roberts 2015 (case-control)", "Vila-Corcoles 2009 (case-control)")
yi <- c(-0.9722612, -1.9406631, -1.5178076, -1.0498, -0.5852, -0.9676, -1.4271, -0.5108, -1.1882, -0.5463, -1.085)
vi <- c(0.70010521, 2.2874633, 1.2024147, 0.80964004, 0.06838225, 0.57517056, 0.11168964, 0.26635921, 0.07219969, 0.02930944, 0.11669056)
obs <- c(0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1)   # 1 = observational, 0 = RCT
alpha <- 0.5
k <- length(yi); out <- c()

# 1. Naive pool: DerSimonian-Laird random effects of all studies; 95% prediction interval with t(k - 1).
naive <- rma(yi, vi, method = "DL")
out[c("naive_mu", "naive_se", "naive_ci_lo", "naive_ci_hi", "naive_tau2")] <- c(naive$beta[1], naive$se, naive$ci.lb, naive$ci.ub, naive$tau2)
if (k >= 2) { pr <- predict(rma(yi, vi, method = "DL", test = "t")); out[c("naive_pi_lo", "naive_pi_hi")] <- c(pr$pi.lb, pr$pi.ub) }

# 2. Power prior: each observational study enters the likelihood to the power alpha (weight alpha / (vi + tau2));
#    tau2 by the moment estimator with the same down-weighting (alpha = 0 leaves the observational studies out).
a <- ifelse(obs == 1, alpha, 1); keep <- a > 0
if (any(keep)) {
  y2 <- yi[keep]; v2 <- vi[keep]; a2 <- a[keep]
  pp_tau2 <- if (length(y2) < 2) 0 else rma(y2, v2, method = "GENQ", weights = a2 / v2)$tau2
  w <- a2 / (v2 + pp_tau2)
  out[c("power_mu", "power_se", "power_tau2")] <- c(sum(w * y2) / sum(w), 1 / sqrt(sum(w)), pp_tau2)
  out[c("power_ci_lo", "power_ci_hi")] <- out["power_mu"] + c(-1, 1) * qnorm(0.975) * out["power_se"]
} else cat("Power prior: not estimable (no RCTs and alpha = 0).\n")

# 3. Design-bias RE: the RCTs alone give mu and tau2; delta_obs is the observational pool minus the RCT pool,
#    with the bias variance estimated between the observational studies.
if (any(obs == 0)) {
  rct <- rma(yi[obs == 0], vi[obs == 0], method = "DL")
  out[c("design_mu", "design_se", "design_ci_lo", "design_ci_hi", "design_tau2")] <- c(rct$beta[1], rct$se, rct$ci.lb, rct$ci.ub, rct$tau2)
  if (any(obs == 1)) {
    bias_var <- rma(yi[obs == 1], vi[obs == 1] + rct$tau2, method = "DL")$tau2
    reg <- rma(yi, vi + rct$tau2 + bias_var * obs, mods = ~ obs, method = "FE")
    out[c("design_delta_obs", "design_delta_se", "design_delta_ci_lo", "design_delta_ci_hi", "design_bias_var")] <-
      c(reg$beta[2], reg$se[2], reg$ci.lb[2], reg$ci.ub[2], bias_var)
  }
} else cat("Design-bias RE: no RCTs, so the page shows the naive pool in that row.\n")
for (n in names(out)) cat(sprintf("%s = %.12g\n", n, out[[n]]))

# ---- added for this validation: alpha sweep (0, 0.25, 1) using the same power-prior code, and a comparison with the page's printed values ----
pp <- function(alpha) { a <- ifelse(obs == 1, alpha, 1); keep <- a > 0; y2 <- yi[keep]; v2 <- vi[keep]; a2 <- a[keep]
  t2 <- if (length(y2) < 2) 0 else rma(y2, v2, method = "GENQ", weights = a2 / v2)$tau2; w <- a2 / (v2 + t2); sum(w * y2) / sum(w) }
cat("alpha sweep (R): alpha0 =", sprintf("%.4f", pp(0)), " alpha0.25 =", sprintf("%.4f", pp(0.25)), " alpha1 =", sprintf("%.4f", pp(1)), "\n")
pg <- c(naive_mu=-0.8472, naive_se=0.1135, naive_ci_lo=-1.070, naive_ci_hi=-0.625, naive_pi_lo=-1.172, naive_pi_hi=-0.522, naive_tau2=0.0084,
        power_mu=-0.8416, power_se=0.1473, power_ci_lo=-1.130, power_ci_hi=-0.553, power_tau2=0.0000,
        design_mu=-1.2974, design_se=0.6089, design_ci_lo=-2.491, design_ci_hi=-0.104, design_tau2=0.0000, design_delta_obs=0.4324, design_delta_se=0.6245,
        design_delta_ci_lo=-0.791, design_delta_ci_hi=1.656, design_bias_var=0.0389)
cmp <- data.frame(quantity=names(pg), page_printed=pg, R=out[names(pg)], absdiff=abs(pg - out[names(pg)]))
print(cmp, digits=6, row.names=FALSE)
cat("max |diff| (page printed to 3-4 dp vs R):", format(max(cmp$absdiff), digits=3), "\n")
cat("alpha sweep page: 0 -> -1.2974, 0.25 -> -0.8668, 1 -> -0.8472\n")
# leave-one-observational-out instability (page quotes delta_obs 0.3114 to 0.5547, sigma2_bias 0.0000 to 0.0550)
idx <- which(obs == 1); dl <- c(); bl <- c()
for (j in idx) { k <- setdiff(seq_along(yi), j); rct <- rma(yi[k][obs[k]==0], vi[k][obs[k]==0], method="DL")
  bv <- rma(yi[k][obs[k]==1], vi[k][obs[k]==1] + rct$tau2, method="DL")$tau2
  reg <- rma(yi[k], vi[k] + rct$tau2 + bv*obs[k], mods=~obs[k], method="FE"); dl <- c(dl, reg$beta[2]); bl <- c(bl, bv) }
cat(sprintf("leave-one-obs-out (R): delta_obs %.4f to %.4f; sigma2_bias %.4f to %.4f\n", min(dl), max(dl), min(bl), max(bl)))
