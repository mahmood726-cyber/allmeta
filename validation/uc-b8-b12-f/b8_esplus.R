# B8: converter "From study data" panel (ES-plus, all 38 measures) vs metafor::escalc, fresh R run.
suppressMessages({library(jsonlite); library(metafor)})
cat("R", as.character(getRversion()), "| metafor", as.character(packageVersion("metafor")), "\n")
pg <- fromJSON("b8_esplus_page.json", simplifyVector=FALSE)
argmap <- function(m, i) {
  a <- i[!vapply(i, is.null, TRUE)]
  if (m %in% c("PR","PLN","PLO","PRZ","PAS","PFT")) return(list(xi=a$xi, ni=a$ni))
  if (m %in% c("COR","ZCOR")) return(list(ri=a$ri, ni=a$ni))
  if (m %in% c("MNLN","CVLN")) return(list(mi=a$mi, sdi=a$sdi, ni=a$ni))
  if (m == "SDLN") return(list(sdi=a$sdi, ni=a$ni))
  if (m %in% c("IR","IRLN","IRS","IRFT")) return(list(xi=a$xi, ti=a$ti))
  a
}
res <- list(); 
for (m in names(pg)) {
  x <- pg[[m]]; a <- argmap(m, x$inputs)
  if (m == "SMD1") a$sd1i <- 1.9   # SMD1 uses only sd2i; sd1i is ignored by escalc but required to be present
  e <- do.call(escalc, c(list(measure=m), a))
  pr <- setNames(vapply(x$rows[[1]], function(z) as.numeric(z[[2]]), 0), vapply(x$rows[[1]], function(z) z[[1]], ""))
  yi <- as.numeric(e$yi); vi <- as.numeric(e$vi); se <- sqrt(vi)
  rv <- c(yi=yi, sei=se, vi=vi, ci.lb=yi-qnorm(.975)*se, ci.ub=yi+qnorm(.975)*se)
  d <- abs(pr[names(rv)] - rv)
  res[[m]] <- data.frame(measure=m, yi_page=pr[["yi"]], yi_R=yi, vi_page=pr[["vi"]], vi_R=vi, max_absdiff_all5=max(d), 
                         max_reldiff=max(d/pmax(abs(rv),1e-12)))
}
R <- do.call(rbind, res); rownames(R) <- NULL
print(R, digits=10)
cat("\nmeasures compared:", nrow(R), "\n")
cat("max abs diff over every yi, sei, vi, ci.lb, ci.ub:", format(max(R$max_absdiff_all5), digits=3), "\n")
cat("measures with max abs diff > 1e-9:", paste(R$measure[R$max_absdiff_all5 > 1e-9], collapse=", "), "\n")
