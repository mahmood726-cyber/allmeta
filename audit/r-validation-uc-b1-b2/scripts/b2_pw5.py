from pw import *
import json, csv
EX=r'C:/Users/mahmo/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe'
def fit_json(src, model, rho=None):
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=EX); pg=b.new_page(accept_downloads=True); pg.goto(BASE+'rve-meta/index.html'); pg.wait_for_timeout(500)
        pg.evaluate("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",['#src',src])
        if rho is not None: pg.evaluate("([v])=>{const e=document.querySelector('#f-rho');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",[str(rho)])
        pg.select_option('#f-model',model); pg.click('#btn-run'); pg.wait_for_timeout(2000)
        with pg.expect_download() as d: pg.click('[data-action="json"]')
        d.value.save_as('tmp.json'); b.close()
    return json.load(open('tmp.json'))
R=json.load(open('b2_robu_R.json'))
assink=open('assink_rve_input.txt').read()
rows=list(csv.DictReader(open('hierdat.csv')))
hier="\n".join(f"{r['studyid']}, {r['effectsize']}, {r['var']}" for r in rows)
res={}
def cmp(name,j,rv,keys):
    c=j['coefficients'][0]; m=j['model']
    pv=dict(b=c['estimate'],se=c['se'],t=c['t'],df=c['df'],lo=c['ci_lo'],hi=c['ci_hi'],p=c['p'],tau2=m['tau2'],omega2=m['omega2'])
    print(name)
    for k,i in keys.items():
        pvv=pv[k] if pv[k] is not None else 0.0
        print(f"  {k:7s} page {pvv:.15g}  R {rv[i]:.15g}  absdiff {abs(pvv-rv[i]):.2e}")
keys8={'b':0,'se':1,'t':2,'df':3,'lo':4,'hi':5,'p':6,'tau2':7}
cmp('assink CORR rho0.8',fit_json(assink,'CORR',0.8),R['assink_CORR'],keys8)
cmp('assink HIER',fit_json(assink,'HIER'),R['assink_HIER'],{**keys8,'omega2':8})
cmp('hierdat HIER',fit_json(hier,'HIER'),R['hierdat_HIER'],{**keys8,'omega2':8})
