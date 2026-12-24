library(meta); library(metasens); library(metafor)
# Reference for rbug-pb-b-limit-ma.test.mjs. webR: R 4.5.1, metasens 1.5-3, meta 8.3-0, metafor 4.8-0.
# Data sets dA..dE are the sets A..E of rbug-pb-b-limit-ma.json. Output lines: LIMIT / ADJ / DEL2 / EXCL2.
dA<-list(te=c(0.514,0.087,0.006,0.289,0.117,0.41,0.296,0.075,0.137,0.322,0.361,0.034),se=c(0.255,0.265,0.242,0.114,0.283,0.388,0.151,0.109,0.388,0.06,0.158,0.068))
dB<-list(te=c(0.406,1.299,0.436,0.278,0.965,0.352,0.571,0.553),se=c(0.299,0.409,0.093,0.271,0.36,0.069,0.377,0.168))
dC<-list(te=c(-0.945,-0.245,-0.315,-0.527,-1.253,-0.993,-0.486,-0.452,0.002,-0.676,-0.426,-0.319,0.528,0.156,-0.503,0.104,-0.479,-0.194,-0.353,-0.642,-1.046,-0.22,0.009,-0.907,-1.364),se=c(0.27,0.378,0.179,0.301,0.385,0.299,0.401,0.269,0.257,0.415,0.084,0.16,0.35,0.274,0.07,0.347,0.134,0.386,0.216,0.431,0.385,0.383,0.126,0.185,0.345))
dD<-list(te=c(0.258,0.344,0.61,0.13,0.602),se=c(0.384,0.248,0.16,0.054,0.249))
dE<-list(te=c(0.566,0.258,0.208,0.939,0.981,1.048,-0.086,0.288,-0.931,0.667,0.138,0.429,0.014,0.434,-0.115,0.95,0.364,1.265,0.288,0.627,1.151,0.034,0.578,0.77,0.138,-0.723,0.028,0.167,1.121,0.145,0.894,1.446,1.288,0.299,0.438,-0.967,0.577,0.14,-0.022,0.284),se=c(0.229,0.138,0.287,0.227,0.183,0.324,0.341,0.425,0.203,0.242,0.346,0.445,0.309,0.197,0.378,0.319,0.158,0.121,0.065,0.388,0.286,0.064,0.263,0.06,0.444,0.353,0.106,0.298,0.427,0.105,0.174,0.347,0.431,0.218,0.196,0.208,0.429,0.21,0.072,0.387))
o <- function(...) cat(paste(..., sep="\t"), "\n")
for (n in c("dA","dB","dC","dD","dE")) { d <- get(n)
  for (c in c(1, 0.01)) {
    r <- tryCatch({ m <- metagen(d$te*c, d$se*c, method.tau="DL"); l <- limitmeta(m)
      sprintf("%.15g\t%.15g\t%.15g\t%.15g\t%.15g\t%.15g\t%.15g\t%.15g\t%.15g\t%.15g\t%.15g", l$TE.adjust/c, l$seTE.adjust/c, l$Q.small, l$Q.resid, l$G.squared, l$alpha.r, l$beta.r/c, m$tau2/c^2, l$Q, pchisq(l$Q.small,1,lower.tail=FALSE), pchisq(l$Q.resid,l$k-2,lower.tail=FALSE)) }, error=function(e) paste0("ERR\t", conditionMessage(e)))
    o("LIMIT", n, c, r)
    for (a in c("betalim","mulim")) { r <- tryCatch({ l <- limitmeta(metagen(d$te*c, d$se*c, method.tau="REML", control=list(threshold=1e-12, maxiter=10000)), method.adjust=a); sprintf("%.15g\t%.15g", l$TE.adjust/c, l$seTE.adjust/c) }, error=function(e) paste0("ERR\t", conditionMessage(e))); o("ADJ", n, c, a, r) }
  }
  # one row deleted vs the same row marked excluded / NA
  r <- tryCatch({ l <- limitmeta(metagen(d$te[-2]*0.01, d$se[-2]*0.01, method.tau="DL")); sprintf("%.15g\t%.15g", l$TE.adjust/0.01, l$seTE.adjust/0.01) }, error=function(e) paste0("ERR\t", conditionMessage(e))); o("DEL2", n, r)
  r <- tryCatch({ l <- limitmeta(metagen(d$te*0.01, d$se*0.01, method.tau="DL", exclude=2)); sprintf("%.15g\t%.15g\t%d", l$TE.adjust/0.01, l$seTE.adjust/0.01, l$k) }, error=function(e) paste0("ERR\t", conditionMessage(e))); o("EXCL2", n, r)
}
