library(metafor)
set.seed(7)
n <- 36; st <- rep(1:12, each=3); sp <- sample(1:6, n, TRUE); x <- round(rnorm(n),3)
u <- rnorm(12,0,.3)[st]; w <- rnorm(6,0,.2)[sp]
vi <- round(runif(n,.02,.08),4); yi <- round(.2 + .1*x + u + w + rnorm(n,0,sqrt(vi)),4)
d1 <- data.frame(study=st, species=sp, x=x, yi=yi, vi=vi)
d2 <- dat.konstantopoulos2011; d2$study <- d2$district; d2$school <- d2$school
fmt <- function(v) paste(format(v, digits=15, trim=TRUE), collapse=",")
js <- function(name, d, rand, mods, clcol) {
  f <- if (mods) as.formula("~ year") else NULL
  res <- if (name=="crossed") rma.mv(yi, vi, mods=~x, random=list(~1|study, ~1|species), data=d)
         else rma.mv(yi, vi, mods=~year, random=~1|district/school, data=d)
  cl <- d[[clcol]]
  cd <- cooks.distance(res, cluster=cl); db <- dfbetas(res, cluster=cl)
  cols <- if (name=="crossed") c("study","species") else c("district","school")
  cat(sprintf('"%s":{"yi":[%s],"vi":[%s],"cols":{%s},"mod":%s,"modname":"%s","terms":"%s","cluster":"%s","ids":[%s],"cook":[%s],"dfbetas":[%s]}', name, fmt(d$yi), fmt(d$vi),
    paste(sprintf('"%s":[%s]', cols, sapply(cols, function(cn) paste(sprintf('"%s"', d[[cn]]), collapse=","))), collapse=","),
    paste0("[", fmt(if (name=="crossed") d$x else d$year), "]"), if (name=="crossed") "x" else "year",
    if (name=="crossed") "study,species" else "district/school", clcol, paste(sprintf('"%s"', names(cd)), collapse=","), fmt(cd),
    paste(sprintf("[%s]", apply(db, 1, fmt)), collapse=",")))
}
cat("REF{"); js("crossed", d1, NULL, TRUE, "study"); cat(","); js("nested_mod", d2, NULL, TRUE, "district"); cat("}\n")
