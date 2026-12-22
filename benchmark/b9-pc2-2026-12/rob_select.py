import numpy as np, sys
sys.argv=['x']; import rob_fit_emb as R
from sklearn.linear_model import LogisticRegression
rng=np.random.default_rng(0)
kind="emb+rule"; tot_rules=[];tot_sel=[]
for d in R.DOMS:
    trd=[x for x in R.tr if x["dom"]==d]; ted=[x for x in R.te if x["dom"]==d]
    ytr=np.array([x["low"] for x in trd]); rtr=np.array([x["rule"]=="low" for x in trd]).astype(int)
    rule_train=R.mf1(ytr,rtr)
    C,t,cvf=R.cv_choose(kind,trd,(0.1,1,10)); A,B=R.feats(kind,trd,ted)
    m=LogisticRegression(C=C,class_weight="balanced",max_iter=500).fit(A,ytr)
    p=(m.decision_function(B)>=t).astype(int); y=np.array([x["low"] for x in ted]); r=np.array([x["rule"]=="low" for x in ted]).astype(int)
    use=cvf>rule_train   # decided on TRAIN only
    # paired bootstrap of (model - rules) on test macroF1
    diffs=[]
    for _ in range(2000):
        ix=rng.integers(0,len(y),len(y)); diffs.append(R.mf1(y[ix],p[ix])-R.mf1(y[ix],r[ix]))
    lo,hi=np.percentile(diffs,[2.5,97.5])
    print("%-11s rules_train=%.1f cv_model=%.1f use_model=%s | test rules=%.1f model=%.1f diff CI [%.1f, %.1f]"%(d,rule_train,cvf,use,R.mf1(y,r),R.mf1(y,p),lo,hi))
    tot_rules.append(R.mf1(y,r)); tot_sel.append(R.mf1(y,p) if use else R.mf1(y,r))
print("avg rules %.1f  train-selected %.1f"%(np.mean(tot_rules),np.mean(tot_sel)))
