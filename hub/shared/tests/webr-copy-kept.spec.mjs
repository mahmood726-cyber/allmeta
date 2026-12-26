// A page that runs R keeps the R files in the browser also when it is opened directly, without visiting the hub first.
import { test, expect } from '@playwright/test';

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
  await page.goto('/analyse-my-data/index.html');
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  const first = await run(page);
  expect(first.ok, first.error).toBe(true);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope)).toBe(new URL('/', page.url()).href);
  const files = await kept(page);
  expect(files.some(u => u.endsWith('/webr/webr.mjs')), files.join('\n')).toBe(true);
  expect(files.some(u => u.endsWith('.wasm')), files.join('\n')).toBe(true);
  expect(files.every(u => u.includes('/r-shiny/shinylive/'))).toBe(true);

  // The second visit takes R from that copy. R itself reads one small file (translations/DESCRIPTION) with a request that
  // the browser does not pass to the service worker, so that one still comes from the site.
  const fromNetwork = [];
  await page.context().route('**/r-shiny/shinylive/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library/translations/DESCRIPTION')) return route.continue();
    fromNetwork.push(path);
    return route.abort();
  });
  await page.reload();
  const second = await run(page);
  expect(second.ok, second.error).toBe(true);
  expect(fromNetwork).toEqual([]);
  expect(second.result.mu).toBe(first.result.mu);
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
  await page.context().route('**/metafor_*.tgz', route => route.fulfill({ body: 'not the package' }));
  await page.goto('/analyse-my-data/index.html');
  const r = await run(page);
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/SHA-256\/size mismatch; package refused/);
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
