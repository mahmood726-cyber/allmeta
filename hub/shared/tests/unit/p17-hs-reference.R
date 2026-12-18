# Reference values for correlation-ma's Hunter-Schmidt panel (hs-core.js) from psychmeta::ma_r.
# Run with psychmeta (2.7.0 used): Rscript p17-hs-reference.R > p17-hs-reference.json
# The committed JSON was produced in webR 0.5.5 (R 4.5.1) with psychmeta 2.7.0 sourced from CRAN
# source (tidyr is not in the pinned webR repository; a one-function nest() shim stood in for it).
# Settings: psychmeta defaults (bias-corrected r, sample-size weights, error_type "mean",
# t-based 95% CI and 80% CR), ma_method "bb" or "ic" with correct_rr_x = correct_rr_y = FALSE.
suppressPackageStartupMessages(library(psychmeta))
j <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else sprintf("%.17g", x)
js <- function(s) paste0("\"", gsub("\"", "\\\\\"", s), "\"")
cases <- list()
add <- function(id, r, n, rxx = NULL, ryy = NULL) cases[[length(cases) + 1]] <<- list(id = id, r = r, n = n, rxx = rxx, ryy = ryy)
d <- data_r_meas; add("data_r_meas", d$rxyi, d$n, d$rxxi, d$ryyi)
d <- data_r_meas_multi
for (p in unique(paste(d$x_name, d$y_name))) { s <- d[paste(d$x_name, d$y_name) == p, ]; add(paste("data_r_meas_multi", p), s$rxyi, s$n, s$rxxi, s$ryyi)
  for (m in sort(unique(s$moderator))) { t <- s[s$moderator == m, ]; add(paste("data_r_meas_multi", p, "moderator", m), t$rxyi, t$n, t$rxxi, t$ryyi) } }
d <- data_r_mcdaniel_1994; add("data_r_mcdaniel_1994 bare-bones", d$rxyi, d$n)
d <- data_r_gonzalezmule_2014; add("data_r_gonzalezmule_2014 bare-bones", d$rxyi, d$n)
ok <- !is.na(d$rxxi) & !is.na(d$ryyi); if (sum(ok) >= 2) add("data_r_gonzalezmule_2014 complete reliabilities", d$rxyi[ok], d$n[ok], d$rxxi[ok], d$ryyi[ok])
d <- data_r_mcleod_2007; add("data_r_mcleod_2007 bare-bones", d$r, d$N)
set.seed(20261215)
for (i in 1:40) {
  k <- sample(c(2, 3, 4, 5, 8, 12, 20, 40, 60), 1)
  rho <- runif(1, -0.6, 0.7); n <- sample(10:600, k, replace = TRUE)
  rxx <- round(runif(k, 0.55, 1), 2); ryy <- round(runif(k, 0.55, 1), 2)
  r <- round(pmax(-0.95, pmin(0.95, rho * sqrt(rxx * ryy) + rnorm(k, 0, runif(1, 0, 0.2)) + rnorm(k, 0, 1 / sqrt(n)))), 3)
  if (i %% 5 == 0) { rxx[] <- 1 }                # x measured without correction
  if (i %% 7 == 0) add(paste0("synthetic-", i, " bare-bones"), r, n) else add(paste0("synthetic-", i), r, n, rxx, ryy)
}
add("edge k=2", c(0.3, 0.5), c(40, 60), c(0.8, 0.9), c(0.7, 0.75))
add("edge identical r (var_res < 0)", c(0.3, 0.3, 0.3), c(40, 50, 60), c(0.8, 0.8, 0.8), c(0.9, 0.9, 0.9))
add("edge negative r", c(-0.4, -0.25, -0.31, -0.1), c(80, 45, 200, 33), c(0.7, 0.9, 0.85, 0.6), c(0.8, 0.8, 0.95, 0.75))
meta_fields <- c("k", "N", "mean_r", "var_r", "var_e", "var_res", "sd_r", "se_r", "sd_e", "sd_res", "CI_LL_95", "CI_UL_95", "CR_LL_80", "CR_UL_80")
ic_fields <- c("mean_rho", "var_r_c", "var_e_c", "var_rho", "sd_r_c", "se_r_c", "sd_e_c", "sd_rho", "CI_LL_95", "CI_UL_95", "CR_LL_80", "CR_UL_80")
out <- character()
for (cs in cases) {
  dat <- data.frame(r = cs$r, n = cs$n)
  ic <- !is.null(cs$rxx)
  if (ic) { dat$rxx <- cs$rxx; dat$ryy <- cs$ryy
    invisible(capture.output(m <- suppressWarnings(suppressMessages(ma_r(rxyi = r, n = n, rxx = rxx, ryy = ryy, data = dat, ma_method = "ic", correct_rr_x = FALSE, correct_rr_y = FALSE)))))
  } else invisible(capture.output(m <- suppressWarnings(suppressMessages(ma_r(rxyi = r, n = n, data = dat, ma_method = "bb")))))
  # capture.output: ma_r prints "**** Running ma_r ****" with cat(), which would corrupt the JSON on stdout.
  bb <- m$meta_tables[[1]]$barebones
  s <- paste0("{\"id\":", js(cs$id), ",\"r\":[", paste(sprintf("%.17g", cs$r), collapse = ","), "],\"n\":[", paste(sprintf("%.17g", cs$n), collapse = ","), "]")
  if (ic) s <- paste0(s, ",\"rxx\":[", paste(sprintf("%.17g", cs$rxx), collapse = ","), "],\"ryy\":[", paste(sprintf("%.17g", cs$ryy), collapse = ","), "]")
  s <- paste0(s, ",\"barebones\":{", paste(sprintf("\"%s\":%s", meta_fields, sapply(meta_fields, function(f) j(bb[[f]]))), collapse = ","), "}")
  if (ic) { tsc <- m$meta_tables[[1]]$individual_correction$true_score
    s <- paste0(s, ",\"true_score\":{", paste(sprintf("\"%s\":%s", ic_fields, sapply(ic_fields, function(f) j(tsc[[f]]))), collapse = ","), "}") }
  out <- c(out, paste0(s, "}"))
}
cat("{\"psychmeta\":", js(as.character(packageVersion("psychmeta"))), ",\"R\":", js(R.version.string), ",\"cases\":[\n", paste(out, collapse = ",\n"), "\n]}\n", sep = "")
