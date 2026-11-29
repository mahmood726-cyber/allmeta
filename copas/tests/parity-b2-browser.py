from pathlib import Path
from playwright.sync_api import sync_playwright
import json
import os

root = Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    candidates = [Path(p.chromium.executable_path), Path(os.environ.get('PROGRAMFILES', '')) / 'Google/Chrome/Application/chrome.exe', Path(os.environ.get('PROGRAMFILES(X86)', '')) / 'Microsoft/Edge/Application/msedge.exe']
    exe = next((c for c in candidates if c.is_file()), None)
    assert exe, 'No installed Chromium browser; no installation attempted'
    browser = p.chromium.launch(executable_path=str(exe), headless=True)
    page = browser.new_page(accept_downloads=True)
    page.route('http://**/*', lambda route: route.abort())
    page.route('https://**/*', lambda route: route.abort())
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((root / 'copas/index.html').as_uri())
    page.wait_for_function("() => document.querySelector('#par-panel').dataset.state === 'fitted'", timeout=180000)
    assert page.locator('#b2-nlevels').count() == 1
    page.select_option('#opt-ngrid', '10')
    page.wait_for_function("() => window._almLastCopas()?.ngrid === 10 && document.querySelector('#par-panel').dataset.state === 'fitted'", timeout=180000)
    baseline = page.evaluate('() => window._almLastCopas()')
    page.locator('#copas-b2 summary').click()
    page.fill('#b2-nlevels', '5oops')
    page.click('#btn-run')
    assert 'nlevels' in page.locator('#b2-message').inner_text()
    assert page.locator('#b2-message').get_attribute('data-state') == 'invalid'
    assert page.evaluate('() => window._almLastCopas()') == baseline
    assert page.locator('#b2-export').is_disabled()
    page.fill('#b2-nlevels', '5')
    page.fill('#b2-levels', '0.1, 0.2, 0.3')
    page.fill('#b2-slope', '-2')
    page.select_option('#b2-left', 'false')
    page.fill('#b2-rho_bound', '0.95')
    page.click('#btn-run')
    page.wait_for_function("() => window._almLastCopas()?.rho_bound === 0.95 && !document.querySelector('#b2-export').disabled", timeout=180000)
    fit = page.evaluate('() => window._almLastCopas()')
    assert fit['nlevels'] == 5 and fit['slope'] == -2 and fit['left'] is False
    with page.expect_download() as pending:
        page.click('#b2-export')
    script = Path(pending.value.path()).read_text(encoding='utf-8')
    for term in ['nlevels = 5', 'levels = c(0.1, 0.2, 0.3)', 'slope = -2', 'left = FALSE', 'rho.bound = 0.95']:
        assert term in script, term
    page.click('#b2-reset')
    page.click('#btn-run')
    page.wait_for_function("() => window._almLastCopas()?.rho_bound === 0.9999 && window._almLastCopas()?.nlevels === 10 && !document.querySelector('#b2-export').disabled", timeout=180000)
    assert page.evaluate('() => window._almLastCopas()') == baseline, 'Default output changed after reset'
    # Calling the numerical review hook must not replace the fitted page export.
    page.evaluate('() => window.__almCopasFull({ngrid:5, nlevels:3})')
    assert not page.locator('#b2-export').is_disabled()
    with page.expect_download() as pending:
        page.click('#b2-export')
    assert 'ngrid = 10' in Path(pending.value.path()).read_text(encoding='utf-8')
    page.fill('#b2-levels', '100, 200')
    page.click('#btn-run')
    page.wait_for_function("() => window._almLastCopas()?.warning === 'orthogonal-line.empty' && !document.querySelector('#b2-export').disabled", timeout=180000)
    page.fill('#src', '0.1,0.1\n0.2,0.2\n0.3,0.3')
    assert page.locator('#b2-export').is_disabled(), 'Stale export enabled'
    assert not errors, errors
    print(json.dumps({'passed': ['mount', 'specific invalid-input refusal', 'all five settings reach fit', 'fitted R download', 'default numerical identity after reset', 'review hook preserves fitted export', 'empty contour set remains exportable', 'stale export disabled', 'no page errors'], 'failed': 0}))
    browser.close()
