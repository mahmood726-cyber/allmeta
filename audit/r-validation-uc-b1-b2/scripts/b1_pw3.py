from pw import *
import json
inp=json.load(open('b1_inputs.json'))
t,_,e=run('heterogeneity/index.html',fields={'#f-data':inp['label_es_se']},clicks=['#btn-run','#t2ci-run','#t2m-run'],selects={},wait=3500)
open('page_heterogeneity_full.txt','w',encoding='utf-8').write(t); print(e)
i=t.find('τ² confidence intervals'); 
import re
for m in re.finditer(r'(?m)^(QP|BJ|J|PL-REML|PL-ML|HSk|PMM|DLIT|SJIT|GENQ|GENQM)\b.*$',t): print(m.group(0)[:200])
j=t.find('More τ² estimators'); print(t[j:j+1500].replace('\n',' | ')[:1500])
