# Independent closed forms; run from repository root with R 4.6.0.
# All rows are numerical diagnostic fixtures, not clinical study records.
library(jsonlite)
pool <- function(y, v, tau2) {
  w <- 1/(v+tau2); mu <- sum(w*y)/sum(w); se <- sqrt(1/sum(w))
  list(tau2=tau2, theta=mu, se=se, ci_lower=mu-qnorm(.975)*se, ci_upper=mu+qnorm(.975)*se)
}
eb <- pool(c(-100,0,100), c(1,1,1), var(c(-100,0,100))-1)
y <- c(0,10); v <- c(1e-20,1)
dl <- pool(y,v,max(0,(diff(y)^2-sum(v))/2)); dl$C <- 2/sum(v)
dl$I2 <- 100*dl$tau2/(dl$tau2+sum(v)/2)
# An incomplete row has no OR: it must be refused or explicitly omitted.
# The complete rows are included only as a comparator, not a replacement for the input.
ev <- c(20,30); yc <- log(ev*90/((100-ev)*10)); vc <- 1/ev+1/(100-ev)+1/10+1/90
complete <- pool(yc,vc,max(0,(diff(yc)^2-sum(vc))/2))
out <- list(R=R.version.string, EB=eb, DL=dl, missing=list(events_t=NA,valid=FALSE,complete_only=complete),
            ordinary=pool(c(0,2),c(1,1),1), zero=pool(c(0,0),c(1,1),0), singleton=pool(2,4,0))
write_json(out,'hub/shared/tests/unit/pairwise-h005-h007-reference.json',digits=16,auto_unbox=TRUE,pretty=TRUE,na='null')
print(out)
