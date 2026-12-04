// [B3] pet-peese A5: the funnel plot drew PEESE as b0 + b1*SE (one straight segment), although
// PEESE is fitted on SE^2; the far end was wrong for every input, and on the built-in example the
// line ran off the plot. Requirement: every drawn point of the PEESE mark lies on R's
// lm(yi ~ vi, weights = 1/vi) curve, b0 + b1*SE^2, over the plotted SE range, and the PET mark on
// lm(yi ~ sei, weights = 1/vi). The plot's own data-to-pixel map is recovered from the study dots,
// so the test reads only what the page draws. R reference: pet-peese/validate/b3-peese-line.R.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const REF = JSON.parse(readFileSync(fileURLToPath(new URL('../../../pet-peese/validate/b3-peese-line-r.json', import.meta.url)), 'utf-8'));

// Vertices of a <line>, <polyline> or <path d="M.. L.."> in SVG user units.
function vertices(el) {
  if (el.tag === 'line') return [[+el.x1, +el.y1], [+el.x2, +el.y2]];
  const s = el.tag === 'polyline' ? el.points : el.d.replace(/[ML]/g, ' ');
  const n = s.trim().split(/[\s,]+/).map(Number);
  const v = []; for (let i = 0; i + 1 < n.length; i += 2) v.push([n[i], n[i + 1]]); return v;
}

async function drawn(page) {
  return page.evaluate(() => {
    const svg = document.getElementById('funnel');
    const pick = el => ({ tag: el.tagName.toLowerCase(), x1: el.getAttribute('x1'), y1: el.getAttribute('y1'), x2: el.getAttribute('x2'),
      y2: el.getAttribute('y2'), points: el.getAttribute('points'), d: el.getAttribute('d'), clip: el.getAttribute('clip-path') });
    const marks = [...svg.querySelectorAll('line,polyline,path')].filter(m => !m.classList.contains('pp-legend'));
    return {
      dots: [...svg.querySelectorAll('circle')].filter(c => c.getAttribute('fill') === 'var(--accent)')
        .map(c => [+c.getAttribute('cx'), +c.getAttribute('cy')]),
      pet: marks.filter(m => m.getAttribute('stroke') === 'var(--accent)').map(pick),
      peese: marks.filter(m => m.getAttribute('stroke') === 'var(--warn)').map(pick),
    };
  });
}

for (const [name, set] of Object.entries(REF.sets)) {
  test(`A5: PET line and PEESE curve follow R's fits (${name}, k = ${set.yi.length})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(ALM_BASE_URL + '/pet-peese/', { waitUntil: 'domcontentloaded' });
    await page.locator('#src').fill(set.yi.map((y, i) => `${y}, ${set.sei[i]}`).join('\n'));
    await page.locator('#btn-run').click();
    await expect(page.locator('#res-body')).toContainText('PEESE intercept');
    const d = await drawn(page);
    expect(d.dots.length).toBe(set.yi.length);
    // Pixel map from two dots with different effects and different SEs (x = a + b*effect, y = c + e*SE).
    const iMinY = set.yi.indexOf(Math.min(...set.yi)), iMaxY = set.yi.indexOf(Math.max(...set.yi));
    const b = (d.dots[iMaxY][0] - d.dots[iMinY][0]) / (set.yi[iMaxY] - set.yi[iMinY]), a = d.dots[iMinY][0] - b * set.yi[iMinY];
    const iMinS = set.sei.indexOf(Math.min(...set.sei)), iMaxS = set.sei.indexOf(Math.max(...set.sei));
    const e = (d.dots[iMaxS][1] - d.dots[iMinS][1]) / (set.sei[iMaxS] - set.sei[iMinS]), c = d.dots[iMinS][1] - e * set.sei[iMinS];
    const toData = ([x, y]) => [(y - c) / e, (x - a) / b]; // [SE, effect]
    const seMax = Math.max(...set.sei);

    // PEESE first: it is the defect; PET is the control.
    for (const [mark, b0, b1, pow] of [['peese', set.peese_b0, set.peese_b1, 2], ['pet', set.pet_b0, set.pet_b1, 1]]) {
      expect(d[mark].length, `${mark}: one mark`).toBe(1);
      const pts = vertices(d[mark][0]).map(toData);
      let worst = 0;
      for (const [s, eff] of pts) worst = Math.max(worst, Math.abs(eff - (b0 + b1 * Math.pow(s, pow))));
      expect(worst, `${mark}: largest distance from R's curve (effect units)`).toBeLessThan(1e-6);
      // The mark spans the plotted SE range (from SE 0 to beyond the largest study SE).
      expect(Math.min(...pts.map(p => p[0]))).toBeLessThan(1e-9);
      expect(Math.max(...pts.map(p => p[0]))).toBeGreaterThanOrEqual(seMax);
    }
    // A curve that leaves the effect range is clipped to the plot area, not drawn over the axes.
    for (const mark of ['peese', 'pet']) expect(d[mark][0].clip, `${mark}: clipped to the plot area`).toMatch(/url\(#/);
  });
}
