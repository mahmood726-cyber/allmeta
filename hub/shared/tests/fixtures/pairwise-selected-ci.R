# Offline oracle for the linked Pairwiseai bundle's Demo 1, as stored in the page.
# These are demo inputs, not an independent validation of the trial records.
# Run from the repository root with metafor 5.2-1 and jsonlite installed.
library(metafor)
stopifnot(as.character(packageVersion("metafor")) == "5.2.1")
studies <- data.frame(name=c("EMPEROR-Preserved", "DELIVER"),
  events_t=c(219,231), n_t=c(2997,3131), events_c=c(244,261), n_c=c(2991,3132))
d <- escalc(measure="OR", ai=events_t, n1i=n_t, ci=events_c, n2i=n_c, data=studies)
fits <- lapply(c("z", "adhoc"), function(test) {
  m <- rma(yi, vi, data=d, method="REML", test=test)
  w <- 1/(d$vi + m$tau2)
  q_raw <- sum(w * (d$yi - as.numeric(coef(m)))^2)/(m$k-1)
  q <- max(1, q_raw)
  if (test == "adhoc") {
    se <- sqrt(q/sum(w))
    bounds <- as.numeric(coef(m)) + c(-1,1)*qt(.975,m$k-1)*se
    stopifnot(max(abs(bounds-c(m$ci.lb,m$ci.ub))) < 1e-12,
              abs(se-m$se) < 1e-12)
  }
  list(test=test, theta=as.numeric(coef(m)), se=m$se, ci_lower=m$ci.lb,
    ci_upper=m$ci.ub, p_value=m$pval, statistic=m$zval,
    tau2=m$tau2, q_raw=q_raw, q=q, df=m$k-1)
})
# Inspect the installed implementation, not a remembered definition of adhoc.
src <- deparse(metafor::rma.uni)
i <- grep('if (test == "adhoc")', src, fixed=TRUE)
cat(paste(src[seq(i, i+2)], collapse="\n"), "\n")
names(fits) <- c("z", "adhoc")
jsonlite::write_json(list(metafor=as.character(packageVersion("metafor")),
  studies=studies, yi=d$yi, vi=d$vi, fits=fits),
  "hub/shared/tests/fixtures/pairwise-selected-ci.json", auto_unbox=TRUE, digits=16, pretty=TRUE)
print(fits)
