# B10 nmi page vs R: per study metafor::rma(yi, vi, mods=~x, method="FE") predicted at x*=0.511, then netmeta (common + DL random).
# The interpolation step is metafor; the network step is netmeta. (The authors' NMI_Functions.R is exercised by the repo's stored fixture, not here.)
suppressMessages({library(metafor); library(netmeta); library(jsonlite)})
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "| netmeta", as.character(packageVersion("netmeta")), "\n")
pg <- fromJSON("nmi_page.json")
L <- read.csv("nmi_B1.csv", header=FALSE, strip.white=TRUE)
te <- se <- numeric(nrow(L))
for (i in 1:nrow(L)) { x <- c(L[i,4], L[i,7]); y <- c(L[i,5], L[i,8]); s <- c(L[i,6], L[i,9])
  f <- rma(y, sei=s, mods=~x, method="FE"); p <- predict(f, newmods=0.511); te[i] <- p$pred; se[i] <- p$se }
nm <- netmeta(te, se, L[,3], L[,2], L[,1], common=TRUE, random=TRUE, method.tau="DL", reference.group="A")
res <- NULL; add <- function(q,p,r) res <<- rbind(res, data.frame(quantity=q, page=p, R=r, absdiff=abs(p-r), ok=abs(p-r)<=1e-9))
for (m in c("fe","re")) { TEm <- if (m=="fe") nm$TE.common else nm$TE.random; SEm <- if (m=="fe") nm$seTE.common else nm$seTE.random
  for (k in seq_len(nrow(pg[[m]]$contrasts))) { c1 <- pg[[m]]$contrasts[k,]
    add(paste(m,"est",c1$to,"vs",c1$from), c1$est, TEm[c1$to, c1$from]); add(paste(m,"se",c1$to,"vs",c1$from), c1$se, SEm[c1$to, c1$from]) } }
add("tau2 (DL)", pg$re$tau2, nm$tau2); add("Q common", pg$fe$Q, nm$Q); add("df", pg$fe$df, nm$df.Q)
options(width=200); print(res, digits=12, row.names=FALSE); cat(sprintf("AGREE %d/%d (tolerance 1e-9)\n", sum(res$ok), nrow(res)))
