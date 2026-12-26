yi <- c(1,1); sei <- rep(2^-30,2)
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

v <- 2^-60
reference <- -log(2*pi)-0.5*log(v*(v+2))-1/(v+2)
cat(sprintf("H1FE R %.15g independent determinant %.15g\n", lml[['H1FE']], reference))
stopifnot(abs(lml[['H1FE']]-reference)<1e-9)
cat("PASS: completed-square formula retains the determinant\n")
