# Rscript --vanilla reference.R   from this folder; needs metafor and jsonlite. Writes reference.json
# anova() of two ML location-scale fits (moderator in the location model of both) on the nine data sets of
# meta-regression/validate/location-scale-exact.json, plus 40 simulated ones.
suppressMessages({ library(metafor); library(jsonlite) }); set.seed(1)
D <- fromJSON("../../meta-regression/validate/location-scale-exact.json", simplifyVector = FALSE)$cases
S <- lapply(D, function(d) list(id = d$id, y = unlist(d$y), v = unlist(d$v), x = unlist(d$x)))
for (i in 1:40) { k <- c(10, 20, 40)[i %% 3 + 1]; x <- round(rnorm(k), 4); v <- round(runif(k, .02, .12), 5); S <- c(S, list(list(id = paste("simulated", i), y = round(.2 + .3 * x + rnorm(k, 0, sqrt(v + exp(-2.5 + (i %% 2) * x))), 5), v = v, x = x))) }
out <- lapply(S, function(d) { ctl <- list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-12, maxit = 10000)
  r <- tryCatch({ f <- rma(d$y, d$v, mods = ~ d$x, scale = ~ d$x, link = "log", method = "ML", control = ctl); g <- rma(d$y, d$v, mods = ~ d$x, scale = ~ 1, link = "log", method = "ML", control = ctl)
    a <- anova(f, g); list(LRT = a$LRT, p = a$pval, wald = f$pval.alpha[2], ll1 = as.numeric(logLik(f)), ll0 = as.numeric(logLik(g))) }, error = function(e) list(error = conditionMessage(e)))
  c(d, r) })
write(toJSON(list(metafor = as.character(packageVersion("metafor")), R = R.version.string, cases = out), auto_unbox = TRUE, digits = 12), "reference.json"); cat(sum(sapply(out, function(o) !is.null(o$error))), "failed in R\n")
