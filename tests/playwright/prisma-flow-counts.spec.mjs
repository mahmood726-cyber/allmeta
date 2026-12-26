/**
 * prisma-flow: a count field must be a non-negative whole number, or the page must say so.
 *
 * Break-test B9 (2026-12-23). readState() used parseInt on the number inputs, so "-1000" became 0,
 * "1000.7" became 1000 and "1e3" (a valid <input type=number> value) became 1, and the diagram was drawn
 * from the changed count without a word. House precedent in the same file: an unreadable search-log line
 * is NAMED in the consistency checks and blocks the diagram, the downloads and the autosave. The count
 * fields now do the same, and JSON import (which writes straight into the inputs) goes through the same check.
 * Blank stays allowed (= 0).
 *
 * Also: validate()'s guards skipped when the later stage was 0, so "removed > identified" with screened = 0
 * and "not retrieved > sought" with assessed = 0 raised nothing.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/prisma-flow/index.html';
const BENIGN = /frame-ancestors' is ignored when delivered via a <meta>/;

const IDS = { db: 'f-db', reg: 'f-reg', removed: 'f-removed', screened: 'f-screened', excludedScreen: 'f-excluded-screen',
  sought: 'f-sought', notRetrieved: 'f-not-retrieved', assessed: 'f-assessed', excludedEligible: 'f-excluded-eligible',
  studies: 'f-studies', reports: 'f-reports' };
const CONSISTENT = { db: 1000, reg: 50, removed: 150, screened: 900, excludedScreen: 800, sought: 100, notRetrieved: 10,
  assessed: 90, excludedEligible: 60, reports: 30, studies: 28 };

async function open(page, dialogs) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGE: ' + e.message));
  page.on('dialog', async d => { dialogs.push(d.message()); await d.accept(); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__almPrisma === 'function', { timeout: 10000 });
  return errors;
}
async function fillAll(page, vals) {
  for (const [k, v] of Object.entries(vals)) await page.fill('#' + IDS[k], String(v));
}
const banner = (page) => page.evaluate(() => document.getElementById('warn-banner').innerText);
const diagramText = (page) => page.evaluate(() =>
  Array.from(document.querySelectorAll('#svg-host svg text')).map(t => t.textContent).join(' | '));
const hasSvg = (page) => page.evaluate(() => !!document.querySelector('#svg-host svg'));
const saved = (page) => page.evaluate(() => localStorage.getItem('prisma-flow-v1'));

test('prisma-flow: a count that is not a non-negative whole number is named and blocks the diagram', async ({ page }) => {
  const dialogs = [];
  const errors = await open(page, dialogs);
  await fillAll(page, CONSISTENT);
  expect(await hasSvg(page), 'consistent counts draw a diagram').toBe(true);
  expect(await banner(page), 'consistent counts raise no warning').toBe('');
  const goodSaved = await saved(page);

  for (const bad of ['-1000', '1000.7', '1e3', '1000.0']) {
    await page.fill('#f-db', bad);
    const b = await banner(page);
    console.log('  db=' + JSON.stringify(bad) + ' banner=' + JSON.stringify(b.replace(/\s+/g, ' ').slice(0, 200)) + ' diagram=' + JSON.stringify((await diagramText(page)).slice(0, 80)));
    expect(b, bad + ': the field is named').toContain('Databases (n)');
    expect(b, bad + ': the offending text is quoted').toContain('"' + bad + '"');
    expect(await hasSvg(page), bad + ': no diagram is drawn from a silently changed count').toBe(false);
    expect(await saved(page), bad + ': the autosave is not overwritten').toBe(goodSaved);
  }

  // The downloads are blocked exactly like an unreadable search log (an alert, no file).
  await page.fill('#f-db', '-1000');
  for (const btn of ['#btn-svg', '#btn-png', '#btn-json']) {
    dialogs.length = 0;
    const dl = page.waitForEvent('download', { timeout: 1200 }).then(() => true, () => false);
    await page.click(btn);
    expect(await dl, btn + ' produces no file').toBe(false);
    expect(dialogs.join(' '), btn + ' says why').toContain('Databases (n)');
  }

  // Correcting the field restores the diagram and clears the warning.
  await page.fill('#f-db', '1000');
  expect(await banner(page)).toBe('');
  expect(await hasSvg(page)).toBe(true);
  expect(errors, 'no console errors').toEqual([]);
});

test('prisma-flow: blank and plain whole numbers stay valid; each bad field is named', async ({ page }) => {
  const dialogs = [];
  const errors = await open(page, dialogs);
  await page.fill('#f-db', '1000');
  await page.fill('#f-reg', '');            // blank = 0, as before
  await page.fill('#f-removed', '0');
  await page.fill('#f-screened', '1000');
  expect(await banner(page), 'blank register field is allowed').toBe('');
  expect(await hasSvg(page)).toBe(true);
  expect(await diagramText(page)).toMatch(/1,?000/);

  await page.fill('#f-removed', '2.5');
  await page.fill('#f-sought', '-3');
  const b = await banner(page);
  expect(b).toContain('Records removed before screening (total n)');
  expect(b).toContain('Reports sought for retrieval (n)');
  expect(b, 'the untouched fields are not named').not.toContain('Registers (n)');
  expect(await hasSvg(page)).toBe(false);
  expect(errors).toEqual([]);
});

test('prisma-flow: JSON import goes through the same check', async ({ page }) => {
  const dialogs = [];
  const errors = await open(page, dialogs);
  await fillAll(page, CONSISTENT);
  const good = await saved(page);

  const importJson = async (obj) => {
    await page.setInputFiles('#file-import', { name: 'state.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) });
    await page.waitForTimeout(300);
  };

  await importJson({ _schema: 'prisma-flow-v1', ...CONSISTENT, db: -1000, reg: 2.5, removed: 'many', sought: '1e3' });
  let b = await banner(page);
  console.log('  import banner: ' + JSON.stringify(b.replace(/\s+/g, ' ').slice(0, 400)));
  for (const name of ['Databases (n)', 'Registers (n)', 'Records removed before screening (total n)', 'Reports sought for retrieval (n)']) {
    expect(b, 'import names ' + name).toContain(name);
  }
  expect(await hasSvg(page), 'no diagram from an imported bad count').toBe(false);
  expect(await saved(page), 'autosave not overwritten by the imported bad counts').toBe(good);

  // A clean file clears every warning (including the ones for values the input could not hold).
  await importJson({ _schema: 'prisma-flow-v1', ...CONSISTENT });
  expect(await banner(page)).toBe('');
  expect(await hasSvg(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('prisma-flow: removed > identified and not retrieved > sought are flagged even when the later stage is 0', async ({ page }) => {
  const dialogs = [];
  const errors = await open(page, dialogs);
  const Z = { db: 0, reg: 0, removed: 0, screened: 0, excludedScreen: 0, sought: 0, notRetrieved: 0, assessed: 0, excludedEligible: 0, reports: 0, studies: 0 };

  const v = await page.evaluate((Z) => ({
    removed: window.__almPrisma({ ...Z, db: 100, removed: 500 }),
    notRet: window.__almPrisma({ ...Z, db: 1000, screened: 1000, excludedScreen: 900, sought: 100, notRetrieved: 150 }),
    okRemoved: window.__almPrisma({ ...Z, db: 100, removed: 100 }),
    okNotRet: window.__almPrisma({ ...Z, db: 1000, screened: 1000, excludedScreen: 900, sought: 100, notRetrieved: 100 }),
    blank: window.__almPrisma({ ...Z }),
    partial: window.__almPrisma({ ...Z, db: 1000, removed: 150 }),
  }), Z);
  console.log('  validate: ' + JSON.stringify(v));
  expect(v.removed.join(' ')).toMatch(/Records removed before screening \(500\) exceeds records identified \(100\)/);
  expect(v.notRet.join(' ')).toMatch(/Reports not retrieved \(150\) exceeds reports sought \(100\)/);
  expect(v.okRemoved, 'removed == identified is not impossible').toEqual([]);
  expect(v.okNotRet, 'not retrieved == sought is not impossible').toEqual([]);
  expect(v.blank, 'a blank form raises nothing').toEqual([]);
  expect(v.partial, 'a partially filled form (removed <= identified) raises nothing new').toEqual([]);

  // Same through the real fields.
  await fillAll(page, { db: 100, removed: 500 });
  expect(await banner(page)).toContain('Records removed before screening (500) exceeds records identified (100)');
  await fillAll(page, { db: 1000, removed: 0, screened: 1000, excludedScreen: 900, sought: 100, notRetrieved: 150 });
  expect(await banner(page)).toContain('Reports not retrieved (150) exceeds reports sought (100)');
  expect(errors).toEqual([]);
});

test('prisma-flow: an impossible stage is reported once, and a search log replaces an unreadable imported count', async ({ page }) => {
  await open(page, []);
  await fillAll(page, { db: 10, reg: 0, removed: 50, screened: 0, excludedScreen: 0, sought: 0, notRetrieved: 3, assessed: 0, excludedEligible: 0, studies: 0, reports: 0 });
  const b = await banner(page);
  expect(b.match(/exceeds records identified/g)).toHaveLength(1);
  expect(b.match(/exceeds reports sought/g)).toHaveLength(1);
  await page.locator('#file-import').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ db: 'abc', reg: 0 })) });
  await expect.poll(() => banner(page)).toContain('"abc"');
  await page.fill('#f-search-log', 'MEDLINE, 120');
  expect(await page.inputValue('#f-db')).toBe('120');
  expect(await banner(page)).not.toContain('abc');
  expect(await hasSvg(page)).toBe(true);
});
