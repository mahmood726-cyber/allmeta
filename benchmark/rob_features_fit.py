import json,re,numpy as np
def load(n):
    d=json.load(open('benchmark/data/rob/Main_task_Cochrane_%s.json'%n)); return d if isinstance(d,list) else list(d.values())
tr,te=load('train'),load('test')
def dom(b):
    b=b.lower()
    if 'incomplete outcome' in b or 'attrition' in b or 'missing data' in b or 'missing outcome' in b: return 'attr'
    if 'selective reporting' in b or 'reporting bias' in b or 'selective outcome' in b: return 'rep'
FE={'attr':[r'intention[\s-]*to[\s-]*treat|\bITT\b',r'per[\s-]*protocol',r'withdr[ae]w',r'drop[\s-]*out',r'lost to follow|loss(?:es)? to follow',r'completed (?:the )?(?:study|trial|treatment|follow)',r'flow ?(?:chart|diagram)|CONSORT',r'missing',r'imput',r'mixed[\s-]*model|MMRM',r'discontinu',r'excluded',r'follow[\s-]*up',r'last observation carried|LOCF'],
 'rep':[r'regist(?:er|ration|ry)',r'NCT\d+|ISRCTN|ACTRN|ChiCTR|ClinicalTrials',r'protocol',r'pre[\s-]*(?:specified|defined|planned)',r'primary (?:outcome|end[\s-]*point)',r'secondary (?:outcome|end[\s-]*point)',r'post[\s-]*hoc|exploratory',r'not shown|data not|results not',r'CONSORT',r'\b199\d\b|\b19[78]\d\b',r'adverse (?:events|effects)|side effects',r'subgroup']}
def feats(t,D):
    return [np.log1p(len(re.findall(p,t,re.I))) for p in FE[D]]
def mf1(y,p):
    f=[]
    for c in (1,0):
        tp=sum(1 for a,b in zip(y,p) if a==c and b==c); fp=sum(1 for a,b in zip(y,p) if a!=c and b==c); fn=sum(1 for a,b in zip(y,p) if a==c and b!=c)
        pr=tp/(tp+fp) if tp+fp else 0; rc=tp/(tp+fn) if tp+fn else 0; f.append(2*pr*rc/(pr+rc) if pr+rc else 0)
    return 100*sum(f)/2
def fit(X,y,l2):
    w=np.zeros(X.shape[1]); b=0.0
    for _ in range(3000):
        z=X@w+b; p=1/(1+np.exp(-z)); g=p-y
        w-=0.1*(X.T@g/len(y)+l2*w); b-=0.1*g.mean()
    return w,b
for D in ('attr','rep'):
    Xtr=np.array([feats(r['full_paper'],D) for r in tr if dom(r['bias'])==D]); ytr=np.array([1 if r['label']=='low' else 0 for r in tr if dom(r['bias'])==D])
    Xte=np.array([feats(r['full_paper'],D) for r in te if dom(r['bias'])==D]); yte=np.array([1 if r['label']=='low' else 0 for r in te if dom(r['bias'])==D])
    mu,sd=Xtr.mean(0),Xtr.std(0)+1e-9; Xtr=(Xtr-mu)/sd; Xte=(Xte-mu)/sd
    print(D,len(ytr),len(yte),'test low rate',yte.mean())
    for l2 in (0.01,0.1,0.3,1):
        # CV on train to choose threshold
        idx=np.arange(len(ytr)); rng=np.random.RandomState(1); rng.shuffle(idx); folds=np.array_split(idx,5); oof=np.zeros(len(ytr))
        for f in folds:
            m=np.ones(len(ytr),bool); m[f]=False; w,b=fit(Xtr[m],ytr[m],l2); oof[f]=1/(1+np.exp(-(Xtr[f]@w+b)))
        best=max(np.arange(0.3,0.9,0.02),key=lambda t:mf1(ytr,(oof>=t).astype(int)))
        w,b=fit(Xtr,ytr,l2); pt=1/(1+np.exp(-(Xte@w+b)))
        print(f' l2={l2} cvF1@best={mf1(ytr,(oof>=best).astype(int)):.1f} thr={best:.2f} TEST macroF1={mf1(yte,(pt>=best).astype(int)):.1f}')
