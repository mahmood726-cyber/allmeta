# Exact rational GOSH subset fits (Python fractions) for gosh/tests/fixtures/exact-rational-cases.json.
# Usage: python3 exact-rational-cases.py SEED N OUT.json, then keep the cases createEngine accepts
# (the committed fixture: seed 10, N 300; every case the round-9 engine got wrong plus 60 others).
import json, random, sys
from fractions import Fraction as F
random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 10)
def fit(te,se,model,mask):
  idx=[i for i in range(len(te)) if mask>>i&1]
  v=[F(se[i])*F(se[i]) for i in idx]; v=[F(float(x)) for x in v]  # engine uses fl(se*se)
  y=[F(te[i]) for i in idx]
  if len(idx)==1: return [te[idx[0]],0.0,0.0,0.0]
  w=[1/x for x in v]; W=sum(w); mu=sum(a*b for a,b in zip(w,y))/W
  Q=sum(a*(t-mu)**2 for a,t in zip(w,y)); df=len(y)-1; t2=F(0)
  if model=='DL' and Q>df:
    C=W-sum(a*a for a in w)/W; t2=(Q-df)/C
    u=[1/(x+t2) for x in v]; mu=sum(a*b for a,b in zip(u,y))/sum(u)
  I2=100*(Q-df)/Q if Q>df else F(0)
  def fl(x):
    try: return float(x)
    except OverflowError: return 'Infinity' if x>0 else '-Infinity'
  return [fl(mu),fl(I2),fl(Q),fl(t2)]
def gen():
  k=random.randint(2,6); kind=random.choice(['cancel','offset','neardf','wide','tinyw','plain'])
  if kind=='cancel':
    b=2.0**random.randint(20,200); te=[random.choice([1,-1])*b*random.randint(1,9) for _ in range(k)]; se=[float(random.randint(1,4)) for _ in range(k)]
  elif kind=='offset':
    c=10.0**random.randint(5,17); te=[c+random.uniform(-1,1)*10.0**random.randint(-3,3) for _ in range(k)]; se=[10.0**random.randint(-3,1) for _ in range(k)]
  elif kind=='neardf':
    s=10.0**random.randint(-2,7); base=random.uniform(-1e8,1e8); te=[base+random.gauss(0,1)*s for _ in range(k)]; se=[s]*k
  elif kind=='wide':
    te=[random.choice([1,-1])*10.0**random.uniform(-300,300) for _ in range(k)]; se=[10.0**random.uniform(-150,150) for _ in range(k)]
  elif kind=='tinyw':
    te=[random.uniform(-1e17,1e17) for _ in range(k)]; se=[2.0**509*random.randint(1,9) for _ in range(k)]
  else:
    te=[random.gauss(0,1) for _ in range(k)]; se=[random.uniform(0.05,1) for _ in range(k)]
  # engine refuses inputs past the range; keep the ones whose se^2 and 1/se^2 are finite and nonzero
  ok=all(0<s*s<1.7e308 and 1/(s*s)>0 for s in se)
  return (te,se) if ok else gen()
cases=[]
for _ in range(int(sys.argv[2]) if len(sys.argv)>2 else 200):
  te,se=gen()
  for model in ['FE','DL']:
    cases.append({'te':te,'se':se,'model':model,'fits':{m:fit(te,se,model,m) for m in range(1,1<<len(te))}})
json.dump(cases,open(sys.argv[3] if len(sys.argv)>3 else 'exact-rational-raw.json','w'))
print(len(cases))
