te <- c(0.3,0.1,0.45,0.22,0.55,0.05); se <- c(0.1,0.12,0.15,0.09,0.2,0.08)
STUD <- NULL
post <- function(prior, scale) {
  tg <- seq(1e-6, 3, length.out = 60001)
  k <- length(te)
  lml <- function(t) { v <- se^2 + t^2; w <- 1/v; # mu ~ N(0, 1e6)
    pv <- 1/(sum(w) + 1e-6); pm <- pv*sum(w*te)
    -0.5*sum(log(v)) -0.5*sum(w*te^2) + 0.5*pm^2/pv + 0.5*log(pv) - 0.5*log(1e6) }
  lp <- function(t) switch(prior, halfnormal = -0.5*(t/scale)^2, halfcauchy = -log(1+(t/scale)^2), uniform = ifelse(t>scale, -Inf, 0))
  l <- sapply(tg, lml) + lp(tg); w <- exp(l - max(l)); w <- w/sum(w)
  mus <- sapply(tg, function(t){ v<-se^2+t^2; ww<-1/v; pv<-1/(sum(ww)+1e-6); c(pv*sum(ww*te), pv)})
  tm <- sum(w*tg); tsd <- sqrt(sum(w*(tg-tm)^2))
  mm <- sum(w*mus[1,]); mv <- sum(w*(mus[2,]+mus[1,]^2)) - mm^2
  # mu quantiles by mixture cdf
  cdf <- function(x) sum(w*pnorm(x, mus[1,], sqrt(mus[2,])))
  q <- function(p) uniroot(function(x) cdf(x)-p, c(-3,3), tol=1e-10)$root
  tc <- cumsum(w); tq <- function(p) tg[which(tc>=p)[1]]
  c(mu_mean=mm, mu_sd=sqrt(mv), mu_lo=q(.025), mu_hi=q(.975), tau_mean=tm, tau_sd=tsd, tau_lo=tq(.025), tau_hi=tq(.975))
}
for (pr in c("halfnormal","halfcauchy","uniform")) { x <- post(pr, if (pr=="uniform") 1 else 0.5); cat(pr, paste(names(x), signif(x,8), collapse=" "), "\n") }
