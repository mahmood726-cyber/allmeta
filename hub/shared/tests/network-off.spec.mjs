// Network-off sweep: every local page in the hub catalog is opened with every non-localhost request aborted.
// A page passes if it makes no attempt to reach an external host while loading and throws no script error.
// Pages that currently do not pass are recorded in network-off.known.json with the reason (findings, not hidden):
// the spec fails if a page outside that list starts failing, or if a listed page has been fixed (remove it from the list).
import { test, expect } from '@playwright/test';
import fs from 'node:fs'; import vm from 'node:vm';

const root = new URL('../../../', import.meta.url);
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(new URL('hub/projects.js', root), 'utf8'), ctx);
// Local pages only; the three r-shiny pages boot a Shiny app in WebR and are not part of this sweep.
const apps = (ctx.window.HTML_APPS_PROJECTS || []).filter(a => typeof a.path === 'string' && /^\.\//.test(a.path) && !/^\.\/r-shiny\//.test(a.path));
const known = JSON.parse(fs.readFileSync(new URL('hub/shared/tests/network-off.known.json', root), 'utf8'));
// Errors that come from the abort itself or from the test environment, not from the page.
const ENV_ERR = /frame-ancestors|Failed to fetch|NetworkError|net::ERR_|Load failed/i;

test('the catalog lists local pages to sweep', () => { expect(apps.length).toBeGreaterThan(100); });

for (const app of apps) {
  const dir = app.path.replace(/^\.\//, '');
  test(`network off: ${dir}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext(); const page = await context.newPage();
    const attempts = new Set(), errors = [];
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      attempts.add(u.origin); return route.abort();
    });
    page.on('pageerror', e => { if (!ENV_ERR.test(String(e))) errors.push(String(e).split('\n')[0].slice(0, 200)); });
    const resp = await page.goto(`${baseURL}/${dir}`, { waitUntil: 'load' }).catch(e => ({ status: () => 0, err: e }));
    await page.waitForTimeout(1200);
    const problems = [];
    if (!resp || resp.status() >= 400 || resp.status() === 0) problems.push('page did not load');
    for (const o of attempts) problems.push('requests ' + o);
    for (const e of errors) problems.push('script error: ' + e);
    await context.close();
    if (known[dir]) {
      expect(problems.length, `${dir} is listed in network-off.known.json but now passes: remove it from the list`).toBeGreaterThan(0);
    } else {
      expect(problems, `${dir} is not network-off clean`).toEqual([]);
    }
  });
}
