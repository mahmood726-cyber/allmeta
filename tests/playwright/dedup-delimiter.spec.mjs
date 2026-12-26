/**
 * citation-dedup: a file that is not comma-separated must be refused, not "deduplicated".
 *
 * Break-test B9 (2026-12-23). A semicolon-delimited export (Excel in many locales), a TSV or pasted RIS reached
 * csvRows() as one cell per LINE: no title column was recognised, the header row was kept as a record, every record
 * had no title and no DOI, and the page reported "Input records 4, Unique clusters 4, Duplicates 0": a clean
 * no-duplicates result from a run in which nothing was compared. House precedent in the same parser: an unclosed
 * quote throws a RangeError that the Run handler turns into clearRun() + an error toast. The same is done when
 * the CSV path yields records but NONE of them has a title or a DOI.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/citation-dedup/index.html';
const BENIGN = /frame-ancestors' is ignored when delivered via a <meta>/;

const CASES = {
  semicolon_csv: 'id;title;authors;year;journal;doi\nR1;Alpha study of drugs;Smith J;2020;BMJ;10.1/a\nR2;Alpha study of drugs;Smith J;2020;BMJ;10.1/a\nR3;Beta other work;Doe A;2019;BMJ;\n',
  tab_tsv: 'id\ttitle\tauthors\tyear\nR1\tAlpha study of drugs\tSmith J\t2020\nR2\tAlpha study of drugs\tSmith J\t2020\nR3\tBeta other work\tDoe A\t2019\n',
  ris: 'TY  - JOUR\nTI  - Alpha study of drugs\nAU  - Smith, J\nPY  - 2020\nER  - \n\nTY  - JOUR\nTI  - Alpha study of drugs\nAU  - Smith, J\nPY  - 2020\nER  - \n',
  // each has commas, so the CSV reader found "titles" in it and reported a clean run
  medline: 'PMID- 123\nTI  - Alpha study, of drugs\nAU  - Smith J\n\nPMID- 124\nTI  - Alpha study, of drugs\nAU  - Smith J\n',
  ris_after_provider: 'Provider: Ovid, Embase\nTY  - JOUR\nTI  - Alpha, a study of drugs\nER  - \nTY  - JOUR\nTI  - Alpha, a study of drugs\nER  - \n',
  bibtex: '@article{a, title={Alpha study of drugs}, year={2020}}\n@article{b, title={Alpha study of drugs}, year={2020}}\n',
  endnote: '%0 Journal Article\n%T Alpha, a study of drugs\n%A Smith, J\n',
  excel_sep: 'sep=;\nid;title;authors\nR1;Alpha, a study;Smith J\nR2;Alpha, a study;Smith J\n',
  pipe: 'id|title|authors\nR1|Alpha study of drugs|Smith, J\nR2|Alpha study of drugs|Smith, J\n',
};
const COMMA = 'id,title,authors,year,journal,doi\nR1,Alpha study of drugs,Smith J,2020,BMJ,10.1/a\nR2,Alpha study of drugs,Smith J,2020,BMJ,10.1/a\nR3,Beta other work,Doe A,2019,BMJ,\n';

async function open(page) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGE: ' + e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__almDedup === 'function', { timeout: 10000 });
  return errors;
}
// The page has its own inline Toast (one #alm-toast element; textContent stays after it fades, error = red background).
async function run(page, text, format = 'csv') {
  await page.evaluate(([t, f]) => {
    const old = document.getElementById('alm-toast'); if (old) old.remove();
    document.getElementById('input').value = t;
    document.getElementById('format').value = f;
    document.getElementById('btn-run').click();
  }, [text, format]);
  return page.evaluate(() => {
    const t = document.getElementById('alm-toast');
    const isError = !!t && getComputedStyle(t).backgroundColor === 'rgb(254, 226, 226)';
    return {
      inn: document.getElementById('m-in').textContent.trim(),
      clust: document.getElementById('m-clust').textContent.trim(),
      dup: document.getElementById('m-dup').textContent.trim(),
      recs: document.querySelectorAll('#groups .rec').length,
      errorToast: t && isError ? t.textContent : '',
      anyToast: t ? t.textContent : '',
    };
  });
}

const SAYS = { semicolon_csv: /semicolon-delimited/i, tab_tsv: /tab-delimited/i, ris: /\bRIS\b/,
  medline: /PubMed/, ris_after_provider: /\bRIS\b/, bibtex: /BibTeX/, endnote: /EndNote/, excel_sep: /semicolon-delimited/, pipe: /pipe-delimited/ };
for (const [name, text] of Object.entries(CASES)) {
  test('citation-dedup: ' + name + ' is refused, not reported as "no duplicates"', async ({ page }) => {
    const errors = await open(page);
    const ok = await run(page, COMMA);
    expect(ok, 'a comma-separated file still works').toMatchObject({ inn: '3', clust: '2', dup: '1', errorToast: '' });

    const r = await run(page, text);
    console.log('  ' + name + ': ' + JSON.stringify(r));
    expect(r.errorToast, 'an error toast names the format').toMatch(SAYS[name]);
    expect(r.errorToast, 'and what to do').toMatch(/comma/i);
    expect(r.errorToast).toMatch(/title/i);
    expect(r.inn, 'nothing from the earlier run stays on screen').toBe('0');
    expect(r.clust).toBe('0');
    expect(r.recs).toBe(0);
    expect(errors, 'no console errors').toEqual([]);
  });
}

test('citation-dedup: a semicolon file whose fields contain commas is refused too (Excel locale export)', async ({ page }) => {
  const errors = await open(page);
  const text = 'id;title;authors;year\nR1;Alpha study, part 1;Smith, J.; Doe, A.;2020\nR2;Alpha study, part 1;Smith, J.; Doe, A.;2020\n';
  const r = await run(page, text);
  console.log('  semicolon_with_commas: ' + JSON.stringify(r));
  expect(r.errorToast).toMatch(/semicolon-delimited/);
  expect(r).toMatchObject({ inn: '0', clust: '0', recs: 0 });
  expect(errors).toEqual([]);
});

test('citation-dedup: records with neither a title nor a DOI are refused whatever the delimiter', async ({ page }) => {
  const errors = await open(page);
  const r = await run(page, 'R1,,Smith J,2020\nR2,,Doe A,2019\n');
  console.log('  no_title_no_doi: ' + JSON.stringify(r));
  expect(r.errorToast).toMatch(/None of the 2 records has a title or a DOI/);
  expect(r).toMatchObject({ inn: '0', clust: '0', recs: 0 });
  expect(errors).toEqual([]);
});

test('citation-dedup: files that have a title or a DOI somewhere are not refused', async ({ page }) => {
  const errors = await open(page);
  // titles-only mode untouched
  let r = await run(page, 'Alpha study of drugs\nAlpha study of drugs.\nBeta other work\n', 'titles');
  expect(r).toMatchObject({ inn: '3', errorToast: '' });
  // no header, positional columns, one record with a title
  r = await run(page, 'R1,Alpha study of drugs,Smith J,2020\nR2,,,,\n', 'csv');
  expect(r).toMatchObject({ inn: '2', errorToast: '' });
  // DOI-only records (no title column value) are compared by DOI, as before
  r = await run(page, 'id,title,doi\nR1,,10.1/a\nR2,,10.1/a\n', 'csv');
  expect(r).toMatchObject({ inn: '2', clust: '1', dup: '1', errorToast: '' });
  // header-only file: unchanged message
  r = await run(page, 'id,title,authors,year\n', 'csv');
  expect(r.anyToast).toMatch(/No citations parsed/);
  expect(errors, 'no console errors').toEqual([]);
});
