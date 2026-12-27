# Reference for rbug-pb-trimfill-tied-effects-row-order.test.mjs (webR: R 4.5.1, metafor 4.8-0, meta 8.3-0).
library(metafor); library(meta)
T6<-list(te=c(0.6,0.9,0.5,0.2,0.7,0.6,0.7,0.2,0.6,0.7,0.4,0.5,-0.4,0.1,0.3,0.4,1,0.6,0.1,0.4,0.7,0.2,0.4),se=c(0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2))
T2<-list(te=c(0.3,1,0.5,0.8,0.6,0.7,-0.1,0.4,0.5,0.5,0.5),se=c(0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2))
T10<-list(te=c(0,0.1,0.3,0.2,1,0.8,0,0.2,0.2,0.2,0.4,1.2,0.6,0.7),se=c(0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2,0.3,0.1,0.2))
T3<-list(te=c(0.6,1,1.2,0.2,1,1.6,1,0.4,1,0.6,0.6,0.2,0.8,0.2),se=c(0.4,0.39,0.29,0.12,0.19,0.25,0.43,0.31,0.43,0.18,0.18,0.27,0.16,0.28))
for (n in c("T6","T2","T10","T3")) { d<-get(n); for (rv in c(FALSE,TRUE)) { te<-if (rv) rev(d$te) else d$te; se<-if (rv) rev(d$se) else d$se
 for (m in c("FE","DL","REML")) { t<-trimfill(rma(te,sei=se,method=m)); cat(n, if (rv) "reversed" else "as entered", "metafor", m, "k0", t$k0, t$side, sprintf("%.6f", t$beta[1]), "
") }
 t<-trimfill(metagen(te,se,method.tau="DL")); cat(n, if (rv) "reversed" else "as entered", "meta DL common", "k0", t$k0, sprintf("%.6f", t$TE.random), "
") } }
