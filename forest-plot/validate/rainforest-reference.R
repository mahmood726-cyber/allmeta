# Rainforest and thick forest plots: R reference for forest-plot/rainforest.js.
#
#   METAVIZ_SRC=/path/to/metaviz Rscript rainforest-reference.R > out.txt ; node rainforest-reference-build.mjs out.txt
#   (RF_ONLY=<set id> runs one data set, so that the run can be done in parts)
#
# Runs metaviz::viz_rainforest() and viz_thickforest() (sourced from the CRAN source: R/viz_forest.R,
# R/viz_forest_internal.R, R/viz_rainforest.R, R/viz_thickforest.R; needs ggplot2, dplyr, RColorBrewer, metafor) and
# reads from the plot object what the plot shows: the row of each study and summary, the intervals, the relative
# weights, the points of every raindrop polygon with its shading, the bars of the thick forest plot, the ticks, the
# summary diamonds, the axis limits and labels, and the text of the interval column (annotate_CI = TRUE). gridExtra
# and ggpubr only arrange the finished panels side by side; they are replaced by two stubs here, so that the interval
# column can be read before it is arranged. Next to that, "tight" holds the summaries from metafor with tau^2
# iterated to convergence (metaviz calls rma.uni() with its default stopping rule).
src <- Sys.getenv("METAVIZ_SRC"); only <- Sys.getenv("RF_ONLY")
suppressMessages({ library(ggplot2); library(metafor); library(dplyr) })
for (f in c("viz_forest.R", "viz_forest_internal.R", "viz_rainforest.R", "viz_thickforest.R")) {
  tx <- readLines(file.path(src, "R", f)); eval(parse(text = gsub("gridExtra::|ggpubr::", "", tx))) }
cap <- NULL
arrangeGrob <- function(...) { cap <<- list(...); cap }
as_ggplot <- function(p) ggplot()
for (f in list.files(file.path(src, "data"), full.names = TRUE)) load(f)
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.list(x)) { if (is.null(names(x))) return(paste0("[", paste(vapply(x, J, ""), collapse = ","), "]"))
    return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}")) }
  if (is.factor(x)) x <- as.character(x)
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }
S <- function(x) structure(list(x), class = "scalar")
J0 <- J; J <- function(x) if (inherits(x, "scalar")) { v <- x[[1]]; if (is.character(v)) paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", v)), '"') else if (is.logical(v)) (if (v) "true" else "false") else num(v) } else J0(x)
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
pals <- c("Blues", "Greys", "Oranges", "Greens", "Reds", "Purples")
if (only == "" || only == "info") out("ALMRFINFO", c(list(R = S(R.version.string), metaviz = S(paste(read.dcf(file.path(src, "DESCRIPTION"))[1, "Version"], "(CRAN source)")),
  metafor = S(as.character(packageVersion("metafor"))), ggplot2 = S(as.character(packageVersion("ggplot2")))),
  setNames(lapply(pals, function(p) RColorBrewer::brewer.pal(n = 9, name = p)), pals)))

tightfit <- function(es, se, method) {
  if (method == "FE") return(rma.uni(yi = es, sei = se, method = "FE"))
  ctl <- list(threshold = 1e-13, tol = 1e-13, maxiter = 10000)
  tryCatch(rma.uni(yi = es, sei = se, method = method, control = ctl), error = function(e) rma.uni(yi = es, sei = se, method = method, control = c(ctl, list(stepadj = 0.5))))
}
tight <- function(es, se, group, method, type) {
  g <- droplevels(as.factor(group)); lev <- levels(g)
  res <- list(es = numeric(0), se = numeric(0), tau2 = numeric(0))
  px <- rep(NA_real_, length(es)); ps <- px
  for (l in lev) { i <- which(g == l); f <- tightfit(es[i], se[i], method); res$es <- c(res$es, f$b[[1]]); res$se <- c(res$se, f$se[[1]]); res$tau2 <- c(res$tau2, f$tau2)
    if (type == "cumulative") for (j in seq_along(i)) { f <- tightfit(es[i[1:j]], se[i[1:j]], method); px[i[j]] <- f$b[[1]]; ps[i[j]] <- f$se[[1]] }
    if (type == "sensitivity") for (j in seq_along(i)) { f <- tightfit(es[i[-j]], se[i[-j]], method); px[i[j]] <- f$b[[1]]; ps[i[j]] <- f$se[[1]] } }
  if (type %in% c("cumulative", "sensitivity")) { res$x <- px; res$xse <- ps }
  res
}
one <- function(id, set, variant = "rain", type = "standard", method = "FE", level = 0.95, detail = 1, grouped = FALSE, trans = FALSE, full = FALSE, col = "Blues") {
  d <- sets[[set]]; es <- d$es; se <- d$se; group <- if (grouped) d$group else NULL
  rec <- list(id = S(id), set = S(set), variant = S(variant), type = S(type), method = S(method), level = S(level), detail = S(detail), grouped = S(grouped), trans = S(trans), col = S(col))
  args <- list(data.frame(es, se), group = group, type = type, method = method, confidence_level = level, col = col, study_labels = d$labels)
  if (variant == "rain") args$detail_level <- detail
  if (trans) args$x_trans_function <- exp
  fn <- if (variant == "rain") viz_rainforest else viz_thickforest
  w <- character(0)
  p <- tryCatch(withCallingHandlers(do.call(fn, args), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  if (inherits(p, "error")) rec$error <- S(conditionMessage(p)) else {
    L <- p$layers; pd <- L[[1]]$data
    rec$x <- pd$x; rec$se <- pd$se; rec$ID <- pd$ID; rec$xmin <- pd$x_min; rec$xmax <- pd$x_max; rec$relw <- pd$rel_weight; rec$labels <- as.character(pd$labels)
    if (variant == "thick") { rec$ymin <- pd$y_min; rec$ymax <- pd$y_max }
    tk <- L[[3]]$data; rec$tick <- tk$y[seq_len(nrow(pd))] - pd$ID
    if (length(L) >= 5) { dm <- L[[4]]$data; rec$diamond.x <- dm$x.diamond; rec$diamond.y <- dm$y.diamond; rec$diamond.group <- dm$diamond_group }
    rec$xlim <- p$coordinates$limits$x; rec$ylim <- p$coordinates$limits$y
    b <- tryCatch({ pdf(NULL); bb <- ggplot_build(p); gt <- ggplot_gtable(bb); dev.off(); bb }, error = function(e) e)
    if (inherits(b, "error")) rec$build.error <- S(conditionMessage(b)) else {
      pp <- b$layout$panel_params[[1]]
      rec$ybreaks <- pp$y$breaks; rec$ylabels <- as.character(pp$y$get_labels())
      xb <- pp$x$breaks; xl <- as.character(pp$x$get_labels()); rec$xbreaks <- xb[!is.na(xb)]; rec$xlabels <- xl[!is.na(xb)]
      if (variant == "rain") {
        res <- L[[2]]$data; res$fill <- b$data[[2]]$fill; res$seg <- as.integer(as.character(res$segment))
        drops <- lapply(pd$ID, function(i) { r <- res[res$.id == i, ]; r <- r[order(r$seg, r$support, r$log_density), ]
          first <- !duplicated(r$seg); mn <- r$min_log_density[first]; fl <- r$fill[first]
          dr <- list(n = S(nrow(r)), nseg = S(sum(first)), lo = S(min(r$support)), hi = S(max(r$support)), h = S(max(r$log_density)), sum.support = S(sum(r$support)), sum.abs = S(sum(abs(r$log_density))),
            sum.min = S(sum(mn)), fill.first = S(fl[1]), fill.peak = S(fl[which.max(mn)]))
          if (full) { dr$seg.min <- mn; dr$seg.fill <- fl; dr$seg.n <- as.numeric(table(r$seg)); dr$support <- r$support; dr$height <- r$log_density; dr$seg <- r$seg }
          dr })
        rec$drops <- drops
      } else { bars <- b$data[[2]]; rec$bar.fill <- S(bars$fill[1]) }
    }
    # the interval column
    cap <<- NULL; args$annotate_CI <- TRUE
    q <- tryCatch(suppressWarnings(do.call(fn, args)), error = function(e) e)
    if (inherits(q, "error")) rec$ci.error <- S(conditionMessage(q)) else if (!is.null(cap)) { tc <- cap[[2]]; rec$ci.text <- tc$data$value; rec$ci.y <- tc$data$y; rec$ci.header <- S(as.character(tc$layers[[2]]$data$value)) }
  }
  if (length(w)) rec$warnings <- unique(w)
  tg <- if (is.null(group)) rep(1, length(es)) else group
  rec$tight <- tryCatch(tight(es, se, tg, method, type), error = function(e) list(error = S(conditionMessage(e))))
  out("ALMRFCASE", rec)
}

sets <- list()
# subgroups are passed as text, as the page has them; R then orders the subgroups alphabetically
add <- function(id, es, se, group = NULL, labels = NULL) sets[[id]] <<- list(es = as.numeric(es), se = as.numeric(se), group = if (is.null(group)) NULL else as.character(group), labels = if (is.null(labels)) paste("Study", seq_along(es)) else as.character(labels))
add("mozart", mozart$d, mozart$se, mozart$rr_lab, mozart$study_name)
add("homeopath", homeopath$d, homeopath$se, ifelse(homeopath$year < 2000, "before 2000", "2000 or later"), homeopath$name)
add("brainvol", brainvol$z, brainvol$z_se, brainvol$sex, paste(brainvol$study_name, seq_len(nrow(brainvol))))
add("exrehab", exrehab$logrr, exrehab$logrr_se, exrehab$followup, exrehab$study_name)
bcg <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
add("bcg", bcg$yi, sqrt(bcg$vi), bcg$alloc, paste(bcg$author, bcg$year))
add("hackshaw", dat.hackshaw1998$yi, sqrt(dat.hackshaw1998$vi), dat.hackshaw1998$country, paste(dat.hackshaw1998$author, dat.hackshaw1998$year))
add("raudenbush", dat.raudenbush1985$yi, sqrt(dat.raudenbush1985$vi), ifelse(dat.raudenbush1985$weeks > 1, "more than 1 week", "up to 1 week"), paste(dat.raudenbush1985$author, dat.raudenbush1985$year))
add("mozart5", mozart$d[1:5], mozart$se[1:5], c("a", "b", "a", "b", "a"), mozart$study_name[1:5])
add("one", 0.3, 0.12, "a")
add("two", c(0.1, 0.5), c(0.2, 0.1), c("b", "a"))
add("equal", c(-0.2, 0.1, 0.4, 0.15), rep(0.15, 4), c("x", "x", "y", "y"))
add("tiny", bcg$yi * 1e-6, sqrt(bcg$vi) * 1e-6, bcg$alloc)
add("huge", bcg$yi * 1e6, sqrt(bcg$vi) * 1e6, bcg$alloc)
add("ratio", c(0.2, 0.25, 0.1, 0.4, -0.3), c(0.001, 0.02, 0.3, 3, 10), c(1, 1, 2, 2, 2))
add("far", c(5.1, 5.4, 4.9, 5.6, 5.2, 5.0), c(0.1, 0.2, 0.15, 0.3, 0.12, 0.25), c("p", "q", "p", "q", "p", "q"))
add("single", c(0.2, 0.3, 0.1, 0.5, 0.45), c(0.1, 0.15, 0.2, 0.1, 0.3), c("solo", "duo", "trio", "trio", "duo"))
if (only == "" || only == "info") out("ALMRFSETS", lapply(sets, function(s) list(es = s$es, se = s$se, group = if (is.null(s$group)) NULL else as.character(s$group), labels = s$labels)))

types <- c("standard", "study_only", "summary_only", "cumulative", "sensitivity")
for (set in names(sets)) { if (only != "" && only != set) next
  keep <- set %in% c("mozart5", "two", "single")   # every polygon point is recorded for these
  big <- length(sets[[set]]$es) > 20               # fewer calls for the four large sets, to keep the reference small
  for (variant in c("rain", "thick")) {
    for (type in types) for (method in c("FE", "DL", "REML")) for (grouped in c(FALSE, TRUE))
      one(paste(set, variant, type, method, if (grouped) "g" else "u", sep = "/"), set, variant, type, method, grouped = grouped, full = keep && variant == "rain" && type == "standard" && method != "REML")
    if (!big) for (method in c("PM", "ML", "HE", "HS", "SJ", "EB")) for (type in c("standard", "cumulative"))
      one(paste(set, variant, type, method, "u", sep = "/"), set, variant, type, method)
    for (level in if (big) c(0.5, 0.99) else c(0.5, 0.6827, 0.8, 0.9, 0.9545, 0.99, 0.999))
      one(paste(set, variant, "standard/DL/u/level", level, sep = "/"), set, variant, "standard", "DL", level = level, full = keep && variant == "rain" && level %in% c(0.5, 0.99))
    if (variant == "rain") for (detail in c(0.1, 0.25, 0.5, 2, 3.3))
      one(paste(set, variant, "standard/FE/g/detail", detail, sep = "/"), set, variant, "standard", "FE", detail = detail, grouped = TRUE, full = keep && detail %in% c(0.1, 0.5, 2))
    one(paste(set, variant, "standard/DL/g/exp", sep = "/"), set, variant, "standard", "DL", grouped = TRUE, trans = TRUE)
    if (variant == "rain") for (col in if (big) "Greys" else pals[-1]) one(paste(set, variant, "standard/FE/u/col", col, sep = "/"), set, variant, "standard", "FE", col = col)
  }
}
if (only == "" || only == "info") {
  # an rma object with a categorical moderator: the documented way to get subgroups
  r <- rma(yi = d, sei = se, mods = ~ rr_lab, data = mozart)
  out("ALMRFRMA", list(error = S(tryCatch({ viz_forest(r); "none" }, error = function(e) conditionMessage(e))),
    rain = S(tryCatch({ viz_rainforest(r); "none" }, error = function(e) conditionMessage(e))),
    plain = S(tryCatch({ viz_rainforest(rma(yi = d, sei = se, data = mozart)); "none" }, error = function(e) conditionMessage(e)))))
  # x_breaks is an argument of both functions and is not passed on
  p1 <- viz_rainforest(sets$mozart5$es |> data.frame(sets$mozart5$se), x_breaks = c(-1, 0.5, 2))
  b1 <- ggplot_build(p1)$layout$panel_params[[1]]$x$breaks
  p2 <- viz_forest(data.frame(sets$mozart5$es, sets$mozart5$se), variant = "rain", x_breaks = c(-1, 0.5, 2))
  b2 <- ggplot_build(p2)$layout$panel_params[[1]]$x$breaks
  out("ALMRFBREAKS", list(asked = c(-1, 0.5, 2), wrapper = b1[!is.na(b1)], viz_forest = b2[!is.na(b2)]))
}
cat("ALMRFDONE ", if (only == "") "all" else only, "\n", sep = "")
