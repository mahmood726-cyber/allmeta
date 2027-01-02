import test from 'node:test';
import { replayReports, assertReplay } from './p17-report-replay.mjs';

test('P17 replay control: all fifteen selected-method report assertions pass on the PR head', t => {
  const run = replayReports();
  t.diagnostic('Full TAP and source hashes: ' + run.directory);
  assertReplay(run);
  run.stdout.split('\n').filter(line => /^(not ok|ok) \d+ - /.test(line)).forEach(line => t.diagnostic(line));
});

test('P17 replay plant: missing methods callbacks fail all ten plants and pass all five controls', t => {
  const run = replayReports(true);
  t.diagnostic('Full TAP and source hashes: ' + run.directory);
  assertReplay(run, true);
  run.stdout.split('\n').filter(line => /^(not ok|ok) \d+ - /.test(line)).forEach(line => t.diagnostic(line));
});

for (const plant of ['wald-methods', 'mixed-methods', 'wald-main']) {
  test(`P17 replay plant: ${plant} is rejected by its requirement assertions`, t => {
    const run = replayReports(plant);
    t.diagnostic('Full TAP and source hashes: ' + run.directory);
    assertReplay(run, plant);
    run.stdout.split('\n').filter(line => /^(not ok|ok) \d+ - /.test(line)).forEach(line => t.diagnostic(line));
  });
}
