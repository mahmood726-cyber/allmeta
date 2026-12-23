# B4 component-nma (multi-arm panel) vs netmeta::discomb on the smoking-cessation contrasts
suppressMessages({library(netmeta)})
cat(R.version.string, "| netmeta", as.character(packageVersion("netmeta")), "\n")
d <- read.table("smoking_cnma.txt", sep="|", header=TRUE, strip.white=TRUE, stringsAsFactors=FALSE)
pg <- read.csv("cnma_page.csv", stringsAsFactors=FALSE, colClasses="character"); for (cc in c("estimate","se","lower","upper","z","p")) suppressWarnings(pg[[cc]] <- as.numeric(pg[[cc]]))
fit <- function(lab, inactive) {
  dd <- d; dd$treat1 <- lab(dd$treat1); dd$treat2 <- lab(dd$treat2)
  discomb(TE=dd$TE, seTE=dd$seTE, treat1=dd$treat1, treat2=dd$treat2, studlab=dd$study, inactive=inactive)
}
# (1) the call exactly as the page prints it (inactive = "a") on lower-case labels
dc <- fit(tolower, "a")
# (2) capital labels as typed on the page, inactive "A"
dC <- fit(identity, "A")
# (3) capital labels with the printed inactive = "a": does the call the page prints work on the data as typed?
r3 <- try(fit(identity, "a"), silent=TRUE)
cat("(3) capital-letter data + inactive=\"a\" (the printed call):", if (inherits(r3,"try-error")) paste("ERROR:", conditionMessage(attr(r3,"condition"))) else paste("ran; max |diff| of random component effects vs inactive=\"A\" fit:", format(max(abs(r3$Comp.random - dC$Comp.random)),digits=3)), "\n")
cmp <- NULL
add <- function(q, p, r, tol) cmp <<- rbind(cmp, data.frame(quantity=q, page=p, R=r, absdiff=abs(p-r), tol=tol, ok=abs(p-r)<=tol))
for (m in c("common","random")) {
  pm <- pg[pg$model==m & pg$type=="component",]
  # field names differ by netmeta version
  est <- if (m=="common") dc$Comp.common else dc$Comp.random
  se  <- if (m=="common") dc$seComp.common else dc$seComp.random
  lo  <- if (m=="common") dc$lower.Comp.common else dc$lower.Comp.random
  up  <- if (m=="common") dc$upper.Comp.common else dc$upper.Comp.random
  p   <- if (m=="common") dc$pval.Comp.common else dc$pval.Comp.random
  for (i in seq_len(nrow(pm))) {
    nm <- pm$name[i]; k <- which(tolower(dc$comps)==nm)
    add(paste(m,nm,"est"), pm$estimate[i], est[k], 1e-9)
    add(paste(m,nm,"se"),  pm$se[i], se[k], 1e-9)
    add(paste(m,nm,"lower"), pm$lower[i], lo[k], 1e-9)
    add(paste(m,nm,"upper"), pm$upper[i], up[k], 1e-9)
    add(paste(m,nm,"p"), pm$p[i], p[k], 1e-9)
  }
}
st <- function(key) pg$estimate[pg$type=="statistic" & pg$name==key]
add("Q.additive", st("Q_additive"), dc$Q.additive, 1e-9)
add("df.Q.additive", st("df_Q_additive"), dc$df.Q.additive, 0)
add("tau2", st("tau2"), dc$tau^2, 1e-9)
add("I2", st("I2"), dc$I2, 1e-9)
add("Q.standard", st("Q_standard"), dc$Q.standard, 1e-9)
add("df.Q.standard", st("df_Q_standard"), dc$df.Q.standard, 0)
add("Q.diff", st("Q_diff"), dc$Q.diff, 1e-9)
add("k", st("k"), dc$k, 0); add("m", st("m"), dc$m, 0); add("n", st("n"), dc$n, 0); add("d", st("d"), dc$d, 0); add("c", st("c"), dc$c, 0)
print(cmp, digits=10, row.names=FALSE)
cat(sprintf("AGREE %d/%d  max abs diff = %.3g\n", sum(cmp$ok), nrow(cmp), max(cmp$absdiff)))
# case: capital-label fit equals lower-case fit?
cat("capital-label fit vs lower-case fit, max |diff| in random component effects:",
    format(max(abs(dC$Comp.random - dc$Comp.random)), digits=3), "; names:", paste(dC$comps, collapse=","), "\n")
