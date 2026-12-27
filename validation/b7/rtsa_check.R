# RTSA (CRAN) on the same 14 magnesium trials; compares with page values. RTSA spends alpha PER SIDE (different convention) so a boundary difference is expected.
suppressPackageStartupMessages(library(RTSA)); suppressPackageStartupMessages(library(metafor))
cat(R.version.string,"| RTSA",as.character(packageVersion("RTSA")),"\n")
d <- dat.egger2001[1:14,]
dd <- data.frame(study=d$study, eI=d$ai, nI=d$n1i, eC=d$ci, nC=d$n2i)
dd$study <- make.unique(as.character(dd$study))
print(args(RTSA::RTSA))
r <- tryCatch(RTSA::RTSA(type="analysis", data=dd, outcome="OR", mc=0.75, side=2, alpha=0.05, beta=0.2, es_alpha="esOF", futility="none", random_adj="D2", random=TRUE),
              error=function(e) {cat("RTSA error:",conditionMessage(e),"\n"); NULL})
if(!is.null(r)) { print(names(r)); print(r) }

cat("\n\n==== second run: inverse-variance weights, DL random effects (closest to the page's model) ====\n")
r2 <- tryCatch(RTSA::RTSA(type="analysis", data=dd, outcome="OR", mc=0.75, side=2, alpha=0.05, beta=0.2, es_alpha="esOF", futility="none", random_adj="D2", weights="IV", re_method="DL", zero_adj=0.5),
              error=function(e) {cat("RTSA error:",conditionMessage(e),"\n"); NULL})
if(!is.null(r2)) { print(r2$results); print(r2$ris); print(r2$bounds) }
