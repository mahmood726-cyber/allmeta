# Reference for rbug-pb-limit-reml-refit-unit-note.test.mjs. Run in webR (R 4.5.1, metasens 1.5-3, meta 8.3-0, metafor 4.8-0).
# te/se: the 12 studies of the test; teE/seE and teC/seC: two further sets used while exploring.
te<-c(0.514,0.087,0.006,0.289,0.117,0.41,0.296,0.075,0.137,0.322,0.361,0.034); se<-c(0.255,0.265,0.242,0.114,0.283,0.388,0.151,0.109,0.388,0.06,0.158,0.068)
teE<-c(0.566,0.258,0.208,0.939,0.981,1.048,-0.086,0.288,-0.931,0.667,0.138,0.429,0.014,0.434,-0.115,0.95,0.364,1.265,0.288,0.627,1.151,0.034,0.578,0.77,0.138,-0.723,0.028,0.167,1.121,0.145,0.894,1.446,1.288,0.299,0.438,-0.967,0.577,0.14,-0.022,0.284); seE<-c(0.229,0.138,0.287,0.227,0.183,0.324,0.341,0.425,0.203,0.242,0.346,0.445,0.309,0.197,0.378,0.319,0.158,0.121,0.065,0.388,0.286,0.064,0.263,0.06,0.444,0.353,0.106,0.298,0.427,0.105,0.174,0.347,0.431,0.218,0.196,0.208,0.429,0.21,0.072,0.387)
teC<-c(-0.945,-0.245,-0.315,-0.527,-1.253,-0.993,-0.486,-0.452,0.002,-0.676,-0.426,-0.319,0.528,0.156,-0.503,0.104,-0.479,-0.194,-0.353,-0.642,-1.046,-0.22,0.009,-0.907,-1.364); seC<-c(0.27,0.378,0.179,0.301,0.385,0.299,0.401,0.269,0.257,0.415,0.084,0.16,0.35,0.274,0.07,0.347,0.134,0.386,0.216,0.431,0.385,0.383,0.126,0.185,0.345)
library(meta); library(metasens)
f <- function(te,se,c,drop) { r <- tryCatch({l <- limitmeta(metagen(te[-drop]*c, se[-drop]*c, method.tau="DL")); sprintf("ok %.10g se %.10g", l$TE.adjust/c, l$seTE.adjust/c)}, error=function(e) paste("ERR", conditionMessage(e))); cat("c=",c," drop=",drop," ",r,"\n") }
for (c in c(1e-4,1e-2,1,10,1e3,1e6)) for (d in c(1,2,10,11)) f(te,se,c,d)
for (c in c(1,1e6)) for (d in c(2,3,4)) f(teE,seE,c,d)
# full data
for (c in c(1e-4,1,1e6)) { r <- tryCatch({l <- limitmeta(metagen(te*c, se*c, method.tau="DL")); sprintf("ok %.10g", l$TE.adjust/c)}, error=function(e) paste("ERR", conditionMessage(e))); cat("full c=",c,r,"\n") }
