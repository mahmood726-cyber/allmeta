"""Independent REML score checks; these do not replace the executed page engine."""
import json
from pathlib import Path
import os
from decimal import Decimal,localcontext
import numpy as np
from scipy.optimize import brentq
from scipy.stats import norm
S=Path(__file__).resolve().parent;D=Path(os.environ.get('R_COVERAGE_RAW_DIR',str(S)))
cases={c['id']:c for c in json.loads((D/'inputs.json').read_text())['cases']}
aug=json.loads((D/'pubbias-default-and-augmented.json').read_text())
def reml(y,v,moderator=False):
 y=np.array(y,float);v=np.array(v,float);X=np.column_stack([np.ones(len(y)),np.sqrt(v)]) if moderator else np.ones((len(y),1))
 def at(t):
  w=1/(v+t);A=np.linalg.inv(X.T@(w[:,None]*X));b=A@(X.T@(w*y));res=y-X@b
  tr=w.sum()-np.trace(A@(X.T@((w*w)[:,None]*X)))
  score=.5*((w*w*res*res).sum()-tr)
  return b,A,float(score)
 hi=max(float(np.var(y)),float(np.max(v)),1e-10)
 while at(hi)[2]>0:hi*=2
 t=0. if at(0)[2]<=0 else brentq(lambda t:at(t)[2],0,hi,xtol=1e-15,rtol=1e-14)
 b,A,score=at(t);out={'mu':float(b[0]),'se':float(np.sqrt(A[0,0])),'tau2':float(t),'score_at_zero':at(0)[2],'score_at_solution':score}
 if moderator:
  out.update(slope=float(b[1]),slope_se=float(np.sqrt(A[1,1])),stat=float(b[1]/np.sqrt(A[1,1])),p=float(2*norm.sf(abs(b[1]/np.sqrt(A[1,1])))))
 return out
out={}
for cid in ['ordinary','large1000','zero_cell']:
 c=cases[cid]
 y,v=(aug[cid]['augmented_y'],aug[cid]['augmented_v']) if cid in aug else (c['y'],c['v'])
 out[cid+'_trimfill']=reml(y,v)
 if cid!='zero_cell':out[cid+'_thompson']=reml(c['y'],c['v'],True)
with localcontext() as ctx:
 ctx.prec=70;v1=Decimal('1e-20');v2=Decimal(1);mu=Decimal(10)*v1/(v1+v2)
 # vi - 1/sum(w) evaluated without subtracting nearly equal numbers.
 variance1=v1*v1/(v1+v2);variance2=v2*v2/(v1+v2)
 z=[-mu/variance1.sqrt(),(Decimal(10)-mu)/variance2.sqrt()]
 out['dominant_begg']={'standardized_effects':[str(a) for a in z],'tau':1,'p':1,'reason':'Two concordant ranks; exact two-sided Kendall permutation probability is one. Main UI refuses fewer than five studies.'}
(D/'pubbias-formula-checks.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8')
print(json.dumps(out,indent=2))
