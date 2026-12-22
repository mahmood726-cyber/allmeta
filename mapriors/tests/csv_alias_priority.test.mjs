// node --test mapriors/tests/csv_alias_priority.test.mjs
// Synthetic CSVs exercise column selection; expected values come from the named cells.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Reuse the app's DOM/import harness, as csv_se_column.test.js does.
const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'strict_cells.test.js'), 'utf8');
const cut = source.indexOf('function csv(type, text)');
const end = source.indexOf('\n', source.indexOf('status: getById', cut)) + 1;
const api = new Function('require', '__dirname', 'process',
  source.slice(0, end) + '\nreturn { csv, run, getById };')(
  createRequire(import.meta.url), here, { argv: [] });
function load(type, text) {
  api.run('clearAll();');
  return api.csv(type, text).studies;
}

test('explicit sd wins over an earlier std column', () => {
  const rows = load('continuous', 'trial,mean,std,sd,n\nA,10,2,5,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 100 }]);
  assert.equal(rows[0].sd ** 2 / rows[0].n, 0.25);
});

test('n_analysed wins over the new randomized alias', () => {
  const rows = load('continuous', 'trial,avg,sd,n_analysed,randomized\nA,10,5,25,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
});

test('binary n_total wins over the new subjects alias', () => {
  const rows = load('binary', 'trial,n_total,events,subjects\nA,10,3,100');
  assert.deepEqual(rows, [{ trial: 'A', events: 3, n: 10 }]);
});

test('legacy exact SD aliases retain their priority in either column order', () => {
  for (const [preferred, other] of [['sd', 'stdDev'], ['std', 'stdev'], ['stdev', 'standard_deviation'], ['standard_deviation', 'stdDev']]) {
    for (const reverse of [false, true]) {
      const headers = reverse ? `${preferred},${other}` : `${other},${preferred}`;
      const cells = reverse ? '5,2' : '2,5';
      assert.equal(load('continuous', `trial,mean,${headers},n\nA,10,${cells},100`)[0]?.sd, 5, headers);
    }
  }
});

for (const alias of ['participants', 'subjects', 'randomised', 'randomized']) {
  test(`${alias} is a fallback after established sample-size matches`, () => {
    for (const headers of [`${alias},n_analysed`, `n_analysed,${alias}`]) {
      const cells = headers.startsWith(alias) ? '100,25' : '25,100';
      assert.equal(load('continuous', `trial,avg,sd,${headers}\nA,10,5,${cells}`)[0]?.n, 25, headers);
    }
    assert.equal(load('binary', `trial,events,${alias}\nA,3,100`)[0]?.n, 100);
    assert.equal(load('binary', `trial,events,total_count,${alias}\nA,3,25,100`)[0]?.n, 25);
    assert.equal(load('binary', `trial,n_events,n_total,${alias}\nA,3,25,100`)[0]?.n, 25);
  });
}

test('a new alias cannot bypass ambiguous existing n columns', () => {
  const rows = load('binary', 'trial,events,n_screened,n_analysed,subjects\nA,3,500,25,100');
  assert.deepEqual(rows, []);
  assert.match(api.getById('csvImportNotice').textContent, /refused.*n_screened.*n_analysed/);
});

// Review #1175: synthetic denominators deliberately differ so a fallback cannot
// silently replace the sample size that belongs to the continuous outcome.
for (const [n, mean, sd] of [['n_x', 'mean_x', 'sd_x'], ['n_responders', 'mean', 'sd'], ['n1', 'mean1', 'sd1']]) {
  for (const fallback of [true, false]) {
    test(`continuous ${n} keeps its value ${fallback ? 'before randomized' : 'without a fallback'}`, () => {
      const rows = load('continuous', `study,${n},${mean},${sd}${fallback ? ',randomized' : ''}\nA,25,10,5${fallback ? ',100' : ''}`);
      assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
      assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
    });
  }
}

for (const other of ['n2', 'n_control']) {
  test(`numbered n1 and ${other} are ambiguous even with randomized`, () => {
    const rows = load('continuous', `study,n1,${other},mean1,sd1,randomized\nA,25,40,10,5,100`);
    assert.deepEqual(rows, []);
    assert.match(api.getById('csvImportNotice').textContent, new RegExp(`refused.*n1.*${other}`));
  });
}

test('an exact n still wins over numbered sample-size candidates', () => {
  const rows = load('continuous', 'study,n1,n2,mean,sd,n,randomized\nA,40,60,10,5,25,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
});

test('binary imports still exclude the events column when Continuous was selected', () => {
  for (const type of ['binary', 'continuous']) {
    const rows = load(type, 'study,n_responders,n_total,randomized\nA,3,25,100');
    assert.deepEqual(rows, [{ trial: 'A', events: 3, n: 25 }]);
  }
});

// Acronym boundaries must preserve the outcome denominator, regardless of case
// or fallback-column order. These are synthetic rows, not research findings.
for (const header of ['NAnalyzed', 'NAnalysed', 'nAnalyzed']) {
  test(`${header} keeps N=25 and variance=1 before fallback aliases`, () => {
    for (const fallback of ['participants', 'subjects', 'randomised', 'randomized']) {
      for (const reverse of [false, true]) {
        const headers = reverse ? `${fallback},${header}` : `${header},${fallback}`;
        const cells = reverse ? '100,25' : '25,100';
        const rows = load('continuous', `study,${headers},mean,sd\nA,${cells},10,5`);
        assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }], headers);
        assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
      }
    }
  });
}

test('two capitalized sample-size candidates refuse instead of using randomized', () => {
  const rows = load('continuous', 'study,NAnalyzed,NScreened,mean,sd,randomized\nA,25,40,10,5,100');
  assert.deepEqual(rows, []);
  assert.match(api.getById('csvImportNotice').textContent, /refused.*NAnalyzed.*NScreened/);
});

test('exact n still wins over capitalized sample-size candidates', () => {
  const rows = load('continuous', 'study,NAnalyzed,NScreened,mean,sd,n,randomized\nA,40,60,10,5,25,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
});

test('SDChange imports as SD like sdChange and sd_change', () => {
  for (const header of ['SDChange', 'sdChange', 'sd_change']) {
    assert.deepEqual(load('continuous', `trial,mean,${header},n\nA,10,5,100`),
      [{ trial: 'A', mean: 10, sd: 5, n: 100 }], header);
  }
});

test('capitalized SD word matches retain exact SD and SE precedence', () => {
  assert.equal(load('continuous', 'trial,mean,SDChange,sd,n\nA,10,9,5,100')[0]?.sd, 5);
  assert.equal(load('continuous', 'trial,mean,SDChange,se,n\nA,10,9,0.5,100')[0]?.sd, 5);
  assert.match(api.getById('csvImportNotice').textContent, /SDChange.*not used/);
});

// Synthetic conflicting denominators reproduce review #1175: ni/nobs must
// retain N=25 (continuous variance 5^2/25=1), never take a fallback's N=100.
for (const alias of ['ni', 'nobs']) {
  for (const type of ['continuous', 'binary']) {
    test(`${type} ${alias} retains its sample size before fallback aliases`, () => {
      for (const header of [alias, alias.toUpperCase()]) {
        for (const fallback of [alias === 'ni' ? 'subjects' : 'randomized', '', 'subjects', 'randomized', 'participants', 'randomised']) {
          for (const reverse of [false, true]) {
            const columns = [[header, 25], ...(fallback ? [[fallback, 100]] : [])];
            if (reverse) columns.reverse();
            const outcome = type === 'continuous' ? ['yi,sd', '10,5'] : ['events', '3'];
            const rows = load(type, `study,${outcome[0]},${columns.map(c => c[0]).join(',')}\nA,${outcome[1]},${columns.map(c => c[1]).join(',')}`);
            const expected = type === 'continuous' ? { trial: 'A', mean: 10, sd: 5, n: 25 } : { trial: 'A', events: 3, n: 25 };
            assert.deepEqual(rows, [expected], columns.map(c => c[0]).join(','));
            if (type === 'continuous') assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
          }
        }
      }
    });
  }
  test(`${alias} and another sample-size candidate refuse before fallbacks`, () => {
    for (const other of ['n_analysed', alias === 'ni' ? 'nobs' : 'ni']) {
      const rows = load('continuous', `study,yi,sd,${alias},${other},subjects\nA,10,5,25,40,100`);
      assert.deepEqual(rows, []);
      assert.match(api.getById('csvImportNotice').textContent, new RegExp(`refused.*${alias}.*${other}`));
    }
  });
}

test('exact n still wins over ni and nobs', () => {
  const rows = load('continuous', 'study,yi,sd,ni,nobs,n,subjects\nA,10,5,40,60,25,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
});

test('ni and nobs recognition does not match inside unrelated words', () => {
  const rows = load('continuous', 'study,yi,sd,units,unobserved,subjects\nA,10,5,40,60,25');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
});

// Review #1175: synthetic source cells reproduce the all-caps/lowercase
// denominator regression and the numbered effect-estimate regression.
for (const header of ['NANALYZED', 'nanalyzed', 'NANALYSED', 'nanalysed', 'nt', 'NT']) {
  test(`${header} preserves the outcome denominator across fallback aliases`, () => {
    for (const type of ['continuous', 'binary']) {
      for (const fallback of ['randomized', 'randomised', 'participants', 'subjects', '']) {
        for (const reverse of [false, true]) {
          const outcome = type === 'continuous' ? [['mean', 10], ['sd', 5]] : [['events', 3]];
          const columns = [[header, 25], ...outcome, ...(fallback ? [[fallback, 100]] : [])];
          if (reverse) columns.reverse();
          const rows = load(type, `study,${columns.map(c => c[0]).join(',')}\nA,${columns.map(c => c[1]).join(',')}`);
          assert.deepEqual(rows, [type === 'continuous'
            ? { trial: 'A', mean: 10, sd: 5, n: 25 }
            : { trial: 'A', events: 3, n: 25 }], `${type}: ${columns.map(c => c[0])}`);
          if (type === 'continuous') assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
        }
      }
    }
  });
}

for (const header of ['NANALYZED', 'nt']) {
  test(`${header} cannot bypass another sample-size candidate`, () => {
    const rows = load('continuous', `study,${header},n_screened,mean,sd,randomized\nA,25,40,10,5,100`);
    assert.deepEqual(rows, []);
    assert.match(api.getById('csvImportNotice').textContent, new RegExp(`refused.*${header}.*n_screened`));
  });
}

test('an exact n keeps priority over compact analyzed and nt aliases', () => {
  assert.deepEqual(load('continuous', 'study,NANALYZED,nt,n,mean,sd,randomized\nA,40,60,25,10,5,100'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
});

for (const header of ['yi1', 'YI1', 'yi2', 'yi12']) {
  test(`${header} preserves the effect estimate with or without metadata`, () => {
    for (const metadata of [true, false]) {
      for (const reverse of [false, true]) {
        const columns = [['n1', 25], [header, 10], ['sd1', 5], ...(metadata ? [['effect_direction', 1]] : [])];
        if (reverse) columns.reverse();
        const rows = load('continuous', `study,${columns.map(c => c[0]).join(',')}\nA,${columns.map(c => c[1]).join(',')}`);
        assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
        assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
      }
    }
  });
}

test('an exact mean keeps priority over numbered yi', () => {
  assert.deepEqual(load('continuous', 'study,n1,yi1,mean,sd1,effect_direction\nA,25,99,10,5,1'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
});

test('compact short aliases do not match inside unrelated words', () => {
  assert.deepEqual(load('continuous', 'study,painting,center,unanalyzed,mean,sd,subjects\nA,99,40,60,10,5,25'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.deepEqual(load('continuous', 'study,n1,yi1flag,sd1\nA,25,10,5'), []);
});
