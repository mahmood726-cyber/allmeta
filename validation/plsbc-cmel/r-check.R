# The R side of the head-to-head: metafor fitted to the first data sets of every scenario (results/datasets.csv, written by
# "node sim.cjs export"). Shows that the simulation's own UM.FS and REML + Hartung-Knapp fits are the ones R gives, and
# counts the fits rma.glmm cannot do. Resumable: one line per data set in results/r-fits.csv.   Rscript r-check.R [reps]
suppressPackageStartupMessages(library(metafor))
args <- commandArgs(TRUE); reps <- if (length(args)) as.integer(args[1]) else 100L
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)))
d <- read.csv(file.path(here, "results", "datasets.csv")); d <- d[d$rep < reps, ]
out <- file.path(here, "results", "r-fits.csv")
if (!file.exists(out)) {
  cat("# R", as.character(getRversion()), "metafor", as.character(packageVersion("metafor")), "lme4", as.character(packageVersion("lme4")), "\n", file = out)
  cat("scenario,rep,umfs_ok,umfs_est,umfs_se,umfs_tau2,umfs_t_lo,umfs_t_hi,reml_ok,reml_lo,reml_hi,message\n", file = out, append = TRUE)
}
old <- read.csv(out, comment.char = "#"); done <- paste(old$scenario, old$rep)
quiet <- function(e) { msg <- ""; v <- tryCatch(withCallingHandlers(e, warning = function(w) { msg <<- paste(msg, conditionMessage(w)); invokeRestart("muffleWarning") }), error = function(x) { msg <<- paste(msg, "ERROR", conditionMessage(x)); NULL }); list(v = v, msg = msg) }
for (g in split(d, paste(d$scenario, d$rep))) {
  key <- paste(g$scenario[1], g$rep[1]); if (key %in% done) next
  a <- quiet(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = g, model = "UM.FS", test = "t"))
  b <- quiet(rma(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = g, method = "REML", test = "knha"))
  f <- a$v; h <- b$v; n <- function(x) if (is.null(x)) NA else format(as.numeric(x), digits = 10)
  cat(paste(c(g$scenario[1], g$rep[1], !is.null(f), n(f$beta), n(f$se), n(f$tau2), n(f$ci.lb), n(f$ci.ub), !is.null(h), n(h$ci.lb), n(h$ci.ub),
    gsub("[,\"\r\n]", " ", substr(paste(a$msg, b$msg), 1, 160))), collapse = ","), "\n", sep = "", file = out, append = TRUE)
}
