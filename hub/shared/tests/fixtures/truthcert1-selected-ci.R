# Offline oracle for Truthcert1's existing Demo 1 (SGLT2_CV_DEATH_HFPEF).
# Inputs copied from Truthcert1/app.min.js; these are demo rows, not a validation
# of the underlying trial records. The browser test checks the page still uses them.
# From the repository root:
# Rscript --vanilla hub/shared/tests/fixtures/truthcert1-selected-ci.R
# No packages are installed or downloaded by this script.
suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(getRversion()) == "4.6.0",
          as.character(packageVersion("metafor")) == "5.2.1")
studies <- data.frame(name=c("EMPEROR-Preserved", "DELIVER"),
  events_t=c(219,231), n_t=c(2997,3131), events_c=c(244,261), n_c=c(2991,3132))
d <- escalc(measure="OR", ai=events_t, n1i=n_t, ci=events_c, n2i=n_c, data=studies)
fits <- lapply(c("z", "adhoc"), function(test) {
  m <- rma(yi, vi, data=d, method="REML", test=test)
  w <- 1/(d$vi + m$tau2)
  q_raw <- sum(w * (d$yi - as.numeric(coef(m)))^2)/(m$k-1)
  q <- max(1, q_raw)
  stopifnot(q_raw < 1)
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
names(fits) <- c("z", "adhoc")
jsonlite::write_json(list(R=as.character(getRversion()),
  metafor=as.character(packageVersion("metafor")),
  source="Truthcert1/app.min.js: DEMO_DATASETS.SGLT2_CV_DEATH_HFPEF (demo inputs)",
  studies=studies, yi=d$yi, vi=d$vi, fits=fits),
  "hub/shared/tests/fixtures/truthcert1-selected-ci.json",
  auto_unbox=TRUE, digits=16, pretty=TRUE)
