// rve-meta header roles, cluster priority (Claude API review of #779 @3c5d0c82). In metafor-style data "id" is
// usually the effect or row identifier; "trial" and "author" name the study. With both in the header the cluster is
// the study column, as an R user would write robu(yi ~ id, studynum = trial). "id" is the cluster only when no study
// column is named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const E = require('../../../../shared/rve-extras.js');
const clusters = p => p.rows.map(r => r.cluster).join(' ');

test('trial,id: trial is the cluster and id the predictor', () => {
  const p = E.parseStudies('trial,id,yi,vi\n1,1,0.2,0.04\n1,2,0.4,0.05\n2,3,0.1,0.04\n2,4,0.3,0.05\n3,5,0.5,0.06\n3,6,0.35,0.05');
  assert.equal(clusters(p), '1 1 2 2 3 3');
  assert.deepEqual(p.predictorNames, ['id']);
});

test('author,id: author is the cluster (text labels), so the file still fits', () => {
  const p = E.parseStudies('author,id,yi,vi\nSmith,1,0.2,0.04\nSmith,2,0.4,0.05\nJones,3,0.1,0.04\nJones,4,0.3,0.05');
  assert.equal(new Set(p.rows.map(r => r.cluster)).size, 2);
  assert.deepEqual(p.predictorNames, ['id']);
});

test('controls: id alone is still the cluster; study still beats id', () => {
  const p = E.parseStudies('id,yi,vi\n1,0.1,0.01\n1,0.2,0.02\n2,0.3,0.01');
  assert.equal(clusters(p), '1 1 2');
  const q = E.parseStudies('id,study,yi,vi\n1,A,0.1,0.01\n2,A,0.2,0.02\n3,B,0.3,0.01');
  assert.equal(new Set(q.rows.map(r => r.cluster)).size, 2);
});
