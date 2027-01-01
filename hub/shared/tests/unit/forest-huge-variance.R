# Run from repository root; independent equal-variance Q-profile inversion.
library(jsonlite)
y <- c(-2,0,4)*1e75; v <- 1e150; ss <- sum((y-mean(y))^2)
out <- list(R=R.version.string, input=list(y=y,se=rep(sqrt(v),3)),
 mu=mean(y), tau2=ss/2-v, se=sqrt(ss/6),
 tau2Lo=ss/qchisq(.975,2)-v, tau2Hi=ss/qchisq(.025,2)-v)
write_json(out,'hub/shared/tests/unit/forest-huge-variance.json',digits=16,pretty=TRUE,auto_unbox=TRUE)
