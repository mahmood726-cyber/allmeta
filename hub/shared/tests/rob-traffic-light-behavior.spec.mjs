/**
 * rob-traffic-light-behavior.spec.mjs: the traffic-light glyphs follow the
 * robvis convention (robvis 0.3.1 rob_traffic_light, RoB 2:
 * Low "+", Some concerns "-", High "x"), so a plot read in greyscale or by a
 * colour-blind reader means the same as a robvis plot. Shorthand inputs whose
 * meaning differs from robvis keep their documented reading but are named in
 * the parse notes.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/rob-traffic-light/';

async function setInput(page, domains, data) {
  await page.fill('#f-domains', domains);
  await page.fill('#f-data', data);
}

// Glyph drawn on each filled traffic-light cell, row by row.
const glyphs = (page) => page.evaluate(() => {
  const out = [];
  const svg = document.querySelector('#svg-host svg');
  for (const c of svg.querySelectorAll('circle[r="12"]')) {
    const t = c.nextElementSibling;
    out.push(t && t.tagName === 'text' && t.getAttribute('x') === c.getAttribute('cx') ? t.textContent : '');
  }
  return out;
});

test.describe('rob-traffic-light', () => {
  test('glyphs follow robvis: low +, some concerns -, high x', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, D2, D3', 'Trial A, low, some, high');
    const g = await glyphs(page);
    expect(g.length).toBe(3);
    expect(g[0]).toBe('+');
    expect(['-', '\u2212']).toContain(g[1]);
    expect(['x', '\u00d7']).toContain(g[2]);
  });

  test('robvis-ambiguous shorthand keeps its reading and is named in the parse notes', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, D2, D3', 'Trial A, +, -, ?\nTrial B, low, low, x');
    const g = await glyphs(page);
    // documented reading kept: "-" High, "?" Some concerns; "x" Unclear (no glyph)
    expect(['x', '\u00d7']).toContain(g[1]);
    expect(['-', '\u2212']).toContain(g[2]);
    const notes = await page.textContent('#warn-banner');
    expect(notes).toMatch(/Line 1 col 3: "-" read as High/);
    expect(notes).toMatch(/Line 1 col 4: "\?" read as Some concerns/);
    expect(notes).toMatch(/Line 2 col 4: "x" read as Unclear/);
    // plain words raise no note
    await setInput(page, 'D1, D2, D3', 'Trial A, low, some, high');
    expect((await page.textContent('#warn-banner')).trim()).toBe('');
  });
});
