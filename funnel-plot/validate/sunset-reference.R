# Power-enhanced (sunset) funnel plot: R reference for funnel-plot/sunset.js.
#
#   METAVIZ_SRC=/path/to/metaviz Rscript sunset-reference.R > out.txt ; node sunset-reference-build.mjs out.txt
#
# Runs metaviz::viz_sunset() (sourced from the CRAN source, file R/viz_sunset.R; needs ggplot2, RColorBrewer, metafor)
# and reads from the plot object what it shows: the caption (alpha, true effect, median power, d33, d66, expected and
# observed number of significant studies, p of the test of excess significance, R-Index), the nine power bands, the
# significance contours and the axis limits. Next to that, "own" holds the same quantities computed here at full
# precision without rounding and without a grid (power bands and d33 / d66 by uniroot at tolerance 1e-15). For
# random-effects pooling, own.tight is the same at a pooled estimate with tau^2 iterated to convergence.
src <- Sys.getenv("METAVIZ_SRC")
suppressMessages({ library(ggplot2); library(metafor) })
source(file.path(src, "R", "viz_sunset.R"))
for (f in list.files(file.path(src, "data"), full.names = TRUE)) load(f)
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}"))
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  if (length(x) == 1) num(x) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
out("ALMSUNINFO", list(R = R.version.string, metaviz = paste(read.dcf(file.path(src, "DESCRIPTION"))[1, "Version"], "(CRAN source)"), metafor = as.character(packageVersion("metafor")),
  ggplot2 = as.character(packageVersion("ggplot2")), colours = RColorBrewer::brewer.pal(n = 9, name = "RdYlGn"), grey9 = RColorBrewer::brewer.pal(n = 9, name = "Greys")[9]))

pw <- function(se, te, a) pnorm(qnorm(1 - a / 2) - abs(te) / se, lower.tail = FALSE) + pnorm(qnorm(a / 2) - abs(te) / se)
own <- function(es, se, te, a) {
  k <- length(es); p <- pw(se, te, a); E <- sum(p); O <- sum(2 * pnorm(abs(es / se), lower.tail = FALSE) <= a)
  c2 <- (O - E)^2 / E + (O - E)^2 / (k - E)
  dp <- function(target) if (a >= target) NA_real_ else { f <- function(x) median(pw(se, x, a)) - target; hi <- max(se); while (f(hi) < 0) hi <- hi * 2; uniroot(f, c(0, hi), tol = 1e-15 * hi, maxiter = 10000)$root }
  band <- function(target) if (te == 0 || target <= a) NA_real_ else if (target >= 1) 0 else { f <- function(s) pw(s, te, a) - target; hi <- abs(te); while (f(hi) > 0) hi <- hi * 2; lo <- abs(te); while (f(lo) < 0) lo <- lo / 2
    uniroot(f, c(lo, hi), tol = 1e-15 * lo, maxiter = 10000)$root }
  list(power = p, med = median(p), E = E, O = O, c2 = c2, p.tes = pchisq(c2, 1, lower.tail = FALSE), p.excess = if (O > E) pchisq(c2, 1, lower.tail = FALSE) / 2 else 1 - pchisq(c2, 1, lower.tail = FALSE) / 2,
    R = min(1, max(0, 2 * median(p) - O / k)), R.raw = 2 * median(p) - O / k, d33 = dp(0.33), d66 = dp(0.66), band.se = vapply(c(0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9), band, 0))
}
one <- function(id, es, se, ..., note = "") {
  args <- list(...); a <- if (is.null(args$sig_level)) 0.05 else args$sig_level; method <- if (is.null(args$method)) "FE" else args$method
  rec <- list(id = id, note = note, es = es, se = se, alpha = a, method = method, y.axis = if (is.null(args$y_axis)) "se" else args$y_axis, true.effect.arg = if (is.null(args$true_effect)) NA_real_ else args$true_effect)
  w <- character(0)
  p <- tryCatch(withCallingHandlers(viz_sunset(data.frame(es, se), ...), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  if (inherits(p, "error")) rec$error <- conditionMessage(p) else {
    cap <- p$labels$caption; parts <- vapply(as.list(cap)[-1], function(z) if (is.character(z)) z else paste(deparse(z), collapse = ""), "")
    rec$caption <- paste(parts[names(parts) != "sep"], collapse = "")
    rects <- p$layers[[1]]$data; rec$band.start <- rects$ystart; rec$band.end <- rects$yend; rec$band.label <- as.character(rects$fill); rec$xlim <- c(rects$xstart[1], rects$xend[1])
    rec$ylim <- p$coordinates$limits$y; rec$sig.x <- p$layers[[2]]$data$x[seq_len(min(6, nrow(p$layers[[2]]$data)))]; rec$sig.y <- p$layers[[2]]$data$y[seq_len(min(6, nrow(p$layers[[2]]$data)))]
    rec$dashed <- any(vapply(p$layers, function(l) inherits(l$geom, "GeomVline"), TRUE))
    rec$built <- tryCatch({ pdf(NULL); on.exit(dev.off()); print(p); "ok" }, error = function(e) conditionMessage(e))
  }
  if (length(w)) rec$warnings <- w
  fit <- tryCatch(rma.uni(yi = es, sei = se, method = method), error = function(e) e)
  if (inherits(fit, "error")) rec$rma.error <- conditionMessage(fit) else { rec$summary <- fit$b[[1]]; rec$summary.se <- sqrt(fit$vb[[1]]); rec$tau2 <- fit$tau2
    te <- if (is.null(args$true_effect)) fit$b[[1]] else args$true_effect; rec$true.effect <- te
    rec$own <- tryCatch(own(es, se, te, a), error = function(e) list(error = conditionMessage(e)))
    # the same with the pooled estimate at a converged tau^2 (metafor's default stopping rule for REML is loose)
    if (method != "FE" && is.null(args$true_effect)) { tight <- tryCatch(rma.uni(yi = es, sei = se, method = method, control = list(threshold = 1e-13, maxiter = 10000)), error = function(e) tryCatch(rma.uni(yi = es, sei = se, method = method, control = list(threshold = 1e-13, maxiter = 10000, stepadj = 0.5)), error = function(e2) NULL))
      if (!is.null(tight)) { rec$summary.tight <- tight$b[[1]]; rec$tau2.tight <- tight$tau2; rec$own.tight <- tryCatch(own(es, se, tight$b[[1]], a), error = function(e) list(error = conditionMessage(e))) } } }
  out("ALMSUNCASE", rec)
}
sets <- list()
add <- function(id, es, se) sets[[id]] <<- list(es = as.numeric(es), se = as.numeric(se))
add("homeopath (metaviz, d)", homeopath$d, homeopath$se); add("mozart (metaviz)", mozart$d, mozart$se); add("brainvol (metaviz, z)", brainvol$z, sqrt(1 / (brainvol$n - 3))); add("exrehab (metaviz, logrr)", exrehab$logrr, exrehab$logrr_se)
d <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("dat.bcg (log RR)", d$yi, sqrt(d$vi))
add("dat.hackshaw1998 (log OR)", dat.hackshaw1998$yi, sqrt(dat.hackshaw1998$vi)); add("dat.raudenbush1985 (SMD)", dat.raudenbush1985$yi, sqrt(dat.raudenbush1985$vi))
add("dat.egger2001 (log OR)", escalc("OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001)$yi, sqrt(escalc("OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001)$vi))
d <- escalc("MD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999); add("dat.normand1999 (mean difference in days)", d$yi, sqrt(d$vi))
set.seed(20261216)
se <- runif(30, 0.05, 0.5); add("simulated, k = 30, true effect 0.3", rnorm(30, 0.3, se), se)
se <- runif(12, 0.1, 0.4); add("simulated, k = 12, no effect", rnorm(12, 0, se), se)
se <- runif(15, 0.0005, 0.004); add("simulated, small unit (SE around 0.002)", rnorm(15, 0.004, se), se)
se <- runif(15, 20, 90); add("simulated, large unit (SE around 50)", rnorm(15, 60, se), se)
se <- runif(10, 0.01, 0.03); add("simulated, every study with power near 1", rnorm(10, 2, se), se)
se <- runif(20, 0.2, 0.6); es <- rnorm(20, 0.6, se); keep <- abs(es / se) > 1.96 | runif(20) < 0.2; add("simulated, selected for significance", es[keep], se[keep])
se <- runif(25, 0.05, 0.3); es <- rnorm(25, 0.5, sqrt(se^2 + 0.09)); es[abs(es / se) > 1.96][1:8] <- 0.5 * se[abs(es / se) > 1.96][1:8]; add("simulated, fewer significant than expected", es, se)
add("equal standard errors", c(0.2, 0.5, 0.1, 0.4, 0.35), rep(0.15, 5)); add("two studies", c(0.4, 0.1), c(0.1, 0.2)); add("one study", 0.4, 0.1)
add("z exactly at 1.96", c(0.392, 0.5, 0.1), c(0.2, 0.2, 0.2))
for (id in names(sets)) { s <- sets[[id]]
  one(id, s$es, s$se); one(paste(id, "| true effect 0.3"), s$es, s$se, true_effect = 0.3); one(paste(id, "| alpha 0.01"), s$es, s$se, sig_level = 0.01)
  one(paste(id, "| DL"), s$es, s$se, method = "DL"); one(paste(id, "| REML"), s$es, s$se, method = "REML"); one(paste(id, "| precision axis"), s$es, s$se, y_axis = "precision") }
s <- sets[["homeopath (metaviz, d)"]]
one("homeopath | true effect 0", s$es, s$se, true_effect = 0); one("homeopath | true effect -0.2", s$es, s$se, true_effect = -0.2); one("homeopath | alpha 0.4 (above 0.33)", s$es, s$se, sig_level = 0.4)
one("homeopath | alpha 0.7 (above 0.66)", s$es, s$se, sig_level = 0.7); one("homeopath | alpha 0.1", s$es, s$se, sig_level = 0.1); one("homeopath | y limit 0.1 to 0.5", s$es, s$se, y_limit = c(0.1, 0.5))
one("homeopath | exp on the x axis", s$es, s$se, x_trans_function = exp); one("homeopath | alpha 0.4 with exp on the x axis", s$es, s$se, sig_level = 0.4, x_trans_function = exp)
one("negative standard error", c(0.1, 0.2, 0.3), c(0.1, -0.2, 0.1)); one("missing value", c(0.1, NA, 0.3, 0.2), c(0.1, 0.2, 0.1, 0.3)); one("alpha 0", c(0.1, 0.2, 0.3), c(0.1, 0.2, 0.1), sig_level = 0)
cat("ALMSUNDONE\n")
