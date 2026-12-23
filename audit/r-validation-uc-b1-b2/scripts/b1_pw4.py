from pw import *
import json
inp=json.load(open('b1_inputs.json'))
for v in ['cumulative','subgroup']:
    t,_,e=run('cumulative-subgroup/index.html',fields={'#f-data':inp['cum']},selects={'#f-view':v},wait=2500)
    open(f'page_cumsub_{v}.txt','w',encoding='utf-8').write(t); print(v,e)
