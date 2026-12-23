# Reference values for correlation-ma/artifact-core.js from psychmeta 2.7.0 (ma_r_ic, correct_r).
#
# Run with the package installed:            Rscript artifact-reference.R > artifact-reference.out
# Or from the package source (as was done):  PSYCHMETA_SRC=<path to the unpacked source> Rscript ...
# ARTIFACT_FIX=1 applies the one-line corrections listed in README-artifact.md to the source
# before it is loaded (only possible when running from source); the builder stores those results
# next to the unchanged ones. ARTIFACT_PART=sets|flags|weights|intervals|single|all picks a part
# (ids are then counted from 1 within the part; the builder keys cases by part, set and options).
src <- Sys.getenv("PSYCHMETA_SRC")
fix <- identical(Sys.getenv("ARTIFACT_FIX"), "1")
part <- Sys.getenv("ARTIFACT_PART"); if (part == "") part <- "all"
only <- Sys.getenv("ARTIFACT_SET")                       # optional: one data set of the parts flags / weights
if (src == "") {
  suppressMessages(library(psychmeta))
  if (fix) stop("ARTIFACT_FIX needs PSYCHMETA_SRC")
} else {
  suppressMessages({ library(dplyr); library(tibble); library(tidyr); library(purrr); library(rlang); library(metafor); library(boot) })
  pbstub <- function(...) list(tick = function(...) invisible(NULL), update = function(...) invisible(NULL), terminate = function(...) invisible(NULL))
  fs <- list.files(file.path(src, "R"), full.names = TRUE)
  fs <- fs[!grepl("plotting|simulate|methods_print|zzz", fs)]
  nfix <- 0
  sub1 <- function(tx, from, to) {                      # exactly one line must change
    hit <- grep(from, tx, fixed = TRUE)
    if (length(hit) != 1) stop("patch target found ", length(hit), " times: ", from)
    tx[hit] <- sub(from, to, tx[hit], fixed = TRUE); nfix <<- nfix + 1; tx
  }
  for (f in fs) {
    tx <- readLines(f, warn = FALSE)
    tx <- gsub("progress::progress_bar\\$new", "pbstub", tx)
    if (fix) {
      if (basename(f) == "ma_r_ic.R") {
        tx <- sub1(tx, "indirect_rr = indirect_rr_y[subset_vec], rxxi_type = rxx_type[subset_vec])", "indirect_rr = indirect_rr_y[subset_vec], rxxi_type = ryy_type[subset_vec])")
        tx <- sub1(tx, "var_e_bvirr <- var_error_r(r = mean_rxyi, n = n[do_bvirr])", "var_e_bvirr <- var_error_r(r = mean_rxyi, n = n[do_bvirr], correct_bias = FALSE)")
        tx <- sub1(tx, "var_e_xp_vec <- var_e_tp_vec * sqrt(mean_rxxa)", "var_e_xp_vec <- var_e_tp_vec * mean_rxxa")
        tx <- sub1(tx, "var_e_ty_vec <- var_e_tp_vec * sqrt(mean_ryya)", "var_e_ty_vec <- var_e_tp_vec * mean_ryya")
      }
      # metafor weights: psychmeta halves every step (stepadj = .5) and stops at metafor's default threshold, short of the estimate (Paule-Mandel: uniroot at its default tolerance)
      if (basename(f) == "ma_r_ic.R" || basename(f) == "ma_r_bb.R")
        tx <- sub1(tx, "control = list(maxiter = 1000, stepadj = .5), method = wt_type)))", "control = list(maxiter = 10000, stepadj = .5, threshold = 1e-12, tol = 1e-13), method = wt_type)))")
      if (basename(f) == "var_error_tsa.R")
        tx <- sub1(tx, "estimate_var_qxa_ux(qxi = mean_qyi, var_qxi = var_e_qya[qy_restricted], ux = ux[qy_restricted], indirect_rr = TRUE)",
                   "estimate_var_qxa_ux(qxi = mean_qyi, var_qxi = var_e_qya[qy_restricted], ux = uy[qy_restricted], indirect_rr = TRUE)")
      if (basename(f) == "correct_r.R") {
        tx <- sub1(tx, "     rtyi <- rxyi / sqrt(ryy)", "     rtyi <- rxyi / sqrt(rxxi)")
        tx <- sub1(tx, "               for(i in new_names) out[[\"correlations\"]][[i]] <- out_old[[\"correlations\"]][[i]]",
                   "               for(j in seq_along(old_names)) out[[\"correlations\"]][[old_names[j]]] <- out_old[[\"correlations\"]][[new_names[j]]]")
      }
    }
    eval(parse(text = tx), envir = globalenv())
  }
  if (fix && nfix != 9) stop("expected 9 patched lines, got ", nfix)
  for (f in list.files(file.path(src, "data"), full.names = TRUE)) load(f)
}
options(psychmeta.show_progress = FALSE, warn = 1)

num <- function(x) { x <- as.numeric(x); ifelse(is.na(x), "null", ifelse(is.infinite(x), ifelse(x > 0, "\"Inf\"", "\"-Inf\""), formatC(x, digits = 15, format = "g"))) }
J <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, J, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), vapply(x, J, "")), collapse = ","), "}"))
  }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(is.na(x), "null", ifelse(x, "true", "false")), collapse = ","), "]"))
  if (is.character(x)) { s <- paste0("\"", gsub("\"", "'", gsub("[\r\n\t\\\\]+", " ", x)), "\""); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (length(x) == 1) num(x) else paste0("[", paste(num(x), collapse = ","), "]")
}
A <- function(x) structure(as.list(as.numeric(x)), names = NULL)   # always an array, also for length 1

## ---- data sets (printed, never typed) ----
pick <- function(d, map, rows = NULL) {
  d <- as.data.frame(d); out <- list()
  for (nm in names(map)) out[[nm]] <- as.numeric(d[[map[[nm]]]])
  keep <- Reduce(`&`, lapply(out, function(v) !is.na(v)))
  out <- lapply(out, function(v) v[keep])
  if (!is.null(rows)) out <- lapply(out, function(v) v[rows[rows <= length(v)]])
  out
}
sets <- list(
  meas     = pick(data_r_meas, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi")),
  uvdrr    = pick(data_r_uvdrr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux")),
  uvirr    = pick(data_r_uvirr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux")),
  bvdrr    = pick(data_r_bvdrr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux", uy = "uy")),
  bvirr    = pick(data_r_bvirr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux", uy = "uy")),
  gonzalez = pick(data_r_gonzalezmule_2014, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux")),
  roth     = pick(data_r_roth_2015, c(r = "rxyi", n = "n", rxx = "rxxi", ux = "ux")),
  mcdaniel = pick(data_r_mcdaniel_1994, c(r = "rxyi", n = "n", ryy = "ryyi", ux = "ux")),
  bvirr12  = pick(data_r_bvirr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux", uy = "uy"), 1:12),
  bvdrr8   = pick(data_r_bvdrr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux", uy = "uy"), 1:8),
  uvirr3   = pick(data_r_uvirr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux"), 1:3),
  bvirr2   = pick(data_r_bvirr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux", uy = "uy"), 4:5),
  bvirr1   = pick(data_r_bvirr, c(r = "rxyi", n = "n", rxx = "rxxi", ryy = "ryyi", ux = "ux", uy = "uy"), 7)
)
set.seed(20261216)
mk <- function(k, rlo, rhi, nlo, nhi, ulo, uhi, rello = .55, relhi = .95)
  list(r = round(runif(k, rlo, rhi), 2), n = round(runif(k, nlo, nhi)), rxx = round(runif(k, rello, relhi), 2), ryy = round(runif(k, rello, relhi), 2),
       ux = round(runif(k, ulo, uhi), 2), uy = round(runif(k, ulo, uhi), 2), kx = round(runif(k, 4, 30)), ky = round(runif(k, 3, 12)))
sets$enhance  <- mk(14, .05, .6, 40, 400, 1.02, 1.6)          # range enhancement: u above 1
sets$mixed    <- mk(16, -.5, .7, 30, 900, .5, 1.4)            # u on both sides of 1, both signs of r
sets$smalln   <- mk(9, -.3, .8, 4, 12, .45, .95)              # very small samples
sets$negative <- mk(11, -.75, -.05, 50, 300, .4, .9)
sets$strong   <- mk(10, .6, .93, 60, 250, .35, .7, .4, .7)    # corrected values beyond 1
sets$wide     <- mk(25, -.2, .85, 20, 5000, .3, 1)
sets$zero     <- within(mk(8, .1, .5, 40, 200, .5, .95), { r[3] <- 0; ux[2] <- 1; uy[5] <- 1 })   # an r of exactly 0, u of exactly 1
for (nm in names(sets)) cat("SET", J(c(list(name = nm), lapply(sets[[nm]], A))), "\n")
gz <- as.data.frame(data_r_gonzalezmule_2014)
gz <- gz[complete.cases(gz[c("rxyi", "n", "rxxi", "ryyi", "ux")]), ]
stopifnot(nrow(gz) == length(sets$gonzalez$r), all(gz$rxyi == sets$gonzalez$r))
cat("LABELS", J(list(set = "gonzalez", label = gsub("[,;]", "", as.character(gz$Study)))), "\n")

## ---- one ma_r_ic call ----
run_ma <- function(id, set, cols, opts) {
  d <- sets[[set]]
  args <- list(rxyi = d$r, n = d$n)
  if ("rxx" %in% cols) args$rxx <- d$rxx
  if ("ryy" %in% cols) args$ryy <- d$ryy
  if ("ux" %in% cols) args$ux <- d$ux
  if ("uy" %in% cols) args$uy <- d$uy
  if ("kx" %in% cols) args$k_items_x <- d$kx
  if ("ky" %in% cols) args$k_items_y <- d$ky
  warns <- character(0)
  res <- withCallingHandlers(tryCatch(do.call(ma_r_ic, c(args, opts)), error = function(e) conditionMessage(e)),
                             warning = function(w) { warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") })
  base <- list(id = id, set = set, cols = paste(cols, collapse = ","), opts = opts)
  if (is.character(res)) { cat("MA", J(c(base, list(error = res))), "\n"); return(invisible()) }
  mt <- res$meta_tables[[1]]; ic <- mt$individual_correction
  es <- res$escalc[[1]]$individual_correction
  ord <- function(e) { e <- as.data.frame(e); if ("original_order" %in% names(e)) e[order(e$original_order), ] else e }
  ts <- ord(es$true_score); ex <- ord(es$validity_generalization_x); ey <- ord(es$validity_generalization_y)
  out <- c(base, list(bb = A(unlist(mt$barebones)), ts = A(unlist(ic$true_score)[11:22]), vgx = A(unlist(ic$validity_generalization_x)[11:22]),
                      vgy = A(unlist(ic$validity_generalization_y)[11:22]),
                      type = as.character(ts$correction_type[1]), ntype = length(unique(ts$correction_type)),
                      fyi = paste(unlist(attributes(res)$fyi), collapse = " | "),
                      warn = if (length(warns)) paste(unique(warns), collapse = " | ") else ""))
  small <- length(d$r) <= 16 && !(part %in% c("flags", "weights"))
  idx <- if (small) seq_along(d$r) else c(1, 2, length(d$r))
  out$st <- list(yi = A(ts$yi[idx]), vi = A(ts$vi[idx]), n_adj = A(ts$n_adj[idx]), w = A((ts$weight / sum(ts$weight))[idx]), A = A(ts$A[idx]), a = A(ts$a[idx]),
                 rxxa = A(ts$rxxa_est[idx]), ryya = A(ts$ryya_est[idx]), xvi = A(ex$vi[idx]), xn = A(ex$n_adj[idx]), yvi = A(ey$vi[idx]), yn = A(ey$n_adj[idx]))
  cat("MA", J(out), "\n")
}
rr <- function(x, y) {       # x, y: "none" | "direct" | "indirect"
  list(correct_rr_x = x != "none", correct_rr_y = y != "none", indirect_rr_x = x == "indirect", indirect_rr_y = y == "indirect")
}
allcols <- function(set) setdiff(names(sets[[set]]), c("r", "n", "kx", "ky"))
configs <- function(set) {   # every correction the columns of the set allow
  cs <- allcols(set); out <- list()
  ux <- "ux" %in% cs; uy <- "uy" %in% cs
  xs <- if (ux) c("none", "direct", "indirect") else "none"
  ys <- if (uy) c("none", "direct", "indirect") else "none"
  for (x in xs) for (y in ys) out[[length(out) + 1]] <- rr(x, y)
  out
}
id <- 0
nid <- function() { id <<- id + 1; id }
do_part <- function(p) part == "all" || part == p

if (do_part("sets")) {       # every set, every correction its columns allow, package defaults
  for (set in names(sets)) for (cf in configs(set)) run_ma(nid(), set, allcols(set), cf)
  for (set in c("meas", "bvirr12", "mixed", "strong")) {
    run_ma(nid(), set, allcols(set), c(rr("none", "none"), list(correct_rxx = FALSE)))
    run_ma(nid(), set, allcols(set), c(rr("none", "none"), list(correct_ryy = FALSE)))
  }
  for (set in c("bvirr12", "mixed", "enhance", "zero")) for (cf in configs(set)) {
    run_ma(nid(), set, allcols(set), c(cf, list(correct_rxx = FALSE)))
    run_ma(nid(), set, allcols(set), c(cf, list(correct_ryy = FALSE)))
    run_ma(nid(), set, c("ux", "uy"), cf)
    run_ma(nid(), set, c("rxx", "ux"), cf)
    run_ma(nid(), set, c("ryy", "uy"), cf)
  }
}
if (do_part("flags")) {      # where the reliabilities and u ratios were measured, and the kind of reliability
  for (set in c("bvirr12", "mixed", "enhance")) if (only == "" || set == only) for (cf in configs(set)[-1])
    for (xr in c(TRUE, FALSE)) for (yr in c(TRUE, FALSE)) for (xo in c(TRUE, FALSE)) for (yo in c(TRUE, FALSE))
      for (tx in c("alpha", "retest")) for (ty in c("alpha", "parallel")) {
        if (!xr || !yr || !xo || !yo || tx != "alpha" || ty != "alpha")
          run_ma(nid(), set, allcols(set), c(cf, list(rxx_restricted = xr, ryy_restricted = yr, ux_observed = xo, uy_observed = yo, rxx_type = tx, ryy_type = ty)))
      }
}
if (do_part("weights")) {    # weights, error variance, bias correction
  for (set in c("uvdrr", "bvirr12", "mixed", "smalln", "gonzalez")) if (only == "" || set == only) for (cf in configs(set)[c(1, 2, length(configs(set)))])
    for (wt in c("sample_size", "inv_var_mean", "inv_var_sample", "DL", "HE", "HS", "SJ", "ML", "REML", "EB", "PM"))
      for (et in c("mean", "sample")) for (cb in c(TRUE, FALSE)) {
        if (wt != "sample_size" || et != "mean" || !cb)
          run_ma(nid(), set, allcols(set), c(cf, list(wt_type = wt, correct_bias = cb, control = control_psychmeta(error_type = et))))
      }
}
if (do_part("intervals")) {  # interval settings, the Hunter-Schmidt override, signs, items
  for (set in c("uvirr", "bvirr12", "mixed", "uvirr3", "bvirr2", "bvirr1", "negative")) for (cf in configs(set)) {
    run_ma(nid(), set, allcols(set), c(cf, list(control = control_psychmeta(conf_level = .9, cred_level = .95))))
    run_ma(nid(), set, allcols(set), c(cf, list(control = control_psychmeta(conf_level = .99, cred_level = .5, conf_method = "norm", cred_method = "norm"))))
    run_ma(nid(), set, allcols(set), c(cf, list(control = control_psychmeta(var_unbiased = FALSE))))
    run_ma(nid(), set, allcols(set), c(cf, list(control = control_psychmeta(hs_override = TRUE))))
  }
  for (set in c("bvirr12", "mixed", "enhance", "zero", "wide")) for (sx in c(1, -1)) for (sy in c(1, -1)) {
    run_ma(nid(), set, allcols(set), c(rr("indirect", "indirect"), list(sign_rxz = sx, sign_ryz = sy)))
    run_ma(nid(), set, c(allcols(set), "kx", "ky")[c(allcols(set), "kx", "ky") %in% names(sets[[set]])], c(rr("indirect", "direct"), list(sign_rxz = sx, sign_ryz = sy)))
  }
}

## ---- correct_r: one call for all rows of a small table ----
if (do_part("single")) {
  set.seed(77)
  g <- data.frame(r = c(.3, -.25, .05, .62, 0, .48, -.7, .15, .9, .33), n = c(100, 45, 250, 60, 80, 1200, 30, 4, 150, 3),
                  rxx = c(.8, .72, .9, .65, .85, .95, .6, .7, 1, .78), ryy = c(.7, .88, .75, .8, .9, .6, .82, .66, .5, 1),
                  ux = c(.8, .6, 1.2, .45, .9, .7, 1.5, .85, .55, 1), uy = c(.7, .9, .65, 1.3, 1, .5, .8, 1.1, .75, .6), kx = c(10, 5, 20, 8, 12, 30, 6, 4, 15, 9), ky = c(6, 12, 5, 9, 4, 8, 10, 7, 3, 11))
  cat("GRID", J(lapply(g, A)), "\n")
  cr <- function(type, opts, with_n, sub = seq_len(nrow(g))) {
    d <- g[sub, ]
    args <- c(list(correction = type, rxyi = d$r, ux = d$ux, uy = d$uy, rxx = d$rxx, ryy = d$ryy), opts)
    if (with_n) args$n <- d$n
    warns <- character(0)
    res <- withCallingHandlers(tryCatch(do.call(correct_r, args), error = function(e) conditionMessage(e)),
                               warning = function(w) { warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") })
    base <- list(id = nid(), type = type, opts = opts, with_n = with_n, rows = A(sub))
    if (is.character(res)) {
      cat("CR", J(c(base, list(error = res))), "\n")
      # One undefined value stops the whole vectorised call ("missing value where TRUE/FALSE needed"):
      # ask again study by study, so that the studies with defined values still get reference values.
      if (grepl("missing value", res) && length(sub) > 1 && !isTRUE(opts$correct_bias)) for (i in sub) cr(type, opts, with_n, i)
      return(invisible())
    }
    co <- res$correlations
    if (with_n) cors <- lapply(co, function(x) list(value = A(x$value), lo = A(x[[2]]), hi = A(x[[3]]), ne = A(x$n_effective)))
    else cors <- lapply(as.list(co), function(x) list(value = A(x)))
    cat("CR", J(c(base, list(cors = cors, art = lapply(as.list(res$artifacts), A), warn = paste(unique(warns), collapse = " | ")))), "\n")
  }
  nz <- which(g$r != 0)
  for (type in c("meas", "uvdrr_x", "uvdrr_y", "uvirr_x", "uvirr_y", "bvdrr", "bvirr")) {
    sub <- if (type == "bvdrr") nz else seq_len(nrow(g))
    for (with_n in c(TRUE, FALSE)) for (cb in (if (with_n) c(FALSE, TRUE) else FALSE))
      for (xr in c(TRUE, FALSE)) for (yr in c(TRUE, FALSE)) for (xo in c(TRUE, FALSE)) for (yo in (if (type %in% c("bvdrr", "bvirr")) c(TRUE, FALSE) else TRUE)) {
        if (type == "meas" && (!xr || !yr || !xo)) next
        cr(type, list(rxx_restricted = xr, ryy_restricted = yr, ux_observed = xo, uy_observed = yo, correct_bias = cb), with_n, sub)
      }
    cr(type, list(conf_level = .9), TRUE, sub)
    cr(type, list(rxx_type = "retest", ryy_type = "parallel"), TRUE, sub)
    cr(type, list(rxx_type = "retest", ryy_type = "parallel", rxx_restricted = FALSE, ryy_restricted = FALSE), TRUE, sub)
  }
  for (sx in c(1, -1)) for (sy in c(1, -1)) {
    cr("bvirr", list(sign_rxz = sx, sign_ryz = sy), TRUE)
    cr("bvirr", list(sign_rxz = sx, sign_ryz = sy, k_items_x = g$kx, k_items_y = g$ky), TRUE)
  }
  cr("bvdrr", list(), TRUE)          # contains r = 0: the package stops
  for (i in seq_len(nrow(g))) cr("bvirr", list(), TRUE, i)   # one study at a time
}
cat("DONE", J(list(fix = fix, part = part, n = id, r = R.version.string, psychmeta = if (src == "") as.character(packageVersion("psychmeta")) else sub("Version: ", "", grep("^Version:", readLines(file.path(src, "DESCRIPTION")), value = TRUE)))), "\n")
