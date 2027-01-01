# Live R reference. Cumulative Z: metafor::cumul(rma(yi, sei, method = "FE"/"DL")); D2 = (V_DL - V_FE)/V_DL at each look; RIS by
# base-R qnorm; boundaries: gsDesign::gsBound (total two-sided Lan-DeMets O'Brien-Fleming spending, half per side, exact to the
# package's integration tolerance) and ldbounds::ldBounds (total spending through a user asf, and iuse = 1 per-side convention).
suppressPackageStartupMessages({library(metafor); library(jsonlite); library(gsDesign); library(ldbounds)})
C <- fromJSON("validation/r-hub-live/tsa/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s gsDesign %s ldbounds %s\n", getRversion(), packageVersion("metafor"), packageVersion("gsDesign"), packageVersion("ldbounds")), file = stderr())
yi <- sapply(C$studies, `[[`, "est"); sei <- sapply(C$studies, `[[`, "se"); k <- length(yi)
alpha <- C$alpha; power <- C$power; delta <- C$delta
za <- qnorm(1 - alpha / 2); zb <- qnorm(power)
out <- list()
D2at <- function(j) { re <- rma(yi[1:j], sei = sei[1:j], method = "DL"); fe <- rma(yi[1:j], sei = sei[1:j], method = "FE")
                      (re$se^2 - fe$se^2) / re$se^2 }
for (model in c("FE", "DL")) {
  cm <- cumul(rma(yi, sei = sei, method = model))
  o <- list(za = za, zb = zb)
  for (j in seq_len(k)) {
    o[[paste0("info_", j - 1)]] <- sum(1 / sei[1:j]^2); o[[paste0("mu_", j - 1)]] <- cm$estimate[j]
    o[[paste0("se_", j - 1)]] <- cm$se[j]; o[[paste0("z_", j - 1)]] <- cm$zval[j]
    if (model == "DL") { o[[paste0("tau2_", j - 1)]] <- cm$tau2[j]; o[[paste0("D2_", j - 1)]] <- D2at(j) }
  }
  if (model == "DL") { o$D2 <- D2at(k); o$ris <- (za + zb)^2 / delta^2 / (1 - o$D2) } else o$ris <- (za + zb)^2 / delta^2
  out[[paste0("cum|", model)]] <- o
}
out[["ris|FE_D1.43"]] <- list(ris = (za + zb)^2 / delta^2 * 1.43)
asf_tot <- function(x) 2 - 2 * pnorm(qnorm(1 - alpha / 2) / sqrt(x))
for (g in names(C$grids)) {
  t <- unlist(C$grids[[g]]); ts <- pmin(t, 1)
  inc <- diff(c(0, asf_tot(ts))) / 2
  gb <- tryCatch(gsBound(I = t, trueneg = inc, falsepos = inc, tol = 1e-10, r = 80), error = function(e) NULL)
  lb <- tryCatch(ldBounds(t = ts, t2 = t, iuse = 5, asf = function(x, ...) asf_tot(x), sides = 2), error = function(e) NULL)
  lp <- tryCatch(ldBounds(t = ts, t2 = t, iuse = 1, alpha = alpha, sides = 2), error = function(e) NULL)
  # per-side convention: each side spends the one-sided Lan-DeMets O'Brien-Fleming function at level alpha / 2
  asf_side <- function(x) 2 - 2 * pnorm(qnorm(1 - alpha / 4) / sqrt(x))
  inc_s <- diff(c(0, asf_side(ts)))
  gp <- tryCatch(gsBound(I = t, trueneg = inc_s, falsepos = inc_s, tol = 1e-10, r = 80), error = function(e) NULL)
  if (!is.null(gp) && !is.null(lp)) cat(sprintf("grid %s: ldbounds per-side vs gsBound per-side max |diff| = %.2e (ldbounds' own integration error)\n", g, max(abs(lp$upper.bounds - gp$b))), file = stderr())
  if (!is.null(gb) && !is.null(lb)) cat(sprintf("grid %s: ldbounds total vs gsBound total max |diff| = %.2e\n", g, max(abs(lb$upper.bounds - gb$b))), file = stderr())
  put <- function(nm, v) { if (is.null(v)) list(refused = TRUE) else setNames(as.list(v), paste0("b_", seq_along(v) - 1)) }
  if (g == "g6_over1") next
  out[[paste0("bound|total|", g)]] <- put("gs", if (is.null(gb)) NULL else gb$b)
  out[[paste0("bound|per-side|", g)]] <- put("gp", if (is.null(gp)) NULL else gp$b)
  if (g != "g6_over1") {
    out[[paste0("bound|total_ldbounds|", g)]] <- put("ld", if (is.null(lb)) NULL else lb$upper.bounds)
    out[[paste0("bound|per-side_ldbounds|", g)]] <- put("lp", if (is.null(lp)) NULL else lp$upper.bounds)
  }
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
