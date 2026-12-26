## guyot-ipdfromkm.R - reference fixture for tests/guyot_parity.test.cjs.
## R 4.6.0, IPDfromKM 0.1.10, survival 3.8.6. Run from km-reconstructor/tests/fixtures:
##   Rscript guyot-ipdfromkm.R      -> guyot-ipdfromkm.json
## Cases: IPDfromKM's own example data (Radiationdata, with nrisk and with totalpts only), a percent-scale curve whose
## tail is below 1%, a 4-point input (IPDfromKM refuses it) and an IPD whose KM is exactly 0.5 on a plateau.
suppressPackageStartupMessages({ library(IPDfromKM); library(survival); library(jsonlite) })
g <- function(x) sprintf("%.15g", x)
case <- function(id, t, s, maxy, trisk = NULL, nrisk = NULL, totalpts = NULL, te = NULL) {
  curve_txt <- paste(g(t), g(s), sep = ", ", collapse = "\n")
  risk_txt <- if (is.null(trisk)) paste0("0, ", totalpts) else paste(g(trisk), g(nrisk), sep = ", ", collapse = "\n")
  r <- tryCatch({
    p <- if (is.null(trisk)) preprocess(data.frame(t, s), totalpts = totalpts, maxy = maxy) else preprocess(data.frame(t, s), trisk = trisk, nrisk = nrisk, maxy = maxy)
    ipd <- suppressWarnings(getIPD(p, armID = 1, tot.events = te))$IPD
    f <- survfit(Surv(time, status) ~ 1, data = ipd); m <- unname(summary(f)$table["median"])
    list(refused = FALSE, time = ipd$time, status = ipd$status, median = if (is.na(m)) NULL else m)
  }, error = function(e) list(refused = TRUE, error = conditionMessage(e)))
  c(list(id = id, curve_txt = curve_txt, risk_txt = risk_txt, tot_events = if (is.null(te)) "" else as.character(te)), r)
}
rd <- Radiationdata
s6 <- c(100, 80, 55, 30, 12, 4, 1, 0.8, 0.5, 0.5)
out <- list(
  case("radio_nrisk", rd$radio$V1, rd$radio$V2, 100, rd$trisk[1:6], rd$nrisk.radio),
  case("radioplus_totalpts", rd$radioplus$V1, rd$radioplus$V2, 100, totalpts = 211),
  case("percent_tail", c(0, 2, 4, 6, 8, 10, 12, 14, 16, 18), s6, 100, c(0, 6, 12, 18), c(150, 45, 2, 1)),
  case("four_points", c(0, 5, 10, 15), c(1, 0.8, 0.6, 0.5), 1, c(0, 10), c(50, 30)))
km_half <- list(id = "km_exact_half", time = 1:100, status = rep(1, 100),
  median = unname(summary(survfit(Surv(1:100, rep(1, 100)) ~ 1))$table["median"]))
writeLines(toJSON(list(cases = out, km = km_half), auto_unbox = TRUE, digits = NA, null = "null"), "guyot-ipdfromkm.json")
cat("wrote guyot-ipdfromkm.json\n")
