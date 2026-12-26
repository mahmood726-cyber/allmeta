/** Buttons that replace or clear work offer Undo, and the offer goes once newer work exists. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const file = (body) => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(body)) });
const undo = (page) => page.locator('#alm-undo');

test('kanban-lab: Reset Seed Data', async ({ page }) => {
  await page.goto(BASE + '/kanban-lab/');
  await page.fill('#titleInput', 'My own card');
  await page.click('#cardForm button[type="submit"]');
  await page.click('#seedBoard');
  await expect(page.getByText('My own card')).toHaveCount(0);
  await undo(page).click();
  await expect(page.getByText('My own card')).toBeVisible();
  await page.reload();
  await expect(page.getByText('My own card')).toBeVisible();
});

test('Reset pressed twice: Undo still brings back the user\'s own work', async ({ page }) => {
  await page.goto(BASE + '/kanban-lab/');
  await page.fill('#titleInput', 'My own card');
  await page.click('#cardForm button[type="submit"]');
  await page.dblclick('#seedBoard');
  await undo(page).click();
  await expect(page.getByText('My own card')).toBeVisible();
  await page.goto(BASE + '/evidence-board/');
  await page.fill('#titleInput', 'My note');
  await page.fill('#findingInput', 'finding');
  await page.click('#noteForm button[type="submit"]');
  await page.dblclick('#resetSeed');
  await undo(page).click();
  await expect(page.locator('#totalNotes')).toHaveText('3');
});

test('kanban-lab: Undo goes once a newer card exists', async ({ page }) => {
  await page.goto(BASE + '/kanban-lab/');
  await page.click('#seedBoard');
  await page.fill('#titleInput', 'Newer card');
  await page.click('#cardForm button[type="submit"]');
  await expect(undo(page)).toHaveCount(0);
  await expect(page.getByText('Newer card')).toBeVisible();
});

test('evidence-board: Reset Seed Notes and Import JSON', async ({ page }) => {
  await page.goto(BASE + '/evidence-board/');
  await page.fill('#titleInput', 'My note');
  await page.fill('#findingInput', 'finding');
  await page.click('#noteForm button[type="submit"]');
  await page.click('#resetSeed');
  await undo(page).click();
  await expect(page.locator('#totalNotes')).toHaveText('3');
  await page.setInputFiles('#importJson', file({ entries: [] }));
  await expect(page.locator('#totalNotes')).toHaveText('0');
  await undo(page).click();
  await expect(page.locator('#totalNotes')).toHaveText('3');
});

test('thematic-synthesis: Load demo and Clear', async ({ page }) => {
  await page.goto(BASE + '/thematic-synthesis/');
  await page.fill('#q-text', 'quote');
  await page.fill('#q-code', 'my code');
  await page.fill('#q-theme', 'my theme');
  await page.click('#btn-add');
  for (const button of ['#btn-demo', '#btn-clear']) {
    await page.click(button);
    await expect(page.locator('#tbl')).not.toContainText('my code');
    await undo(page).click();
    await expect(page.locator('#tbl tr')).toHaveCount(1);
    await expect(page.locator('#tbl')).toContainText('my code');
  }
});

test('prisma-checklist: Clear and Load JSON', async ({ page }) => {
  await page.goto(BASE + '/prisma-checklist/');
  await page.selectOption('#status-1', 'yes');
  await page.fill('#loc-1', 'p. 1');
  await page.click('#btn-clear');
  await undo(page).click();
  await expect(page.locator('#loc-1')).toHaveValue('p. 1');
  await page.setInputFiles('#file', file({ '2': { status: 'no' } }));
  await expect(page.locator('#loc-1')).toHaveValue('');
  await undo(page).click();
  await expect(page.locator('#loc-1')).toHaveValue('p. 1');
  await expect(page.locator('#status-1')).toHaveValue('yes');
  await expect(page.locator('#status-2')).toHaveValue('');
});

test('prisma-screen: Load example and Import', async ({ page }) => {
  await page.goto(BASE + '/prisma-screen/');
  const mine = 'R1, My record, include, include, full_text, ';
  await page.fill('#f-data', mine);
  await page.click('#btn-example');
  await undo(page).click();
  await expect(page.locator('#f-data')).toHaveValue(mine);
  await page.setInputFiles('#file-import', file({ records: [] }));
  await expect(page.locator('#f-data')).not.toHaveValue(mine);
  await undo(page).click();
  await expect(page.locator('#f-data')).toHaveValue(mine);
});

test('workbench: Load example and Load from bus', async ({ page }) => {
  await page.goto(BASE + '/workbench/');
  const mine = 'My trial, 0.5, 0.2\nOther trial, 0.1, 0.3';
  await page.fill('#f-data', mine);
  await page.click('#btn-example');
  await undo(page).click();
  await expect(page.locator('#f-data')).toHaveValue(mine);
  await page.click('#btn-save-bus');
  await page.fill('#f-data', 'Newer, 0.2, 0.1');
  await page.click('#btn-load-bus');
  await undo(page).click();
  await expect(page.locator('#f-data')).toHaveValue('Newer, 0.2, 0.1');
});
