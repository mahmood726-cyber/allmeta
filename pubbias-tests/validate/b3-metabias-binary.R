# R reference for pubbias-tests/metabias-binary.js: the meta::metabias() tests for two-by-two data that the
# page did not offer (Schwarzer, Macaskill, Deeks, Pustejovsky) and Rucker's arcsine test (Egger on sm="ASD").
# Run from pubbias-tests/validate/:  Rscript b3-metabias-binary.R
# Input:  b3-metabias-binary-input.csv -- the 114 two-by-two configurations of validate/corpus/corpus.json,
#         written from corpus.json without change (columns id, study, e1, n1, e2, n2), plus two synthetic
#         refusal cases at the end (equal group sizes: R stops on a constant predictor or equal precision;
#         tied hypergeometric variances: R returns NA for Schwarzer).
# Output: b3-metabias-binary.json
# The page's study-set rule is applied first (exclude studies with no events in either group or events in every
# participant of both groups; meta::metabin's allstudies = FALSE), so R analyses the same rows as the page.
# Generated in the cloud with webR (R 4.5, meta 8.3-0, metafor 4.8-0); no jsonlite needed.
suppressMessages(library(meta))
options(warn = 1)
js <- function(x) {
  if (is.null(x)) return('null')
  if (is.list(x)) { v <- vapply(x, js, ''); if (!is.null(names(x))) return(paste0('{', paste(paste0('"', names(x), '":', v), collapse = ','), '}')); return(paste0('[', paste(v, collapse = ','), ']')) }
  if (length(x) != 1) return(paste0('[', paste(vapply(as.list(x), js, ''), collapse = ','), ']'))
  if (is.na(x)) return('null')
  if (is.character(x)) return(paste0('"', gsub('"', '\\"', gsub('\\', '\\\\', x, fixed = TRUE), fixed = TRUE), '"'))
  if (is.logical(x)) return(if (x) 'true' else 'false')
  if (!is.finite(x)) return('null')
  sprintf('%.17g', x)
}
capture <- function(expr) {
  w <- character()
  v <- tryCatch(withCallingHandlers(expr, warning = function(e) { w <<- c(w, conditionMessage(e)); invokeRestart('muffleWarning') }),
                error = function(e) list(error = conditionMessage(e)))
  if (length(w)) v$warnings <- w
  v
}
lin <- function(r) {
  if (is.null(r$statistic)) return(list(error = 'no test (k < k.min)'))
  list(statistic = unname(r$statistic), df = unname(r$df), p = unname(r$pval), bias = unname(r$estimate[1]),
       seBias = unname(r$estimate[2]), intercept = unname(r$intercept), seIntercept = unname(r$se.intercept), tau = unname(r$tau))
}
rank <- function(r) {
  if (is.null(r$statistic)) return(list(error = 'no test (k < k.min)'))
  list(statistic = unname(r$statistic), p = unname(r$pval), ks = unname(r$estimate[1]), seKs = unname(r$estimate[2]))
}
d <- read.csv('b3-metabias-binary-input.csv', stringsAsFactors = FALSE, check.names = FALSE)
ids <- unique(d$id); out <- list()
for (id in ids) {
  x <- d[d$id == id, ]
  drop <- (x$e1 + x$e2 == 0) | (x$e1 == x$n1 & x$e2 == x$n2)
  x <- x[!drop, ]
  res <- list(k = nrow(x), excluded = which(drop))
  if (nrow(x) >= 3) {
    m <- metabin(e1, n1, e2, n2, data = x, sm = 'OR', method = 'Inverse', method.tau = 'DL')  # tau method does not enter these tests
    res$te <- m$TE; res$se <- m$seTE
    res$schwarzer   <- capture(rank(metabias(m, method.bias = 'Schwarzer', k.min = 3)))
    res$macaskill   <- capture(lin(metabias(m, method.bias = 'Macaskill', k.min = 3)))
    res$deeks       <- capture(lin(metabias(m, method.bias = 'Deeks', k.min = 3)))
    res$pustejovsky <- capture(lin(metabias(m, method.bias = 'Pustejovsky', k.min = 3)))
    a <- metabin(e1, n1, e2, n2, data = x, sm = 'ASD', method.tau = 'DL')
    res$rucker      <- capture(lin(metabias(a, method.bias = 'Egger', k.min = 3)))
  }
  out[[id]] <- res
}
ver <- list(R = R.version.string, meta = as.character(packageVersion('meta')), metafor = as.character(packageVersion('metafor')),
            metadat = as.character(packageVersion('metadat')))
con <- file('b3-metabias-binary.json', 'wb')
writeLines(paste0('{"versions":', js(ver), ',"datasets":', js(out), '}'), con, sep = '\n')
close(con)
cat('configurations:', length(ids), '\n')
