// Round 4 / G: text that is unreadable in dark colour scheme (contrast < 4.5:1).
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function contrast(page, sel, focus) {
  const loc = page.locator(sel).first();
  await expect(loc, sel).toHaveCount(1);
  if (focus) await loc.focus();
  return loc.evaluate((el) => {
    const parse = (s) => { const m = s.match(/[\d.]+/g).map(Number); if (m.length < 4) m.push(1); return m; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const layers = [];
    let base = [16, 21, 19, 1];
    for (let x = el; x; x = x.parentElement) { const c = parse(getComputedStyle(x).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] > 0.95) break; }
    let bg = base;
    for (const c of layers.reverse()) bg = [0, 1, 2].map((i) => c[i] * c[3] + bg[i] * (1 - c[3])).concat([1]);
    const fg = parse(getComputedStyle(el).color);
    const a = lum(fg), b = lum(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

const CASES = [
  // [page, selector, focus first?]
  ['Truthcert1', '.summary'], ['Truthcert1', '.meta'], ['Truthcert1', '.badge'], ['Truthcert1', 'h2'], ['Truthcert1', '.footer a'],
  ['IPD-Meta-Pro', '.summary'], ['Pairwiseai', '.summary'], ['dosehtml', '.summary'], ['dosehtml', '.summary a'],
  ['kanban-lab', '.column[data-status=backlog] h2'], ['kanban-lab', '.card h3'], ['kanban-lab', '.card p'], ['kanban-lab', '#searchInput'], ['kanban-lab', '#seedBoard'],
  ['fragility', 'header code'], ['hsroc', 'header code'], ['prisma-checklist', '.section-h'],
  ['hsroc', '.skip-link', true], ['kanban-lab', '.skip-link', true], ['Truthcert1', '.skip-link', true], ['benefit-risk', '.skip-link', true], ['new-methods', '.skip-link', true], ['HTA', '.skip-link', true], ['effect-size-converter', '.localllm-run'], ['focus-studio', '.chip.active'],
  ['nma-dose-response-app', '.example-tag'],
];
for (const [pg, sel, focus] of CASES) {
  test(`dark: ${pg} ${sel} has >= 4.5:1 contrast`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`${BASE}/${pg}/index.html`);
    await page.waitForTimeout(300);
    const c = await contrast(page, sel, focus);
    expect(c, `${pg} ${sel}`).toBeGreaterThanOrEqual(4.5);
  });
}
