"""Fast WSS@95 active-learning simulator using ASReview 2.2's own classifier/balancer
components on precomputed feature matrices (sparse TF-IDF and/or dense embeddings).
Protocol = benchmark/_embed/asreview_groundtruth.py: 1 included + 1 excluded prior, n_query=1,
max-certainty ranking, WSS@95 = 0.95 - n_labelled_at_95%_recall / N (priors counted)."""
import sys, os, gzip, json, time, numpy as np, pandas as pd, scipy.sparse as sp
from sklearn.utils import check_random_state
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from asreview.models.classifiers import NaiveBayes, SVM
from asreview.models.balancers import Balanced
CORP="F:/allmeta-b9pc2/benchmark/data/corpora"; EMB="F:/allmeta-b9pc2/benchmark/b9-pc2-2026-12/emb"
def ids(): return [d["id"] for d in json.load(open(f"{CORP}/manifest.json"))["datasets"]]
_cache={}; _titles={}
def load(i):
    if i in _cache: return _cache[i]
    df=pd.read_csv(f"{CORP}/{i}.csv.gz"); _titles[i]=df["title"].fillna("").tolist(); txt=(df["title"].fillna("")+" "+df["abstract"].fillna("")).tolist()
    y=(df["label_included"].astype(str).str.strip()=="1").astype(int).values
    _cache[i]=(txt,y); return _cache[i]
def tfidf_u4(txt): return TfidfVectorizer(ngram_range=(1,2),sublinear_tf=True,min_df=1,max_df=0.95).fit_transform(txt)
def tfidf_u3(txt): return TfidfVectorizer(stop_words="english").fit_transform(txt)
def tf_custom(i,txt,spec):
    o=dict(kv.split("=") for kv in spec.split(";") if kv)
    ng=tuple(int(x) for x in o.get("ng","1,2").split(",")); tw=int(o.get("tw","1"))
    t=[((a+" ")*(tw-1))+b for a,b in zip(_titles[i],txt)] if tw>1 else txt
    return TfidfVectorizer(ngram_range=ng,sublinear_tf=o.get("sub","1")=="1",min_df=int(o.get("mindf","1")),max_df=float(o.get("maxdf","0.95")),
        stop_words="english" if o.get("stop","0")=="1" else None,use_idf=o.get("idf","1")=="1",norm=(o.get("norm","l2") if o.get("norm","l2")!="none" else None)).fit_transform(t)
def emb(i,model): return np.load(f"{EMB}/{model}__{i}.npy")
def zs(s): return (s-s.mean())/(s.std()+1e-9)
def scorer(kind, **kw):
    """returns fit_score(Xl,yl,Xall)->scores over all records"""
    if kind=="svm":
        r=kw.get("ratio",9.8); C=kw.get("C",0.11)
        def f(Xl,yl,X):
            w=Balanced(ratio=r).compute_sample_weight(yl); m=SVM(loss="squared_hinge",C=C); m.fit(Xl,yl,sample_weight=w); return m.decision_function(X)
        return f
    if kind=="nb":
        def f(Xl,yl,X):
            w=Balanced(ratio=kw.get("ratio",1.2)).compute_sample_weight(yl); m=NaiveBayes(alpha=kw.get("alpha",3.822)); m.fit(Xl,yl,sample_weight=w); return m.predict_proba(X)[:,1]
        return f
    if kind=="lr":
        def f(Xl,yl,X):
            w=Balanced(ratio=kw.get("ratio",2)).compute_sample_weight(yl); m=LogisticRegression(C=kw.get("C",1.0),max_iter=200); m.fit(Xl,yl,sample_weight=w); return m.decision_function(X)
        return f
    raise ValueError(kind)
def run_one(Xs, scorers, wts, y, seed):
    """Xs: list of feature matrices; scorers: list of fit_score; wts: blend weights over z-scored scores."""
    N=len(y); P=int(y.sum()); need=int(np.ceil(0.95*P)); rng=check_random_state(seed)
    pos=np.where(y==1)[0]; neg=np.where(y==0)[0]
    lab=[int(rng.choice(pos)),int(rng.choice(neg))]; labset=set(lab); found=int(y[lab].sum())
    if found>=need: return 0.95-len(lab)/N
    mask=np.ones(N,bool); mask[lab]=False
    while True:
        idx=np.array(lab); yl=y[idx]
        sc=0
        for X,f,w in zip(Xs,scorers,wts):
            s=f(X[idx],yl,X); sc=sc+w*(zs(s) if len(Xs)>1 else s)
        sc=np.where(mask,sc,-np.inf); j=int(np.argmax(sc))
        lab.append(j); mask[j]=False; found+=int(y[j])
        if found>=need: return 0.95-len(lab)/N
def run_cfg(i, cfg, seeds):
    txt,y=load(i); Xs=[];scs=[];wts=[]
    for part in cfg["parts"]:
        t=part["feat"]
        if t=="tfidf_u4": X=tfidf_u4(txt).tocsr()
        elif t=="tfidf_u3": X=tfidf_u3(txt).tocsr()
        elif t.startswith("tf:"): X=tf_custom(i,txt,t[3:]).tocsr()
        elif t.startswith("emb:"): X=emb(i,t[4:])
        Xs.append(X); scs.append(scorer(part["clf"],**part.get("kw",{}))); wts.append(part.get("w",1.0))
    return [run_one(Xs,scs,wts,y,s) for s in seeds]
