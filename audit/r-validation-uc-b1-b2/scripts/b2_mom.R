# INDEPENDENT R IMPLEMENTATION, NOT A PACKAGE: Cheung-style iterated moment estimator described in
# multilevel-ma/index.html comments (no R package implements this exact iteration). Written from the algorithm text.
suppressMessages(library(metadat)); options(digits=10)
d<-dat.assink2016; y<-d$yi; s2<-d$vi; st<-d$study; ids<-unique(st)
dl<-function(m,w,df){sw<-sum(w);mu<-sum(w*m)/sw;Q<-sum(w*(m-mu)^2);if(df>0) max(0,(Q-df)/(sw-sum(w^2)/sw)) else 0}
# init
sp<-sapply(ids,function(i){k<-st==i;w<-1/s2[k];c(m=sum(w*y[k])/sum(w),w=sum(w))})
ts<-dl(sp["m",],sp["w",],length(ids)-1)
tw<-mean(sapply(ids,function(i){k<-st==i;if(sum(k)<2) return(NA);w<-1/s2[k];m<-sum(w*y[k])/sum(w);Q<-sum(w*(y[k]-m)^2);df<-sum(k)-1;max(0,(Q-df)/(sum(w)-sum(w^2)/sum(w)))}),na.rm=TRUE)
for(it in 1:30){
  sm<-sapply(ids,function(i){k<-st==i;w<-1/(s2[k]+tw);c(m=sum(w*y[k])/sum(w),w=sum(w))})
  ts2<-dl(sm["m",],sm["w",],length(ids)-1)
  Qw<-0;dfw<-0;sW<-0;sW2<-0
  for(i in ids){k<-st==i;if(sum(k)<2)next;w<-1/s2[k];m<-sum(w*y[k])/sum(w);Qw<-Qw+sum(w*(y[k]-m)^2);dfw<-dfw+sum(k)-1;sW<-sW+sum(w);sW2<-sW2+sum(w^2)}
  tw2<-if(dfw>0) max(0,(Qw-dfw)/(sW-sW2/sW)) else 0
  done<-abs(ts2-ts)<1e-6&&abs(tw2-tw)<1e-6; ts<-ts2; tw<-tw2; if(done)break}
w<-1/(s2+tw+ts); mu<-sum(w*y)/sum(w); se<-sqrt(1/sum(w))
J<-length(ids); q<-max(1,sum(w*(y-mu)^2)/(J-1)); seHK<-sqrt(q/sum(w)); tc<-qt(.975,J-1)
ws<-1/s2; mw<-max(ws); sig2<-(100-1)/ (mw*( (sum(2*(ws/mw)*cumsum(c(0,(ws/mw)[-100]))) )/sum(ws/mw))) # same closed form
sig2b<-(length(y)-1)*sum(ws)/(sum(ws)^2-sum(ws^2))
tot<-ts+tw+sig2b
cat(sprintf("tau2_study %.6f tau2_within %.6f iterations %d\nmu %.6f se %.6f z-CI %.6f %.6f\nHKSJ(t%d, floor) se %.6f CI %.6f %.6f\nPI(t%d) %.4f %.4f\nsigma2_typical %.6f shares study %.4f within %.4f sampling %.4f\n",ts,tw,it,mu,se,mu-1.959964*se,mu+1.959964*se,J-1,seHK,mu-tc*seHK,mu+tc*seHK,J-1,mu-tc*sqrt(ts+tw+seHK^2),mu+tc*sqrt(ts+tw+seHK^2),sig2b,ts/tot,tw/tot,sig2b/tot))
