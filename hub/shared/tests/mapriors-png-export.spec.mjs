// mapriors "Export PNG": the picture must show both prior curves in their on-screen colours. On main the file was a
// blank white image, because the SVG's var(--...) colours have no value outside the page.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const mode of ['model', 'quick']) {
  test(`exported PNG shows the curves (${mode} mode)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/mapriors/index.html');
    await page.selectOption('#engineMode', mode);
    await page.click('#runBtn');
    await expect(page.locator('#densityPlot svg path').first()).toBeVisible({ timeout: 60_000 });
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('button[onclick="exportPNG()"]')]);
    const b64 = readFileSync(await file.path()).toString('base64');
    const seen = await page.evaluate(async src => {
      const img = new Image(); img.src = 'data:image/png;base64,' + src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const count = varName => {   // pixels within 24 levels of the theme colour
        const probe = document.createElement('i'); probe.style.color = `var(${varName})`; document.body.append(probe);
        const [r, gr, b] = getComputedStyle(probe).color.match(/\d+/g).map(Number); probe.remove();
        let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - gr) + Math.abs(d[i + 2] - b) < 24) n++;
        return n;
      };
      return { map: count('--map-color'), robust: count('--robust-color') };
    }, b64);
    expect(seen.map).toBeGreaterThan(500);
    expect(seen.robust).toBeGreaterThan(500);
  });
}
