import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Playwright reads the source HTML and linked CSS over file://, executes the
// pages' own JS, and resolves media queries and variables with the real cascade.
const measured = JSON.parse(execFileSync('python', [
  fileURLToPath(new URL('./colour-contrast-browser.py', import.meta.url)),
], { encoding: 'utf8', timeout: 120000 }));

function luminance(value) {
  const match = value.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
  assert.ok(match, `Expected an opaque computed RGB colour, got ${value}`);
  const rgb = match.slice(1).map(Number).map(n => {
    const s = n / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('WCAG contrast controls', () => {
  assert.equal(contrast('rgb(0, 0, 0)', 'rgb(255, 255, 255)'), 21);
  assert.equal(contrast('rgb(100, 100, 100)', 'rgb(100, 100, 100)'), 1);
});
for (const row of measured.rows) {
  test(`${row.label}: ${row.scheme} computed contrast >= 4.5`, t => {
    assert.ok(row.pairs.length > 0, 'Page must render the target elements');
    const ratios = row.pairs.map(pair => {
      assert.equal(pair.text, row.label);
      assert.equal(pair.image, 'none', 'Background images need separate sampling');
      assert.equal(pair.opacity, '1');
      if (row.label === 'Open App') assert.ok(pair.ariaLabel.startsWith('Open App: '));
      return contrast(pair.foreground, pair.background);
    });
    const min = Math.min(...ratios);
    t.diagnostic(`${measured.engine}; ${row.page}; ${row.pairs.length} elements; minimum ${min.toFixed(4)}:1; ${row.pairs[0].foreground} on ${row.pairs[0].background}`);
    assert.ok(min >= 4.5, `${row.label} ${row.scheme}: ${min.toFixed(4)}:1 < 4.5:1`);
  });
}
