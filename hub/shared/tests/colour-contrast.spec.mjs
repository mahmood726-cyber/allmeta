import { test, expect } from '@playwright/test';

// WCAG contrast of the text on two labels that were unreadable, from the colours the browser computes.
function luminance(value) {
  const m = value.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
  if (!m) throw new Error(`Expected an opaque computed RGB colour, got ${value}`);
  const [r, g, b] = m.slice(1).map(n => { const s = n / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

test('contrast formula', () => {
  expect(contrast('rgb(0, 0, 0)', 'rgb(255, 255, 255)')).toBe(21);
  expect(contrast('rgb(100, 100, 100)', 'rgb(100, 100, 100)')).toBe(1);
});

for (const colorScheme of ['light', 'dark']) for (const [path, selector, text] of [
  ['/index.html', '#project-grid a.project-link-primary', 'Open App'],
  ['/amstar-2/index.html', 'span.critical', 'CRITICAL'],
]) test(`${text}: ${colorScheme} contrast is at least 4.5`, async ({ page }) => {
  await page.emulateMedia({ colorScheme });
  await page.goto(path);
  await page.locator(selector).first().waitFor({ state: 'attached' });
  const pairs = await page.locator(selector).evaluateAll(els => els.map(el => {
    const s = getComputedStyle(el);
    return { text: el.textContent, color: s.color, background: s.backgroundColor, image: s.backgroundImage, opacity: s.opacity };
  }));
  expect(pairs.length).toBeGreaterThan(0);
  for (const p of pairs) {
    expect(p.text).toBe(text); expect(p.image).toBe('none'); expect(p.opacity).toBe('1');
    expect(contrast(p.color, p.background)).toBeGreaterThanOrEqual(4.5);
  }
});
