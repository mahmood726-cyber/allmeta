# pc2: compare the page rule (window w) with the real buscarR (Callaghan, GitHub mcallaghan/buscarR, R/buscar.R sourced unchanged).
# calculate_h0() returns only min over all trailing windows; a shim around phyper() records the whole vector so the window-w value can be read.
# Usage: BUSCAR=<path to buscar.R> Rscript pc2_buscar_check.R <r_stop.json from pc2_stop_check.R>
suppressMessages(library(jsonlite))
source(Sys.getenv("BUSCAR"))
rec <- NULL
phyper <- function(...) { v <- stats::phyper(...); rec <<- v; v }
C <- fromJSON(commandArgs(TRUE)[1], simplifyVector = FALSE)
out <- list(); same <- 0; maxd <- 0; nst <- 0
for (c in C) {
  lab <- unlist(c$labels); N <- c$N; n <- if (is.null(c$R$n)) length(lab) else c$R$n
  df <- data.frame(relevant = lab, seen = c(rep(1, n), rep(0, N - n)))
  if (n >= N) { cat(sprintf('case %d: stop at n = N = %d; buscarR refuses (needs unseen documents), skipped\n', c$id, N)); next }
  pmin <- calculate_h0(df, recall_target = c$target, seen_docs = n)
  pw <- rec[c$w]; alpha <- 1 - c$conf
  page_p <- if (is.null(c$R$p)) NA else c$R$p
  d <- if (is.na(page_p)) NA else abs(pw - page_p)
  if (!is.na(d)) { nst <- nst + 1; maxd <- max(maxd, d) }
  out[[length(out) + 1]] <- data.frame(id = c$id, N = N, T = c$target, conf = c$conf, w = c$w, n_eval = n,
     page_stopped = !is.na(page_p), p_page = page_p, p_buscar_window_w = pw, abs_diff = d,
     p_buscar_min_all_windows = pmin, buscar_min_window = which.min(rec),
     buscar_would_stop = pmin < alpha)
}
R <- do.call(rbind, out); print(R, digits = 4, row.names = FALSE)
cat(sprintf("\nstopped cases compared: %d; max |p_page - p_buscarR(window w)| = %.3g\n", nst, maxd))
cat(sprintf("buscarR (min over all windows) would stop in %d / %d stopped-by-page cases; page-not-stopped cases where buscarR would stop: %d\n",
  sum(R$buscar_would_stop & R$page_stopped), sum(R$page_stopped), sum(R$buscar_would_stop & !R$page_stopped)))
