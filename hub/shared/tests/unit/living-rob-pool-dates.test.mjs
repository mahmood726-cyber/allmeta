import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const M = createRequire(import.meta.url)('../../../../shared/living-rob-pool.js');
const rows = () => [0, 2, 10].map((yi, i) => ({
  yi, vi: 1, published_date: i === 2 ? '2023-02-01' : '2023-01-01', rob_history: [],
}));

function pageWithChart() {
  const p = loadPage('living-rob-pool/index.html', {
    shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'],
  });
  // Record the SVG writes that the shared DOM stub otherwise absorbs.
  const svg = p.el('plot-host');
  svg.insertAdjacentHTML = (_, html) => { svg.innerHTML += html; };
  p.el('src').value = p.html.match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.fire('btn-run');
  assert.match(svg.innerHTML, /<polyline/);
  return p;
}

for (const date of ['', null, undefined]) {
  for (const mode of ['explicit', 'automatic']) {
    test(`reject missing publication date ${String(date)} with ${mode} snapshots`, () => {
      const input = rows();
      input[2].published_date = date;
      assert.throws(() => mode === 'explicit'
        ? M.poolOverTime(input, ['2023-01-15'])
        : M.defaultSnapshots(input), /study 3.*published date.*use yyyy-mm-dd/);
    });
  }
}

for (const snapshot of ['2023-01-15', '']) {
  test(`page rejects blank publication date with ${snapshot || 'automatic'} snapshots`, () => {
    const p = pageWithChart();
    p.el('src').value = 'yi,vi,published_date,rob_history\n0,1,2023-01-01,\n2,1,2023-01-01,\n10,1,,';
    p.el('f-snaps').value = snapshot;
    p.fire('btn-run');
    assert.match(text(p.el('qs:#series tbody').innerHTML), /Not pooled:.*study 3.*published date ""/);
    assert.equal(p.el('plot-host').innerHTML, '');
  });
}

for (const date of [' 2023-01-01', '2023-01-01 ', '\t2023-01-01\n']) {
  for (const field of ['publication', 'rating', 'snapshot']) {
    test(`reject padded ${field} date: ${JSON.stringify(date)}`, () => {
      const previousTZ = process.env.TZ;
      process.env.TZ = 'America/New_York';
      try {
        const input = rows();
        let snaps = ['2023-01-01'];
        if (field === 'publication') input[2].published_date = date;
        if (field === 'rating') input[0].rob_history = [{ date, rob: 'high' }];
        if (field === 'snapshot') snaps = ['2022-12-15', date];
        assert.throws(() => M.poolOverTime(input, snaps), /use yyyy-mm-dd/);
        if (field !== 'snapshot') {
          assert.throws(() => M.defaultSnapshots(input), /use yyyy-mm-dd/);
        }
      } finally {
        if (previousTZ === undefined) delete process.env.TZ;
        else process.env.TZ = previousTZ;
      }
    });
  }
}

test('reject padded October snapshot before it can reverse chronological drift', () => {
  assert.throws(() => M.poolOverTime(rows(), ['2023-01-15', ' 2023-10-01']), /snapshot date.*use yyyy-mm-dd/);
  const series = M.poolOverTime(rows(), ['2023-10-01', '2023-01-15']);
  assert.deepEqual(series.map(s => s.date), ['2023-01-15', '2023-10-01']);
  assert.equal(series[1].drift_vs_prev, 3);
});

for (const date of ['01/02/2023', '2023-2-30', '2023-02-01T00:00:00Z']) {
  for (const field of ['publication', 'rating', 'snapshot']) {
    test(`reject non-ISO ${field} date: ${date}`, () => {
      const input = rows();
      let snaps = ['2023-01-15'];
      if (field === 'publication') input[2].published_date = date;
      if (field === 'rating') input[0].rob_history = [{ date, rob: 'high' }];
      if (field === 'snapshot') snaps = [date];
      assert.throws(() => M.poolOverTime(input, snaps), error => {
        assert.ok(error.message.includes(date));
        assert.match(error.message, /use yyyy-mm-dd/);
        return true;
      });
    });
  }
}

test('ISO publication dates preserve eligibility and snapshots sort chronologically', () => {
  const series = M.poolOverTime(rows(), ['2023-10-01', '2023-01-15', '2023-02-01']);
  assert.deepEqual(series.map(s => s.date), ['2023-01-15', '2023-02-01', '2023-10-01']);
  assert.equal(series[0].k, 2);
  assert.equal(series[0].mu, 1);
  assert.equal(series[1].k, 3);
  assert.equal(series[1].mu, 4);
  assert.doesNotThrow(() => M.poolOverTime(rows(), ['2024-02-29']));
  assert.throws(() => M.poolOverTime(rows(), ['2023-02-29']), /snapshot date/);
});

test('automatic snapshots validate every row before deriving dates', () => {
  const input = rows().slice(0, 2);
  input.forEach((r, i) => {
    r.published_date = `2023-13-0${i + 1}`;
    r.rob_history = [{ date: r.published_date, rob: 'low' }];
  });
  assert.throws(() => M.defaultSnapshots(input), error => {
    assert.match(error.message, /study 1.*published date.*study 1.*RoB rating date.*study 2.*published date.*study 2.*RoB rating date/);
    return true;
  });
});

test('page reports all-invalid automatic dates and clears the previous chart', () => {
  const p = pageWithChart();
  p.el('src').value = 'yi,vi,published_date,rob_history\n0,1,2023-13-01,2023-13-01|low\n2,1,2023-13-02,2023-13-02|low';
  p.fire('btn-run');
  assert.equal(p.el('plot-host').innerHTML, '', 'previous chart must be cleared');
  assert.match(text(p.el('qs:#series tbody').innerHTML), /study 1.*2023-13-01.*study 2.*2023-13-02/);
});

test('page rejects ambiguous publication dates instead of reporting k=3 and mu=4', () => {
  const p = pageWithChart();
  p.el('src').value = 'yi,vi,published_date,rob_history\n0,1,2023-01-01,\n2,1,2023-01-01,\n10,1,01/02/2023,';
  p.el('f-snaps').value = '2023-01-15';
  p.fire('btn-run');
  assert.match(text(p.el('qs:#series tbody').innerHTML), /study 3.*published date "01\/02\/2023"/);
  assert.equal(p.el('plot-host').innerHTML, '');
});

test('page rejects non-ISO snapshot dates instead of sorting October before February', () => {
  const p = pageWithChart();
  p.el('f-snaps').value = '2/1/2023,10/1/2023';
  p.fire('btn-run');
  assert.match(text(p.el('qs:#series tbody').innerHTML), /snapshot date "2\/1\/2023".*snapshot date "10\/1\/2023"/);
  assert.equal(p.el('plot-host').innerHTML, '');
});

test('page escapes invalid automatic dates in the error message', () => {
  const p = pageWithChart();
  p.el('src').value = 'yi,vi,published_date,rob_history\n0,1,<b>bad</b>,\n2,1,<b>bad</b>,';
  p.fire('btn-run');
  assert.match(p.el('qs:#series tbody').innerHTML, /&lt;b&gt;bad&lt;\/b&gt;/);
  assert.doesNotMatch(p.el('qs:#series tbody').innerHTML, /<b>/);
  assert.equal(p.el('plot-host').innerHTML, '');
});
