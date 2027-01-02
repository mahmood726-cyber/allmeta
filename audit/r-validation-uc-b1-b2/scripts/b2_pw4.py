from pw import *
import json
src=open('assink_rve_input.txt').read()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=r'C:/Users/mahmo/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe')
    pg=b.new_page(accept_downloads=True); pg.goto(BASE+'rve-meta/index.html'); pg.wait_for_timeout(500)
    pg.evaluate("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",['#src',src]); pg.evaluate("document.querySelector('#f-rho').value='0.8'"); pg.select_option('#f-model','CORR'); pg.click('#btn-run'); pg.wait_for_timeout(2000)
    with pg.expect_download() as d: pg.click('[data-action="json"]')
    d.value.save_as('page_rve_fit.json')
    b.close()
j=json.load(open('page_rve_fit.json')); print(json.dumps(j,indent=0)[:1800])
