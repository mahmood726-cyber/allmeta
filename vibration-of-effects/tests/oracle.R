# Oracle for vibration-of-effects (see ../VALIDATION_PROTOCOL.md).
# Usage: Rscript --vanilla oracle.R out.json   (with voe-oracle-core.R beside it or in ..)
# Writes the corpus (inputs), the per-specification R results, the VoE metrics and the
# authors' summary_vibration() output (github.com/chiragjp/voe, pinned commit) to out.json.
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args)) args[1] else "oracle.json"
suppressMessages({ library(metafor); library(metadat); library(jsonlite) })
core <- if (file.exists("voe-oracle-core.R")) "voe-oracle-core.R" else file.path("..", "voe-oracle-core.R")
source(core)

VOE_SHA <- "c6430fc21b345e97434051e02e6faaf771973948"
authors <- tryCatch({
  f <- tempfile(fileext = ".R")
  utils::download.file(sprintf("https://raw.githubusercontent.com/chiragjp/voe/%s/R/post_process.R", VOE_SHA), f, quiet = TRUE, mode = "wb")
  env <- new.env(); sys.source(f, envir = env)
  list(env = env, sha256 = if (requireNamespace("digest", quietly = TRUE)) digest::digest(file = f, algo = "sha256") else NA)
}, error = function(e) list(error = conditionMessage(e)))

L <- function(label, type = "all", values = character(0)) list(label = label, type = type, values = values)
lev_all <- L("all")
ex <- function(...) { v <- c(...); L(paste("exclude", paste(v, collapse = ",")), "exclude", v) }
on <- function(...) { v <- c(...); L(paste("only", paste(v, collapse = ",")), "only", v) }

cases <- list()

b <- dat.bcg
cases$C1_bcg <- list(type = "binary", scale = "ratio",
  rows = data.frame(study = paste0("T", b$trial), ai = b$tpos, n1i = b$tpos + b$tneg, ci = b$cpos, n2i = b$cpos + b$cneg,
                    alloc = as.character(b$alloc), era = ifelse(b$year < 1950, "pre1950", "later"),
                    latitude = ifelse(b$ablat < 30, "low", "high"), stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "alloc", levels = list(lev_all, on("random"), ex("systematic"))),
                              list(column = "era", levels = list(lev_all, ex("pre1950"))),
                              list(column = "latitude", levels = list(lev_all, ex("low")))),
             measures = c("OR", "RR"), cc = c("0.5"), models = c("FE", "RE"), tau2 = c("REML", "PM", "DL", "SJ"),
             ci = c("wald", "hksj", "hksj-floor"), kMin = 2, alpha = 0.05))

e <- dat.egger2001
cases$C2_magnesium <- list(type = "binary", scale = "ratio",
  rows = data.frame(study = e$study, ai = e$ai, n1i = e$n1i, ci = e$ci, n2i = e$n2i,
                    size = ifelse(e$n1i + e$n2i >= 1000, "large", "small"), era = ifelse(e$year < 1990, "pre1990", "later"),
                    stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "size", levels = list(lev_all, ex("large"))),
                              list(column = "era", levels = list(lev_all, ex("pre1990")))),
             measures = c("OR", "RR"), cc = c("0.5", "0.25", "0.1", "drop"), models = c("FE", "RE"),
             tau2 = c("REML", "PM", "DL"), ci = c("wald", "hksj-floor"), kMin = 2, alpha = 0.05))

h <- dat.hackshaw1998
cases$C3_hackshaw <- list(type = "generic", scale = "ratio",
  rows = data.frame(study = paste(h$author, h$year), yi = h$yi, vi = h$vi, design = as.character(h$design),
                    country = as.character(h$country), era = ifelse(h$year < 1985, "pre1985", "later"), stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "design", levels = list(lev_all, on("case-control"), on("cohort"))),
                              list(column = "country", levels = list(lev_all, ex("USA"))),
                              list(column = "era", levels = list(lev_all, ex("pre1985")))),
             models = c("FE", "RE"), tau2 = c("REML", "PM", "ML", "HE"), ci = c("wald", "hksj", "hksj-floor"), kMin = 2, alpha = 0.05))

d <- dat.bangertdrowns2004
cases$C4_writing <- list(type = "generic", scale = "difference",
  rows = data.frame(study = paste(d$author, d$year), yi = d$yi, vi = d$vi,
                    feedback = as.character(d$feedback), pers = as.character(d$pers), imag = as.character(d$imag), stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "feedback", levels = list(lev_all, on("1"))),
                              list(column = "pers", levels = list(lev_all, ex("0"))),
                              list(column = "imag", levels = list(lev_all, on("1")))),
             models = c("FE", "RE"), tau2 = c("REML", "PM"), ci = c("wald", "hksj-floor"), kMin = 2, alpha = 0.05))

# S1 Janus: two subgroups pointing in opposite directions.
cases$S1_janus <- list(type = "generic", scale = "ratio",
  rows = data.frame(study = paste0("J", 1:10), yi = c(-0.45, -0.38, -0.52, -0.30, -0.41, 0.36, 0.44, 0.29, 0.50, 0.40),
                    vi = c(0.020, 0.030, 0.025, 0.040, 0.022, 0.028, 0.035, 0.030, 0.024, 0.026),
                    grp = rep(c("A", "B"), each = 5), quality = c("low", "high", "high", "low", "high", "high", "low", "high", "high", "high"),
                    stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "grp", levels = list(lev_all, on("A"), on("B"))),
                              list(column = "quality", levels = list(lev_all, ex("low")))),
             models = c("FE", "RE"), tau2 = c("REML", "PM"), ci = c("wald", "hksj-floor"), kMin = 2, alpha = 0.05))

# S2 small: one level leaves k = 1, one leaves k = 0.
cases$S2_small <- list(type = "generic", scale = "ratio",
  rows = data.frame(study = paste0("K", 1:4), yi = c(0.30, -0.10, 0.22, 0.15), vi = c(0.04, 0.05, 0.03, 0.06),
                    g = c("X", "Y", "Y", "Y"), stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "g", levels = list(lev_all, on("X"), on("Z")))),
             models = c("FE", "RE"), tau2 = c("REML"), ci = c("wald", "hksj"), kMin = 2, alpha = 0.05))

# S3 floor: near-identical estimates, Q < k - 1.
cases$S3_floor <- list(type = "generic", scale = "ratio",
  rows = data.frame(study = paste0("F", 1:6), yi = c(0.20, 0.21, 0.19, 0.205, 0.198, 0.202),
                    vi = c(0.03, 0.04, 0.05, 0.035, 0.045, 0.06), t = c("a", "b", "b", "a", "b", "b"), stringsAsFactors = FALSE),
  cfg = list(inclusion = list(list(column = "t", levels = list(lev_all, ex("a")))),
             models = c("FE", "RE"), tau2 = c("REML", "PM", "DL"), ci = c("wald", "hksj", "hksj-floor"), kMin = 2, alpha = 0.05))

res <- list()
for (id in names(cases)) {
  cs <- cases[[id]]
  r <- voe_run(cs)
  if (is.null(authors$error)) {
    fits <- Filter(function(s) s$status == "fit", r$specs)
    vf <- data.frame(estimate = vapply(fits, function(s) s$estimate, 0), pvalue = vapply(fits, function(s) s$p, 0),
                     factor_level = 1, k = 1)
    sv <- authors$env$summary_vibration(vf)$summary
    r$authors <- list(HR_01 = sv$HR_01, HR_50 = sv$HR_50, HR_99 = sv$HR_99, rHR = sv$rHR, rPvalue = sv$rPvalue,
                      pvalue_01 = sv$pvalue_01, pvalue_99 = sv$pvalue_99)
  }
  res[[id]] <- list(id = id, type = cs$type, scale = cs$scale, rows = cs$rows, cfg = cs$cfg, result = r)
}

meta <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
             metadat = as.character(packageVersion("metadat")), jsonlite = as.character(packageVersion("jsonlite")),
             voe_commit = VOE_SHA, voe_post_process_sha256 = if (is.null(authors$error)) authors$sha256 else NA,
             voe_error = if (is.null(authors$error)) NA else authors$error,
             host = Sys.info()[["nodename"]], date = format(Sys.time(), "%Y-%m-%d %H:%M:%S %Z"))
writeLines(toJSON(list(meta = meta, cases = res), auto_unbox = TRUE, digits = NA, na = "null", null = "null", pretty = FALSE), out)
cat("wrote", out, "\n")
