# multivariate-outcomes/tests/metafor-nonpsd-check.R
# Fits rma.mv(struct = "UN") with one correlation fixed at metafor's profile bound and prints the smallest eigenvalue of
# metafor's G there (negative = not positive semi-definite). Usage: Rscript --vanilla metafor-nonpsd-check.R fixtures/oracle.json
# Output on R 4.6.0, metafor 5.2.1: E1 REML rho 3 = -0.467769 min eig G = -0.02126; C3 ML rho 2 = 0.3532926 min eig G = -0.0001463
suppressMessages({ library(metafor); library(jsonlite); library(Matrix) })
O <- fromJSON(commandArgs(trailingOnly = TRUE)[1], simplifyVector = FALSE)
toNum <- function(v) vapply(v, function(z) if (is.null(z)) NA_real_ else as.numeric(z), 0)
get <- function(grp,id){ L<-O[[grp]]; if (!is.null(names(L)) && id %in% names(L)) L[[id]] else Filter(function(d) identical(d$id,id), L)[[1]] }
long_of <- function(d) { p <- length(d$outcomes); rows <- list(); Vb <- list()
  for (i in seq_along(d$studies)) { s <- d$studies[[i]]; y <- toNum(s$y); S <- matrix(NA_real_, p, p)
    for (a in 1:p) S[a, ] <- toNum(s$S[[a]]); o <- which(!is.na(y)); if (!length(o)) next
    rows[[length(rows)+1]] <- data.frame(study=i, outcome=factor(unlist(d$outcomes)[o], levels=unlist(d$outcomes)), yi=y[o])
    Vb[[length(Vb)+1]] <- S[o,o,drop=FALSE] }
  list(dat=do.call(rbind,rows), V=as.matrix(bdiag(Vb))) }
chk <- function(grp,id,method,m,x){
  d <- get(grp,id); L <- long_of(d)
  full <- rma.mv(yi, L$V, mods=~0+outcome, random=~outcome|study, struct="UN", method=method, data=L$dat)
  rr <- rep(NA_real_, length(full$rho)); rr[m] <- x
  fx <- rma.mv(yi, L$V, mods=~0+outcome, random=~outcome|study, struct="UN", method=method, data=L$dat, rho=rr, control=list(rel.tol=1e-10))
  ev <- eigen(fx$G, only.values=TRUE)$values
  cat(id, method, "rho", m, "=", x, " dev =", round(2*(logLik(full)-logLik(fx)),4), " min eig G =", signif(min(ev),4), " rho:", round(fx$rho,4), "\n")
}
chk("edges","E1","REML",3,-0.467769037955208)
chk("datasets","C3","ML",2,0.353292558017217)
