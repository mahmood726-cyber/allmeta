from pw import *
src3=open('assink_three_level_input.txt').read()
t,_,e=run('multilevel-ma/index.html',fields={'#src':src3},clicks=['#btn-run','#alm-plus-run','#lik-run'],wait=6000)
print(e); open('page_multilevel_full.txt','w',encoding='utf-8').write(t)
import re
i=t.find('Cluster'); 
for kw in ['Satterthwaite','CR2','profile','Likelihood','LRT','AIC','BIC','df ']:
    pass
a=t.find('EFFECT SIZES'); b=t.find('LABEL',a); 
# print everything after the effect table end
j=t.rfind('e100'); print(t[j:j+4500])
