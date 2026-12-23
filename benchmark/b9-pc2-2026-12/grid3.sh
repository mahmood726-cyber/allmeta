cd /f/allmeta-b9pc2/benchmark/b9-pc2-2026-12
while pgrep -f grid2.sh >/dev/null 2>&1 || [ ! -f res/nb_u4t2_r2_a1.json ]; do sleep 20; done
for ra in "1.2 0.3" "1.2 0.1"; do set -- $ra; r=$1; a=$2
 PROCS=4 python run_cfg.py nb_u4_r${r}_a${a} "{\"parts\":[{\"feat\":\"tf:ng=1,2;sub=1;maxdf=0.95\",\"clf\":\"nb\",\"kw\":{\"ratio\":$r,\"alpha\":$a}}]}" 42,7
done
