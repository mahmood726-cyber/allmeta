# Headless Chromium (playwright) helper: serves nothing itself; start `python -m http.server 8771` in the repo root first.
import sys, io, os, json
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
from playwright.sync_api import sync_playwright
BASE = os.environ.get('ALLMETA_BASE', 'http://127.0.0.1:8771/')
CHROME = os.environ.get('CHROME_EXE', r'C:/Users/mahmo/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe')
def set_field(pg, sel, v):
    pg.evaluate("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}", [sel, v])
class Page:
    def __enter__(self):
        self.p = sync_playwright().start(); self.b = self.p.chromium.launch(executable_path=CHROME)
        self.pg = self.b.new_page(); self.errs = []; self.pg.on('pageerror', lambda e: self.errs.append(str(e))); return self
    def open(self, path):
        self.pg.goto(BASE + path, wait_until='domcontentloaded', timeout=90000); self.pg.wait_for_timeout(600); return self.pg
    def __exit__(self, *a): self.b.close(); self.p.stop()
