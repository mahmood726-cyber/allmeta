/**
 * F-sweep2-pico.spec.mjs — pico: commas inside brackets no longer split the Boolean skeleton.
 * "SGLT2 inhibitors (dapagliflozin, empagliflozin, canagliflozin)" gave
 * ("SGLT2 inhibitors (dapagliflozin" OR empagliflozin OR canagliflozin)): unbalanced brackets.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const url = p => BASE + '/' + p + '/index.html';
const bal = s => { let d = 0; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (d < 0) return false; } return d === 0; };

async function fill(page, v) {
  for (const [k, x] of Object.entries(v)) await page.fill('#' + k, x);
  await page.waitForTimeout(150);
  return (await page.innerText('#bool')).replace(/\s+/g, ' ').trim();
}

test.describe('pico Boolean skeleton keeps brackets balanced', () => {
  test.beforeEach(async ({ page }) => { await page.goto(url('pico')); });
  test('class with its members in brackets', async ({ page }) => {
    const s = await fill(page, { P: 'adults with chronic heart failure', I: 'SGLT2 inhibitors (dapagliflozin, empagliflozin, canagliflozin)', C: 'placebo or standard care', O: 'cardiovascular death; heart failure hospitalisation' });
    expect(bal(s)).toBe(true);
    expect(s).toBe('("adults with chronic heart failure") AND ("SGLT2 inhibitors" OR dapagliflozin OR empagliflozin OR canagliflozin) AND (placebo OR "standard care") AND ("cardiovascular death" OR "heart failure hospitalisation")');
  });
  test('a stray bracket never leaves the skeleton unbalanced', async ({ page }) => {
    const s = await fill(page, { P: 'a (b', I: 'x) y, z' });
    expect(bal(s)).toBe(true);
  });
  test('plain comma, "or" and slash lists still split', async ({ page }) => {
    const s = await fill(page, { P: 'children, adults / elderly', I: 'BCG', O: 'tb' });
    expect(s).toBe('(children OR adults OR elderly) AND (BCG) AND (tb)');
  });
});
