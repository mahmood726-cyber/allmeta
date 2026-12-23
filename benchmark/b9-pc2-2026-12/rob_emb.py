import json, numpy as np, torch
torch.set_num_threads(2)
from sentence_transformers import SentenceTransformer
H="F:/allmeta-b9pc2/benchmark/b9-pc2-2026-12/"
m=SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2",device="cpu"); m.max_seq_length=256
for s in ("train","test"):
    r=json.load(open(H+f"rob_records_{s}.json",encoding="utf-8"))
    # embed each evidence sentence, mean-pool per record (record-level vector), plus domain-agnostic
    sents=[]; own=[]
    for i,x in enumerate(r):
        for e in x["evidence"][:10]: sents.append(e[:600]); own.append(i)
    E=m.encode(sents,batch_size=32,normalize_embeddings=True,show_progress_bar=False)
    out=np.zeros((len(r),E.shape[1]),np.float32); cnt=np.zeros(len(r))
    for e,i in zip(E,own): out[i]+=e; cnt[i]+=1
    out/=np.maximum(cnt,1)[:,None]; np.save(H+f"rob_emb_{s}.npy",out); print(s,out.shape,flush=True)
