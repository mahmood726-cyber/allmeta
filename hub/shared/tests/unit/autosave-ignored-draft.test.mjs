// shared/autosave.js offers the saved draft when a page opens. If the user did not answer, the
// banner went away after 30 s and the next keystroke saved the nearly empty form over the draft,
// so the earlier work was gone for good. An unanswered draft must be kept and offered again.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
const lib = await readFile(new URL('shared/autosave.js', root), 'utf8');
const html = `<!doctype html><title>t</title><main><textarea id="data"></textarea><select id="m"><option>REML<option>DL</select><textarea></textarea></main>
<script>${lib}</script><script>AlmAutosave.install({ appKey: 'app', debounceMs: 50 })</script>`;
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function open(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  await context.route('**/*', route => route.fulfill({ body: html, contentType: 'text/html' }));
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(origin + '/');
  return page;
}
const type = async (page, text) => { await page.fill('#data', text); await page.clock.runFor(200); };
const reload = async page => { await page.clock.runFor(1000); await page.reload(); };
const banner = page => page.locator('div[role=status]');
const earlier = page => page.locator('[data-alm-earlier-drafts]');
const stored = page => page.evaluate(() => AlmAutosave.peek('app')?.values.data ?? null);

test('a draft whose banner was ignored is still there after typing something else', async t => {
  const page = await open(t);
  await type(page, 'forty studies');
  await reload(page);
  await page.clock.runFor(31_000);
  assert.equal(await banner(page).count(), 0, 'the banner has gone');
  await type(page, 'x');
  await reload(page);
  assert.equal(await earlier(page).locator('button[aria-expanded]').textContent(), '1 earlier draft kept');
  await page.setViewportSize({ width: 390, height: 800 }); await reload(page);   // must not sit under the banner on a phone
  await earlier(page).locator('button[aria-expanded]').click();
  await earlier(page).getByRole('button', { name: /^Restore the draft from/ }).click();
  assert.equal(await page.inputValue('#data'), 'forty studies');
  await page.clock.runFor(200);
  assert.equal(await stored(page), 'forty studies');
  await reload(page);   // the newer draft was not answered either, so it is the one kept now
  await earlier(page).locator('button[aria-expanded]').click();
  await earlier(page).getByRole('button', { name: /^Restore the draft from/ }).click();
  assert.equal(await page.inputValue('#data'), 'x');
});

test('at most three earlier drafts are kept, newest first, and each can be deleted', async t => {
  const page = await open(t);
  for (const s of ['a', 'b', 'c', 'd', 'e']) { await type(page, s); await reload(page); }
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('alm-autosave-earlier:app'))?.drafts.map(d => d.values.data) ?? null);
  assert.deepEqual(await kept(), ['d', 'c', 'b']);
  await earlier(page).locator('button[aria-expanded]').click();
  await earlier(page).getByRole('button', { name: /^Delete/ }).nth(1).click();
  assert.deepEqual(await kept(), ['d', 'b']);
  assert.equal(await earlier(page).locator('button[aria-expanded]').textContent(), '2 earlier drafts kept');
  assert.equal(await stored(page), 'e');
});

test('Restore: continuing the draft leaves no copy behind', async t => {
  const page = await open(t);
  await type(page, 'work');
  await reload(page);
  await banner(page).getByRole('button', { name: 'Restore' }).click();
  assert.equal(await page.inputValue('#data'), 'work');
  await type(page, 'work, edited');
  await reload(page);
  assert.equal(await earlier(page).count(), 0);
  assert.equal(await stored(page), 'work, edited');
});

test('Discard deletes the draft, also when typing came first, and not the new work', async t => {
  const page = await open(t);
  await type(page, 'old');
  await reload(page);
  await banner(page).getByRole('button', { name: 'Discard' }).click();
  assert.equal(await stored(page), null);
  await type(page, 'old2');
  await reload(page);
  await type(page, 'new');
  await banner(page).getByRole('button', { name: 'Discard' }).click();
  assert.equal(await stored(page), 'new');
  await reload(page);
  assert.equal(await earlier(page).count(), 0);
});

test('clear() removes the draft and the earlier ones, and nothing comes back', async t => {
  const page = await open(t);
  await type(page, 'one'); await reload(page);
  await type(page, 'two'); await reload(page);
  await page.evaluate(() => AlmAutosave.clear('app'));
  await type(page, 'three');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['alm-autosave:app']);
});

test('Restore brings back a box that has no id or name (the CSV paste box)', async t => {
  const page = await open(t);
  await page.locator('textarea').nth(1).fill('a,b\n1,2');
  await type(page, 'main data');
  await reload(page);
  await banner(page).getByRole('button', { name: 'Restore' }).click();
  await page.clock.runFor(200);
  assert.deepEqual(await page.locator('textarea').evaluateAll(els => els.map(e => e.value)), ['main data', 'a,b\n1,2']);
  assert.equal(await page.evaluate(() => AlmAutosave.peek('app').values['idx:1']), 'a,b\n1,2');
});
