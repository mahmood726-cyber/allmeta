# R reference for the P19 parity batch 2 unit test: standard-model Q, additivity test (Q.diff), network counts,
# netcomplex() and netcomparison(). Inputs and requests are typed below; no page output is read.
# Run from the repository root, once, before the page change is compared:
#   Rscript --vanilla hub/shared/tests/unit/p19-batch2-reference.R
# Requires netmeta (3.7.0 pinned by the P19 pack).
suppressPackageStartupMessages(library(netmeta))
reference_path <- "hub/shared/tests/unit/p19-batch2-reference.json"

inputs <- list(
  tiny = list(lines = c("a | control | -0.40 | 0.12", "b | control | -0.30 | 0.15",
                        "a+b | control | -0.65 | 0.13", "a+c | control | -0.55 | 0.16",
                        "c | control | -0.20 | 0.18", "b+c | control | -0.45 | 0.14",
                        "a+b+c | control | -0.80 | 0.20"),
              complex = c("a+b+c", "a+c", "B + A"),
              compare = list(c("a+b+c", "a"), c("a+b", "control"), c("a", "b"))),
  heterogeneous = list(lines = c("a | control | -2 | .1", "b | control | 1 | .2", "a+b | control | 3 | .3",
                                 "a | b | 2 | .15", "b | control | -.5 | .25"),
                       complex = c("a+b"), compare = list(c("a", "b"), c("a+b", "control"))),
  example = list(lines = c("drug+exercise | control | -0.45 | 0.12", "drug | control | -0.30 | 0.10",
                           "exercise | control | -0.20 | 0.11", "drug+education | control | -0.40 | 0.14",
                           "drug+exercise+education | control | -0.55 | 0.15", "exercise+education | control | -0.30 | 0.13",
                           "drug | exercise | -0.12 | 0.10", "drug+exercise | drug | -0.18 | 0.11"),
                 complex = c("drug+exercise+education", "Exercise + Drug"),
                 compare = list(c("drug+exercise+education", "drug"), c("education", "exercise"), c("control", "drug+education"))),
  saturated = list(lines = c("a | control | 0.3 | 0.1", "b | control | -0.2 | 0.2"),
                   complex = c("a+b"), compare = list(c("a", "b"))),
  disconnected = list(lines = c("a | control | -0.30 | 0.10", "b | control | -0.20 | 0.12", "a+b | control | -0.45 | 0.15",
                                "a+c | b+d | -0.10 | 0.14", "c+d | a+c | 0.05 | 0.13", "a+c | b+d | -0.20 | 0.16"),
                      complex = c("c+d", "a+b+c+d"), compare = list(c("c", "d"), c("a+c", "b+d")))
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
num <- function(x) if (length(x) != 1 || is.na(x)) NULL else as.numeric(x)

batch2_reference <- function(input, s) {
  lines <- input$lines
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
  args <- list(TE = te, seTE = se, treat1 = A, treat2 = B, studlab = seq_along(te), C.matrix = C, inactive = "control",
               sm = "MD", common = TRUE, random = TRUE, level.ma = s$level)
  if (!is.null(s$tau)) args$tau.preset <- s$tau
  z <- suppressWarnings(do.call(discomb, args))
  m <- s$model
  pick <- function(obj, stem) obj[[paste0(stem, ".", m), exact = TRUE]]
  nc <- netcomplex(z, input$complex)
  complex <- lapply(seq_along(input$complex), function(i) list(
    query = input$complex[i], est = num(pick(nc, "Comb")[i]), se = num(pick(nc, "seComb")[i]),
    lo = num(pick(nc, "lower.Comb")[i]), hi = num(pick(nc, "upper.Comb")[i]),
    z = num(pick(nc, "statistic.Comb")[i]), p = num(pick(nc, "pval.Comb")[i])))
  t1 <- vapply(input$compare, `[`, "", 1); t2 <- vapply(input$compare, `[`, "", 2)
  ncmp <- netcomparison(z, t1, t2, nchar.comps = 666)
  comparisons <- lapply(seq_along(t1), function(i) list(
    treat1 = t1[i], treat2 = t2[i], est = num(pick(ncmp, "TE")[i]), se = num(pick(ncmp, "seTE")[i]),
    lo = num(pick(ncmp, "lower")[i]), hi = num(pick(ncmp, "upper")[i]),
    z = num(pick(ncmp, "statistic")[i]), p = num(pick(ncmp, "pval")[i])))
  invalid <- tryCatch({ netcomplex(z, "zz_unknown"); FALSE }, error = function(e) TRUE)
  list(status = "ok",
       Q_standard = num(z$Q.standard), df_Q_standard = num(z$df.Q.standard), pval_Q_standard = num(z$pval.Q.standard),
       Q_diff = num(z$Q.diff), df_Q_diff = num(z$df.Q.diff), pval_Q_diff = num(z$pval.Q.diff),
       network = list(k = z$k, m = z$m, n = z$n, d = z$d, c = z$c, s = z$s),
       complex = complex, comparisons = comparisons, invalid_refused = invalid)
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
    if (is.logical(x)) return(if (is.na(x)) "null" else if (x) "true" else "false")
    if (is.numeric(x)) return(if (is.finite(x)) trimws(formatC(x, digits = 17, format = "g")) else "null")
    stop("Unsupported value")
  }
  cases <- list()
  for (n in names(inputs)) for (sn in names(settings)) {
    s <- settings[[sn]]
    cases[[length(cases) + 1]] <- list(input = n, setting = sn, model = s$model, level = s$level, tau_preset = s$tau,
      text = paste(inputs[[n]]$lines, collapse = "\n"), complex = as.list(inputs[[n]]$complex),
      compare = lapply(inputs[[n]]$compare, as.list), reference = batch2_reference(inputs[[n]], s))
  }
  writeLines(json(list(netmeta = as.character(packageVersion("netmeta")),
                       meta = as.character(packageVersion("meta")), cases = cases)), reference_path, useBytes = TRUE)
  cat("wrote", length(cases), "cases\n")
}
