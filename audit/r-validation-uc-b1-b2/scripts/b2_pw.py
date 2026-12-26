from pw import *
import csv
rows=list(csv.DictReader(open('assink2016.csv')))
import math
# full-precision SE like page
src3="\n".join(f"{r['study']}, {r['yi']}, {math.sqrt(float(r['vi']))!r}, e{r['esid']}" for r in rows)
srcv="\n".join(f"{r['study']}, {r['yi']}, {r['vi']}" for r in rows)
open('assink_three_level_input.txt','w').write(src3); open('assink_rve_input.txt','w').write(srcv)
t,_,e=run('multilevel-ma/index.html',fields={'#src':src3},clicks=['#btn-run'],wait=3000)
print(e); open('page_multilevel_run.txt','w',encoding='utf-8').write(t)
print(t[:3500])
