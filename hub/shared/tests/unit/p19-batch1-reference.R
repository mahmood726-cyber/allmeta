# R reference for the P19 parity batch 1 unit test (common-effect model, z/p, pval.Q, I2 CI,
# tau.preset, level.ma). Inputs are typed below; no page output is read.
# Run from the repository root, once, before the page change is compared:
#   Rscript --vanilla hub/shared/tests/unit/p19-batch1-reference.R
# Requires netmeta (3.7.0 pinned by the P19 pack; 3.6.1 has the same discomb() arguments).
suppressPackageStartupMessages(library(netmeta))
reference_path <- "hub/shared/tests/unit/p19-batch1-reference.json"

inputs <- list(
  tiny = c("a | control | -0.40 | 0.12", "b | control | -0.30 | 0.15",
           "a+b | control | -0.65 | 0.13", "a+c | control | -0.55 | 0.16",
           "c | control | -0.20 | 0.18", "b+c | control | -0.45 | 0.14",
           "a+b+c | control | -0.80 | 0.20"),
  heterogeneous = c("a | control | -2 | .1", "b | control | 1 | .2", "a+b | control | 3 | .3",
                    "a | b | 2 | .15", "b | control | -.5 | .25"),
  example = c("drug+exercise | control | -0.45 | 0.12", "drug | control | -0.30 | 0.10",
              "exercise | control | -0.20 | 0.11", "drug+education | control | -0.40 | 0.14",
              "drug+exercise+education | control | -0.55 | 0.15", "exercise+education | control | -0.30 | 0.13",
              "drug | exercise | -0.12 | 0.10", "drug+exercise | drug | -0.18 | 0.11"),
  saturated = c("a | control | 0.3 | 0.1", "b | control | -0.2 | 0.2")
)
settings <- list(
  S1 = list(model = "random", level = 0.95, tau = NULL),
  S2 = list(model = "common", level = 0.95, tau = NULL),
  S3 = list(model = "random", level = 0.90, tau = NULL),
  S4 = list(model = "random", level = 0.95, tau = 0.2),
  S5 = list(model = "common", level = 0.99, tau = NULL)
)
canon <- function(s) if (tolower(trimws(s)) == "control") "control" else
  paste(sort(tolower(strsplit(trimws(s), "\\s*\\+\\s*", perl = TRUE)[[1]])), collapse = "+")

cnma_reference <- function(lines, s) {
  parts <- lapply(strsplit(lines, "|", fixed = TRUE), trimws)
  A <- vapply(parts, function(p) canon(p[1]), ""); B <- vapply(parts, function(p) canon(p[2]), "")
  te <- as.numeric(vapply(parts, `[`, "", 3)); se <- as.numeric(vapply(parts, `[`, "", 4))
  trts <- sort(unique(c(A, B)), method = "radix")
  tokens <- lapply(trts, function(t) if (t == "control") character() else strsplit(t, "+", fixed = TRUE)[[1]])
  comps <- sort(unique(unlist(tokens)), method = "radix")
  C <- matrix(0, length(trts), length(comps), dimnames = list(trts, comps))
  for (i in seq_along(tokens)) for (a in tokens[[i]]) C[i, a] <- C[i, a] + 1
  X <- C[A, , drop = FALSE] - C[B, , drop = FALSE]
  if (!length(comps) || qr(X)$rank < length(comps)) return(list(status = "refused"))
  args <- list(TE = te, seTE = se, treat1 = A, treat2 = B, studlab = seq_along(te), C.matrix = C,
               sm = "MD", common = TRUE, random = TRUE, level.ma = s$level)
  if (!is.null(s$tau)) args$tau.preset <- s$tau
  z <- suppressWarnings(do.call(discomb, args))
  m <- s$model
  num <- function(x) if (length(x) == 1 && is.na(x)) NULL else as.numeric(x)
  eff <- function(prefix, names, keep) {
    v <- function(stem) z[[paste0(stem, ".", m), exact = TRUE]]
    TE <- v(prefix); SE <- v(paste0("se", prefix)); LO <- v(paste0("lower.", prefix)); HI <- v(paste0("upper.", prefix))
    ST <- v(paste0("statistic.", prefix)); P <- v(paste0("pval.", prefix))
    out <- list()
    stopifnot(length(TE) == length(names))  # positional: netmeta orders estimates as z$comps / z$trts
    for (i in which(keep)) out[[names[i]]] <- list(est = num(TE[i]), se = num(SE[i]), lo = num(LO[i]), hi = num(HI[i]),
                                                    z = num(ST[i]), p = num(P[i]))
    out
  }
  list(status = "ok", comps = as.list(comps),
       components = eff("Comp", z$comps, rep(TRUE, length(z$comps))),
       combinations = eff("Comb", z$trts, z$trts != "control"),
       Q = num(z$Q.additive), df = num(z$df.Q.additive), pval_Q = num(z$pval.Q.additive),
       tau = num(z$tau), tau2 = if (is.na(z$tau)) NULL else z$tau^2,
       I2 = num(z$I2), I2_lower = num(z$lower.I2), I2_upper = num(z$upper.I2))
}

if (sys.nframe() == 0L) {
  if (file.exists(reference_path)) stop("Refusing to overwrite the recorded R reference")
  json <- function(x) {
    if (is.null(x)) return("null")
    if (is.list(x)) {
      fields <- vapply(x, json, character(1))
      if (!is.null(names(x))) return(paste0("{", paste(paste0(encodeString(names(x), quote = '"'), ":", fields), collapse = ","), "}"))
      return(paste0("[", paste(fields, collapse = ","), "]"))
    }
    if (length(x) != 1L) return(json(as.list(x)))
    if (is.character(x)) return(encodeString(x, quote = '"'))
    if (is.logical(x)) return(if (x) "true" else "false")
    if (is.numeric(x) && is.finite(x)) return(trimws(formatC(x, digits = 17, format = "g")))
    stop("Unsupported value")
  }
  cases <- list()
  for (n in names(inputs)) for (sn in names(settings)) {
    s <- settings[[sn]]
    cases[[length(cases) + 1]] <- list(input = n, setting = sn, model = s$model, level = s$level,
      tau_preset = s$tau, text = paste(inputs[[n]], collapse = "\n"), reference = cnma_reference(inputs[[n]], s))
  }
  writeLines(json(list(netmeta = as.character(packageVersion("netmeta")),
                       meta = as.character(packageVersion("meta")), cases = cases)), reference_path, useBytes = TRUE)
  cat("wrote", length(cases), "cases\n")
}
