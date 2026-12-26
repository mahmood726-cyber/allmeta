import { test, expect } from '@playwright/test';

// The chart toolbar (+, -, reset, pan) of the dose-response app called applyChartTransform, which
// was defined inside another function: the first zoom threw after the canvas had been cleared, so
// the chart went blank and the rest of the update did not run. Checked on the page and on the
// production build, which is generated from the same source.

async function open(page, file) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('nma-quickstart-dismissed', 'true');
    localStorage.setItem('nma_wizard_dismissed', 'true');
  });
  await page.goto(`/nma-dose-response-app/${file}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window._nmaState && window._nmaState.wasm && window._nmaState.rawData.length > 0, null, { timeout: 20_000 });
  await page.evaluate(() => document.getElementById('runAnalysis').click());
  await page.waitForFunction(() => window._nmaState.hoverPoints.length > 0, null, { timeout: 10_000 });
  return errors;
}

const chart = (page) => page.evaluate(() => {
  const c = document.getElementById('doseChart');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let ink = 0, hash = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { ink++; hash = (hash * 31 + i + d[i]) | 0; }
  return { ink, hash };
});

const press = (page, action) => page.evaluate(a =>
  document.getElementById('doseChart').closest('.canvas-wrap').querySelector(`[data-action="${a}"]`).click(), action);

for (const file of ['index.html', 'index.prod.html']) {
  test(`${file}: zoom in redraws the dose chart and reset restores it`, async ({ page }) => {
    const errors = await open(page, file);
    const before = await chart(page);
    expect(before.ink).toBeGreaterThan(1000);

    await press(page, 'zoom-in');
    await expect.poll(async () => (await chart(page)).ink, { timeout: 5000 }).toBeGreaterThan(1000);
    expect((await chart(page)).hash).not.toBe(before.hash);

    await press(page, 'reset');
    await expect.poll(async () => (await chart(page)).hash, { timeout: 5000 }).toBe(before.hash);
    expect(errors).toEqual([]);
  });
}

test('index.html: on a zoomed chart the tooltip belongs to the point under the pointer', async ({ page }) => {
  await open(page, 'index.html');
  for (let i = 0; i < 3; i++) await press(page, 'zoom-in');
  const target = await page.evaluate(() => {
    const s = window._nmaState, r = document.getElementById('doseChart').getBoundingClientRect();
    const z = 1.2 ** 3;
    // The point farthest from the centre that is still drawn inside the zoomed chart.
    const at = s.hoverPoints.map(p => ({ dose: p.dose, treatment: p.treatment, x: r.width / 2 + z * (p.x - r.width / 2), y: r.height / 2 + z * (p.y - r.height / 2) }))
      .filter(p => p.x > 5 && p.x < r.width - 5 && p.y > 5 && p.y < r.height - 5)
      .sort((a, b) => Math.hypot(b.x - r.width / 2, b.y - r.height / 2) - Math.hypot(a.x - r.width / 2, a.y - r.height / 2))[0];
    document.getElementById('doseChart').dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + at.x, clientY: r.top + at.y, bubbles: true }));
    const tip = document.getElementById('doseTooltip');
    return { ...at, opacity: tip.style.opacity, text: tip.textContent };
  });
  expect(target.opacity).toBe('1');
  expect(target.text).toContain(`${target.treatment} | dose`);
});

test('index.html: after Pan the chart follows a drag, and does not move when no button is held', async ({ page }) => {
  await open(page, 'index.html');
  const canvas = page.locator('#doseChart');
  await canvas.scrollIntoViewIfNeeded();
  const r = await canvas.boundingBox();
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const pan = () => page.evaluate(() => { const c = window._nmaState.charts.doseChart; return [c.panX, c.panY]; });

  for (let i = 0; i < 3; i++) await press(page, 'zoom-in');
  await press(page, 'pan');
  // Moving onto the chart used to shift it by the whole pointer position, which left it blank.
  await page.mouse.move(cx - 50, cy);
  await page.mouse.move(cx, cy);
  expect(await pan()).toEqual([0, 0]);

  // A drag of 30 px moves the drawing 30 px on screen; the pan is stored before the zoom of 1.2^3 is applied.
  await page.mouse.down();
  await page.mouse.move(cx + 30, cy + 20);
  await page.mouse.up();
  const [x, y] = await pan();
  expect(x).toBeCloseTo(30 / 1.2 ** 3, 6);
  expect(y).toBeCloseTo(20 / 1.2 ** 3, 6);
  expect((await chart(page)).ink).toBeGreaterThan(1000);

  await page.mouse.move(cx - 100, cy);
  expect(await pan()).toEqual([x, y]);

  // Reset switches pan off, and the button shows it.
  await press(page, 'reset');
  await expect(page.locator('.canvas-wrap', { has: canvas }).locator('[data-action="pan"]')).not.toHaveClass(/active/);
});
