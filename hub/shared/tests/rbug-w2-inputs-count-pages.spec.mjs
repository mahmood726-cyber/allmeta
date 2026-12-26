// R-package bug bench, input-variant round: pages that take event counts.
// Bug class: a count cell that is blank, NA, fractional, negative or a percentage is coerced
// (to 0, to its leading digits, or rounded) and analysed. These pages must refuse and name the row.
import { test, expect } from '@playwright/test';
import { snap, classify } from './rbug-w2-inputs-lib.mjs';

const BAD = { NA: 'NA', fraction: '12.5', negative: '-3', percent: '5%', unicodeMinus: '\u22123', thousands: '1 200' };
// Replace the last whole-number cell of the second data line.
const breakCell = (bad) => (text) => {
  const L = text.split('\n');
  const rows = L.map((l, i) => i).filter((i) => L[i].trim() && !L[i].trim().startsWith('#') && /\d/.test(L[i]));
  const i = rows[1];
  const m = [...L[i].matchAll(/(?<![\w.])\d+(?![\w.])/g)].pop();
  L[i] = L[i].slice(0, m.index) + bad + L[i].slice(m.index + m[0].length);
  return L.join('\n');
};

for (const name of ['proportion-ma', 'mh-peto', 'rare-events-glmm']) {
  test(`${name}: a count that is not a whole number is refused with a message`, async ({ page }) => {
    test.setTimeout(60_000);
    const base = await snap(page, name, null);
    expect(classify(base, await snap(page, name, (t) => t)).kind).toBe('same');
    for (const [label, bad] of Object.entries(BAD)) {
      const got = classify(base, await snap(page, name, breakCell(bad)));
      expect(got.kind, `${name} / ${label}: ${JSON.stringify(got)}`).toBe('msg');
    }
  });
  test(`${name}: reversing the rows gives the same numbers`, async ({ page }) => {
    const base = await snap(page, name, null);
    const { VARIANTS } = await import('./rbug-w2-inputs-lib.mjs');
    expect(['same', 'bag']).toContain(classify(base, await snap(page, name, VARIANTS.reverse)).kind);
  });
}

test('nma-meta-reg: a row with an NA effect is counted as excluded on the page', async ({ page }) => {
  const { VARIANTS } = await import('./rbug-w2-inputs-lib.mjs');
  const text = await snap(page, 'nma-meta-reg', VARIANTS.nacell);
  expect(text.replace(/\s+/g, ' ')).toMatch(/INVALID ROWS EXCLUDED\s*1\b/i);
});
