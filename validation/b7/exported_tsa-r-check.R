# Ahmadmeta tsa: R check of the trial sequential analysis currently on the page
# Generated 2026-12-22T20:03:31.972Z from the page's current inputs.
# R reference (paper 46): RIS closed form (base R qnorm); fixed-effect pool metafor::rma(method = "FE");
# Lan-DeMets O'Brien-Fleming-type boundary with TOTAL two-sided spending a(t) = 2 - 2 pnorm(qnorm(1 - alpha/2)/sqrt(t)),
# solved exactly with mvtnorm::pmvnorm + uniroot (the exact reference the pack uses for this convention;
# RTSA / ldbounds spend alpha per side, a different convention). Run: Rscript --vanilla <this file>
suppressPackageStartupMessages({ library(metafor); library(mvtnorm) })
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "| mvtnorm", as.character(packageVersion("mvtnorm")), "\n")
## ---- comparison helpers (base R) ----
.alm <- new.env(); .alm$n <- 0L; .alm$ok <- 0L
chk <- function(name, r, page, dec) {
  tol <- 0.5 * 10^(-dec); d <- abs(r - page)
  ok <- isTRUE(is.finite(d) && d <= tol)
  .alm$n <- .alm$n + 1L; if (ok) .alm$ok <- .alm$ok + 1L
  cat(sprintf("%-26s R = %-14s page = %-14s |diff| = %-10s tol = %-8s %s\n", name,
      formatC(r, digits = 8, format = "g"), formatC(page, digits = 8, format = "g"),
      formatC(d, digits = 3, format = "g"), format(tol), if (ok) "ok" else "DIFFERS"))
}
verdict <- function() {
  if (.alm$n == 0L) cat("NO CHECKS (nothing on the page to compare)\n")
  else if (.alm$ok == .alm$n) cat(sprintf("MATCH %d/%d\n", .alm$ok, .alm$n))
  else cat(sprintf("MISMATCH %d/%d agree\n", .alm$ok, .alm$n))
}
## ---- the page's current inputs (studies in the order given) ----
label <- c("Morton 1984", "Rasmussen 1986", "Smith 1986", "Abraham 1987", "Feldstedt 1988", "Shechter 1989", "Ceremuzynski 1989", "Bertschat 1989", "Singh 1990", "Pereira 1990", "Shechter 1991", "Golf 1991", "Thogersen 1991", "LIMIT-2 1992")
est <- c(-0.83034830207343, -1.05605267424931, -1.27833981028502, -0.0434851119397384, 0.223143551314209, -2.40751998617258, -1.28093384546206, -1.19170271173412, -0.695747962260003, -2.2082744135228, -2.03815988270653, -0.85015092936961, -0.793230639116928, -0.299339874061217)
se  <- c(1.24701755815502, 0.414070587395139, 0.808139217621511, 1.4295099922585, 0.489168390521827, 1.07220757606265, 1.19373363863133, 1.66129214737083, 0.536177649535554, 1.10964799883507, 0.780726244313484, 0.618448568984222, 0.625866150036147, 0.146572865786758)
ris_mode <- "auto"; delta <- 0.287682072451781; alpha <- 0.05; power <- 0.8; ris_manual <- 200; D <- 1
alpha_b <- 0.05   # two-sided alpha of the monitoring boundary
model <- "DL"   # cumulative model: FE (fixed effect) or DL (DerSimonian-Laird random effects)
## ---- pool of all studies (the page's 'Pooled mu' and 'Cumulative Z'): FE inverse variance or DL ----
fit <- rma(yi = est, sei = se, method = model, slab = label)
print(fit)
fit_fe <- rma(yi = est, sei = se, method = "FE")
D2 <- (fit$se^2 - fit_fe$se^2) / fit$se^2   # diversity (Wetterslev 2009); 0 for FE
## ---- required information size (DL: diversity-adjusted, RIS / (1 - D^2); the manual D is not applied) ----
ris_base <- if (ris_mode == "manual") ris_manual else (qnorm(1 - alpha/2) + qnorm(power))^2 / delta^2
ris <- if (model == "DL") ris_base / (1 - D2) else ris_base * D
info <- cumsum(1 / se^2); tt <- info / ris; K <- length(tt)
## ---- Lan-DeMets O'Brien-Fleming-type boundary, total spending, exact at every look ----
## per-side cumulative spend a(t)/2 = upper tail of N(0,1) at z_{1-a/2}/sqrt(t) (computed as an upper tail, so a
## spend of 1e-24 at a very early look is not lost to 1 - pnorm() cancellation); all of a/2 is spent at t >= 1
cum_side <- ifelse(tt >= 1, alpha_b / 2, pnorm(qnorm(1 - alpha_b / 2) / sqrt(pmin(tt, 1)), lower.tail = FALSE))
inc <- pmax(0, diff(c(0, cum_side)))
## Boundaries by exact recursive numerical integration (Armitage, McPherson & Rowe 1969), in base R: the density of Z_k on its
## continuation region is carried from look to look on a uniform Simpson grid (step <= 0.02 in z, finer for close looks, +/-14 SD).
## c_k solves P(|Z_j| < c_j for j < k, Z_k >= c_k) = inc[k]. (pmvnorm cannot do this at 16 looks: Miwa's cost grows about 6-fold per
## dimension and the Genz-Bretz error 1e-12 is far above the 1e-17 spent at early looks; see the cross-check below.)
zgrid <- function(lo, hi, mu, step) {
  a <- max(lo, mu - 14); b <- min(hi, mu + 14)
  if (!(b > a)) return(list(z = numeric(0), w = numeric(0)))
  n <- 2 * ceiling((b - a) / step / 2); if (n > 6000) stop("two looks are too close in information for this R check")
  z <- seq(a, b, length.out = n + 1); h <- (b - a) / n
  w <- rep(c(2, 4), length.out = n + 1); w[1] <- 1; w[n + 1] <- 1
  list(z = z, w = w * h / 3)
}
gstep <- function(Iprev, Ik, Inext) {
  gap <- Inf; if (!is.na(Inext) && Inext > Ik) gap <- Inext - Ik; if (!is.na(Iprev) && Ik > Iprev) gap <- min(gap, Ik - Iprev)
  min(0.02, sqrt(gap / Ik) / 8)
}
gs_start <- function(I1, lo, hi, step) { g <- zgrid(lo, hi, 0, step); list(z = g$z, w = g$w, h = dnorm(g$z), I = I1) }
gs_cross <- function(s, Ik, cc) {   # P(continued to the previous look, then Z_k > cc), under H0
  d <- Ik - s$I; x <- (cc * sqrt(Ik) - s$z * sqrt(s$I)) / sqrt(d)
  sum(s$w * s$h * pnorm(x, lower.tail = FALSE))
}
gs_advance <- function(s, Ik, lo, hi, step) {
  d <- Ik - s$I; sd <- sqrt(d); g <- zgrid(lo, hi, 0, step)
  M <- dnorm(outer(g$z * sqrt(Ik), s$z * sqrt(s$I), "-") / sd)
  list(z = g$z, w = g$w, h = as.vector(M %*% (s$w * s$h)) * sqrt(Ik) / sd, I = Ik)
}
b <- rep(Inf, K); s <- NULL
kend <- if (any(tt >= 1)) which(tt >= 1)[1] else K   # no alpha is spent after the first look with t >= 1
for (k in seq_len(kend)) {
  if (inc[k] > 0) b[k] <- if (is.null(s)) qnorm(inc[k], lower.tail = FALSE) else
    uniroot(function(cc) gs_cross(s, tt[k], cc) - inc[k], c(0, 40), tol = 1e-12)$root
  if (k < kend && any(inc[(k + 1):kend] > 0)) {
    st <- gstep(if (k > 1) tt[k - 1] else NA, tt[k], tt[k + 1])
    s <- if (is.null(s)) gs_start(tt[k], -b[k], b[k], st) else gs_advance(s, tt[k], -b[k], b[k], st)
  }
}
## ---- cross-check against mvtnorm::pmvnorm where it is reliable (<= 4 dimensions, alpha spent >= 1e-8) ----
S <- outer(tt, tt, function(a, b) sqrt(pmin(a, b) / pmax(a, b)))
xerr <- NA_real_
for (k in seq_len(kend)) {
  prev <- which(is.finite(b[seq_len(k - 1)])); ix <- c(prev, k)
  if (!(inc[k] >= 1e-8) || length(prev) == 0 || length(ix) > 4) next
  pm <- withCallingHandlers(as.numeric(pmvnorm(lower = c(-b[prev], b[k]), upper = c(b[prev], Inf), sigma = S[ix, ix], algorithm = Miwa(steps = 1024))),
    warning = function(w) if (grepl("Approximating +/-Inf", conditionMessage(w), fixed = TRUE)) invokeRestart("muffleWarning"))
  xerr <- max(xerr, abs(pm - inc[k]) / inc[k], na.rm = TRUE)
}
cat(sprintf("pmvnorm cross-check of the recursion (looks with <= 4 dimensions and alpha >= 1e-8): max relative error %s\n", if (is.na(xerr)) "n/a (no such look)" else format(xerr, digits = 2)))
bnd <- b[K]; i <- K
while (!is.finite(bnd) && i > 1) { i <- i - 1; bnd <- b[i] }   # after the RIS: the final boundary
print(data.frame(study = label, cum_info = info, t = tt, boundary = b), row.names = FALSE)
## ---- the numbers the page displays ----
page <- list(k = 14, ris = 257.9109979938074, info = 72.25482536357539, pct = 28.01541071362543, z = -3.9057369130829516, mu = -0.7577282005664189, lo = -1.1379688609667273, hi = -0.37748754016611047)
cat("\n---- R vs page ----\n")
chk("k", length(est), page$k, 0)
chk("RIS", ris, page$ris, 1)
chk("current information", info[K], page$info, 1)
chk("information (% of RIS)", 100 * info[K] / ris, page$pct, 1)
chk("cumulative Z", fit$zval, page$z, 2)
chk(paste0("pooled mu (", model, ")"), as.numeric(fit$b), page$mu, 3)
chk("95% CI lower", fit$ci.lb, page$lo, 3)
chk("95% CI upper", fit$ci.ub, page$hi, 3)
chk("tau^2 (DL)", fit$tau2, 0.1130416178347894, 4)
chk("diversity D^2 (%)", 100 * D2, 63.22842641955799, 1)
page_b <- list(bnd = 3.702965181136406, crossed = TRUE, tlo = -1.4761178939592163, thi = -0.03933850717362153)
chk("OF boundary (now)", bnd, page_b$bnd, 2)
chk("crossed (1 = yes)", as.numeric(abs(fit$zval) > bnd), as.numeric(page_b$crossed), 0)
chk("TSA-adjusted CI lower", as.numeric(fit$b) - bnd * fit$se, page_b$tlo, 3)
chk("TSA-adjusted CI upper", as.numeric(fit$b) + bnd * fit$se, page_b$thi, 3)
verdict()
