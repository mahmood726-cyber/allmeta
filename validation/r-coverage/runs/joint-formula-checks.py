"""Independent REML formula adjudication; never used as the page implementation."""
import json,math
from decimal import Decimal,localcontext
from pathlib import Path
import os
import numpy as np
from scipy.optimize import minimize
S=Path(__file__).resolve().parent;D=Path(os.environ.get('R_COVERAGE_RAW_DIR',str(S)))
cases=json.loads((D/'multi-outcome-ma-page.json').read_text())
def exact_two(rows):
 with localcontext() as ctx:
  ctx.prec=90
  dec=lambda x:Decimal(str(x))
  y=[[dec(v) for v in r['y']] for r in rows];v=[[dec(r['V'][j][j]) for j in range(2)] for r in rows];d=[y[1][i]-y[0][i] for i in range(2)];ds=[v[0][i]+v[1][i] for i in range(2)];z=sum(d[i]**2/ds[i] for i in range(2));f=max(Decimal(0),1-1/z)/2
  S=[[f*d[i]*d[j] for j in range(2)] for i in range(2)]
  def inv(A):
   det=A[0][0]*A[1][1]-A[0][1]*A[1][0];return [[A[1][1]/det,-A[0][1]/det],[-A[1][0]/det,A[0][0]/det]]
  W=[inv([[S[i][j]+(v[k][i] if i==j else 0) for j in range(2)] for i in range(2)]) for k in range(2)]
  C=inv([[sum(W[k][i][j] for k in range(2)) for j in range(2)] for i in range(2)])
  wy=[sum(W[k][i][j]*y[k][j] for k in range(2) for j in range(2)) for i in range(2)];mu=[sum(C[i][j]*wy[j] for j in range(2)) for i in range(2)]
  return {'mu':[float(x) for x in mu],'se':[float(C[i][i].sqrt()) for i in range(2)],'tau2':[float(S[i][i]) for i in range(2)],'Sigma':[[float(x) for x in row] for row in S],'formula':'k=2: Sigma=(1-1/(d.T D^-1 d))*d*d.T/2, if d.T D^-1 d>1; 90-digit Decimal GLS.'}
out=[]
for a in cases:
 c=a['case'];r=a['result'];rows=r.get('joint_input');p=r.get('joint',{});ref=json.loads((D/('joint-'+c+'-r.json')).read_text())['result'];res={'case':c}
 if not rows:res['status']='joint call unavailable because univariate validation refused';out.append(res);continue
 good=[row for row in rows if all(isinstance(x,(int,float)) and math.isfinite(x) for x in row['y']) and all(isinstance(row['V'][i][i],(int,float)) and row['V'][i][i]>0 for i in range(2))]
 if len(good)==1:res.update(status='not identifiable',formula='With one complete study and two fitted outcome means, residual df=0; restricted likelihood is constant in Sigma. Neither an estimated nonzero Sigma nor a unique data-estimated tau2=0 is identified. R fixes tau2=0 with a warning; page UI refuses one study.');out.append(res);continue
 if len(good)==2:
  res.update(exact_two(good));res['status']='closed form';out.append(res);continue
 y=np.array([x['y'] for x in good]);v=np.array([[x['V'][i][i] for i in range(2)] for x in good]);scale=float(max(np.max(abs(y)),np.max(np.sqrt(v))));y=y/scale;v=v/scale**2
 def evaluate(q,gradient=True):
  di=1/v;u=di*q;den=1+np.sum(q*q*di,axis=1);W=np.zeros((len(y),2,2));W[:,0,0]=di[:,0];W[:,1,1]=di[:,1];W-=u[:,:,None]*u[:,None,:]/den[:,None,None]
  sw=W.sum(axis=0);C=np.linalg.inv(sw);mu=C@np.einsum('nij,nj->i',W,y);e=y-mu;we=np.einsum('nij,nj->ni',W,e)
  val=np.sum(np.log(v).sum(axis=1)+np.log(den))+np.linalg.slogdet(sw)[1]+np.sum(e*we)
  G=sw-np.einsum('nij,jk,nkl->il',W,C,W)-we.T@we
  return float(val),2*G@q,mu,C
 if np.all(v==v[0]):
  V=v[0];sy=np.cov(y.T,ddof=1);wh=sy/np.sqrt(V[:,None]*V[None,:]);ev,U=np.linalg.eigh(wh);S=(np.sqrt(V)[:,None]*U)@np.diag(np.maximum(ev-1,0))@(np.sqrt(V)[:,None]*U).T
  mu=y.mean(axis=0);C=(np.diag(V)+S)/len(y);res.update(status='closed form',formula='Equal within-study covariance: whiten sample covariance, eigen-decompose, clip eigenvalues minus 1 at zero, and transform back. REML mean is sample mean.')
 else:
  S0=np.array(p['Sigma_RE'])/scale**2;ev,U=np.linalg.eigh(S0);q0=U[:,-1]*math.sqrt(max(0,ev[-1]));ans=minimize(lambda q:evaluate(q)[:2],q0,jac=True,method='BFGS',options={'gtol':1e-12,'maxiter':1000});val,grad,mu,C=evaluate(ans.x);S=np.outer(ans.x,ans.x)
  res.update(status='stationary boundary formula',formula='Profile REML: sum log|V_i+Sigma| + log|sum W_i| + sum residual.T W_i residual; Sigma=q q.T at the rank-one boundary. Analytic score, independent BFGS polish.',gradient=grad.tolist(),optimizer_success=bool(ans.success),optimizer_message=str(ans.message),objective=val)
 res.update(mu=(mu*scale).tolist(),se=(np.sqrt(np.diag(C))*scale).tolist(),tau2=(np.diag(S)*scale**2).tolist(),Sigma=(S*scale**2).tolist());out.append(res)
for res in out:
 if 'mu' in res:
  res['lo']=[m-1.959963984540054*s for m,s in zip(res['mu'],res['se'])];res['hi']=[m+1.959963984540054*s for m,s in zip(res['mu'],res['se'])]
(D/'joint-formula-checks.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8')
for x in out:print(x['case'],x['status'],x.get('tau2'),x.get('gradient'))