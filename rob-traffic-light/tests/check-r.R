# Run after: node rob-traffic-light/tests/weighted-r-input.cjs
# Uses the installed metafor package, with no downloads or external datasets.
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
cases <- fromJSON("rob-traffic-light/tests/weighted-r-actual.json", simplifyVector=FALSE)
checks <- 0L
max_error <- 0
close <- function(actual, expected, label) {
  actual <- unlist(actual)
  expected <- as.numeric(expected)
  stopifnot(length(actual) == length(expected), all(is.finite(actual)), all(is.finite(expected)))
  error <- max(abs(actual - expected))
  if (error > 2e-6 * max(1, abs(expected))) stop(label, ": error ", error)
  max_error <<- max(max_error, error)
  checks <<- checks + length(expected)
}
pool <- function(y, v, method) {
  if (!length(y)) return(NULL)
  if (length(y) == 1) return(list(mu=y, se=sqrt(v), tau2=0,
    ciLo=y-qnorm(.975)*sqrt(v), ciHi=y+qnorm(.975)*sqrt(v)))
  fit <- rma(yi=y, vi=v, method=method, test="z", control=list(threshold=1e-12, maxiter=10000))
  list(mu=as.numeric(fit$b), se=fit$se, tau2=fit$tau2, ciLo=fit$ci.lb, ciHi=fit$ci.ub)
}
for (case in cases) {
  y <- vapply(case$studies, function(s) s$yi, numeric(1))
  v <- vapply(case$studies, function(s) s$vi, numeric(1))
  ratings <- do.call(rbind, lapply(case$studies, function(s) unlist(s$ratings)))
  overall <- ratings[, ncol(ratings)]
  fits <- list(all=pool(y,v,case$method))
  w <- 1/(v+fits$all$tau2)
  close(case$weighted$tau2, fits$all$tau2, "all tau2")
  close(case$weighted$weights, w, "weights")
  close(case$weighted$weightShare, w/sum(w), "weight shares")
  for (j in seq_len(ncol(ratings))) for (cat in c("low","some","high","unclear","na")) {
    close(case$weighted$perDomain[[j]]$share[[cat]], sum(w[ratings[,j]==cat])/sum(w), "domain share")
  }
  for (cat in c("low","some","high","unclear","na")) {
    close(case$weighted$overall$share[[cat]], sum(w[overall==cat])/sum(w), "overall share")
  }
  sets <- list(all=rep(TRUE,length(y)), exclHigh=overall!="high", lowOnly=overall=="low")
  for (name in names(sets)) {
    keep <- sets[[name]]
    fit <- pool(y[keep],v[keep],case$method)
    fits[[name]] <- fit
    got <- case$strat[[name]]
    close(got$k, sum(keep), paste(name,"k"))
    for (field in names(fit)) close(got[[field]], fit[[field]], paste(name,field))
    close(exp(got$mu), exp(fit$mu), "ratio estimate")
    close(exp(got$ciLo), exp(fit$ciLo), "ratio lower CI")
    close(exp(got$ciHi), exp(fit$ciHi), "ratio upper CI")
  }
  close(case$strat$diffExclHigh$delta, fits$exclHigh$mu-fits$all$mu, "exclusion shift")
  close(case$strat$diffLowOnly$delta, fits$lowOnly$mu-fits$all$mu, "low-only shift")
  groups <- lapply(c("low","some","high"), function(cat) pool(y[overall==cat],v[overall==cat],case$method))
  means <- vapply(groups, function(g) g$mu, numeric(1))
  precision <- vapply(groups, function(g) 1/g$se^2, numeric(1))
  q <- sum(precision*(means-weighted.mean(means,precision))^2)
  close(case$strat$qBetween$Q, q, "Q-between")
  close(case$strat$qBetween$p, pchisq(q,2,lower.tail=FALSE), "Q-between p")
  for (ref in c("rest","low")) {
    keep <- if (ref=="rest") rep(TRUE,length(y)) else overall %in% c("low","high")
    got <- case$strat$bias[[ref]]
    if (sum(keep)<3) { stopifnot(is.null(got)); next }
    high <- as.numeric(overall[keep]=="high")
    fit <- rma(yi=y[keep], vi=v[keep], mods=~high, method=case$method, test="adhoc",
      control=list(threshold=1e-12, maxiter=10000))
    expected <- list(delta=as.numeric(fit$b[2]),se=fit$se[2],ciLo=fit$ci.lb[2],
      ciHi=fit$ci.ub[2],tau2=fit$tau2,p=fit$pval[2],df=sum(keep)-2)
    for (field in names(expected)) close(got[[field]], expected[[field]], paste(ref,field))
    close(exp(got$delta), exp(expected$delta), "contrast ratio")
    close(exp(got$ciLo), exp(expected$ciLo), "contrast ratio lower CI")
    close(exp(got$ciHi), exp(expected$ciHi), "contrast ratio upper CI")
    if (ref=="rest") stopifnot(case$prompt$flagged == (abs(expected$delta)>=.2 && expected$p<.05))
  }
  if (case$name=="page-example") cat(case$method, "example: pooled", fits$all$mu,
    "High share", sum(w[overall=="high"])/sum(w), "contrast", case$strat$bias$rest$delta,
    "CI", case$strat$bias$rest$ciLo, case$strat$bias$rest$ciHi, "p", case$strat$bias$rest$p, "\n")
}
cat(R.version.string, "; metafor ", as.character(packageVersion("metafor")), "\n", sep="")
cat(length(cases), "fits;", checks, "numeric checks passed; maximum absolute error", max_error, "\n")
