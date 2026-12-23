# pc2 R comparison, step 3: metafor::rma(mods=~high, test="knha"/"adhoc") and robvis::rob_summary(weighted=TRUE) vs page output.
suppressMessages({library(metafor); library(robvis); library(jsonlite); library(ggplot2)})
dir <- commandArgs(TRUE)[1]
pg <- fromJSON(file.path(dir, "page_out.json"), simplifyVector = FALSE)
cat("metafor", as.character(packageVersion("metafor")), " robvis", as.character(packageVersion("robvis")), "\n")
res <- list(); maxc <- 0; maxb <- 0; rows <- list()
for (id in 1:5) {
  d <- read.csv(file.path(dir, paste0("ds", id, ".csv")), check.names = FALSE)
  for (meth in c("DL","REML")) {
    P <- pg[[as.character(id)]][[meth]]
    # weights: tau2 from the all-studies fit, w = 1/(vi + tau2)
    f0 <- rma(yi, vi, data = d, method = meth, control = list(threshold = 1e-12, tau2.max = 100, maxiter = 1000))
    w <- 1/(d$vi + f0$tau2)
    wdiff <- max(abs(w - unlist(P$weights))/w); tdiff <- abs(f0$tau2 - P$tau2)
    for (ct in c("rest","low")) for (fl in c(FALSE,TRUE)) {
      key <- paste0(ct, if (fl) "_floor" else ""); pc <- P$contrast[[key]]
      dd <- d; dd$high <- as.numeric(dd$Overall == "High")
      if (ct == "low") dd <- dd[dd$Overall %in% c("Low","High"), ]
      if (is.null(pc)) { rows[[length(rows)+1]] <- data.frame(ds=id, meth=meth, key=key, note="page: not estimable; R n/nHigh/nRef=", n=nrow(dd), nH=sum(dd$high), diff=NA); next }
      f <- tryCatch(rma(yi, vi, mods = ~ high, data = dd, method = meth, test = if (fl) "adhoc" else "knha", control = list(threshold = 1e-12, tau2.max = 100, maxiter = 1000)), error = function(e) e)
      if (inherits(f, "error")) { rows[[length(rows)+1]] <- data.frame(ds=id, meth=meth, key=key, note=paste("R error:", conditionMessage(f)), n=nrow(dd), nH=sum(dd$high), diff=NA); next }
      cmp <- c(delta = f$beta[2] - pc$delta, se = f$se[2] - pc$se, tau2 = f$tau2 - pc$tau2, p = f$pval[2] - pc$p,
               ciLo = f$ci.lb[2] - pc$ciLo, ciHi = f$ci.ub[2] - pc$ciHi, t = f$zval[2] - pc$t)
      rows[[length(rows)+1]] <- data.frame(ds=id, meth=meth, key=key, note=sprintf("R delta=%.6f se=%.6f p=%.6f | page delta=%.6f se=%.6f p=%.6f", f$beta[2], f$se[2], f$pval[2], pc$delta, pc$se, pc$p), n=nrow(dd), nH=sum(dd$high), diff=max(abs(cmp)))
    }
    # robvis weighted bars
    rv <- d[, c("Study","D1","D2","D3","D4","D5","Overall")]; rv$Weight <- w
    p <- rob_summary(rv, tool = "ROB2", overall = TRUE, weighted = TRUE)
    bd <- p$data
    if (id == 1 && meth == "DL") { cat("robvis plot data columns:", names(bd), "\n"); print(head(bd)) }
    cat(sprintf("ds%d %s: tau2 diff %.2e, weight rel diff %.2e\n", id, meth, tdiff, wdiff))
    # rendered bar heights (ggplot_build) -> shares by domain x judgement
    b <- ggplot_build(p)$data[[1]]; b$dom <- levels(bd$domain)[b$x]
    tot <- tapply(bd$Weights, list(as.character(bd$domain), as.character(bd$judgement)), sum); 
    cols <- unique(b$fill); jt <- sapply(cols, function(cl) sum(b$count[b$fill == cl]))
    jj <- tapply(bd$Weights, as.character(bd$judgement), sum)
    cmap <- sapply(names(jj), function(j) cols[which.min(abs(jt - jj[j]))]); 
    lab <- c(l="low", s="some", h="high", n="unclear")
    dn2 <- c("Bias arising from the randomization process"="D1","Bias due to deviations from intended interventions"="D2","Bias due to missing outcome data"="D3","Bias in measurement of the outcome"="D4","Bias in selection of the reported result"="D5","Overall risk of bias"="Overall")
    md <- 0; md_raw <- 0; ncell <- 0
    for (dm in names(dn2)) {
      bb <- b[b$dom == dm, ]; Ptab <- if (dn2[dm] == "Overall") P$overall else Filter(function(x) x$name == dn2[dm], P$perDomain)[[1]]$share
      for (j in names(lab)) {
        # robvis draws "No information" as a grey50 bar (judgement NA in p$data), kept in the denominator
        v <- if (j == "n") sum(bb$count[bb$fill == "grey50"]) / sum(bb$count) else if (j %in% names(cmap)) { cl <- cmap[j]; sum(bb$count[bb$fill == cl]) / sum(bb$count) } else 0
        pv <- Ptab[[lab[j]]]
        pv_rn <- pv
        md_raw <- max(md_raw, abs(v - pv)); md <- max(md, abs(v - pv_rn)); ncell <- ncell + 1
      }
      # page-only categories robvis lacks: na must be 0
      md <- max(md, abs(Ptab[["na"]]))
    }
    cat(sprintf("   bars: %d domain x category cells, max |robvis bar - page share| = %.2e raw (%.2e kept for compat)\n", ncell, md_raw, md))
    maxb <- max(maxb, md)
    res[[paste(id, meth)]] <- list(p = p, bd = bd, w = w, P = P)
  }
}
saveRDS(res, file.path(dir, "res.rds"))
tab <- do.call(rbind, rows); print(tab[, c("ds","meth","key","n","nH","diff")], row.names = FALSE)
cat("max bar diff over all datasets/methods:", maxb, "\n"); cat("max contrast |diff| over all estimable cells:", max(tab$diff, na.rm = TRUE), "\n")
print(tab[is.na(tab$diff), ], row.names = FALSE)
