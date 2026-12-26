set -e
cd /f/allmeta-b9pc2/benchmark/b9-pc2-2026-12
S=42,7
run(){ PROCS=4 python run_cfg.py "$1" "$2" $S; }
for r in 1.2 2 5; do for a in 1 2 3.822; do
 run nb_u3_r${r}_a${a} "{\"parts\":[{\"feat\":\"tf:ng=1,1;stop=1;sub=0;maxdf=1.0\",\"clf\":\"nb\",\"kw\":{\"ratio\":$r,\"alpha\":$a}}]}"
 run nb_uni04_r${r}_a${a} "{\"parts\":[{\"feat\":\"tf:ng=1,1;sub=1;maxdf=0.4\",\"clf\":\"nb\",\"kw\":{\"ratio\":$r,\"alpha\":$a}}]}"
done; done
