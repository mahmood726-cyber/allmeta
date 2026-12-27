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

// RoB 2 / robvis: an overall judgement cannot be lower risk than the worst domain (Low overall needs every
// domain Low). A user-entered Overall that is less severe is kept as typed but flagged in the parse notes.
test.describe('rob-traffic-light overall vs worst domain', () => {
  test('warns when Overall is less severe than the worst domain, and does not change the rating', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, D2, D3, Overall', 'Trial A, low, some, low, low\nTrial B, low, high, low, some\nTrial C, low, some, low, some\nTrial D, low, low, low, low');
    const notes = await page.textContent('#warn-banner');
    expect(notes).toMatch(/Line 1: Overall \(Low\) is lower risk than the worst domain \(Some concerns\)/);
    expect(notes).toMatch(/Line 2: Overall \(Some concerns\) is lower risk than the worst domain \(High\)/);
    expect(notes).not.toMatch(/Line 3/);
    expect(notes).not.toMatch(/Line 4/);
    // the entered judgement is not changed: Trial A's Overall cell still shows the Low glyph
    expect((await glyphs(page))[3]).toBe('+');
  });

  test('the built-in example raises no overall-consistency warning', async ({ page }) => {
    await page.goto(APP_URL);
    await page.click('#btn-example');
    const data = await page.inputValue('#f-data');
    expect(data).toContain('Smith 2018');
    expect(data).not.toContain('Smith 2018, low, low, low, some, low, low'); // Overall Low beside a Some-concerns domain
    expect(await page.textContent('#warn-banner')).not.toMatch(/lower risk than the worst domain/);
  });
  // Fault classes of robvis 0.3.1 (audit register rows R2-R4, 24 Dec 2026), tested on this page.
  const notes = (page) => page.evaluate(() => document.getElementById('warn-banner').innerText);
  const svgText = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#svg-host svg text')).map(t => t.textContent).join(' | '));

  test('summary bars are unweighted and say so (they were headed "WEIGHTED SUMMARY")', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, Overall', 'A, low, low\nB, high, high');
    await expect.poll(() => svgText(page)).toContain('SUMMARY (SHARE OF STUDIES, UNWEIGHTED)');
    expect(await svgText(page)).not.toContain('WEIGHTED SUMMARY');
    expect(await page.locator('body').innerText()).not.toMatch(/the weighted summary bar/i);
  });

  test('ROBINS-I labels folded into three levels are named; full labels are matched whole, not by first letter', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, D2, D3, Overall', 'S1, Some concerns, No information, Moderate, Serious\nS2, Critical, Low, High, Unclear');
    await expect.poll(() => notes(page)).toContain('"Serious" (ROBINS-I) is drawn as High');
    const n = await notes(page);
    expect(n).toContain('"Moderate" (ROBINS-I) is drawn as Some concerns');
    expect(n).toContain('"Critical" (ROBINS-I) is drawn as High, the same as Serious');
    expect(n).not.toContain('unrecognized');
    // robvis reads "Some concerns" in ROBINS-I data as Serious (first letter s); here it is Some concerns ("-")
    expect((await glyphs(page))[0]).toBe('\u2212');
  });

  test('a label outside the list is reported and left blank, never drawn as another level', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, Overall', 'S1, Probably low, low\nS2, high, high');
    await expect.poll(() => notes(page)).toContain('unrecognized rating "Probably low"');
    expect(await notes(page)).toContain('D1: summary bar covers 1 of 2 studies');
  });

  test('a study with an empty cell is named and the bar says how many studies it covers', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, D2, Overall', 'A, low, , low\nB, high, high, high\nC, low, low, low');
    await expect.poll(() => notes(page)).toContain('Line 1 col 3: no rating');
    expect(await notes(page)).toContain('D2: summary bar covers 2 of 3 studies');
  });

  test('two rows with the same study name stay two rows (robvis draws them on top of each other)', async ({ page }) => {
    await page.goto(APP_URL);
    await setInput(page, 'D1, Overall', 'Smith 2018, low, low\nSmith 2018, high, high\nJones 2019, some, some');
    await expect.poll(async () => (await glyphs(page)).length).toBe(6);
    expect(await glyphs(page)).toEqual(['+', '+', '\u00d7', '\u00d7', '\u2212', '\u2212']);
    const labels = await page.evaluate(() => Array.from(document.querySelectorAll('#svg-host svg text')).filter(t => t.textContent === 'Smith 2018').length);
    expect(labels).toBe(2);
  });
});
