// A page that runs R keeps the R files in the browser also when it is opened directly, without visiting the hub first.
import { test, expect } from '@playwright/test';
import { ownServer } from './_own_server.mjs';

const run = page => page.evaluate(() => AlmWebR.runMetafor({
  studies: [{ label: 'A', est: 0.1, se: 0.1 }, { label: 'B', est: 0.3, se: 0.2 }, { label: 'C', est: 0.2, se: 0.15 }],
  method: 'REML', test: 'z', onStatus() {},
}));
const kept = page => page.evaluate(async () => {
  const urls = [];
  for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
  return urls;
});

test('R is kept after the first use of a page opened directly', async ({ page }) => {
  test.setTimeout(240_000);
  // On the second visit the site refuses every R file. R itself reads one small file (translations/DESCRIPTION) with a
  // request that the browser does not pass to the service worker, so that one still comes from the site.
  let secondVisit = false;
  const fromNetwork = [];
  const site = await ownServer(path => {
    if (!secondVisit || !path.includes('/r-shiny/shinylive/') || path.endsWith('/library/translations/DESCRIPTION')) return undefined;
    fromNetwork.push(path);
    return false;
  });
  try {
    await page.goto(`${site.url}/analyse-my-data/index.html`);
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
    const first = await run(page);
    expect(first.ok, first.error).toBe(true);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope)).toBe(new URL('/', page.url()).href);
    const files = await kept(page);
    expect(files.some(u => u.endsWith('/webr/webr.mjs')), files.join('\n')).toBe(true);
    expect(files.some(u => u.endsWith('.wasm')), files.join('\n')).toBe(true);
    expect(files.every(u => u.includes('/r-shiny/shinylive/'))).toBe(true);

    secondVisit = true;
    await page.reload();
    const second = await run(page);
    expect(fromNetwork, 'R files asked from the site again').toEqual([]);
    expect(second.ok, second.error).toBe(true);
    expect(second.result.mu).toBe(first.result.mu);
  } finally { await site.close(); }
});

test('a forced reload, which leaves the page without the worker, still uses the kept copy', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test force the reload; in Firefox and WebKit the first test covers a reload');
  test.setTimeout(240_000);
  let secondVisit = false;
  const fromNetwork = [];
  const site = await ownServer(path => {
    if (!secondVisit || !path.includes('/r-shiny/shinylive/') || path.endsWith('/library/translations/DESCRIPTION')) return undefined;
    fromNetwork.push(path);
    return false;
  });
  try {
    await page.goto(`${site.url}/analyse-my-data/index.html`);
    const first = await run(page);
    expect(first.ok, first.error).toBe(true);
    secondVisit = true;
    const client = await page.context().newCDPSession(page);
    await Promise.all([page.waitForEvent('load'), client.send('Page.reload', { ignoreCache: true })]);
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
    const second = await run(page);
    expect(fromNetwork, 'R files asked from the site again').toEqual([]);
    expect(second.ok, second.error).toBe(true);
    expect(second.result.mu).toBe(first.result.mu);
  } finally { await site.close(); }
});

test('a damaged kept package is loaded again, not refused at every visit', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/analyse-my-data/index.html');
  const first = await run(page);
  expect(first.ok, first.error).toBe(true);
  await page.evaluate(async () => {
    const [name] = await caches.keys(), cache = await caches.open(name);
    const key = (await cache.keys()).find(r => /\/metafor_[^/]*\.tgz$/.test(r.url));
    await cache.put(key, new Response(new Uint8Array(100)));
  });
  await page.reload();
  const second = await run(page);
  expect(second.ok, second.error).toBe(true);
  expect(second.result.mu).toBe(first.result.mu);
  // and the good package is kept again
  const size = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    const key = (await cache.keys()).find(r => /\/metafor_[^/]*\.tgz$/.test(r.url));
    return (await (await cache.match(key)).arrayBuffer()).byteLength;
  });
  expect(size).toBeGreaterThan(1000);
});

test('a package that the site itself serves wrong is still refused', async ({ page }) => {
  test.setTimeout(240_000);
  const site = await ownServer(path => (/\/metafor_[^/]*\.tgz$/.test(path) ? 'not the package' : undefined));
  try {
    await page.goto(`${site.url}/analyse-my-data/index.html`);
    const r = await run(page);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/SHA-256\/size mismatch; package refused/);
  } finally { await site.close(); }
});

test.describe('service workers refused', () => {
  test.use({ serviceWorkers: 'block' });
  test('R still runs', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/analyse-my-data/index.html');
    const r = await run(page);
    expect(r.ok, r.error).toBe(true);
  });
});
