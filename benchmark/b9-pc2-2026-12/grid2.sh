cd /f/allmeta-b9pc2/benchmark/b9-pc2-2026-12
S=42,7
run(){ PROCS=4 python run_cfg.py "$1" "$2" $S; }
for ra in "1.2 1" "2 1" "2 2" "5 1"; do set -- $ra; r=$1; a=$2
 run nb_uni04_r${r}_a${a} "{\"parts\":[{\"feat\":\"tf:ng=1,1;sub=1;maxdf=0.4\",\"clf\":\"nb\",\"kw\":{\"ratio\":$r,\"alpha\":$a}}]}"
done
for ra in "2 1" "5 1" "2 0.3"; do set -- $ra; r=$1; a=$2
 run nb_u4_r${r}_a${a} "{\"parts\":[{\"feat\":\"tf:ng=1,2;sub=1;maxdf=0.95\",\"clf\":\"nb\",\"kw\":{\"ratio\":$r,\"alpha\":$a}}]}"
done
run nb_u4t2_r2_a1 "{\"parts\":[{\"feat\":\"tf:ng=1,2;sub=1;maxdf=0.95;tw=2\",\"clf\":\"nb\",\"kw\":{\"ratio\":2,\"alpha\":1}}]}"
