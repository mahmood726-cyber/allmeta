import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(process.env.EXPORT_TEST_ROOT || fileURLToPath(new URL('../../../../../', import.meta.url)));
const origin = 'http://127.0.0.1:8000';
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

export async function launch() {
  return chromium.launch({ headless: true, ...(process.env.EXPORT_TEST_BROWSER_CHANNEL ? { channel: process.env.EXPORT_TEST_BROWSER_CHANNEL } : {}) });
}

// Serve the real files through browser interception. No server, occupied port,
// external request, copied engine, or mocked computation is involved.
export async function open(browser, app) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + path.sep)) return route.abort();
    try { await route.fulfill({ body: await readFile(file), contentType: mime[path.extname(file)] || 'application/octet-stream' }); }
    catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    const blobs = new Map(), create = URL.createObjectURL.bind(URL);
    window.__exportDownloads = [];
    URL.createObjectURL = blob => { const url = create(blob); blobs.set(url, blob); return url; };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && blobs.has(this.href)) {
        const entry = { name: this.download, text: null };
        window.__exportDownloads.push(entry);
        blobs.get(this.href).text().then(text => { entry.text = text; });
      } else click.call(this);
    };
  });
  await page.goto(`${origin}/${app}/`);
  return page;
}

export async function download(page, selector) {
  const before = await page.evaluate(() => window.__exportDownloads.length);
  await page.locator(selector).click();
  await page.waitForFunction(n => window.__exportDownloads.length > n && window.__exportDownloads.at(-1).text !== null, before);
  return page.evaluate(() => window.__exportDownloads.at(-1));
}

export async function table(page, selector) {
  return page.locator(selector + ' tr').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('th,td')].map(cell => cell.textContent.trim())));
}
