from playwright.sync_api import sync_playwright
EXE="C:/Users/mahmo/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe"
def launch(p): return p.chromium.launch(executable_path=EXE)
