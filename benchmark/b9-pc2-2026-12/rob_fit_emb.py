import json, sys, numpy as np, scipy.sparse as sp
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.metrics import f1_score
H="F:/allmeta-b9pc2/benchmark/b9-pc2-2026-12/"
tr=json.load(open(H+"rob_records_train.json",encoding="utf-8")); te=json.load(open(H+"rob_records_test.json",encoding="utf-8"))
import numpy as _np
for _n,_d in (("train",tr),("test",te)):
    _E=_np.load(H+f"rob_emb_{_n}.npy")
    for _i,_x in enumerate(_d): _x["emb"]=_E[_i]
DOMS=["sequence","allocation","performance","detection","attrition","reporting"]
def mf1(y,p): return 100*f1_score(y,p,average="macro",labels=[0,1],zero_division=0)
def feats(kind, trd, ted):
    txt=lambda d:[" ".join(x["evidence"]) for x in d]
    out=[]
    if "tfidf" in kind:
        v=TfidfVectorizer(ngram_range=(1,2),min_df=2,sublinear_tf=True,max_features=20000); A=v.fit_transform(txt(trd)); B=v.transform(txt(ted)); out.append((A,B))
    if "emb" in kind:
        out.append((sp.csr_matrix(np.array([x["emb"] for x in trd])),sp.csr_matrix(np.array([x["emb"] for x in ted]))))
    if "rule" in kind:
        keys=sorted({k for x in trd for k in x["votes"]}); 
        def M(d):
            m=np.zeros((len(d),len(keys)+3))
            for i,x in enumerate(d):
                for j,k in enumerate(keys): m[i,j]=x["votes"].get(k,0)
                m[i,-3]=x["rule"]=="low"; m[i,-2]=x["rule"]=="high"; m[i,-1]=x["ruleConf"]
            return sp.csr_matrix(m)
        out.append((M(trd),M(ted)))
    A=sp.hstack([a for a,_ in out]).tocsr(); B=sp.hstack([b for _,b in out]).tocsr(); return A,B
def best_thr(y,s):
    ts=np.unique(np.quantile(s,np.linspace(.05,.95,37))); sc=[mf1(y,(s>=t).astype(int)) for t in ts]; return ts[int(np.argmax(sc))]
def cv_choose(kind,trd,Cs):
    y=np.array([x["low"] for x in trd]); g=[x["doi"] for x in trd]; res={}
    for C in Cs:
        oof=np.zeros(len(y))
        for a,b in GroupKFold(5).split(y,y,g):
            A,B=feats(kind,[trd[i] for i in a],[trd[i] for i in b]); m=LogisticRegression(C=C,class_weight="balanced",max_iter=500).fit(A,y[a]); oof[b]=m.decision_function(B)
        t=best_thr(y,oof); res[C]=(mf1(y,(oof>=t).astype(int)),t)
    C=max(res,key=lambda c:res[c][0]); return C,res[C][1],res[C][0]
def run(kind,Cs=(0.1,1,10)):
    rows={}
    for d in DOMS:
        trd=[x for x in tr if x["dom"]==d]; ted=[x for x in te if x["dom"]==d]
        C,t,cvf=cv_choose(kind,trd,Cs); A,B=feats(kind,trd,ted)
        m=LogisticRegression(C=C,class_weight="balanced",max_iter=500).fit(A,[x["low"] for x in trd])
        p=(m.decision_function(B)>=t).astype(int); y=np.array([x["low"] for x in ted]); r=np.array([x["rule"]=="low" for x in ted]).astype(int)
        rows[d]=(len(ted),mf1(y,r),mf1(y,p),cvf,C)
    return rows
if __name__=="__main__":
    for kind in ["emb","emb+rule"]:
        rows=run(kind); print(kind)
        for d,(n,rf,pf,cvf,C) in rows.items(): print("  %-11s n=%3d rules=%.1f model=%.1f (cv %.1f, C=%s)"%(d,n,rf,pf,cvf,C))
        print("  avg rules %.1f model %.1f"%(np.mean([v[1] for v in rows.values()]),np.mean([v[2] for v in rows.values()])))
