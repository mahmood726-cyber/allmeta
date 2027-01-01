# Rmpfr, 256-bit closed-form two-complete-study REML; default rma.mv is not an oracle here.
library(Rmpfr); library(jsonlite)
m <- function(x) mpfr(x,256)
y1 <- m(c('0','-1e-10')); y2 <- m(c('10','-5'))
V1 <- rbind(m(c('1e-20','0')),m(c('0','4e-20'))); V2 <- rbind(m(c('1','0')),m(c('0','4')))
inv2 <- function(A) { B<-A; B[1,1]<-A[2,2]; B[2,2]<-A[1,1]; B[1,2]<- -A[1,2]; B[2,1]<- -A[2,1]; B/(A[1,1]*A[2,2]-A[1,2]*A[2,1]) }
d <- y2-y1; D <- V1+V2; s <- as.vector(t(d)%*%inv2(D)%*%d)
S <- (1-1/s)*tcrossprod(d)/2; A <- V1+S; B <- V2+S
C <- inv2(inv2(A)+inv2(B)); mu <- C%*%(inv2(A)%*%y1+inv2(B)%*%y2)
out <- list(R=R.version.string, precision_bits=256,mu=asNumeric(mu),se=asNumeric(sqrt(c(C[1,1],C[2,2]))),
 Sigma=lapply(1:2,function(i)asNumeric(S[i,])),cov=lapply(1:2,function(i)asNumeric(C[i,])))
write_json(out,'hub/shared/tests/unit/multi-outcome-dominant.json',digits=16,pretty=TRUE,auto_unbox=TRUE)
