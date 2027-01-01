source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
suppressPackageStartupMessages({ library(metafor); library(lme4) })
cat("metafor", as.character(packageVersion("metafor")), "lme4", as.character(packageVersion("lme4")), "BiasedUrn", as.character(packageVersion("BiasedUrn")), "\n")
tight <- list(optimizer = "bobyqa", optCtrl = list(rhoend = 1e-12))
for (d in inp$datasets) {
  dd <- data.frame(ai = sapply(d$rows, function(r) r$eT), n1i = sapply(d$rows, function(r) r$nT), ci = sapply(d$rows, function(r) r$eC), n2i = sapply(d$rows, function(r) r$nC))
  for (m in unlist(inp$models)) {
    g <- paste(d$id, m, sep = "|")
    f <- try_(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dd, model = m, method = "ML", control = tight))
    ctl <- "tight"
    if (is.null(f)) { f <- try_(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dd, model = m, method = "ML")); ctl <- "default" }
    out[[paste("meta", d$id, m, "control", sep = "|")]] <- if (is.null(f)) "refused" else ctl
    put(paste(g, "theta", sep = "|"), if (is.null(f)) NULL else as.numeric(coef(f))); put(paste(g, "se", sep = "|"), if (is.null(f)) NULL else f$se)
    put(paste(g, "tau2", sep = "|"), if (is.null(f)) NULL else f$tau2)
    if (m == "UM.RS") put(paste(g, "sigma2", sep = "|"), if (is.null(f)) NULL else f$sigma2)
    put(paste(g, "OR", sep = "|"), if (is.null(f)) NULL else exp(as.numeric(coef(f)))); put(paste(g, "ORlo", sep = "|"), if (is.null(f)) NULL else exp(f$ci.lb)); put(paste(g, "ORhi", sep = "|"), if (is.null(f)) NULL else exp(f$ci.ub))
    put(paste(g, "k", sep = "|"), if (is.null(f)) NULL else f$k)
  }
}
save()
