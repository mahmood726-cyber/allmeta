/**
 * b12-save.spec.mjs — paper B12: quadas-2 and cerqual save in the browser
 * (local only), export an assessment as JSON, restore it, and refuse
 * malformed files visibly. cerqual also records a reviewer override with a
 * required reason beside the (unchanged) derived confidence. quadas-2 states
 * that applicability covers domains 1-3 only.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8088').replace(/\/+$/, '');

async function download(page, btn) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click(btn)]);
  return JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
}
const importText = (page, name, text) =>
  page.setInputFiles('#file-import', { name, mimeType: 'application/json', buffer: Buffer.from(text) });

test.describe('cerqual save/export/restore/override', () => {
  const URL_ = BASE + '/cerqual/';
  test('export, restore, override with reason; derived value stays', async ({ page }) => {
    await page.goto(URL_);
    // finding 1 (minor, none, minor, none) derives High. Override to Low with a reason.
    await expect(page.locator('[data-derived="0"]')).toHaveText('High');
    await page.selectOption('select[data-ov="level"][data-i="0"]', 'low');
    // no reason yet: export is refused visibly and no download happens
    await page.click('#btn-export');
    await expect(page.locator('#io-status')).toContainText(/reason/i);
    await expect(page.locator('#io-status')).toHaveAttribute('role', 'alert');
    await page.fill('input[data-ov="reason"][data-i="0"]', 'Minor concerns in all components together lower confidence');
    // derived value still displayed and unchanged
    await expect(page.locator('[data-derived="0"]')).toHaveText('High');
    const out = await download(page, '#btn-export');
    expect(out.format).toBe('allmeta-cerqual-v1');
    expect(out.findings).toHaveLength(4);
    expect(out.findings[0].derived_confidence).toBe('High');
    expect(out.findings[0].override).toMatchObject({ level: 'low', reason: 'Minor concerns in all components together lower confidence' });
    expect(out.findings[1].override).toBeUndefined();
    // restore into a fresh page and report what was restored
    await page.goto(URL_);
    await importText(page, 'a.json', JSON.stringify(out));
    await expect(page.locator('#io-status')).toContainText('Restored 4 findings with 1 reviewer override');
    await expect(page.locator('select[data-ov="level"][data-i="0"]')).toHaveValue('low');
    await expect(page.locator('input[data-ov="reason"][data-i="0"]')).toHaveValue(/lower confidence/);
    await expect(page.locator('[data-derived="0"]')).toHaveText('High');
  });
  test('the exported picture gives the override and its reason', async ({ page }) => {
    await page.goto(URL_);
    const heat = page.locator('#heat');
    const reason = 'Minor concerns in every component <together>, ' + 'and a second sentence that needs another line '.repeat(3).trim();
    await page.selectOption('select[data-ov="level"][data-i="0"]', 'low');
    // where a line breaks depends on the browser's font
    const notes = () => heat.locator('text[x="15"]').allTextContents().then((t) => t.join(' '));
    expect(await notes()).toContain('the derived High is shown; the override to Low has no reason yet.');
    await expect(heat).not.toContainText('*');
    await page.fill('input[data-ov="reason"][data-i="0"]', reason);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /SVG/ }).first().click()]);
    const svg = fs.readFileSync(await dl.path(), 'utf8');
    const texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    expect(texts.filter((t) => t === 'Low *')).toHaveLength(1);
    expect(texts.slice(texts.findIndex((t) => t.startsWith('* Row 1'))).join(' ').replace(/\s+/g, ' ')).toContain("reviewer's judgement Low, derived High. Reason: " + reason);
    // every line lies inside the picture
    expect(await page.evaluate(() => { const s = document.getElementById('heat'), v = s.viewBox.baseVal;
      return [...s.querySelectorAll('text[font-size="10"][x="15"]')].every((t) => { const b = t.getBBox(); return b.x + b.width <= v.width && b.y + b.height <= v.height; }); })).toBe(true);
    await expect(page.locator('[data-derived="0"]')).toHaveText('High');
  });
  test('an assessment without findings is restored, from the browser and from a file', async ({ page }) => {
    await page.goto(URL_);
    while (await page.locator('[data-del]').count()) await page.locator('[data-del]').first().click();
    await page.click('#btn-save');
    const out = await download(page, '#btn-export');
    expect(out.findings).toEqual([]);
    for (const restore of [() => page.click('#btn-load'), () => importText(page, 'empty.json', JSON.stringify(out))]) {
      await page.goto(URL_);
      await expect(page.locator('#body tr')).toHaveCount(4);
      await restore();
      await expect(page.locator('#io-status')).toContainText('Restored 0 findings');
      await expect(page.locator('#body tr')).toHaveCount(0);
    }
    await importText(page, 'none.json', JSON.stringify({ format: out.format }));
    await expect(page.locator('#io-status')).toContainText('no findings array');
  });
  test('malformed files are refused visibly and change nothing', async ({ page }) => {
    await page.goto(URL_);
    const before = await page.locator('#body').innerHTML();
    const good = await page.evaluate(() => window.__almCerqualExport());
    const cases = [
      ['not json {', /not valid json/i],
      [JSON.stringify({ format: 'something-else', findings: [] }), /not a cerqual/i],
      [JSON.stringify({ ...good, findings: [{ ...good.findings[0], method: 'catastrophic' }] }), /method/],
      [JSON.stringify({ ...good, findings: [{ ...good.findings[0], override: { level: 'low', reason: '  ' } }] }), /reason/i],
    ];
    for (const [txt, re] of cases) {
      await importText(page, 'bad.json', txt);
      await expect(page.locator('#io-status')).toContainText(/refused/i);
      await expect(page.locator('#io-status')).toContainText(re);
      await expect(page.locator('#io-status')).toHaveAttribute('role', 'alert');
      expect(await page.locator('#body').innerHTML()).toBe(before);
    }
  });
  test('save in browser and restore after reload (local only)', async ({ page }) => {
    await page.goto(URL_);
    await page.fill('input[data-k="finding"][data-i="0"]', 'Edited finding text');
    await page.click('#btn-save');
    await expect(page.locator('#io-status')).toContainText(/saved/i);
    await page.goto(URL_);
    await page.click('#btn-load');
    await expect(page.locator('input[data-k="finding"][data-i="0"]')).toHaveValue('Edited finding text');
    await expect(page.locator('#io-status')).toContainText('Restored 4 findings');
  });
});

test.describe('quadas-2 save/export/restore + applicability scope', () => {
  const URL_ = BASE + '/quadas-2/';
  test('applicability scope stated beside the summary/applicability heading', async ({ page }) => {
    await page.goto(URL_);
    const note = page.locator('#app-scope-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText(/domains 1.3 only/i);
    await expect(page.locator('#summary-tbl thead')).toContainText(/domains 1.3/i);
  });
  test('export, restore round trip with answers and judgements', async ({ page }) => {
    await page.goto(URL_);
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
    for (const q of ['1.1', '1.2', '1.3']) await page.check(`input[name="D1-${q}"][value="Y"]`, { force: true });
    await page.check('input[name="D2-2.1"][value="N"]', { force: true });
    await page.selectOption('select[data-domain="D2"][data-judge="rob"]', 'unclear');
    await page.selectOption('select[data-domain="D1"][data-judge="app"]', 'high');
    const out = await download(page, '#btn-export');
    expect(out.format).toBe('allmeta-quadas2-v1');
    expect(out.domains.D1.answers['1.2']).toBe('Y');
    expect(out.domains.D2.answers['2.1']).toBe('N');
    expect(out.domains.D2.rob_judgement).toBe('unclear');
    expect(out.domains.D1.applicability_judgement).toBe('high');
    expect(out.domains.D1.suggested_rob).toBe('low');
    await page.goto(URL_);
    await importText(page, 'q.json', JSON.stringify(out));
    await expect(page.locator('#io-status')).toContainText('Restored 4 signalling-question answers and 2 reviewer judgements');
    await expect(page.locator('input[name="D2-2.1"][value="N"]')).toBeChecked();
    await expect(page.locator('select[data-domain="D2"][data-judge="rob"]')).toHaveValue('unclear');
    await expect(page.locator('#dom-D1 [data-kind="rob"]')).toHaveText('RoB: Low');
  });
  test('malformed files refused visibly, state unchanged', async ({ page }) => {
    await page.goto(URL_);
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
    await page.check('input[name="D1-1.1"][value="Y"]', { force: true });
    const good = await page.evaluate(() => window.__almQuadasExport());
    const bad = JSON.parse(JSON.stringify(good)); bad.domains.D3.answers['3.1'] = 'maybe';
    const bad2 = JSON.parse(JSON.stringify(good)); bad2.domains.D4.applicability_judgement = 'low';
    for (const [txt, re] of [['nope', /not valid json/i], [JSON.stringify({ format: 'x' }), /not a quadas-2/i],
      [JSON.stringify(bad), /3\.1/], [JSON.stringify(bad2), /D4/]]) {
      await importText(page, 'bad.json', txt);
      await expect(page.locator('#io-status')).toContainText(/refused/i);
      await expect(page.locator('#io-status')).toContainText(re);
      await expect(page.locator('input[name="D1-1.1"][value="Y"]')).toBeChecked();
    }
  });
  test('save in browser and restore after reload', async ({ page }) => {
    await page.goto(URL_);
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
    await page.check('input[name="D4-4.1"][value="N"]', { force: true });
    await page.click('#btn-save');
    await expect(page.locator('#io-status')).toContainText(/saved/i);
    await page.goto(URL_);
    await page.click('#btn-load');
    await expect(page.locator('input[name="D4-4.1"][value="N"]')).toBeChecked();
  });
});
