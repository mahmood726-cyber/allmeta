## allmeta robma -- R check of stored numerical results (four-model sub-ensemble)
## Generated 2026-12-23T21:35:00.171Z from the inputs the page analysed (k = 8).
## Run: Rscript robma-check.R   (base R only; no packages needed)

## ---- comparison helpers -------------------------------------------------
## chk(): |R - page| <= min(tol * max(1, |page|), 5e-4) with tol = 1e-6, so never looser than the
## page's displayed precision (3-4 decimals). A quantity the page shows as undefined ("--") matches
## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).
.res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)
## half: half a unit of the digits the page shows for this quantity (default 5e-4 = 3 decimals); the cap
## is never looser than the display, also for values shown to 4 decimals or as exp(log value).
chk <- function(q, r, page, tol = 1e-6, half = 5e-4) {
  r <- as.numeric(r); page <- as.numeric(page)
  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }
  else { d <- abs(r - page); ok <- d <= min(tol * max(1, abs(page)), half) }
  cat(sprintf("%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\n", q, r, page,
              if (is.na(d)) "-" else sprintf("%.2e", d), if (ok) "ok" else "DIFFERS"))
  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }
finish <- function() { n <- nrow(.res); m <- sum(.res$ok)
  cat(if (n > 0 && m == n) sprintf("MATCH %d/%d\n", n, n) else sprintf("MISMATCH %d/%d agree\n", m, n)) }

yi  <- c(0.1, 0.3, 0.5, 0.2, 0.9, 0.4, 1.1, 0.05)
sei <- c(0.2, 0.25, 0.18, 0.3, 0.22, 0.28, 0.35, 0.15)
## stored numerical results (not rendered text; full precision; marginal likelihoods and Bayes factors on the log scale)
page <- list(logml = c(-15.010723979484819, -7.04208332698872, -7.780665507396953, -6.243632166598107), post = c(0.00009354793265066342, 0.2702532080487031, 0.12912451181433326, 0.6005287322043134), logBFe = 1.9078902269826417, logBFh = 0.9928639966698389, pEff = 0.8707819402530165, pHet = 0.7296532440186466, muMA = 0.3336419668284646)

S0 <- 1; TAUSD <- 1   # prior SD of mu, prior scale of tau (as the page states)
lse <- function(x) { m <- max(x); if (!is.finite(m)) return(m); m + log(sum(exp(x - m))) }
l0 <- function(y, v, t2) sum(dnorm(y, 0, sqrt(v + t2), log = TRUE))
## lC: log of the integral over mu of prod N(y_i; mu, v_i + t2) N(mu; 0, S0^2), in closed form, and E[mu | t2].
## Completed square: sum w y^2 - B^2/A = sum w (y - m)^2 + m^2/S0^2 with m = B/A, a sum of non-negative terms.
## Written as l0 + B^2/(2A) it subtracts two numbers of size sum w y^2 (2^61 for y = c(1, 1), se = 2^-30), which
## cancel catastrophically and erase the log-determinant. So residuals are taken about the most precise study y_r
## and the shift d = m - y_r is formed from the shifted data (the N(0, S0^2) prior is a pseudo-study at 0).
lC <- function(y, v, t2) { w <- 1 / (v + t2); r <- which.max(w); yr <- y[r]; A <- sum(w) + 1 / S0^2
  d <- (sum(w * (y - yr)) + (0 - yr) / S0^2) / A; sd <- sqrt(v + t2)
  q <- sum((((y - yr) - d) / sd)^2) + (((0 - yr) - d) / S0)^2
  c(l = -sum(log(sd)) - 0.5 * length(y) * log(2 * pi) - 0.5 * log(S0^2 * A) - 0.5 * q, m = yr + d) }
lprior_tau <- function(tau) log(2) + dnorm(tau, 0, TAUSD, log = TRUE)
## int_tau: log of the integral of exp(g(tau)) over [0, Inf), integrated in u = log(tau) (integrand exp(g(e^u) + u)).
## On the tau scale a study with se ~ 1e-9 puts structure at tau ~ 1e-9, far below any fixed grid, and the
## integrand can be a spike at 0 over a long low plateau; on the u scale both are smooth and of unit width. The
## u range runs from 40 units below the smallest se (or 1e-6) to 3 units above 10 x the tau prior scale, cut at
## every unit and around the located mode, each piece integrated to relative tolerance rel.
int_tau <- function(g, rel = 1e-10) {
  h <- function(u) vapply(u, function(x) g(exp(x)) + x, 0)
  u0 <- log(min(sei, 1e-6)) - 40; u1 <- log(10 * TAUSD) + 3
  ug <- seq(u0, u1, length.out = 1201); hg <- h(ug)
  if (all(!is.finite(hg))) return(-Inf)
  j <- which.max(hg); M <- hg[j]; md <- ug[j]
  o <- optimize(h, ug[c(max(1, j - 1), min(length(ug), j + 1))], maximum = TRUE, tol = 1e-12)
  if (is.finite(o$objective) && o$objective > M) { M <- o$objective; md <- o$maximum }
  f <- function(u) exp(h(u) - M)
  br <- sort(unique(c(-Inf, seq(u0, u1, by = 1), md + c(-0.3, -0.1, -0.03, -0.01, 0, 0.01, 0.03, 0.1, 0.3), Inf)))
  s <- 0; for (i in seq_len(length(br) - 1))
    s <- s + integrate(f, br[i], br[i + 1], rel.tol = rel, abs.tol = 1e-15, subdivisions = 2000L)$value
  M + log(s) }
v <- sei^2
lml <- c(H0FE = l0(yi, v, 0), H1FE = lC(yi, v, 0)[["l"]],
         H0RE = int_tau(function(t) l0(yi, v, t^2) + lprior_tau(t)),
         H1RE = int_tau(function(t) lC(yi, v, t^2)[["l"]] + lprior_tau(t)))
mH1FE <- lC(yi, v, 0)[["m"]]
## E[mu | H1RE]: the conditional mean may change sign, so integrate its positive and negative parts
lpos <- int_tau(function(t) { z <- lC(yi, v, t^2); z[["l"]] + lprior_tau(t) + log(max(z[["m"]], 0)) })
lneg <- int_tau(function(t) { z <- lC(yi, v, t^2); z[["l"]] + lprior_tau(t) + log(max(-z[["m"]], 0)) })
mH1RE <- (if (is.finite(lpos)) exp(lpos - lml[["H1RE"]]) else 0) - (if (is.finite(lneg)) exp(lneg - lml[["H1RE"]]) else 0)
lp <- lml + log(0.25); post <- exp(lp - lse(lp))
logBFe <- lse(lml[c("H1FE", "H1RE")]) - lse(lml[c("H0FE", "H0RE")])
logBFh <- lse(lml[c("H0RE", "H1RE")]) - lse(lml[c("H0FE", "H1FE")])

cat("robma R check:", length(yi), "studies; models H0FE H1FE H0RE H1RE\n")
## The page shows the marginal likelihoods as exp(log value) to 4 significant digits and each BF as
## exp(log BF) to 2 decimals (4 significant digits from 1e21 up, and below 0.005): half a displayed unit, on the log scale.
half_sig4 <- function(L) { l10 <- L / log(10); 5e-4 / 10^(l10 - floor(l10)) }
half_bf <- function(L) if (!is.finite(L)) 5e-4 else if (L >= log(1e21) || sprintf("%.2f", exp(L)) == "0.00") half_sig4(L) else 0.005 / exp(L)
for (j in 1:4) chk(paste("log marginal lik.", names(lml)[j]), lml[[j]], page$logml[j], half = half_sig4(page$logml[j]))
for (j in 1:4) chk(paste("posterior prob.", names(lml)[j]), post[[j]], page$post[j])
chk("log BF10 (effect)", logBFe, page$logBFe, half = half_bf(page$logBFe))
chk("log BF (heterogeneity)", logBFh, page$logBFh, half = half_bf(page$logBFh))
chk("P(effect)", post[["H1FE"]] + post[["H1RE"]], page$pEff)
chk("P(tau > 0)", post[["H0RE"]] + post[["H1RE"]], page$pHet)
chk("model-averaged effect", post[["H1FE"]] * mH1FE + post[["H1RE"]] * mH1RE, page$muMA, half = 5e-5)   # shown to 4 decimals
cat(sprintf("BF10 = %.2f, BF(heterogeneity) = %.2f (exp of the log BFs; numeric summary, not a rendered-string check)\n", exp(logBFe), exp(logBFh)))
cat("R:", R.version.string, "\n")
finish()
