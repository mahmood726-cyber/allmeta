suppressPackageStartupMessages(library(jsonlite))
dir<-Sys.getenv('R_COVERAGE_RAW_DIR', 'validation/r-coverage/runs')
rows<-matrix(c(0,20,5,20,4,30,3,30,8,40,6,40),ncol=4,byrow=TRUE)
# Independent observed-information calculation for the exact conditional random-effects likelihood.
# P(A=a | margins,x) proportional to choose(n1,a)*choose(n2,total-a)*exp(a*x).
# Differentiate under the N(0,1) integral, in parameters beta and tau (standard deviation).
prep<-lapply(seq_len(nrow(rows)),function(i){r<-rows[i,];a<-seq(max(0,r[1]+r[3]-r[4]),min(r[2],r[1]+r[3]));list(a=a,obs=r[1],lc=lchoose(r[2],a)+lchoose(r[4],r[1]+r[3]-a))})
info<-function(beta,tau){H<-matrix(0,2,2);score<-c(0,0);ll<-0
 for(s in prep){
  at<-function(z,j){vapply(z,function(zz){x<-beta+tau*zz;lv<-s$lc+s$a*x;mx<-max(lv);pr<-exp(lv-mx);pr<-pr/sum(pr);mu<-sum(pr*s$a);va<-sum(pr*(s$a-mu)^2);mass<-pr[which(s$a==s$obs)];g<-s$obs-mu;factors<-c(1,g,g*zz,g*g-va,(g*g-va)*zz,(g*g-va)*zz^2);mass*dnorm(zz)*factors[j]},numeric(1))}
  v<-vapply(1:6,function(j)integrate(function(z)at(z,j),-Inf,Inf,rel.tol=1e-11,abs.tol=1e-13,subdivisions=1000)$value,numeric(1));g<-v[2:3]/v[1];score<-score+g;H<-H+matrix(c(v[4],v[5],v[5],v[6]),2,2)/v[1]-tcrossprod(g);ll<-ll+log(v[1])
 }
 V<-solve(-H);list(beta=beta,tau=tau,loglik=ll,score=score,information=-H,covariance=V,se=sqrt(V[1,1]),lo=beta-qnorm(.975)*sqrt(V[1,1]),hi=beta+qnorm(.975)*sqrt(V[1,1]))
}
p<-fromJSON(file.path(dir,'rare-events-glmm-page.json'),simplifyVector=FALSE);p<-Filter(function(x)x$case=='zero_cell',p)[[1]]$result
r<-fromJSON(file.path(dir,'rare-events-glmm-r.json'),simplifyVector=FALSE);r<-Filter(function(x)x$case=='zero_cell',r)[[1]]$result
out<-list(formula='Observed information of integrated conditional hypergeometric likelihood; derivatives evaluated under the integral',page_parameters=info(p$theta,sqrt(p$tau2)),R_parameters=info(r$mu,sqrt(r$tau2)))
base<-fromJSON(file.path(dir,'r-output.json'),simplifyVector=FALSE);z<-Filter(function(x)x$case=='zero_cell'&&x$method=='REML'&&!x$knha,base)[[1]];y<-unlist(z$yi);v<-unlist(z$vi);w<-1/v;mu<-sum(w*y)/sum(w)
out$zero_cell_REML_boundary<-list(score_at_zero=.5*(sum(w^2*(y-mu)^2)-sum(w)+sum(w^2)/sum(w)),explanation='Nonpositive restricted-likelihood derivative at tau2=0 supports the zero boundary for this case; tiny positive R estimate is stopping tolerance.')
out$forest_huge150_Qprofile<-list(sum_squared_deviations=(56/3)*1e150,lower=max(0,(56/3)*1e150/qchisq(.975,2)-1e150),upper=max(0,(56/3)*1e150/qchisq(.025,2)-1e150),page_search_max=2^200,formula='Equal vi: tau2 bound = sum((yi-mean(yi))^2)/qchisq(prob,k-1) - vi, truncated at zero.')
write_json(out,file.path(dir,'formula-checks.json'),pretty=TRUE,auto_unbox=TRUE,digits=17)
print(out)