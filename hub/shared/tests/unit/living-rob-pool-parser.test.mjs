import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function pageWithChart() {
  const p = loadPage('living-rob-pool/index.html', {
    shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'],
  });
  const svg = p.el('plot-host');
  svg.insertAdjacentHTML = (_, html) => { svg.innerHTML += html; };
  p.el('src').value = p.html.match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.fire('btn-run');
  assert.match(svg.innerHTML, /<polyline/);
  return p;
}

const prefix = 'yi,vi,published_date,rob_history\n0,1,2023-01-01,\n2,1,2023-01-01,\n';
for (const [name, preamble] of [
  ['leading comment', '# extracted studies\n'],
  ['leading blank line', '\n'],
  ['mixed leading blanks and comments', ' \t\r\n  # extracted studies\r\n\r\n# another comment\r\n'],
]) {
  for (const snapshot of ['2023-02-01', '']) {
    test(`page pools a header after ${name} with ${snapshot || 'automatic'} snapshots`, () => {
      const p = pageWithChart();
      p.el('src').value = preamble + prefix;
      p.el('f-snaps').value = snapshot;
      p.fire('btn-run');
      const rendered = p.el('qs:#series tbody').innerHTML;
      assert.doesNotMatch(text(rendered), /Not pooled:/);
      assert.match(rendered, /<td>2<\/td><td>1\.0000<\/td>/);
      if (snapshot) assert.match(rendered, /<td>2023-02-01<\/td>/);
    });
  }
}

const invalid = [
  ['short row with missing date', prefix + '10,1,', /study 3.*4 comma-separated fields/],
  ['extra column', prefix + '10,1,2023-01-01,,extra', /study 3.*4 comma-separated fields/],
  ['invalid number', prefix + 'bad,1,2023-01-01,', /study 3.*yi.*vi/],
  ...['2023-13-01|high|', '2023-01-01', '2023-01-01|', '2023-01-01|low;;2023-02-01|high'].map(history => [
    `malformed history ${history}`,
    `yi,vi,published_date,rob_history\n0,1,2023-01-01,${history}\n2,1,2023-01-01,`,
    /study 1.*RoB history entry.*date\|rob/,
  ]),
];

for (const snapshot of ['2023-02-01', '']) {
  for (const [name, input, message] of invalid) {
    test(`page rejects ${name} with ${snapshot || 'automatic'} snapshots`, () => {
      const p = pageWithChart();
      p.el('src').value = input;
      p.el('f-snaps').value = snapshot;
      p.fire('btn-run');
      const rendered = text(p.el('qs:#series tbody').innerHTML);
      assert.match(rendered, /Not pooled:/);
      assert.match(rendered, message);
      assert.equal(p.el('plot-host').innerHTML, '', 'previous chart must be cleared');
    });
  }
}

test('page keeps empty histories, blank lines and comments, and applies valid high ratings', () => {
  const p = pageWithChart();
  p.el('src').value = 'yi,vi,published_date,rob_history\n\n# comment\n0,1,2023-01-01,2023-01-01|high\n2,1,2023-01-01,\n';
  p.el('f-snaps').value = '2023-02-01';
  p.fire('btn-run');
  assert.match(p.el('qs:#series tbody').innerHTML, /<td>2<\/td><td>1\.3333<\/td>/);
});
