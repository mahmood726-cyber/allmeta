import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { reviewXml, unknownOutcome } from '../fixtures/analyse-revman-review.mjs';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
async function withReader(run) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const file of ['shared/vendor/jszip-3.10.1.min.js', 'shared/revman-reader.js', 'shared/analyse-revman.js']) {
      await page.addScriptTag({ content: readFileSync(new URL('../../../../' + file, import.meta.url), 'utf8') });
    }
    await run(page);
  } finally { await browser.close(); }
}

test('every review in a ZIP is selectable by file and keeps its own rows and accounting', async () => withReader(async page => {
  const result = await page.evaluate(async documents => {
    const zip = new JSZip();
    zip.file('b.rm5', documents[1]); zip.file('a.rm5', documents[0]);
    const review = await AlmRevman.parse(await zip.generateAsync({type:'uint8array'}));
    const choices = AlmRevman.choices(review);
    return {choices, tables: choices.map(c => AlmRevman.table(review, c))};
  }, [reviewXml(), reviewXml('Other outcome', 'second')]);
  assert.equal(result.choices.length, 2, JSON.stringify(result));
  for (const [i, file, name, study] of [[0, 'a.rm5', 'Events', 'a'], [1, 'b.rm5', 'Other outcome', 'second']]) {
    assert.ok(result.choices[i].label.includes(file));
    assert.ok(result.choices[i].label.includes(name));
    assert.equal(result.tables[i].read, 2);
    assert.equal(result.tables[i].left, 2);
    assert.deepEqual(A.parseTable(result.tables[i].text).rows, [[study,'2','20','4','20'],['b','3','20','5','20']]);
    assert.match(result.tables[i].notes.join(' '), /Not carried over:.*another outcome; not selected/);
    assert.ok(result.tables[i].notes.join(' ').includes(i ? 'a.rm5' : 'b.rm5'));
  }
}));

test('a Mac ZIP opens, and a damaged file beside a good review is named instead of stopping the import', async () => withReader(async page => {
  const open = files => page.evaluate(async files => {
    const zip = new JSZip(); files.forEach(([name, text]) => zip.file(name, text));
    try {
      const review = await AlmRevman.parse(await zip.generateAsync({type:'uint8array'})), choices = AlmRevman.choices(review);
      return {n: choices.length, ...AlmRevman.table(review, choices[0])};
    } catch (e) { return {error: e.message}; }
  }, files);
  const mac = await open([['review.rm5', reviewXml()], ['__MACOSX/._review.rm5', '\0\x05\x16\x07']]);
  assert.equal(mac.n, 1, JSON.stringify(mac));
  assert.equal(mac.read, 2);
  assert.doesNotMatch(mac.notes.join(' '), /MACOSX/);
  const damaged = await open([['a.rm5', reviewXml()], ['b.rm5', '<COCHRANE_REVIEW><x>']]);
  assert.equal(damaged.read, 2, JSON.stringify(damaged));
  assert.match(damaged.notes.join(' '), /Not carried over: 1 file\(s\) in this ZIP could not be read: b\.rm5/);
  assert.match((await open([['b.rm5', '<COCHRANE_REVIEW><x>']])).error, /b\.rm5: Malformed XML/);
}));

test('unrecognised outcome and data nodes are counted and named without inventing rows', async () => withReader(async page => {
  const inputs = [
    {xml: reviewXml('Events', 'a', unknownOutcome), left: 1, outcomes: 1, data: 1},
    {xml: reviewXml().replace('</DICH_OUTCOME>', '<UNKNOWN_DATA STUDY_ID="c" VALUE="9"/></DICH_OUTCOME>'), left: 1, outcomes: 0, data: 1},
    {xml: reviewXml('Events', 'a', '<UNKNOWN_OUTCOME NAME="Unsupported"/>'), left: 0, outcomes: 1, data: 0},
  ];
  for (const input of inputs) {
    const result = await page.evaluate(async xml => {
      const review = await AlmRevman.parse(new TextEncoder().encode(xml));
      return AlmRevman.table(review, AlmRevman.choices(review)[0]);
    }, input.xml);
    assert.equal(result.read, 2);
    assert.equal(result.left, input.left, JSON.stringify(result));
    const notes = result.notes.join(' ');
    if (input.outcomes) assert.match(notes, /Not carried over:.*1 unrecognised outcome node.*UNKNOWN_OUTCOME.*Unsupported/);
    if (input.data) assert.match(notes, /Not carried over:.*1 unrecognised data node.*UNKNOWN_DATA.*c/);
  }
}));

test('same-name subgroups retain distinct identities for binary and continuous rows', async () => withReader(async page => {
  const result = await page.evaluate(() => {
    const outcomes = ['DICH', 'CONT'].map(type => {
      const attrs = type === 'DICH' ? 'EVENTS_1="2" TOTAL_1="20" EVENTS_2="4" TOTAL_2="21"' : 'MEAN_1="5" SD_1="2" TOTAL_1="20" MEAN_2="7" SD_2="3" TOTAL_2="21"';
      return `<${type}_OUTCOME NAME="${type}">` + [1, 2].map(n => `<${type}_SUBGROUP NO="${n}" NAME="Adults"><${type}_DATA STUDY_ID="s${n}" ${attrs}/></${type}_SUBGROUP>`).join('') + `</${type}_OUTCOME>`;
    }).join('');
    const xml = `<COCHRANE_REVIEW><ANALYSES_AND_DATA><COMPARISON>${outcomes}</COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>`;
    return [xml, xml.replace(/ NO="[12]"/g, '')].map(text => {
      const review = RevmanReader._parseXmlString(text), choices = AlmRevman.choices(review);
      return { choices, reads: choices.map(c => AlmRevman.table(review, c).read) };
    });
  });
  for (const r of result) {
    assert.equal(r.choices.length, 4);
    assert.equal(new Set(r.choices.map(c => c.label)).size, 4);
    assert.deepEqual(r.reads, [1, 1, 1, 1]);
    assert.notEqual(r.choices[0].subgroup, r.choices[1].subgroup);
  }
}));

test('ZIP adapter selects review.revman ahead of metadata.xml', async () => withReader(async page => {
  const counts = await page.evaluate(async xml => {
    const zip = new JSZip(); zip.file('metadata.xml', '<metadata/>'); zip.file('review.revman', xml);
    const bytes = await zip.generateAsync({type:'uint8array', compression:'DEFLATE'});
    const review = await (AlmRevman.parse ? AlmRevman.parse(bytes) : RevmanReader.parse(bytes.buffer, {jszip:JSZip}));
    return AlmRevman.choices(review).map(c => AlmRevman.table(review, c).read);
  }, readFileSync(new URL('../fixtures/analyse-revman.rm5', import.meta.url), 'utf8'));
  assert.deepEqual(counts, [2, 1, 2, 0, 0]);
}));

test('ZIP XML size cap refuses before inflate and rechecks actual bytes', async () => withReader(async page => {
  const results = await page.evaluate(async () => {
    const original = JSZip.loadAsync, results = [];
    for (const declared of [40000001, 1]) {
      let inflated = false;
      JSZip.loadAsync = async () => { const entry = {dir:false, _data:{uncompressedSize:declared}, async:async () => { inflated = true; return new TextEncoder().encode('<COCHRANE_REVIEW><!--' + 'x'.repeat(40000001) + '--></COCHRANE_REVIEW>').buffer; }}; return {files:{'review.revman':entry}, file:() => entry}; };
      try {
        const bytes = new Uint8Array([80,75,3,4]);
        await (AlmRevman.parse ? AlmRevman.parse(bytes) : RevmanReader.parse(bytes.buffer, {jszip:JSZip}));
        results.push({inflated, message:''});
      } catch (e) { results.push({inflated, message:e.message}); }
    }
    JSZip.loadAsync = original;
    return results;
  });
  assert.equal(results[0].inflated, false);
  for (const r of results) assert.match(r.message, /40 MB.*paste the study rows/i);
  assert.equal(results[1].inflated, true);
}));
test('RevMan fixture converts only the chosen outcome and subgroup, with complete accounting', async () => {
  const R = require('../../../../shared/analyse-revman.js');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: readFileSync(new URL('../../../../shared/revman-reader.js', import.meta.url), 'utf8') });
    const parsed = await page.evaluate(xml => RevmanReader._parseXmlString(xml), readFileSync(new URL('../fixtures/analyse-revman.rm5', import.meta.url), 'utf8'));
    const choices = R.choices(parsed);
    assert.equal(choices.length, 5);
    const r = R.table(parsed, choices[0]);
    assert.equal(r.read, 2); assert.equal(r.left, 6);
    assert.match(r.text, /Trial Alpha.*2001/);
    assert.match(r.notes.join(' '), /1.*missing/);
    assert.match(r.notes.join(' '), /generic inverse-variance/);
    assert.match(r.notes.join(' '), /O-E and variance/);
    assert.match(r.notes.join(' '), /not merged/);
    let t = A.parseTable(r.text), d = A.detect(t);
    assert.equal(d.type, 'binary');
    assert.equal(A.toEffects(t, d, {measure:'RR'}).studies.length, 2);
    const c = R.table(parsed, choices[2]);
    t = A.parseTable(c.text); d = A.detect(t);
    assert.equal(d.type, 'continuous');
    assert.deepEqual(t.rows.map(x => x.slice(1)), [['5','2','20','7','3','21'],['6','2','30','8','3','31']]);
    assert.equal(R.table(parsed, choices[3]).read, 0);
    assert.equal(R.table(parsed, choices[3]).text, '');
    const real = await page.evaluate(async bytes => RevmanReader.parse(new Uint8Array(bytes).buffer), Array.from(readFileSync(new URL('../../../../tests/fixtures/revman/Fleiss1993.rm5', import.meta.url))));
    const realChoices = R.choices(real);
    assert.deepEqual(realChoices.map(ch => R.table(real, ch).read), [7, 5]);
    assert.match(R.table(real, realChoices[0]).text, /AMIS 1980/);
    // Conversion preserves the reader's numeric fields exactly, before any statistical calculation.
    for (const ch of realChoices) {
      const converted = A.parseTable(R.table(real, ch).text);
      const outcome = real.comparisons[ch.comparison].outcomes[ch.outcome];
      assert.deepEqual(converted.rows.map(row => row.slice(1).map(Number)), outcome.studies.map(s => s.arms.flatMap(a => outcome.type === 'binary' ? [a.events, a.n] : [a.mean, a.sd, a.n])));
    }
  } finally { await browser.close(); }
});

test('the year is not written twice when the study name already ends in it', async () => withReader(async page => {
  const text = await page.evaluate(async () => {
    const names = [['a', 'Smith 2001', 2001], ['b', 'Smith 2001a', 2001], ['c', 'Jones', 2002], ['d', 'Trial 120010', 2001]];
    const xml = '<COCHRANE_REVIEW><STUDIES_AND_REFERENCES><STUDIES>' + names.map(n => `<STUDY ID="${n[0]}" NAME="${n[1]}" YEAR="${n[2]}"/>`).join('') +
      '</STUDIES></STUDIES_AND_REFERENCES><ANALYSES_AND_DATA><COMPARISON><NAME>C</NAME><DICH_OUTCOME EFFECT_MEASURE="RR"><NAME>O</NAME>' +
      names.map(n => `<DICH_DATA STUDY_ID="${n[0]}" EVENTS_1="2" TOTAL_1="20" EVENTS_2="4" TOTAL_2="21"/>`).join('') + '</DICH_OUTCOME></COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>';
    const r = await AlmRevman.parse(new TextEncoder().encode(xml));
    return AlmRevman.table(r, AlmRevman.choices(r)[0]).text;
  });
  assert.deepEqual([...text.matchAll(/^"([^"]*)","2"/gm)].map(m => m[1]), ['Smith 2001', 'Smith 2001a', 'Jones 2002', 'Trial 120010 2001']);
}));

test('Office files that are not named xl/workbook.xml go to the Excel reader, not to RevMan', async () => withReader(async page => {
  const got = await page.evaluate(async () => {
    const make = async names => { const z = new JSZip(); names.forEach(n => z.file(n, 'x')); const b = await z.generateAsync({ type: 'uint8array' }); return AlmRevman.recognises(b, 'file.bin'); };
    return [await make(['[Content_Types].xml', 'xl/workbook2.xml']), await make(['mimetype', 'content.xml']), await make(['review.rm5']), await make(['review.revman', 'metadata.xml'])];
  });
  assert.deepEqual(got, [false, false, true, true]);
}));
