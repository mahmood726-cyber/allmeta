/** evidence-board, kanban-lab, focus-studio: failed saves are reported, tabs do not wipe each other, damaged saves open. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const PAGES = [
  { app: 'evidence-board', key: 'evidence-board-state-v1', list: 'entries', items: '#notes .note h3',
    add: async (p, t) => { await p.fill('#titleInput', t); await p.fill('#findingInput', 'f'); await p.click('#noteForm button[type="submit"]'); } },
  { app: 'kanban-lab', key: 'kanban-lab-state-v1', list: 'cards', items: '#columns .card h3',
    add: async (p, t) => { await p.fill('#titleInput', t); await p.click('#cardForm button[type="submit"]'); } },
  { app: 'focus-studio', key: 'focus-studio-state-v1', list: 'tasks', items: '#taskList .task-title',
    add: async (p, t) => { await p.fill('#taskTitle', t); await p.click('#taskForm button[type="submit"]'); } },
];

for (const { app, key, list, items, add } of PAGES) {
  const titles = p => p.locator(items).allTextContents();

  test(`${app}: when storage is full the new item still shows, with a warning`, async ({ page }) => {
    await page.goto(`${BASE}/${app}/`);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await add(page, 'New item');
    expect(await titles(page)).toContain('New item');
    await expect(page.getByRole('alert')).toContainText('Not saved');
  });

  test(`${app}: items added in two tabs are all kept`, async ({ context }) => {
    const a = await context.newPage(), b = await context.newPage();
    await a.goto(`${BASE}/${app}/`); await b.goto(`${BASE}/${app}/`);
    await add(a, 'From tab A');
    await b.waitForTimeout(300);
    await add(b, 'From tab B');
    await a.reload();
    const got = await titles(a);
    expect(got).toContain('From tab A');
    expect(got).toContain('From tab B');
    expect(new Set(got).size).toBe(got.length);
  });

  test(`${app}: a damaged entry in the saved list does not stop the page`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(([k, l]) => {
      if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem(k, JSON.stringify({ [l]: [null, { id: 'k', title: 'Kept', status: 'doing', finding: 'f', confidence: 'High', type: 'Trial' }] })); }
    }, [key, list]);
    await page.goto(`${BASE}/${app}/`);
    expect(await titles(page)).toEqual(['Kept']);
    expect(errors).toEqual([]);
  });
}

test('evidence-board: an edit saved after another tab added a note keeps both', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(`${BASE}/evidence-board/`); await b.goto(`${BASE}/evidence-board/`);
  await PAGES[0].add(a, 'First');
  await expect(b.locator('#notes h3', { hasText: 'First' })).toBeVisible();
  await b.locator('.note', { hasText: 'First' }).locator('[data-action="edit"]').click();
  await b.fill('[data-edit="title"]', 'First, edited');
  await PAGES[0].add(a, 'Second');
  await b.waitForTimeout(300);
  await b.click('[data-edit-action="save"]');
  await a.reload();
  const got = await a.locator('#notes h3').allTextContents();
  expect(got.slice(0, 2)).toEqual(['Second', 'First, edited']);
});

test('focus-studio: a block length set in one tab is not undone by a task added in another', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(`${BASE}/focus-studio/`); await b.goto(`${BASE}/focus-studio/`);
  await a.fill('#focusDuration', '40');
  await a.locator('#focusDuration').blur();
  await expect(b.locator('#focusDuration')).toHaveValue('40');
  await PAGES[2].add(b, 'From tab B');
  await a.reload();
  await expect(a.locator('#focusDuration')).toHaveValue('40');
});
