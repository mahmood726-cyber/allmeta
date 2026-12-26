import sys, json, time, numpy as np
from multiprocessing import Pool
sys.path.insert(0,"F:/allmeta-b9pc2/benchmark/b9-pc2-2026-12")
import sim
def job(a):
    i,cfg,seeds=a; t=time.time(); r=sim.run_cfg(i,cfg,seeds); return i,r,time.time()-t
if __name__=="__main__":
    name=sys.argv[1]; cfg=json.loads(sys.argv[2]); seeds=[int(s) for s in sys.argv[3].split(",")]
    only=sys.argv[4].split(",") if len(sys.argv)>4 else sim.ids()
    procs=int(__import__("os").environ.get("PROCS","3"))
    with Pool(procs) as p: res=p.map(job,[(i,cfg,seeds) for i in only],chunksize=1)
    out={i:r for i,r,_ in res}; means={i:float(np.mean(r)) for i,r in out.items()}
    allm=float(np.mean(list(means.values())))
    print(name,"all=%.4f"%allm,"time=%ds"%sum(t for *_,t in res)); 
    json.dump({"name":name,"cfg":cfg,"seeds":seeds,"per":out,"all":allm},open(f"F:/allmeta-b9pc2/benchmark/b9-pc2-2026-12/res/{name}.json","w"))
