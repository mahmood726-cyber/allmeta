// [B3] Shared CSV upload: two silent wrong results become refusals.
//  B10: an unquoted comma in a label shifted every later cell ("Smith, 2001,0.01" -> p = 2001).
//  N1:  a "vi" (variance) column was fuzzy-mapped onto "sei" (standard error) with a one-line
//       warning, and the page analysed the variances as SEs.
// Requirement: the upload is refused, nothing is loaded, and the panel says why. Checked on the
// parser and through the real upload panel of the five B3 pages.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const COLS_YI_SEI = [{ name: 'yi', type: 'float' }, { name: 'sei', type: 'float' }, { name: 'study', type: 'string' }];
const COLS_YI_VI = [{ name: 'study', type: 'string' }, { name: 'yi', type: 'float' }, { name: 'vi', type: 'float' }];
const COLS_P = [{ name: 'study', type: 'string' }, { name: 'p', type: 'float' }];

// Same harness as csv-upload-parser.spec.mjs: the module under test is served from disk.
const MODULE_SRC = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '..', 'csv-upload.js'), 'utf-8');
async function parser(page) {
  await page.route('**/hub/shared/csv-upload.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: MODULE_SRC }));
  await page.goto(ALM_BASE_URL + '/hub/shared/csv-upload.js', { waitUntil: 'domcontentloaded' });
  await page.setContent('<!doctype html><html><body><script src="/hub/shared/csv-upload.js"></script></body></html>',
    { baseURL: ALM_BASE_URL + '/' });
  await page.waitForFunction(() => window.alm && window.alm.csvUpload && typeof window.alm.csvUpload.parse === 'function');
  return (text, cols) => page.evaluate(([t, c]) => window.alm.csvUpload.parse(t, c), [text, cols]);
}

test.describe('[B3] csv-upload parser refusals', () => {
  test('N1: a "vi" column is refused for "sei", not mapped', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('study,yi,vi\nA,0.2,0.04\nB,0.3,0.09\nC,0.1,0.01', COLS_YI_SEI);
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/CSV rejected: header "vi" is not the "sei" column/);
    expect(r.warnings.join(' ')).toMatch(/variances/);
  });

  test('N1 reverse: a "sei" column is refused for "vi" (forest-plot, heterogeneity, influence)', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('study,yi,sei\nA,0.2,0.2\nB,0.3,0.3', COLS_YI_VI);
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/CSV rejected: header "sei" is not the "vi" column/);
  });

  test('a number column still accepts its own name in another case or with separators', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('Study,YI,se_i\nA,0.2,0.1', COLS_YI_SEI);
    expect(r.rows).toEqual([{ study: 'A', yi: 0.2, sei: 0.1 }]);
  });

  test('another name of the same quantity is still read (se, SE -> sei; te -> yi)', async ({ page }) => {
    const parse = await parser(page);
    expect((await parse('study,te,se\nA,0.2,0.1', COLS_YI_SEI)).rows).toEqual([{ study: 'A', yi: 0.2, sei: 0.1 }]);
    expect((await parse('study,yi,SE\nA,0.2,0.1', COLS_YI_SEI)).rows).toEqual([{ study: 'A', yi: 0.2, sei: 0.1 }]);
  });

  test('"est" is read as the estimate, never as "SE" (cumulative-subgroup columns)', async ({ page }) => {
    // On main "est" (2 edits from "SE") took the SE column, so estimates were analysed as SEs.
    const parse = await parser(page);
    const COLS_CS = [{ name: 'label', type: 'string' }, { name: 'estimate', type: 'float' }, { name: 'SE', type: 'float' },
      { name: 'year', type: 'int' }, { name: 'group', type: 'string' }];
    const r = await parse('label,est,se\na,0.1,0.2\nb,0.3,0.4', COLS_CS);
    expect(r.rows.map(x => [x.estimate, x.SE])).toEqual([[0.1, 0.2], [0.3, 0.4]]);
  });

  test('a p column is refused for yi, not analysed as effects', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('study,p\nA,0.01\nB,0.02', COLS_YI_SEI);
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/CSV rejected: header "p" is not the "yi" column/);
  });

  test('a text column still takes a typo (stody -> study)', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('stody,yi,sei\nA,0.2,0.1', COLS_YI_SEI);
    expect(r.rows).toEqual([{ study: 'A', yi: 0.2, sei: 0.1 }]);
  });

  test('the exact columns are unchanged (positive control)', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('study,yi,sei\nA,0.2,0.1\nB,-0.1,0.3', COLS_YI_SEI);
    expect(r.rows).toEqual([{ study: 'A', yi: 0.2, sei: 0.1 }, { study: 'B', yi: -0.1, sei: 0.3 }]);
    expect(r.warnings).toEqual([]);
  });

  test('B10: an unquoted comma in a label is refused, not shifted (yi/vi)', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('study,yi,vi\nJones 1999,0.1,0.02\nSmith et al., 2001,0.04,0.0361', COLS_YI_VI);
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/CSV rejected: row 2 has more cells than the header \(4 vs 3\)/);
  });

  test('B10 on p-curve columns: "Smith, 2001,0.01" is refused, never p = 2001', async ({ page }) => {
    const parse = await parser(page);
    const r = await parse('study,p\nSmith, 2001,0.01\nJones 2003,0.02', COLS_P);
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/CSV rejected: row 1 has more cells than the header/);
  });

  test('B10 with a trailing-comma header: the empty column does not absorb the shifted cell', async ({ page }) => {
    // Found by the independent review of #785: 'study,yi,sei,' let 'Smith, 2001,0.2,0.1' through as yi = 2001.
    const parse = await parser(page);
    const r = await parse('study,yi,sei,\nJones 1999,0.1,0.2,\nSmith, 2001,0.2,0.1', COLS_YI_SEI);
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/CSV rejected: row 2 has more cells than the header \(4 vs 3\)/);
  });

  test('column order does not matter: "vi" next to a real "se" is not refused (Codex review)', async ({ page }) => {
    const parse = await parser(page);
    for (const t of ['study,yi,vi,se\nA,0.2,0.04,0.2', 'study,yi,se,vi\nA,0.2,0.2,0.04']) {
      const r = await parse(t, COLS_YI_SEI);
      expect(r.rows.map(x => [x.yi, x.sei])).toEqual([[0.2, 0.2]]);
    }
  });

  test('a near miss that names no other quantity still maps (es -> yi), as on main', async ({ page }) => {
    const parse = await parser(page);
    expect((await parse('study,es,sei\nA,0.2,0.1', COLS_YI_SEI)).rows).toEqual([{ study: 'A', yi: 0.2, sei: 0.1 }]);
  });

  test('B10 controls: a quoted label and a trailing comma are still read', async ({ page }) => {
    const parse = await parser(page);
    const q = await parse('study,p\n"Smith, 2001",0.01', COLS_P);
    expect(q.rows).toEqual([{ study: 'Smith, 2001', p: 0.01 }]);
    const t = await parse('study,p\nSmith 2001,0.01,', COLS_P);
    expect(t.rows).toEqual([{ study: 'Smith 2001', p: 0.01 }]);
  });
});

// Through the upload panel of each B3 page: the refused file must not reach the analysis input.
const PAGES = [
  { path: '/pubbias-tests/', csv: 'study,yi,vi\nA,0.21,0.0441\nB,0.35,0.0961\nC,0.12,0.0144\nD,0.44,0.1521\nE,0.05,0.0025' },
  { path: '/limit-ma/', csv: 'study,yi,vi\nA,0.21,0.0441\nB,0.35,0.0961\nC,0.12,0.0144\nD,0.44,0.1521\nE,0.05,0.0025' },
  { path: '/copas/', csv: 'study,yi,vi\nA,0.21,0.0441\nB,0.35,0.0961\nC,0.12,0.0144\nD,0.44,0.1521\nE,0.05,0.0025' },
  { path: '/pet-peese/', csv: 'study,yi,vi\nA,0.21,0.0441\nB,0.35,0.0961\nC,0.12,0.0144\nD,0.44,0.1521\nE,0.05,0.0025' },
  { path: '/pet-peese/', csv: 'study,yi,sei\nSmith, 2001,0.21,0.21\nB,0.35,0.31\nC,0.12,0.12\nD,0.44,0.39\nE,0.05,0.05', shifted: true },
  { path: '/pubbias-tests/', csv: 'study,yi,sei\nSmith, 2001,0.21,0.21\nB,0.35,0.31\nC,0.12,0.12\nD,0.44,0.39\nE,0.05,0.05', shifted: true },
  { path: '/p-curve/', csv: 'study,p\nSmith, 2001,0.01\nB,0.02\nC,0.003\nD,0.04', shifted: true },
];

test.describe('[B3] upload panel refuses on the five pages', () => {
  for (const pg of PAGES) {
    test(`${pg.path} ${pg.shifted ? 'comma-shifted label' : '"vi" column'} is refused`, async ({ page }) => {
      await page.goto(ALM_BASE_URL + pg.path, { waitUntil: 'domcontentloaded' });
      const mount = page.locator('#alm-csv-mount');
      await mount.locator('textarea').fill(pg.csv);
      await mount.locator('[data-action="parse-paste"]').click();
      await expect(mount.locator('[data-section="warnings"]')).toContainText('CSV rejected');
      const src = await page.locator('#src').inputValue();
      // Neither the variances (0.0441, 0.0961 ...) nor the year from the label reached the input.
      expect(src).not.toMatch(/0\.0441|0\.0961|2001/);
    });
  }
});
