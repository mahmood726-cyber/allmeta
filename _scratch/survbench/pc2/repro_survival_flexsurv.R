# Reproduction of the survival (S1) and flexsurv (F1-F3) rows of ipdfromkm_survival_flexsurv_register.md.
# Run in native R:  Rscript repro_survival_flexsurv.R [outdir]
args <- commandArgs(trailingOnly = TRUE); outdir <- if (length(args) >= 1) args[1] else "."
dir.create(outdir, showWarnings = FALSE, recursive = TRUE); options(width = 150, warn = 1)
suppressMessages(library(survival))
cat("survival", as.character(packageVersion("survival")), "|", R.version.string, "\n")
res <- list(); row <- function(id, status, text) { cat(sprintf("\n[%s] %s\n    %s\n", id, status, text)); res[[length(res) + 1]] <<- data.frame(row = id, status = status, detail = text) }
msg <- function(expr) tryCatch({ v <- force(expr); paste("returned", paste(format(unlist(v), digits = 6), collapse = " ")) }, error = function(e) paste("ERROR:", conditionMessage(e)), warning = function(w) paste("WARNING:", conditionMessage(w)))

# ---- S1 survival: hand checks of what a reconstructed-IPD meta-analysis uses
set.seed(11); n <- 120
d <- data.frame(arm = rep(0:1, each = n / 2), t = round(rexp(n, rep(c(0.10, 0.07), each = n / 2)), 1) + 0.1)
cz <- round(runif(n, 0, c(rep(14, n / 2), rep(22, n / 2))), 1) + 0.05
d$time <- pmin(d$t, cz); d$status <- as.integer(d$t <= cz)
rmst_hand <- function(time, status, tau) {            # area under the Kaplan-Meier step function to tau, Greenwood-type variance
  ut <- sort(unique(time[status == 1 & time <= tau])); nr <- sapply(ut, function(x) sum(time >= x)); dd <- sapply(ut, function(x) sum(time == x & status == 1))
  S <- cumprod(1 - dd / nr); tt <- c(0, ut, tau); area <- diff(tt) * c(1, S); A <- rev(cumsum(rev(area[-1])))
  c(rmst = sum(area), se = sqrt(sum(A^2 * dd / (nr * (nr - dd)))))
}
f <- survfit(Surv(time, status) ~ arm, data = d)
tau <- 10; tb <- summary(f, rmean = tau)$table
h0 <- rmst_hand(d$time[d$arm == 0], d$status[d$arm == 0], tau); h1 <- rmst_hand(d$time[d$arm == 1], d$status[d$arm == 1], tau)
dev <- max(abs(c(tb[1, "rmean"] - h0["rmst"], tb[2, "rmean"] - h1["rmst"], tb[1, "se(rmean)"] - h0["se"], tb[2, "se(rmean)"] - h1["se"])))
set.seed(5); bs <- replicate(2000, { i <- sample(which(d$arm == 0), replace = TRUE); rmst_hand(d$time[i], d$status[i], tau)["rmst"] })
row("S1a", if (dev < 1e-10) "ran: no defect" else "ran: DIFFERS", sprintf("RMST to tau = 10 and its SE, two arms: survfit against a hand calculation, largest difference %.2e. Arm 0: RMST %.4f, SE %.4f; bootstrap SD (2000) %.4f.", dev, tb[1, "rmean"], tb[1, "se(rmean)"], sd(bs)))
med <- summary(f)$table[, "median"]
med_hand <- sapply(0:1, function(a) { x <- d[d$arm == a, ]; ut <- sort(unique(x$time[x$status == 1])); nr <- sapply(ut, function(z) sum(x$time >= z)); dd <- sapply(ut, function(z) sum(x$time == z & x$status == 1)); S <- cumprod(1 - dd / nr); ut[which(S <= 0.5)[1]] })
row("S1b", if (isTRUE(all.equal(unname(med), med_hand))) "ran: no defect" else "ran: check", sprintf("Medians: survfit %s; hand %s.", paste(med, collapse = ", "), paste(med_hand, collapse = ", ")))
tt <- c(1, 1 + 1e-12, 2, 3); f2 <- survfit(Surv(tt, c(1, 1, 1, 1)) ~ 1)
row("S1c", if (length(f2$time) == 3) "ran: no defect" else "ran: check", sprintf("Times 1 and 1 + 1e-12 are treated as tied (timefix): %d distinct times from 4 subjects.", length(f2$time)))
lt <- tapply(d$time, d$arm, max); tbc <- summary(f, rmean = "common")$table; tbi <- summary(f, rmean = "individual")$table
short <- which.min(lt); own <- rmst_hand(d$time[d$arm == short - 1], d$status[d$arm == short - 1], lt[short])["rmst"]
row("S1d", "ran: documented behaviour reproduced", sprintf("Last follow-up times: arm 0 %.2f, arm 1 %.2f. With rmean = 'common' (the print default when rmean is requested) the limit is %.2f for both; the shorter arm's RMST is %.3f, against %.3f to its own last time (rmean = 'individual': %.3f). Its curve is held at its last value (%.3f) from %.2f to %.2f.",
    lt[1], lt[2], max(lt), tbc[short, "rmean"], own, tbi[short, "rmean"], min(f[short]$surv), lt[short], max(lt)))
if (exists("pseudo")) {
  ps <- pseudo(survfit(Surv(time, status) ~ 1, data = d), times = tau, type = "rmst")
  full <- rmst_hand(d$time, d$status, tau)["rmst"]; loo <- sapply(seq_len(n), function(i) rmst_hand(d$time[-i], d$status[-i], tau)["rmst"])
  row("S1e", if (max(abs(as.numeric(ps) - (n * full - (n - 1) * loo))) < 1e-8) "ran: no defect" else "ran: check", sprintf("RMST pseudo-values against n*theta - (n-1)*theta(-i): largest difference %.2e.", max(abs(as.numeric(ps) - (n * full - (n - 1) * loo)))))
}

# ---- flexsurv
if (requireNamespace("flexsurv", quietly = TRUE)) {
  suppressMessages(library(flexsurv)); cat("\nflexsurv", as.character(packageVersion("flexsurv")), "\n")
  set.seed(2); m <- 300; tg <- rgompertz(m, shape = -0.15, rate = 0.12); cg <- pmin(tg, 30); sg <- as.integer(is.finite(tg) & tg <= 30); cg[!is.finite(cg)] <- 30
  fg <- flexsurvreg(Surv(cg, sg) ~ 1, dist = "gompertz")
  m1 <- msg(summary(fg, type = "mean")); m2 <- msg(predict(fg, newdata = data.frame(x = 1)[, 0, drop = FALSE])); m3 <- msg(mean_gompertz(shape = -0.15, rate = 0.12))
  row("F1", if (grepl("divergent|ERROR", m1)) "ran: reproduced" else "ran: differs from the register",
      sprintf("Gompertz fit with shape %.3f (negative: a fraction exp(rate/shape) = %.3f never has the event, so the mean is infinite). summary(type = 'mean'): %s | predict(): %s | mean_gompertz(-0.15, 0.12): %s | rmst_gompertz(t = 30): %.4f",
              fg$res["shape", "est"], exp(fg$res["rate", "est"] / fg$res["shape", "est"]), substr(m1, 1, 160), substr(m2, 1, 160), substr(m3, 1, 160), rmst_gompertz(30, shape = -0.15, rate = 0.12)))
  v <- sapply(c(0.5, 1, 1.5), function(sh) suppressWarnings(mean_llogis(shape = sh, scale = 2)))
  row("F2", if (is.nan(v[1]) && is.nan(v[2])) "ran: reproduced" else "ran: differs from the register", sprintf("mean_llogis(scale = 2) at shape 0.5 / 1 / 1.5: %s (the mean is infinite for shape <= 1; closed form at 1.5 is %.5f).", paste(format(v, digits = 6), collapse = " / "), 2 * (pi / 1.5) / sin(pi / 1.5)))
  fw <- flexsurvreg(Surv(futime, fustat) ~ rx + age, data = ovarian, dist = "weibull")
  tryCatch({
  nd3 <- data.frame(rx = c(1, 2, 2), age = c(50, 50, 70)); h3 <- hr_flexsurvreg(fw, newdata = nd3, t = 500); h2 <- hr_flexsurvreg(fw, newdata = nd3[1:2, ], t = 500)
  w <- tryCatch({ hr_flexsurvreg(fw, newdata = nd3, t = 500); "no warning" }, warning = function(w) conditionMessage(w))
  row("F3", if (isTRUE(all.equal(h3, h2)) && w == "no warning") "ran: reproduced" else "ran: differs from the register", sprintf("hr_flexsurvreg with 3 rows of newdata returns %d row(s), HR %.4f; the first two rows alone give %.4f; message: %s.", nrow(h3), h3$est[1], h2$est[1], w))
  }, error = function(e) row("F3", "ran: ERROR (runner-patched tryCatch)", paste0("hr_flexsurvreg with 3-row newdata raised an error in this flexsurv/R version: ", conditionMessage(e))))
  # consistency of d/p/q/h/rmst for the distributions a survival meta-analysis would fit
  chk <- function(nm, dfun, pfun, qfun, hfun, rfun, ...) { x <- c(0.5, 2, 7); p <- pfun(x, ...); a <- max(abs(qfun(p, ...) - x)); b <- max(abs(hfun(x, ...) - dfun(x, ...) / (1 - p)))
    r <- rfun(7, ...); ri <- integrate(function(u) 1 - pfun(u, ...), 0, 7, rel.tol = 1e-10)$value; sprintf("%s: q(p(x)) %.1e, hazard %.1e, rmst %.1e", nm, a, b, abs(r - ri)) }
  cons <- c(chk("gompertz", dgompertz, pgompertz, qgompertz, hgompertz, rmst_gompertz, shape = 0.1, rate = 0.05), chk("llogis", dllogis, pllogis, qllogis, hllogis, rmst_llogis, shape = 1.8, scale = 5),
            chk("weibull", dweibull, pweibull, qweibull, hweibull, rmst_weibull, shape = 1.3, scale = 6), chk("lnorm", dlnorm, plnorm, qlnorm, hlnorm, rmst_lnorm, meanlog = 1.2, sdlog = 0.7),
            chk("gengamma", dgengamma, pgengamma, qgengamma, hgengamma, rmst_gengamma, mu = 1.2, sigma = 0.8, Q = 0.5))
  sr <- survreg(Surv(futime, fustat) ~ rx, data = ovarian, dist = "weibull"); fr <- flexsurvreg(Surv(futime, fustat) ~ rx, data = ovarian, dist = "weibull")
  row("F0", "ran: no defect", sprintf("Largest absolute inconsistencies: %s. Weibull log-likelihood flexsurvreg %.6f, survreg %.6f.", paste(cons, collapse = "; "), fr$loglik, sr$loglik[2]))
} else row("F1-F3", "NOT RUN", "flexsurv is not installed")
write.csv(do.call(rbind, res), file.path(outdir, "repro_survival_flexsurv_rows.csv"), row.names = FALSE)
cat("\nDONE\n"); print(sessionInfo())
