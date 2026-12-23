import sys, gzip, json, os, numpy as np, pandas as pd, time
from sentence_transformers import SentenceTransformer
CORP="F:/allmeta-b9pc2/benchmark/data/corpora"; OUT="F:/allmeta-b9pc2/benchmark/b9-pc2-2026-12/emb"
os.makedirs(OUT,exist_ok=True)
name=sys.argv[1]; short=name.split('/')[-1]; prefix=sys.argv[2] if len(sys.argv)>2 else ""
m=SentenceTransformer(name, device="cpu"); m.max_seq_length=256
ids=[d["id"] for d in json.load(open(f"{CORP}/manifest.json"))["datasets"]]
for i in ids:
    f=f"{OUT}/{short}__{i}.npy"
    if os.path.exists(f): continue
    df=pd.read_csv(f"{CORP}/{i}.csv.gz"); t=(df["title"].fillna("")+". "+df["abstract"].fillna("")).tolist()
    t0=time.time(); E=m.encode([prefix+x for x in t],batch_size=32,normalize_embeddings=True,show_progress_bar=False)
    np.save(f,E.astype(np.float32)); print(short,i,E.shape,round(time.time()-t0),flush=True)
