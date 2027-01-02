from pw import *
import re
rows=[l.split(' | ') for l in """Aronson 1948 | -0.88931133392020545 | 0.57060035489295069 | 4 | 123 | 11 | 139 | 1948 | random
Ferguson & Simes 1949 | -1.5853886572014306 | 0.44111350171825825 | 6 | 306 | 29 | 303 | 1949 | random
Rosenthal et al 1960 | -1.3480731482996933 | 0.64449046957109102 | 3 | 231 | 11 | 220 | 1960 | random
Hart & Sutherland 1977 | -1.4415511900213054 | 0.14145681992130169 | 62 | 13598 | 248 | 12867 | 1977 | random
Frimodt-Moller et al 1973 | -0.21754732221129558 | 0.2262966463950159 | 33 | 5069 | 47 | 5808 | 1973 | alternate
Stein & Aronson 1953 | -0.78611558581886398 | 0.083100050877895126 | 180 | 1541 | 372 | 1451 | 1953 | alternate
Vandiviere et al 1973 | -1.6208982235983918 | 0.47224701965424321 | 8 | 2545 | 10 | 629 | 1973 | random
TPT Madras 1980 | 0.011952333523840508 | 0.062941077984236413 | 505 | 88391 | 499 | 88391 | 1980 | random
Coetzee & Berjak 1968 | -0.4694176487381494 | 0.23755885684025541 | 29 | 7499 | 45 | 7277 | 1968 | random
Rosenthal et al 1961 | -1.3713448034727844 | 0.27023100046632126 | 17 | 1716 | 65 | 1665 | 1961 | systematic
Comstock et al 1974 | -0.33935882833839059 | 0.11141011610962319 | 186 | 50634 | 141 | 27338 | 1974 | systematic
Comstock & Webster 1969 | 0.44591340057137874 | 0.72972998102048181 | 5 | 2498 | 3 | 2341 | 1969 | systematic
Comstock et al 1976 | -0.017313948216879815 | 0.26721650339001574 | 27 | 16913 | 29 | 17854 | 1976 | systematic""".split('\n')]
L=lambda f:"\n".join(f(r) for r in rows)
inp={
 'es_se_label':L(lambda r:f"{r[1]}, {r[2]}, {r[0]}"),
 'label_es_se':L(lambda r:f"{r[0]}, {r[1]}, {r[2]}"),
 'cum':L(lambda r:f"{r[0]}, {r[1]}, {r[2]}, {r[7]}, {r[8]}"),
 'counts_label_first':L(lambda r:f"{r[0]}, {r[3]}, {r[4]}, {r[5]}, {r[6]}"),
 'counts_label_last':L(lambda r:f"{r[3]}, {r[4]}, {r[5]}, {r[6]}, {r[0]}"),
 'prop':L(lambda r:f"{r[3]}, {int(r[3])+(int(r[4])-int(r[3]))}, {r[0]}"),  # events, n=tpos+tneg of vaccinated arm
}
# proportion: n = tpos+tneg of vaccinated arm == n_T column(tpos+tneg), events = tpos
import json; json.dump(inp,open('b1_inputs.json','w'),indent=0)
def save(name,t): open(f'page_{name}.txt','w',encoding='utf-8').write(t)
t,_,e=run('influence/index.html',fields={'#src':inp['es_se_label']},clicks=['#btn-run'],wait=2500); save('influence',t); print('influence',e)
t,_,e=run('gosh/index.html',fields={'#src':inp['es_se_label']},selects={'#model':'FE'},clicks=['#btn-run'],wait=6000); save('gosh',t); print('gosh',e)
t,_,e=run('heterogeneity/index.html',fields={'#f-data':inp['label_es_se']},clicks=['#btn-run'],wait=3000); save('heterogeneity',t); print('het',e)
t,_,e=run('forest-plot/index.html',fields={'#f-data':inp['label_es_se']} ,wait=1500); save('forest',t); print('forest',e)
t,_,e=run('mh-peto/index.html',fields={'#src':inp['counts_label_first']},selects={'#measure':'OR'},clicks=['#btn-run','#mhre-run'],wait=3000); save('mhpeto',t); print('mhpeto',e)
t,_,e=run('fragility/index.html',fields={'#data':inp['counts_label_last']},selects={'#measure':'OR'},clicks=['#btn-run'],wait=8000); save('fragility',t); print('frag',e)
t,_,e=run('proportion-ma/index.html',fields={'#src':inp['prop']},selects={'#trans':'logit','#tau-est':'PM'},clicks=['#btn-run'],wait=3000); save('proportion',t); print('prop',e)
t,_,e=run('rare-events-glmm/index.html',fields={'#src':inp['counts_label_first']},clicks=['#btn-run'],wait=8000); save('rare',t); print('rare',e)
