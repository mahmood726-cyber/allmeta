# Independent base-R calculation: no JS, external packages, network or Cochrane data.
# Run from repo root: Rscript --vanilla validation/ia2-heterogeneity-lnor/reference.R
args <- commandArgs(trailingOnly = TRUE)
dest <- if (length(args)) args[[1]] else "validation/ia2-heterogeneity-lnor"
options(digits = 17)
tab <- read.csv(file.path(dest, "table1.csv"), stringsAsFactors = FALSE)
syn <- read.csv(file.path(dest, "synthetic.csv"), stringsAsFactors = FALSE)
binary_y <- with(tab, log(eventsT / (nT - eventsT)) - log(eventsC / (nC - eventsC)))
binary_v <- with(tab, 1/eventsT + 1/(nT-eventsT) + 1/eventsC + 1/(nC-eventsC))

# The paper does not specify the Hedges-g correction/variance convention.
# This is an explicitly disclosed sensitivity reconstruction, not author code:
# exact gamma correction J, large-sample v = 1/nT + 1/nC + g^2/(2*(nT+nC)).
df <- with(tab, nT + nC - 2)
J <- exp(lgamma(df/2) - log(df/2)/2 - lgamma((df-1)/2))
sd_pool <- with(tab, sqrt(((nT-1)*sdT^2 + (nC-1)*sdC^2)/df))
g <- with(tab, J*(meanT-meanC)/sd_pool)
vg <- with(tab, 1/nT + 1/nC + g^2/(2*(nT+nC)))

fit <- function(y, v, method) {
  k <- length(y)
  stopifnot(k >= 2, all(is.finite(y)), all(is.finite(v)), all(v > 0))
  q <- function(tau) {
    w <- 1/(v+tau)
    sum(w*(y-weighted.mean(y, w))^2)
  }
  Q <- q(0)
  if (Q <= k-1) tau <- 0 else if (method == "PM") {
    # Different bracket and solver from the JS core's doubling + bisection.
    upper <- max(var(y), max(v))
    while (q(upper) > k-1) upper <- upper * 4
    tau <- uniroot(function(t) q(t)-(k-1), c(0, upper),
                   tol = max(1e-25, upper*1e-13), maxiter = 1000)$root
  } else {
    w <- 1/v
    tau <- max(0, (Q-k+1)/(sum(w)-sum(w^2)/sum(w)))
  }
  w <- 1/(v+tau)
  mu <- weighted.mean(y,w)
  se <- sqrt(1/sum(w))
  data.frame(k=k, tau2=tau, ia2=tau/(tau+pi^2/3), Q=Q, mu=mu,
             se=se, waldLo=mu-qnorm(.975)*se, waldHi=mu+qnorm(.975)*se)
}
sets <- list(table1_binary=list(y=binary_y,v=binary_v),
             table1_converted_sensitivity=list(y=g*pi/sqrt(3),v=vg*pi^2/3))
for (name in unique(syn$case)) {
  d <- syn[syn$case == name,]
  sets[[name]] <- list(y=d$yi,v=d$vi)
}
results <- do.call(rbind, lapply(names(sets), function(name) {
  s <- sets[[name]]
  do.call(rbind, lapply(c("PM","DL"), function(method)
    cbind(case=name, method=method, fit(s$y,s$v,method))))
}))
inputs <- do.call(rbind, lapply(names(sets), function(name)
  data.frame(case=name,yi=sets[[name]]$y,vi=sets[[name]]$v)))
paper <- data.frame(study=tab$study, yi=binary_y, vi=binary_v,
                    lo=binary_y-qnorm(.975)*sqrt(binary_v),
                    hi=binary_y+qnorm(.975)*sqrt(binary_v),g=g,vg=vg)
write.csv(results, file.path(dest,"reference.csv"), row.names=FALSE, quote=FALSE)
write.csv(inputs, file.path(dest,"reference-inputs.csv"), row.names=FALSE, quote=FALSE)
write.csv(paper, file.path(dest,"study-reference.csv"), row.names=FALSE, quote=FALSE)
cat(R.version.string, "\n")
print(results)
cat("SMD sensitivity PM tau2:", fit(g,vg,"PM")$tau2, "\n")
cat("SMD sensitivity IA2:", fit(g,vg,"PM")$tau2/(1+fit(g,vg,"PM")$tau2), "\n")
print(paper)
