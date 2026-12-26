# Leave-one-out with metafor::rma.glmm by refitting (metafor has no leave1out method for this class). Resumable; one line per fit in
# results/r-fits.csv, the data sets in results/data.csv.   Rscript r-reference.R
suppressPackageStartupMessages(library(metafor))
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE))); dir.create(file.path(here, "results"), FALSE)
pick <- function(d, a, n1, c, n2) data.frame(ai = d[[a]], n1i = d[[n1]], ci = d[[c]], n2i = d[[n2]])
S <- list(hine1989 = pick(metadat::dat.hine1989, "ai", "n1i", "ci", "n2i"), egger2001 = pick(metadat::dat.egger2001, "ai", "n1i", "ci", "n2i"),
          li2007 = pick(metadat::dat.li2007, "ai", "n1i", "ci", "n2i"), nissen2007_mi = pick(metadat::dat.nissen2007, "treat.infarction", "treat.total", "cont.infarction", "cont.total"))
write.csv(do.call(rbind, lapply(names(S), function(n) cbind(set = n, i = seq_len(nrow(S[[n]])), S[[n]]))), file.path(here, "results", "data.csv"), row.names = FALSE, quote = FALSE)
out <- file.path(here, "results", "r-fits.csv")
if (!file.exists(out)) cat("# R", as.character(getRversion()), "metafor", as.character(packageVersion("metafor")), "lme4", as.character(packageVersion("lme4")), "BiasedUrn", if (requireNamespace("BiasedUrn", quietly = TRUE)) as.character(packageVersion("BiasedUrn")) else "absent",
  "\nset,model,without,b,se,tau2,seconds,message\n", file = out)
old <- read.csv(out, comment.char = "#"); done <- paste(old$set, old$model, old$without)
for (model in c("UM.FS", "CM.AL", "CM.EL")) for (n in if (model == "CM.EL") "hine1989" else names(S)) for (i in 0:nrow(S[[n]])) {
  if (paste(n, model, i) %in% done) next
  d <- if (i) S[[n]][-i, ] else S[[n]]; msg <- ""
  t <- system.time(f <- tryCatch(withCallingHandlers(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = d, model = model),
    warning = function(w) { msg <<- conditionMessage(w); invokeRestart("muffleWarning") }), error = function(e) { msg <<- paste("ERROR", conditionMessage(e)); NULL }))[["elapsed"]]
  v <- if (is.null(f)) c(NA, NA, NA) else c(f$beta, f$se, f$tau2)
  cat(paste(c(n, model, i, format(v, digits = 10, trim = TRUE), round(t, 2), gsub("[,\"\r\n]", " ", substr(msg, 1, 120))), collapse = ","), "\n", sep = "", file = out, append = TRUE)
}
