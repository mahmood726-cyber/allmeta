"""Unit tests for .github/scripts/run_pytest_folders.py (review of #833).

The runner used to report a folder whose tests were all skipped as PASS (pytest exit 0) or, after #833's
first version, as a non-failing SKIP for exit 5: a browser test that never ran looked like a pass. Now:
skipped tests are counted and printed, a folder that ran no test fails the run unless --max-all-skipped
allows it, the total can be capped with --max-skipped, a skip whose reason matches --fail-on-skip-reason
fails, and Playwright-for-Python files run only with --browsers (the pytest-browsers job, which installs it).
"""
import importlib.util
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / ".github" / "scripts" / "run_pytest_folders.py"
spec = importlib.util.spec_from_file_location("run_pytest_folders", SCRIPT)
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def test_counts_parse_the_summary_line():
    assert R.counts("12 passed, 9 skipped, 1 deselected, 1 warning in 0.58s") == {"passed": 12, "skipped": 9, "deselected": 1}
    assert R.counts("1 failed, 2 errors in 1s") == {"failed": 1, "error": 2}
    assert R.counts("") == {}


@pytest.mark.parametrize("rc,line,status", [
    (0, "3 passed, 1 skipped in 0.1s", "PASS"),
    (0, "3 skipped in 0.1s", "SKIP"),          # all skipped at run time: pytest exits 0
    (5, "1 skipped in 0.1s", "SKIP"),          # all skipped at collection: pytest exits 5
    (5, "no tests ran in 0.01s", "FAIL"),      # empty folder
    (1, "1 failed, 2 skipped in 0.1s", "FAIL"),
    ("TIMEOUT", "", "FAIL"),
])
def test_classify(rc, line, status):
    assert R.classify(rc, R.counts(line)) == status


def test_thresholds():
    assert R.threshold_errors(10, [], None, 0) == []
    assert R.threshold_errors(10, [], 9, 0) and R.threshold_errors(10, [], 10, 0) == []
    errs = R.threshold_errors(0, ["mapriors/tests"], None, 0)
    assert errs and "mapriors/tests" in errs[0]
    assert R.threshold_errors(0, ["mapriors/tests"], None, 1) == []


def test_browser_files_are_detected():
    assert R.is_browser_file("from playwright.sync_api import sync_playwright\n")
    assert R.is_browser_file("    sync_api = pytest.importorskip('playwright.sync_api')\n")
    assert R.is_browser_file('    return pytest.importorskip("playwright.sync_api")\n')
    assert not R.is_browser_file("# drives Chromium via the playwright npm package\nimport json\n")


def test_forbidden_skip_reasons():
    out = "SKIPPED [1] a/tests/test_x.py:3: could not import 'playwright.sync_api'\nSKIPPED [2] a/tests/test_y.py:9: needs R\n"
    assert R.forbidden_skips(out, r"playwright") == ["SKIPPED [1] a/tests/test_x.py:3: could not import 'playwright.sync_api'"]
    assert R.forbidden_skips(out, None) == []


@pytest.fixture()
def fake_repo(tmp_path):
    (tmp_path / ".github" / "scripts").mkdir(parents=True)
    shutil.copy(SCRIPT, tmp_path / ".github" / "scripts" / SCRIPT.name)
    files = {
        "ok/tests/test_ok.py": "def test_a():\n    assert True\n",
        "allskip/tests/test_s.py": "import pytest\n\n@pytest.mark.skip(reason='needs R')\ndef test_a():\n    pass\n",
        "pw/tests/test_pw.py": "import pytest\n\ndef test_b():\n    pytest.importorskip('playwright_not_here.sync_api')\n"
                                "# pytest.importorskip('playwright.sync_api') marks this a browser file\n",
    }
    for name, body in files.items():
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text(body, encoding="utf-8")
    return tmp_path


def run(repo, *args):
    env = dict(os.environ, RUN_PYTEST_FOLDERS_SCRATCH="1")
    p = subprocess.run([sys.executable, str(repo / ".github" / "scripts" / SCRIPT.name), *args],
                       capture_output=True, text=True, cwd=repo, timeout=120, env=env)
    return p.returncode, p.stdout


def test_a_folder_that_ran_no_test_fails_by_default(fake_repo):
    rc, out = run(fake_repo)
    assert "SKIP rc=0" in out and "allskip/tests" in out
    assert "SKIPPED TESTS: 1 in total" in out
    assert "BROWSER   pw/tests/test_pw.py" in out
    assert rc == 1 and "ran no test (all skipped)" in out


def test_thresholds_allow_and_cap(fake_repo):
    assert run(fake_repo, "--max-all-skipped", "1")[0] == 0
    rc, out = run(fake_repo, "--max-all-skipped", "1", "--max-skipped", "0")
    assert rc == 1 and "more than --max-skipped 0" in out


def test_browsers_mode_runs_only_browser_files_and_can_forbid_skips(fake_repo):
    rc, out = run(fake_repo, "--browsers", "--max-all-skipped", "1")
    assert "pw/tests" in out and "ok/tests ::" not in out and rc == 0
    rc, out = run(fake_repo, "--browsers", "--max-all-skipped", "1", "--fail-on-skip-reason", "playwright")
    assert rc == 1 and "forbidden skip" in out
