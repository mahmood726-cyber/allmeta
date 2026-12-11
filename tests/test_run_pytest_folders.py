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
        # A real browser file (detected from its import, not from text); the submodule does not exist, so it
        # skips the way a browser test does when Playwright for Python is missing.
        "pw/tests/test_pw.py": "import pytest\n\ndef test_b():\n    pytest.importorskip('playwright.not_installed_api')\n",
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


# Codex/agy review round 4 of #833 (9 Dec 2026).
def test_summary_is_read_from_stdout_even_when_stderr_follows():
    out = "..s\n=== 2 passed, 1 skipped in 0.1s ===\n"
    err = "Exception ignored in: <function ...>\nResourceWarning: unclosed file\n"
    assert R.summary_line(out, err) == "=== 2 passed, 1 skipped in 0.1s ==="
    assert R.counts(R.summary_line(out, err)) == {"passed": 2, "skipped": 1}


def test_browser_detection_uses_imports_not_text():
    assert R.is_browser_file("from playwright.async_api import async_playwright\n")
    assert R.is_browser_file("import playwright.sync_api as pw\n")
    assert not R.is_browser_file("# from playwright.sync_api import sync_playwright\nimport json\n")
    assert not R.is_browser_file("import playwright_stealth\nx = pytest.importorskip('playwright_helpers')\n")
    assert not R.is_browser_file('"""uses pytest.importorskip("playwright.sync_api") in a docstring"""\n')


def test_xfailed_tests_ran():
    assert R.classify(0, R.counts("1 skipped, 1 xfailed in 0.1s")) == "PASS"
    assert R.classify(0, R.counts("1 skipped, 1 xpassed in 0.1s")) == "PASS"


def test_nested_and_suffix_test_files_are_discovered(tmp_path, monkeypatch):
    (tmp_path / "app" / "tests" / "unit").mkdir(parents=True)
    (tmp_path / "app" / "tests" / "unit" / "test_deep.py").write_text("def test_a():\n    pass\n")
    (tmp_path / "other" / "tests").mkdir(parents=True)
    (tmp_path / "other" / "tests" / "calc_test.py").write_text("def test_b():\n    pass\n")
    monkeypatch.setattr(R, "ROOT", tmp_path)
    assert [R.rel(p) for p in R.discover()] == ["app/tests", "other/tests"]
    assert [R.rel(p) for p in R.test_files(tmp_path / "app" / "tests")] == ["app/tests/unit/test_deep.py"]


def test_stderr_after_the_summary_still_counts_skips(fake_repo):
    (fake_repo / "ok" / "tests" / "conftest.py").write_text(
        "import sys, atexit\natexit.register(lambda: sys.stderr.write('late stderr line\\n'))\n")
    rc, out = run(fake_repo, "--max-all-skipped", "1", "--max-skipped", "0")
    assert rc == 1 and "more than --max-skipped 0" in out


# Codex/agy review round 5 of #833 (9 Dec 2026).
def test_an_app_ini_with_q_does_not_hide_an_all_skipped_folder(fake_repo):
    # addopts -q plus the runner's own -q is -qq: pytest then prints no "N skipped in Xs" line, so the
    # folder had no counts and its exit 0 read as PASS. Counts now come from pytest's JUnit XML report.
    (fake_repo / "allskip" / "pytest.ini").write_text("[pytest]\naddopts = -q\n")
    rc, out = run(fake_repo, "--max-skipped", "5")
    assert "SKIP rc=0" in out and "allskip/tests" in out and "PASS rc=0" not in out.split("allskip/tests")[0].splitlines()[-1]
    assert rc == 1 and "ran no test (all skipped)" in out
    assert "SKIPPED TESTS: 1 in total" in out


def test_a_test_file_that_imports_a_browser_module_is_a_browser_file(tmp_path):
    (tmp_path / "test_page.py").write_text("from playwright.sync_api import sync_playwright\n")
    (tmp_path / "test_more.py").write_text("from test_page import page  # shared browser fixture\n")
    (tmp_path / "helpers.py").write_text("import json\n")
    (tmp_path / "test_plain.py").write_text("import helpers\n")
    assert R.is_browser_path(tmp_path / "test_more.py")
    assert not R.is_browser_path(tmp_path / "test_plain.py")


# Codex/agy review round 6 of #833 (9 Dec 2026).
def test_browser_fixtures_from_conftest_and_relative_imports(tmp_path):
    tmp_path, root = tmp_path / "browser", tmp_path
    tmp_path.mkdir()
    (tmp_path / "conftest.py").write_text("from playwright.sync_api import sync_playwright\n")
    (tmp_path / "test_uses_fixture.py").write_text("def test_a(page):\n    pass\n")
    assert R.is_browser_path(tmp_path / "test_uses_fixture.py")
    pkg = root / "pkg"
    pkg.mkdir()
    (pkg / "browser_helpers.py").write_text("import playwright.sync_api\n")
    (pkg / "test_rel.py").write_text("from . import browser_helpers\n")
    assert R.is_browser_path(pkg / "test_rel.py")
    (pkg / "plain.py").write_text("import json\n")
    (pkg / "test_plain.py").write_text("from . import plain\n")
    assert not R.is_browser_path(pkg / "test_plain.py")


def test_forbidden_skip_reason_matches_only_the_reason():
    out = "SKIPPED [1] rob/tests/test_playwright.py:3: needs R\nSKIPPED [1] a/tests/test_x.py:3: could not import 'playwright.sync_api'\n"
    assert R.forbidden_skips(out, "playwright") == ["SKIPPED [1] a/tests/test_x.py:3: could not import 'playwright.sync_api'"]
    junit = "SKIPPED tests.test_playwright::test_a: needs R"
    assert R.forbidden_skips(junit, "playwright") == []


# Codex second opinion on #833 @cd957e19: xfail(run=False) never runs the test body, yet it counted as a test that
# ran (PASS, zero skipped). It is a skip for the gates; an xfail reached during execution still counts as run.
def test_an_unexecuted_xfail_is_a_skip_not_a_pass(fake_repo):
    (fake_repo / "allskip" / "tests" / "test_s.py").write_text(
        "import pytest\n\n@pytest.mark.xfail(run=False, reason='disabled')\ndef test_a():\n    assert False\n")
    rc, out = run(fake_repo, "--max-skipped", "5")
    assert "SKIP rc=0" in out and "allskip/tests" in out
    assert rc == 1 and "ran no test (all skipped)" in out
    assert "SKIPPED TESTS: 1 in total" in out


def test_an_executed_xfail_still_counts_as_run(fake_repo):
    (fake_repo / "allskip" / "tests" / "test_s.py").write_text(
        "import pytest\n\n@pytest.mark.xfail(reason='known')\ndef test_a():\n    assert False\n")
    rc, out = run(fake_repo, "--max-skipped", "5")
    assert rc == 0 and "0 ran no test" in out and "PASS rc=0" in out.split("allskip/tests")[0].splitlines()[-1]


# Codex second opinion on #833 @2dcb75a6: JUnit XML cannot tell where an xfail or skip happened. A fixture that calls
# pytest.xfail() before yielding never runs the test body, yet counted as an executed xfail (PASS); a skip in a
# teardown after a passed test erased the pass (SKIP, failing the all-skipped gate). Counts now come from the
# setup/call/teardown reports: a test ran only if it has a call report.
def test_a_fixture_xfail_before_the_body_is_a_skip(fake_repo):
    (fake_repo / "allskip" / "tests" / "test_s.py").write_text(
        "import pytest\n\n@pytest.fixture\ndef dep():\n    pytest.xfail('dependency unavailable')\n    yield\n\n"
        "def test_a(dep):\n    assert False\n")
    rc, out = run(fake_repo, "--max-skipped", "5")
    assert "SKIP rc=0" in out and "allskip/tests" in out
    assert rc == 1 and "ran no test (all skipped)" in out


def test_a_teardown_skip_keeps_the_passed_test(fake_repo):
    (fake_repo / "allskip" / "tests" / "test_s.py").write_text(
        "import pytest\n\n@pytest.fixture\ndef td():\n    yield\n    pytest.skip('cleanup unavailable')\n\n"
        "def test_a(td):\n    assert True\n")
    rc, out = run(fake_repo, "--max-skipped", "5", "--max-all-skipped", "1")
    line = [l for l in out.splitlines() if "allskip/tests" in l and "rc=" in l][0]
    assert line.startswith("PASS rc=0"), line
    assert "SKIPPED TESTS: 1 in total" in out   # the teardown skip is still counted


def test_phase_counts_classify_each_phase(tmp_path):
    import json
    reps = [("a", "setup", "skipped", True), ("b", "setup", "passed", False), ("b", "call", "passed", False),
            ("b", "teardown", "skipped", False), ("c", "setup", "passed", False), ("c", "call", "skipped", True),
            ("d", "collect", "skipped", False), ("e", "setup", "failed", False)]
    f = tmp_path / "p.jsonl"
    f.write_text("".join(json.dumps({"id": i, "when": w, "outcome": o, "xfail": x, "msg": "m"}) + "\n" for i, w, o, x in reps))
    c, reasons = R.phase_counts(f)
    assert c == {"skipped": 3, "passed": 1, "xfailed": 1, "error": 1}
    assert len(reasons) == 3


# Codex review of #833: a test that skips in setup can skip again in another fixture's teardown; pytest counts both.
def test_a_teardown_skip_after_a_setup_skip_is_counted(tmp_path):
    import json
    reps = [("a", "setup", "skipped"), ("a", "teardown", "skipped")]
    f = tmp_path / "p.jsonl"
    f.write_text("".join(json.dumps({"id": i, "when": w, "outcome": o, "xfail": False, "msg": "m"}) + "\n" for i, w, o in reps))
    assert R.phase_counts(f)[0] == {"skipped": 2}


# Codex review of #833: *_test.py files were listed here, but the root pytest.ini (python_files = test_*.py) hid them.
def test_a_suffix_test_file_really_runs(fake_repo):
    (fake_repo / "pytest.ini").write_text("[pytest]\npython_files = test_*.py\n")
    (fake_repo / "ok" / "tests" / "regression_test.py").write_text("def test_r():\n    assert False\n")
    rc, out = run(fake_repo, "--max-all-skipped", "1")
    line = [l for l in out.splitlines() if "ok/tests" in l and "rc=" in l][0]
    assert rc == 1 and line.startswith("FAIL"), out


@pytest.mark.parametrize("body", [
    "import pytest\ndef test_x(): pytest.exit('bye', returncode=0)\n",   # pytest: "no tests ran", exit 0
    "import os\ndef test_x(): os._exit(0)\n",                            # the process ends, no summary at all
])
def test_exit_0_with_no_test_run_is_a_failure(fake_repo, body):
    (fake_repo / "quiet" / "tests").mkdir(parents=True)
    (fake_repo / "quiet" / "tests" / "test_quiet.py").write_text(body, encoding="utf-8")
    rc, out = run(fake_repo, "--max-all-skipped", "99")
    assert rc == 1
    assert "FAIL rc=0" in "".join(l for l in out.splitlines() if "quiet/tests" in l and "rc=" in l), out


def test_a_collect_only_folder_is_a_failure(fake_repo):
    (fake_repo / "quiet" / "tests").mkdir(parents=True)
    (fake_repo / "quiet" / "tests" / "test_quiet.py").write_text("def test_x(): pass\n", encoding="utf-8")
    (fake_repo / "quiet" / "tests" / "pytest.ini").write_text("[pytest]\naddopts = --collect-only\n", encoding="utf-8")
    rc, out = run(fake_repo, "--max-all-skipped", "99")
    assert rc == 1 and "FAIL rc=0" in out, out
