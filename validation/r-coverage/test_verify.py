"""Offline integration tests for report-only and fail-closed full verification."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

D = Path(__file__).resolve().parent
ROOT = D.parents[1]


class VerificationModes(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='r-coverage-test-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.report = self.root/'reports'
        shutil.copytree(D, self.report, ignore=shutil.ignore_patterns('__pycache__'))
        self.output = self.root/'result.json'
        # Baseline explicit existing unrelated edits without changing their bytes.
        changed = subprocess.check_output(['git','diff','--name-only'], cwd=ROOT, text=True).splitlines()
        baseline = {f: hashlib.sha256((ROOT/f).read_bytes()).hexdigest() for f in changed
                    if not f.startswith('validation/r-coverage/') and f != '.github/workflows/r-coverage.yml'}
        self.baseline = self.root/'baseline.json'
        self.baseline.write_text(json.dumps(baseline), encoding='utf-8')
        self.extra = ['--worktree-baseline', str(self.baseline)] if baseline else []

    def run_verify(self, *args):
        result = subprocess.run([sys.executable, D/'verify.py', '--report-dir', self.report,
                                 '--output', self.output, *self.extra, *args], cwd=ROOT,
                                capture_output=True, text=True, encoding='utf-8')
        return result, json.loads(self.output.read_text(encoding='utf-8'))

    def test_reports_never_claim_full_pass(self):
        result, out = self.run_verify()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(out['status'], 'PASS_REPORTS_ONLY')
        self.assertEqual(len(out['skipped']), out['checks_skipped'])
        self.assertIn('runs/inputs.json size and SHA256 match manifest', out['skipped'])

    def test_full_without_raw_fails_and_replaces_stale_pass(self):
        self.output.write_text('{"status":"PASS"}', encoding='utf-8')
        result, out = self.run_verify('--full')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(out['status'], 'FAIL')

    def test_summary_drift_fails(self):
        path = self.report/'summary.json'
        value = json.loads(path.read_text(encoding='utf-8'))
        value['pages_mapped'] += 1
        path.write_text(json.dumps(value), encoding='utf-8')
        result, out = self.run_verify()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('reported page count', out['error'])

    def test_unclassified_ledger_difference_fails(self):
        path = self.report/'round2-ledger.jsonl'
        rows = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]
        next(row for row in rows if row['raw_fields'])['decision'] = 'unclassified'
        path.write_text(''.join(json.dumps(row)+'\n' for row in rows), encoding='utf-8')
        result, out = self.run_verify()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('round two decisions explicit', out['error'])

    def test_manifest_traversal_fails(self):
        path = self.report/'raw-manifest.json'
        obj = json.loads(path.read_text(encoding='utf-8'))
        obj['files'][0]['path'] = '../escape.json'
        path.write_text(json.dumps(obj), encoding='utf-8')
        result, out = self.run_verify()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('well formed', out['error'])

    def test_missing_report_link_fails(self):
        path = self.report/'COVERAGE.md'
        path.write_text(path.read_text(encoding='utf-8')+'\n[missing](missing.md)\n', encoding='utf-8')
        result, out = self.run_verify()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('link missing.md', out['error'])

    def test_report_number_drift_fails(self):
        path = self.report/'COVERAGE.md'
        text = path.read_text(encoding='utf-8')
        path.write_text(text.replace('deterministic engine/R configurations.', 'incorrect configuration claim.', 1), encoding='utf-8')
        result, out = self.run_verify()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('byte-identical', out['error'])

    def copy_raw(self):
        source = os.environ.get('R_COVERAGE_TEST_RAW_DIR')
        if not source:
            self.skipTest('Set R_COVERAGE_TEST_RAW_DIR to test a historical raw bundle')
        source = Path(source)
        target = self.root/'raw'
        manifest = json.loads((self.report/'raw-manifest.json').read_text(encoding='utf-8'))
        for entry in manifest['files']:
            output = target/entry['path']
            output.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source/entry['path'], output)
        return target

    def test_full_raw_bundle_passes(self):
        raw = self.copy_raw()
        result, out = self.run_verify('--full', '--raw-dir', str(raw))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(out['status'], 'PASS')
        self.assertEqual(out['checks_skipped'], 0)

    def test_same_size_raw_tampering_fails_digest(self):
        raw = self.copy_raw()
        path = raw/'evidence.json'
        data = path.read_bytes()
        path.write_bytes(data[:-1] + (b' ' if data[-1:] != b' ' else b'\n'))
        result, out = self.run_verify('--full', '--raw-dir', str(raw))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('evidence.json size and SHA256 match manifest', out['error'])

    def test_unmanifested_raw_file_fails(self):
        raw = self.copy_raw()
        (raw/'runs/extra.json').write_text('{}\n', encoding='utf-8')
        result, out = self.run_verify('--full', '--raw-dir', str(raw))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('exactly the manifested files', out['error'])


if __name__ == '__main__':
    unittest.main()
