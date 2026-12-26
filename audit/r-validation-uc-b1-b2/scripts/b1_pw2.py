from pw import *
import json
inp=json.load(open('b1_inputs.json'))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=r'C:/Users/mahmo/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe'); pg=b.new_page(); pg.goto(BASE+'rare-events-glmm/index.html'); pg.wait_for_timeout(500)
    pg.evaluate("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",['#umrs-src',inp['counts_label_first']])
    pg.evaluate("document.querySelector('#umrs-panel details').open=true"); pg.click('#umrs-run'); pg.wait_for_timeout(8000)
    r=pg.evaluate("JSON.stringify(window.__almLastRareUMRS())"); open('page_umrs.json','w').write(r); j=json.loads(r)
    print({k:j[k] for k in ['beta','se','ci_lb','ci_ub','tau2','sigma2','QE_Wld','QE_LRT','ll','AIC','I2','H2']})
    b.close()
for tau in ['DL','REML']:
    t,_,e=run('mh-peto/index.html',fields={'#src':inp['counts_label_first']},selects={'#measure':'OR','#mhre-tau':tau,'#mhre-ci':'classic'},clicks=['#btn-run','#mhre-run'],wait=3000)
    open(f'page_mhpeto_re_{tau}.txt','w',encoding='utf-8').write(t)
    i=t.find('Random-effects estimate'); print(tau,t[i:i+700].replace('\n',' | '))
