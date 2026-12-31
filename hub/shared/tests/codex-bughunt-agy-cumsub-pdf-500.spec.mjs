// jsPDF caps a page at 14400 pt. A 420-subgroup plot is ~15300 pt tall, so the PDF used a
// 14400 pt page with the image placed past it: the bottom ~21% (last subgroups, overall
// diamond, axis, between-subgroup Q) was cut off. The image must fit inside the page.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('cumulative-subgroup: PDF of 420 subgroups is scaled to fit the page, not clipped', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/cumulative-subgroup/index.html');
  const lines = [];
  for (let i = 1; i <= 420; i++) {
    lines.push(`Study_${i}, ${(-0.25 + ((i * 37) % 100 - 50) * 0.008).toFixed(4)}, ${(0.08 + (i % 15) * 0.015).toFixed(4)}, ${2000 + (i % 25)}, Subgroup_${i}`);
  }
  await page.evaluate((txt) => {
    document.getElementById('f-view').value = 'subgroup';
    const el = document.getElementById('f-data');
    el.value = txt;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, lines.join('\n'));
  await expect(page.locator('#svg-host svg')).toBeVisible();
  const vb = await page.evaluate(() => document.querySelector('#svg-host svg').getAttribute('viewBox').split(/\s+/).map(Number));
  expect(vb[3], 'plot taller than the PDF page limit').toBeGreaterThan(14400);
  const dlP = page.waitForEvent('download', { timeout: 120_000 });
  await page.click('#alm-chart-mount button[data-fmt="pdf"]');
  const file = await (await dlP).path();
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  const read = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b.toString('latin1'); };
  const head = read(0, 8192), tail = read(Math.max(0, size - 16384), Math.min(16384, size));
  fs.closeSync(fd);
  const mb = (tail.match(/\/MediaBox\s*\[([^\]]+)\]/) || head.match(/\/MediaBox\s*\[([^\]]+)\]/));
  const [, , pw, ph] = mb[1].trim().split(/\s+/).map(Number);
  const cm = head.match(/([\d.]+)\s+0\s+0\s+([\d.]+)\s+([\d.-]+)\s+([\d.-]+)\s+cm/) || tail.match(/([\d.]+)\s+0\s+0\s+([\d.]+)\s+([\d.-]+)\s+([\d.-]+)\s+cm/);
  const [iw, ih, ix, iy] = cm.slice(1).map(Number);
  expect(ph).toBeLessThanOrEqual(14400);
  // image rectangle [ix, iy, ix+iw, iy+ih] lies inside the page [0,0,pw,ph]
  expect(ix).toBeGreaterThanOrEqual(-0.5);
  expect(iy).toBeGreaterThanOrEqual(-0.5);
  expect(ix + iw).toBeLessThanOrEqual(pw + 0.5);
  expect(iy + ih).toBeLessThanOrEqual(ph + 0.5);
  // aspect ratio kept
  expect(Math.abs(iw / ih - vb[2] / vb[3])).toBeLessThan(0.003);
});
