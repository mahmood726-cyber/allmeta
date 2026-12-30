# P68: R reference (PREREG 2.2). Rscript --vanilla R/reference.R [inputs_dir] [out.json]
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
args <- commandArgs(trailingOnly = TRUE)
root <- normalizePath(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), ".."))
indir <- if (length(args) >= 1) args[1] else file.path(root, "inputs")
outf <- if (length(args) >= 2) args[2] else file.path(root, "results/reference.json")
dir.create(dirname(outf), showWarnings = FALSE, recursive = TRUE)

parse_lines <- function(lines) {   # keep a line only if its first two fields are finite numbers and SE > 0
  rows <- lapply(lines, function(l) {
    p <- suppressWarnings(as.numeric(strsplit(trimws(l), "[[:space:],]+")[[1]]))
    if (length(p) < 2 || !is.finite(p[1]) || !is.finite(p[2]) || p[2] <= 0) NULL else p[1:2]
  })
  m <- do.call(rbind, rows[!vapply(rows, is.null, TRUE)])
  if (is.null(m)) m <- matrix(numeric(0), ncol = 2)
  list(yi = m[, 1], se = m[, 2])
}
NAN <- NA_real_
regfit <- function(yi, x, se) {
  fit <- lm(yi ~ x, weights = 1 / se^2)
  cf <- coef(fit)
  if (is.na(cf[2])) return(list(identified = FALSE, b0 = NAN, b1 = NAN, se0 = NAN, se1 = NAN, t0 = NAN, p = NAN, lb = NAN, ub = NAN, fit = fit))
  sm <- summary(fit)$coefficients
  ci <- suppressWarnings(confint(fit, level = 0.95)[1, ])
  list(identified = TRUE, b0 = unname(cf[1]), b1 = unname(cf[2]), se0 = sm[1, "Std. Error"], se1 = sm[2, "Std. Error"],
       t0 = sm[1, "t value"], p = sm[1, "Pr(>|t|)"], lb = unname(ci[1]), ub = unname(ci[2]), fit = fit)
}
selfcheck_fail <- 0L
one <- function(id, alpha, tf) {
  d <- parse_lines(readLines(file.path(indir, paste0(id, ".txt")), warn = FALSE))
  k <- length(d$yi)
  out <- list(id = id, k = k, alpha = alpha, tf_est = tf, yi = d$yi, se = d$se)
  if (k < 3) { out$refused <- TRUE; return(out) }
  fe <- rma.uni(yi = d$yi, sei = d$se, method = "FE", test = "z")
  out$fe <- list(b = as.numeric(fe$b), se = fe$se, lb = fe$ci.lb, ub = fe$ci.ub, p = fe$pval)
  pet <- suppressWarnings(regfit(d$yi, d$se, d$se)); peese <- suppressWarnings(regfit(d$yi, d$se^2, d$se))
  # reference self-check against metafor::regtest(model = "lm") fits
  for (nm in c("sei", "vi")) {
    mine <- if (nm == "sei") pet else peese
    rt <- tryCatch(suppressWarnings(regtest(fe, model = "lm", predictor = nm, ret.fit = TRUE)$fit), error = function(e) NULL)
    if (mine$identified) {
      ok <- !is.null(rt) && isTRUE(all(abs(coef(rt) - coef(mine$fit)) <= 1e-12 * abs(coef(mine$fit))))  # H2: strictly relative
      if (!ok) { selfcheck_fail <<- selfcheck_fail + 1L; cat("[FAIL] regtest self-check", id, nm, "\n") }
    }
  }
  strip <- function(r) r[setdiff(names(r), "fit")]
  out$pet <- strip(pet); out$peese <- strip(peese)
  # conditional rule (PREREG 2.2)
  dd <- if (out$fe$b >= 0) 1 else -1
  out$direction <- dd
  if (!pet$identified) { out$select <- "not available"; out$p1 <- NAN } else {
    out$p1 <- pt(dd * pet$t0, k - 2, lower.tail = FALSE)
    out$select <- if (is.na(out$p1)) "undefined (t not finite)" else if (out$p1 < as.numeric(alpha)) "PEESE" else "PET"
  }
  tfr <- tryCatch(trimfill(rma.uni(yi = d$yi, sei = d$se, method = "FE"), estimator = tf), error = function(e) conditionMessage(e))
  if (is.character(tfr)) out$tf <- list(error = tfr) else
    out$tf <- list(k0 = tfr$k0, side = tfr$side, b = as.numeric(tfr$b), se = tfr$se, lb = tfr$ci.lb, ub = tfr$ci.ub, p = tfr$pval,
                   filled_yi = as.numeric(tfr$yi[tfr$fill]))
  out
}
cfg <- read.csv(file.path(indir, "configs.csv"), colClasses = "character")
res <- lapply(seq_len(nrow(cfg)), function(i) one(cfg$id[i], cfg$alpha[i], cfg$tf[i]))
names(res) <- cfg$id
qt_ref <- setNames(as.list(qt(0.975, c(1, 3, 8, 28))), c("1", "3", "8", "28"))
meta <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")), jsonlite = as.character(packageVersion("jsonlite")),
             selfcheck_failures = selfcheck_fail, n = length(res))
writeLines(toJSON(list(meta = meta, qt975 = qt_ref, configs = res), auto_unbox = TRUE, digits = NA, na = "null", pretty = FALSE), outf)
cat(if (selfcheck_fail == 0) "[ok]" else "[FAIL]", "R reference:", length(res), "configurations; regtest self-check failures:", selfcheck_fail,
    "|", meta$R, "| metafor", meta$metafor, "\n")
if (selfcheck_fail > 0) quit(status = 1)
