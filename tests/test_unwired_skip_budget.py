"""Regression for #1173: budget the actual information-fraction browser skips."""
import importlib.util
import os
from pathlib import Path
import shlex
import subprocess
import sys

import yaml


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / ".github/scripts/run_pytest_folders.py"
spec = importlib.util.spec_from_file_location("skip_budget_runner", SCRIPT)
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


def test_information_fraction_skips_fit_the_non_browser_budget(tmp_path):
    suite = ROOT / "sequential-ma/tests/test_seqma_information_fraction.py"
    assert not runner.is_browser_path(suite), "Re-measure both jobs if this suite is reclassified"

    # Exercise the real suite with Chrome absent even on a developer's browser-equipped host.
    # It compares saved R fixtures; R's availability must not add a skip here.
    report = tmp_path / "information-fraction.xml"
    env = dict(os.environ, ALLMETA_CHROME=str(tmp_path / "absent-chrome"),
               PYTHONDONTWRITEBYTECODE="1")
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", str(suite), "-q", "-p", "no:cacheprovider",
         f"--junitxml={report}", f"--basetemp={tmp_path / 'pytest'}"],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=120,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    counts, reasons = runner.junit_counts(report)
    assert counts == {"passed": 5, "skipped": 3}, (counts, reasons)
    assert all("node + playwright-core + Chrome needed" in reason for reason in reasons)

    workflow = (ROOT / ".github/workflows/unwired-tests.yml").read_text(encoding="utf-8")
    config = yaml.safe_load(workflow)
    commands = [shlex.split(step["run"]) for step in config["jobs"]["pytest"]["steps"]
                if "run_pytest_folders.py" in step.get("run", "")]
    assert len(commands) == 1
    command = commands[0]
    limit = int(command[command.index("--max-skipped") + 1])
    # 21 Dec 2026, e87918e31: all 105 folders, R/Chrome discovery disabled on Windows,
    # 261 skips including this suite's 3. The existing sequential suite alone has 11
    # skips, unchanged by the PR; all other per-app Python suites are unchanged.
    # 26 Dec 2026, #2186: CI measured 263, main's 261 plus two netmeta reference tests of webr-studio that need R.
    baseline = 260
    total = baseline + counts["skipped"]
    assert runner.threshold_errors(total, [], limit, 1) == [], (
        f"{baseline} existing skips + {counts['skipped']} browser skips exceed {limit}"
    )
    assert runner.threshold_errors(total + 1, [], limit, 1), "Do not silently add skip headroom"
    assert f"{baseline} existing skips + {counts['skipped']} browser-dependent skips" in workflow
    assert "no live-R test" in workflow
