# Reference for the "Albatross and Schweder-Spjotvoll plots" panel of the p-curve page (p-curve/p-plots.js): metap 1.14
# albatros() and schweder(). The plotting calls are intercepted so that every number that reaches the picture is stored:
# axis limits, tick positions and labels, the valid points, and for each contour the knots metap computes exactly, the
# 101 spline points it draws through them, and where it puts the label.
# Run: METAP_SRC=<metap>/R METAP_DATA=<metap>/data/dat.metap.rda Rscript p-plots-reference.R > out.txt
#      node p-plots-reference-build.mjs out.txt        (with metap installed, leave both variables empty)
options(digits = 17, warn = 1)
src <- Sys.getenv("METAP_SRC")
if (nzchar(src)) { for (f in c("albatros.R", "docontours.R", "makescale.R", "schweder.R")) source(file.path(src, f)); load(Sys.getenv("METAP_DATA")); ver <- "1.14 (CRAN source)"
} else { library(metap); albatros <- metap::albatros; schweder <- metap::schweder; docontours <- metap:::docontours; makexscale <- metap:::makexscale; makeyscale <- metap:::makeyscale; data(dat.metap); ver <- as.character(packageVersion("metap")) }
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(if (is.null(names(v))) paste0("[", paste(vapply(v, f, ""), collapse = ","), "]") else paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) return(paste0("[", paste(ifelse(is.na(v), "null", ifelse(v, "true", "false")), collapse = ","), "]"))
    paste0("[", paste(ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"'))), collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMPPINFO", list(R = R.version.string, metap = ver))

# ---- interception: same statements as metap's docontours, storing instead of drawing ----
rec <- NULL
axis <- function(side, at, labels, ...) { rec[[paste0("axis", side)]] <<- list(at = as.numeric(at), labels = as.character(labels)); invisible(NULL) }
plot <- function(x, y, xlim, ylim, ...) { rec$points <<- list(x = as.numeric(x), y = as.numeric(y)); invisible(NULL) }
mtext <- function(...) invisible(NULL)
docontours.orig <- docontours
docontours <- function(conttype, xvals, contvals, xtrans, ytrans, xlims, ylims, ltys, contlabs) {
  rec$sigs <<- xvals
  if (is.null(conttype) || is.null(contvals) || !conttype %in% c("smd", "or", "corr")) return(invisible(NULL))
  contfunc <- switch(conttype, corr = function(p, r) qnorm(p)^2 / atanh(r)^2 + 3, smd = function(p, smd) qnorm(p)^2 * (8 + smd^2) / (2 * smd^2),
    or = function(p, or) { lnor2 <- log(or)^2; qnorm(p)^2 * (8 * pi^2 + 3 * lnor2) / (6 * lnor2) })
  pvals <- c(0.4, xvals); cs <- list()
  for (i in seq_along(contvals)) {
    nvals <- contfunc(pvals, contvals[i]); temp <- spline(xtrans(pvals), ytrans(nvals), n = 101); len <- length(temp$x)
    j <- 1; while (temp$x[j] < xlims[2] & temp$y[j] < ylims[2] & j < len) j <- j + 1
    cs[[i]] <- list(value = contvals[i], knots.p = pvals, knots.n = nvals, x = temp$x, y = temp$y, label = c(temp$x[j], temp$y[j])) }
  rec$contours <<- cs; invisible(NULL)
}
# check once that the copied statements are metap's own: the original, drawing to a null device, must run on the same inputs
lines.seen <- 0; text.seen <- 0
albcases <- list()
alb <- function(id, p, n, axes = list(xlimit = NULL, ylimit = NULL, lefttext = NULL, righttext = NULL, xlas = 3, ylas = 2), contours = list(type = NULL, contvals = NULL, ltys = NULL, contlabs = NULL), yscale = "sqrt") {
  albcases[[length(albcases) + 1]] <<- list(id = id, p = p, n = n, axes = axes, contours = contours, yscale = yscale)
  rec <<- list(); w <- character(0)
  r <- withCallingHandlers(tryCatch(albatros(p, n, axes = axes, contours = contours, plotpars = list(yscale = yscale, yfun = NULL, pchs = NULL, cols = NULL)), error = function(e) conditionMessage(e)),
    warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
  o <- list(id = id, p = p, n = n, yscale = yscale, type = if (is.null(contours$type)) "none" else contours$type, contvals = if (is.null(contours$contvals)) numeric(0) else contours$contvals,
    xlimit = if (is.null(axes$xlimit)) numeric(0) else axes$xlimit, ylimit = if (is.null(axes$ylimit)) numeric(0) else axes$ylimit, warnings = w)
  if (is.character(r)) o$error <- r else { o$xlims <- r$xlims; o$ylims <- r$ylims; o$validp <- r$validp; o$validn <- r$validn; o$rec <- rec }
  out("ALMPPALB", o)
}
z <- dat.metap$zhang; v <- dat.metap$validity
for (ys in c("sqrt", "classic", "n")) {
  alb(paste0("zhang, smd contours, ", ys), z$p, z$n, contours = list(type = "smd", contvals = c(0.25, 0.5, 1), ltys = 1:3, contlabs = NULL), yscale = ys)
  alb(paste0("validity, corr contours, ylimit 1-200, ", ys), v$p, v$n, axes = list(xlimit = NULL, ylimit = c(1, 200), lefttext = NULL, righttext = NULL, xlas = 3, ylas = 2), contours = list(type = "corr", contvals = c(0.25, 0.5, 0.8), ltys = 1:3, contlabs = NULL), yscale = ys)
}
alb("zhang, no contours", z$p, z$n)
alb("zhang, or contours", z$p, z$n, contours = list(type = "or", contvals = c(1.5, 2, 4), ltys = NULL, contlabs = NULL))
alb("zhang, or contours below 1", z$p, z$n, contours = list(type = "or", contvals = c(0.5, 0.25), ltys = NULL, contlabs = NULL))
alb("zhang, negative smd", z$p, z$n, contours = list(type = "smd", contvals = c(-0.5, 0.1), ltys = NULL, contlabs = NULL))
alb("validity, corr contours, free limits", v$p, v$n, contours = list(type = "corr", contvals = c(0.1, 0.3, 0.5, 0.7, 0.9), ltys = NULL, contlabs = NULL))
alb("validity, xlimit 0.001", v$p, v$n, axes = list(xlimit = 0.001, ylimit = NULL, lefttext = NULL, righttext = NULL, xlas = 3, ylas = 2), contours = list(type = "corr", contvals = c(0.25, 0.5), ltys = NULL, contlabs = NULL))
set.seed(401); nb <- round(exp(runif(40, log(20), log(5000)))); pb <- pnorm(-0.15 * sqrt(nb) / 2 + rnorm(40))
alb("simulated, n up to 5000 (large-n axis labels)", pb, nb, contours = list(type = "smd", contvals = c(0.1, 0.2, 0.5), ltys = NULL, contlabs = NULL), yscale = "classic")
alb("simulated, sqrt scale", pb, nb, contours = list(type = "smd", contvals = c(0.1, 0.2, 0.5), ltys = NULL, contlabs = NULL))
alb("very small p", c(1e-9, 0.02, 0.4, 0.97, 0.3), c(400, 60, 30, 80, 120), contours = list(type = "smd", contvals = c(0.3, 0.6), ltys = NULL, contlabs = NULL))
alb("no p below 0.05", c(0.2, 0.3, 0.45, 0.6, 0.8), c(40, 60, 30, 80, 120), contours = list(type = "smd", contvals = c(0.3, 0.6), ltys = NULL, contlabs = NULL))
alb("unknown contour type", z$p, z$n, contours = list(type = "rr", contvals = c(1.5), ltys = NULL, contlabs = NULL))
# p of 0 or 1 is removed; n below 2 is meant to be removed too
alb("p = 0 first, its n = 1", c(0, 0.01, 0.2, 0.6), c(1, 50, 80, 30), contours = list(type = "smd", contvals = 0.5, ltys = NULL, contlabs = NULL))
alb("p = 1 in the middle, n = 1 later", c(0.03, 1, 0.2, 0.6, 0.4), c(50, 70, 80, 1, 30))
alb("n = 1 with a valid p, nothing removed", c(0.03, 0.2, 0.6, 0.4), c(50, 1, 80, 30))
alb("p = 0 last, n = 1 first", c(0.03, 0.2, 0.6, 0), c(1, 50, 80, 30))
alb("p = 0 present, sample sizes ordinary", c(0, 0.01, 0.2, 0.6), c(40, 50, 80, 30))
alb("p = 1 present, sample sizes ordinary", c(0.01, 0.2, 0.6, 1), c(40, 50, 80, 30), contours = list(type = "smd", contvals = 0.5, ltys = NULL, contlabs = NULL))
alb("lengths differ", c(0.03, 0.2), c(50, 60, 70))

# ---- the same calls with nothing intercepted (null graphics device): does the shipped function run at all? ----
rm(plot, axis, mtext); docontours <- docontours.orig; pdf(NULL)
for (cs in albcases) { r <- tryCatch(suppressWarnings(albatros(cs$p, cs$n, axes = cs$axes, contours = cs$contours, plotpars = list(yscale = cs$yscale, yfun = NULL, pchs = NULL, cols = NULL))), error = function(e) conditionMessage(e))
  out("ALMPPREAL", if (is.character(r)) list(id = cs$id, error = r) else list(id = cs$id, xlims = r$xlims, ylims = r$ylims, nvalid = length(r$validp))) }
invisible(dev.off())
# ---- schweder ----
plot <- function(x, y, ...) invisible(NULL); abline <- function(...) invisible(NULL)
sch <- function(id, p, frac = NULL) {
  w <- character(0)
  r <- withCallingHandlers(tryCatch(schweder(p, drawline = c("bh", if (!is.null(frac)) "ls"), ls.control = list(frac = frac)), error = function(e) conditionMessage(e)), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
  o <- list(id = id, input = p, frac = if (is.null(frac)) numeric(0) else frac, warnings = w)
  if (is.character(r)) o$error <- r else { o$p <- r$p; o$bh.a <- r$bh.params.a; o$bh.b <- r$bh.params.b; o$si <- r$bh.params.si; o$di <- as.numeric(r$bh.params.di); o$ldi <- r$bh.params.ldi
    if (!is.null(r$ls.params.a)) { o$ls.a <- as.numeric(r$ls.params.a); o$ls.b <- as.numeric(r$ls.params.b) } }
  out("ALMPPSCH", o)
}
sets <- list(beckerp = dat.metap$beckerp, edgington = dat.metap$edgington, teachexpect = dat.metap$teachexpect, zhang = z$p, validity = v$p, cholest = dat.metap$cholest$p, naep = dat.metap$naep$p, simulated = pb)
set.seed(402); sets$mixture <- c(runif(60), rbeta(25, 0.2, 4)); sets$all.null <- runif(50); sets$all.small <- rbeta(20, 0.3, 6)
sets$ties <- c(0.01, 0.01, 0.2, 0.2, 0.2, 0.5, 0.5, 0.9); sets$two <- c(0.3, 0.04); sets$with.invalid <- c(0.3, 1.2, 0.04, -0.1, 0.6, 0.02); sets$with.na <- c(0.3, NA, 0.04, 0.6, 0.02)
sets$zero.one <- c(0, 0.2, 1, 0.5, 0.03); sets$one <- 0.2
for (nm in names(sets)) { p <- sets[[nm]]; if (is.null(p)) next
  sch(paste0(nm, ", bh only"), p); for (fr in c(0.3, 0.5, 0.8)) sch(paste0(nm, ", frac ", fr), p, fr) }
sch("teachexpect, frac 1", sets$teachexpect, 1); sch("teachexpect, frac 0.01", sets$teachexpect, 0.01)
cat("ALMPPDONE\n")
