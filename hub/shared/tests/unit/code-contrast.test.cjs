// Offline rendered-CSS regression: node --test hub/shared/tests/unit/code-contrast.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
function playwright() {
  for (const name of ['playwright', 'playwright-core', '@playwright/test']) {
    try { return require(name); } catch {}
  }
  // Reuse an installed Python Playwright driver; never install or download.
  const driver = execFileSync('python', ['-c', "import pathlib,playwright; print(pathlib.Path(playwright.__file__).parent/'driver'/'package')"], { encoding: 'utf8' }).trim();
  return require(driver);
}

test('every code element has WCAG contrast >= 4.5 in dark and light schemes', async t => {
  const { chromium } = playwright();
  let browser;
  try { browser = await chromium.launch({ timeout: 15000 }); }
  catch { browser = await chromium.launch({ channel: 'msedge', timeout: 30000 }); }
  const results = [];
  try {
    const files = execFileSync('git', ['ls-files', '*.html'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).filter(f => fs.existsSync(path.join(root, f))).sort();
    for (const scheme of ['dark', 'light']) {
      const context = await browser.newContext({ colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await context.route('**/*', route => /^(file:|data:|blob:)/.test(route.request().url()) ? route.continue() : route.abort());
      for (const file of files) {
        const page = await context.newPage();
        try {
          await page.goto(pathToFileURL(path.join(root, file)).href, { waitUntil: 'load', timeout: 15000 });
          const codes = await page.locator('code').evaluateAll(elements => {
            const rgba = value => {
              const match = value.match(/^rgba?\(([^)]+)\)$/);
              if (!match) throw new Error(`Unsupported color: ${value}`);
              const values = match[1].split(',').map(Number);
              return [...values.slice(0, 3), values[3] ?? 1];
            };
            const over = (fg, bg) => fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
            const luminance = rgb => rgb.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
            return elements.map((el, index) => {
              const ancestors = [];
              for (let node = el; node; node = node.parentElement) ancestors.unshift(node);
              let bg = matchMedia('(prefers-color-scheme: dark)').matches && getComputedStyle(document.documentElement).colorScheme.includes('dark') ? [18, 18, 18] : [255, 255, 255];
              let high = [...bg];
              const unsupported = [];
              for (const node of ancestors) {
                const style = getComputedStyle(node);
                if (Number(style.opacity) !== 1) unsupported.push('opacity');
                bg = over(rgba(style.backgroundColor), bg);
                high = over(rgba(style.backgroundColor), high);
                if (style.backgroundImage !== 'none') {
                  // Bound gradient pixels by their actual CSS color stops. This
                  // is conservative across positions, including transparent stops.
                  let depth = 0, start = 0;
                  const layers = [];
                  [...style.backgroundImage].forEach((char, i) => {
                    if (char === '(') depth++;
                    if (char === ')') depth--;
                    if (char === ',' && depth === 0) { layers.push(style.backgroundImage.slice(start, i)); start = i + 1; }
                  });
                  layers.push(style.backgroundImage.slice(start));
                  for (const layer of layers.reverse()) {
                    if (layer.trim() === 'none') continue;
                    const stops = layer.match(/rgba?\([^)]+\)/g);
                    if (!stops || /url\(/.test(layer)) { unsupported.push('background image'); continue; }
                    const lows = stops.map(s => over(rgba(s), bg));
                    const highs = stops.map(s => over(rgba(s), high));
                    bg = bg.map((_, i) => Math.min(...lows.map(c => c[i])));
                    high = high.map((_, i) => Math.max(...highs.map(c => c[i])));
                  }
                }
              }
              const style = getComputedStyle(el), fg = over(rgba(style.color), bg);
              const a = luminance(fg), b = luminance(bg);
              const upper = luminance(high), fgUpper = luminance(over(rgba(style.color), high));
              const ratio = a > upper ? (a + 0.05) / (upper + 0.05) : fgUpper < b ? (b + 0.05) / (fgUpper + 0.05) : 1;
              return { index, text: el.textContent.trim().slice(0, 90), color: style.color, background: bg, backgroundUpper: high, ratio, unsupported };
            });
          });
          results.push({ file: file.replaceAll('\\', '/'), scheme, codes });
        } catch (error) { results.push({ file, scheme, error: error.message }); }
        finally { await page.close(); }
      }
      await context.close();
    }
  } finally { await browser.close(); }
  if (process.env.CONTRAST_REPORT) fs.writeFileSync(path.resolve(root, process.env.CONTRAST_REPORT), JSON.stringify(results, null, 2) + '\n');
  const failures = results.flatMap(r => r.error ? [`${r.file} ${r.scheme}: ${r.error}`] : r.codes.filter(c => c.ratio < 4.5 || c.unsupported.length).map(c => `${r.file} ${r.scheme} code[${c.index}] ${c.ratio.toFixed(3)}:1 ${c.unsupported.join(',')} ${c.text}`));
  t.diagnostic(`${results.length} page/scheme visits; ${results.reduce((n, r) => n + (r.codes?.length || 0), 0)} code measurements`);
  assert.deepEqual(failures, []);
});
