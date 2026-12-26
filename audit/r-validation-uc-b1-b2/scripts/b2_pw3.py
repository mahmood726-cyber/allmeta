from pw import *
src=open('assink_rve_input.txt').read()
base={'#src':src}
def go(name,fields,sel,clicks):
    t,_,e=run('rve-meta/index.html',fields=fields,selects=sel,clicks=clicks,wait=2500)
    open(name,'w',encoding='utf-8').write(t); print(name,e)
go('page_rve_fit.txt',{'#src':src,'#f-rho':'0.8'},{'#f-model':'CORR'},['#btn-run','#btn-rho-sens'])
# SE hazard: header-less sqrt(vi)
import math
se="\n".join(f"{l.split(', ')[0]}, {l.split(', ')[1]}, {math.sqrt(float(l.split(', ')[2]))!r}" for l in src.splitlines())
go('page_rve_se_hazard.txt',{'#src':se,'#f-rho':'0.8'},{'#f-model':'CORR'},['#btn-run'])
