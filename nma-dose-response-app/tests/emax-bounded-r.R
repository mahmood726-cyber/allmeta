# Independent base-R Emax optimum with the page's documented ED50 bounds [0.01*min positive dose, 5*max dose] per agent
suppressMessages(library(jsonlite)); source("nma-dose-response-app/tests/mbnmadose-indep.R"); source("nma-dose-response-app/tests/mbnmadose-datasets.R")
out <- list()
for (ds in names(DATASETS)) {
  d <- read.csv(text = DATASETS[[ds]], stringsAsFactors = FALSE); ag <- setdiff(unique(d$treatment), "Placebo"); w <- 1 / d$se^2
  lo <- sapply(ag, function(a) log(0.01 * min(d$dose[d$treatment == a & d$dose > 0]))); hi <- sapply(ag, function(a) log(5 * max(d$dose[d$treatment == a])))
  sse <- function(th) { m <- matrix(th, ncol = 2, byrow = TRUE); f <- numeric(nrow(d))
    for (i in seq_along(ag)) { on <- d$treatment == ag[i]; f[on] <- m[i,1] * d$dose[on] / (exp(m[i,2]) + d$dose[on]) }
    r <- d$effect - f; mu <- tapply(w * r, d$study, sum) / tapply(w, d$study, sum); sum(w * (r - mu[as.character(d$study)])^2) }
  L <- as.vector(rbind(-Inf, lo)); U <- as.vector(rbind(Inf, hi)); best <- NULL; set.seed(7)
  E <- fromJSON(sprintf("nma-dose-response-app/tests/fixtures/mbnmadose-%s-emax.json", ds))$emax$indep
  starts <- list(as.vector(rbind(unlist(E$emax[ag]), pmin(hi, pmax(lo, log(unlist(E$ed50[ag])))))))
  for (s in 1:12) starts[[length(starts)+1]] <- as.vector(rbind(rnorm(length(ag),1,.7), lo + (hi-lo)*runif(length(ag))))
  for (s0 in starts) { o <- optim(s0, sse, method = "L-BFGS-B", lower = L, upper = U, control = list(maxit = 5000, factr = 10)); if (is.null(best) || o$value < best$value) best <- o }
  m <- matrix(best$par, ncol = 2, byrow = TRUE); rownames(m) <- ag
  obs <- lapply(setNames(ag, ag), function(a) sort(unique(d$dose[d$treatment == a & d$dose > 0])))
  out[[ds]] <- list(sse = best$value, emax = setNames(as.list(m[,1]), ag), ed50 = setNames(as.list(exp(m[,2])), ag),
    contrast = lapply(setNames(ag, ag), function(a) setNames(lapply(obs[[a]], function(x) m[a,1] * x / (exp(m[a,2]) + x)), obs[[a]])))
  cat(ds, "bounded SSE", best$value, "\n")
}
write_json(out, "nma-dose-response-app/tests/fixtures/emax-bounded-indep-r.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
