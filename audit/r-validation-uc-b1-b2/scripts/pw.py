import sys, io, json
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
from playwright.sync_api import sync_playwright
BASE='http://127.0.0.1:8765/'
def run(page_path, fields=None, selects=None, clicks=None, wait=800, post=None, dump=True):
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=r'C:/Users/mahmo/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe'); pg=b.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE+page_path, wait_until='load'); pg.wait_for_timeout(500)
        for sel,v in (fields or {}).items():
            pg.evaluate("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}",[sel,v])
        for sel,v in (selects or {}).items():
            pg.select_option(sel,v)
        for c in (clicks or []):
            pg.click(c); pg.wait_for_timeout(wait)
        out=None
        if post: out=post(pg)
        txt=pg.evaluate("document.body.innerText") if dump else None
        b.close()
        return txt,out,errs
