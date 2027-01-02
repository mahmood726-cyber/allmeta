// review-project "What does this mean?" adds the GRADE certainty to its sentence about the
// pooled result. It read the FIRST outcome of grade-sof-v1, whatever its outcome or rating:
//  - an unrated row (grade-sof's default "notassessed") printed "at notassessed-certainty evidence";
//  - with several outcomes it gave the pooled result another outcome's certainty.
// The rating is quoted only for the GRADE row that is this pooled result (same label), or the
// only row, and only when it has been rated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const SHARED = ['shared/ma-studies-v1.js', 'shared/ma-pooled-v1.js', 'shared/ma-core.js'];
const pooled = label => JSON.stringify({ _schema: 'ma-pooled-v1', _savedAt: '2026-12-11T00:00:00Z',
  results: [Object.assign({ pointEstimate: 0.8, ciLo: 0.7, ciHi: 0.92, scale: 'ratio', measure: 'RR', k: 6 }, label ? { label } : {})] });

function sentence(label, outcomes) {
  const p = loadPage('review-project/index.html', {
    shared: SHARED,
    pick: s => s.includes('"review-project-v1"'),
    storage: { 'ma-pooled-v1': pooled(label), 'grade-sof-v1': JSON.stringify({ outcomes }) },
  });
  p.ctx.renderWhatThisMeans();
  return text(p.el('what-this-means').innerHTML);
}

test('an unrated GRADE row is not quoted as a certainty level', () => {
  const s = sentence(null, [{ outcome: 'Stroke', certainty: 'notassessed' }]);
  assert.match(s, /pooled RR was 0\.800/);
  assert.doesNotMatch(s, /notassessed|certainty evidence/, s);
});

test('the certainty of a different outcome is not given to the pooled result', () => {
  const outs = [{ outcome: 'Mortality', certainty: 'high' }, { outcome: 'Stroke', certainty: 'low' }];
  const s = sentence('Stroke', outs);
  assert.match(s, /at low-certainty evidence/, s);
  assert.doesNotMatch(s, /high-certainty/, s);
  const one = sentence('Stroke', [{ outcome: 'Mortality', certainty: 'high' }]);
  assert.doesNotMatch(one, /certainty evidence/, one);
  const u = sentence(null, outs);            // no label: cannot tell which row it is
  assert.doesNotMatch(u, /certainty evidence/, u);
});

test('a single rated GRADE row is still quoted', () => {
  assert.match(sentence(null, [{ outcome: 'Stroke', certainty: 'moderate' }]), /at moderate-certainty evidence/);
});

// grade-sof-v1 can come from someone else's project file or an imported GRADE JSON file. The old code
// printed any unknown certainty as it was, so script in that field ran when the page opened.
test('text in the certainty field never reaches the page HTML', () => {
  for (const certainty of ['<img src=x onerror=alert(1)>', 'constructor', '__proto__']) {
    const p = loadPage('review-project/index.html', {
      shared: SHARED,
      pick: s => s.includes('"review-project-v1"'),
      storage: { 'ma-pooled-v1': pooled(null), 'grade-sof-v1': JSON.stringify({ outcomes: [{ outcome: 'Stroke', certainty }] }) },
    });
    p.ctx.renderWhatThisMeans();
    const html = p.el('what-this-means').innerHTML;
    assert.match(html, /pooled RR was 0\.800/);
    assert.doesNotMatch(html, /<img|function|\[object|certainty evidence/, html);
  }
});
