import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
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
