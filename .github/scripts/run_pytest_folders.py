#!/usr/bin/env python3
"""Run every per-app pytest folder, one folder per pytest process.

Why one process per folder: many apps ship test files with the same basename
(tests/test_smoke.py, tests/test_structure.py, ...) and several carry their own
pytest.ini / basetemp, so a single `pytest a/tests b/tests ...` invocation cannot
collect them together. Before this script none of these folders ran in any CI
workflow, so a regression in them stayed green.

Discovery is automatic: any directory named `tests` that contains a pytest file
(`test_*.py` or `*_test.py`, at any depth below it) is a folder to run, so a new app's tests are picked up without
editing a workflow. Folders/files that cannot run on a plain ubuntu runner (need
R, a browser driver, WebR downloads, network, or are long) are listed in SKIP
with the reason; skipping is explicit and printed, never silent.

Browser tests: a test file that drives Playwright for Python (its syntax tree imports
playwright or playwright.*, sync or async, or importorskips it, or imports a sibling module that does,
e.g. a shared page fixture) is a BROWSER file. The default run leaves those files out and
`--browsers` runs only them, in the pytest-browsers job where Playwright for Python and
its browsers are installed, so a browser test is never counted as run when it skipped.

Skipped tests are counted from pytest's JUnit XML report (an app's addopts -q plus the runner's
-q prints no summary line; the stdout summary line is the fallback when there is no report) and printed for every folder and in total; xfailed/xpassed tests count as run. A folder whose
tests were ALL skipped (pytest rc 5 with "N skipped") is reported as SKIP; it fails the
run when there are more such folders than --max-all-skipped (default 0), and the run
fails when the total of skipped tests exceeds --max-skipped (when given). An empty folder
(rc 5, nothing skipped), a timeout or a failure always fails the run.

Usage: python .github/scripts/run_pytest_folders.py [--list] [--browsers] [--timeout SECONDS]
           [--max-skipped N] [--max-all-skipped N]
"""
from __future__ import annotations

import argparse
import tempfile
import xml.etree.ElementTree as ET
import ast
import os
import re
import json
import subprocess
import sys
import textwrap
import time
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Directories never searched for test folders.
PRUNE = {".git", "node_modules", "archive", "__pycache__", ".pytest_cache", "vendor", "fixtures"}

# Folders handled elsewhere (they have their own CI job, or are not per-app suites).
HANDLED_ELSEWHERE = {
    "tests": "repo-root suite; run by the root-tests step of this workflow",
    "screen/tests": "screen-workflow.yml",
}

# Folders, files ("a/tests/test_x.py") or single tests ("a/tests/test_x.py::test_y")
# NOT run here, with the reason. Paths are repo-relative, POSIX separators.
SKIP: dict[str, str] = {
    # Real browser / driver needed (Playwright for Python files are not listed here: they run in --browsers).
    "webr-validator/tests/test_refused_input_handoff.py": "drives real system Chrome via playwright-core (self-skips without it)",
    "cumulative-subgroup/tests/test_p14.py": "launches Chromium via @playwright/test",
    "audit/tests/test_orchestrator_e2e.py": "runs the Playwright probe via npx (require_playwright fixture)",
    "audit/tests/test_probe_smoke.py": "runs the Playwright probe against a live page",
    "limit-ma/tests/test_page_regressions.py::test_log_controls_have_visible_description":
        "drives Chromium via the playwright npm package",
    "limit-ma/tests/test_page_regressions.py::test_effective_plot_ranges_in_chrome":
        "drives Chromium via the playwright npm package",
    "limit-ma/tests/test_page_regressions.py::test_extreme_finite_plot_bounds_in_chrome":
        "drives Chromium via the playwright npm package",
}

# Files / tests that ALREADY FAIL on main (ad58c9d7, 2026-11-12). Listed so the rest
# of their folder runs; delete the entry when the test is repaired (an entry whose
# file or test no longer exists makes this script fail, so the list cannot rot).
PREEXISTING_FAILURES: dict[str, str] = {
    **{f"gosh/tests/{f}": "page calls window.alm.urlState.isSuspended() (since 75375a19); the "
       "node harness's urlState stub lacks it -> TypeError"
       for f in ("test_against_metafor.py", "test_page_regressions.py",
                 "test_numeric_lifecycle.py", "test_numeric_matrix.py")},
    "dta-sroc/tests/test_dta_sroc.py::test_moses_regression_present":
        "greps dta-sroc/index.html for 'function regressDS', which is no longer there",
    "dta-sroc/tests/test_dta_sroc.py::test_spearman_threshold_check":
        "greps dta-sroc/index.html for 'function spearman', which is no longer there",
    "dta-sroc/tests/test_dta_sroc.py::test_continuity_correction_conditional":
        "greps dta-sroc/index.html for 'zero ? 0.5 : 0', which is no longer there",
    "effect-size-converter/tests/test_export.py::test_tooltips_module_is_referenced":
        "no data-gloss= attribute left in effect-size-converter/index.html (removed in bdf777fb)",
}


# Unit tests (tests/test_run_pytest_folders.py) run a copy of this script in a scratch tree that
# holds none of this repository's folders, so the repository's lists are switched off there.
if os.environ.get("RUN_PYTEST_FOLDERS_SCRATCH") == "1":
    SKIP, PREEXISTING_FAILURES, HANDLED_ELSEWHERE = {}, {}, {}


def _is_playwright(mod) -> bool:
    return isinstance(mod, str) and (mod == "playwright" or mod.startswith("playwright."))


def junit_counts(path) -> tuple[dict[str, int], list[str]]:
    """Counts and skip reasons from pytest's JUnit XML report. Unlike the terminal summary line it does not
    depend on verbosity: an app's addopts -q plus the runner's -q (-qq) prints no summary at all."""
    out: dict[str, int] = {}
    reasons: list[str] = []
    try:
        root = ET.parse(path).getroot()
    except (OSError, ET.ParseError):
        return {}, []
    for tc in root.iter("testcase"):
        kids = {c.tag: c for c in tc}
        if "failure" in kids:
            kind = "failed"
        elif "error" in kids:
            kind = "error"
        elif "skipped" in kids:
            sk = kids["skipped"]
            # xfail(run=False) never runs the test body: pytest reports it as xfailed with the message
            # "[NOTRUN] reason". It is a skip for the "ran no test" gate (Codex second opinion on #833).
            notrun = sk.get("type") == "pytest.xfail" and (sk.get("message") or "").startswith("[NOTRUN]")
            kind = "xfailed" if sk.get("type") == "pytest.xfail" and not notrun else "skipped"
            if kind == "skipped":
                node = f"{tc.get('classname', '')}::{tc.get('name', '')}".replace(" ", "_")
                reasons.append(f"SKIPPED {node}: {sk.get('message', '')}")
        else:
            kind = "passed"
        out[kind] = out.get(kind, 0) + 1
    return out, reasons


# Phase-aware counts. JUnit XML cannot tell a fixture-setup xfail (body never ran) from an xfail in the test body,
# nor a teardown skip after a passed test from a setup skip (Codex second opinion on #833 @2dcb75a6). A tiny pytest
# plugin, written next to the JUnit report, records every setup/call/teardown report; a test ran only if it has a
# call report.
PHASE_PLUGIN = """import json, os
_F = os.environ.get("RPF_PHASES")
def _write(report, when):
    if not _F:
        return
    msg = ""
    if report.skipped and isinstance(report.longrepr, tuple) and len(report.longrepr) == 3:
        msg = str(report.longrepr[2])
        if msg.startswith("Skipped: "):
            msg = msg[len("Skipped: "):]
    if hasattr(report, "wasxfail"):
        msg = str(report.wasxfail)
    with open(_F, "a", encoding="utf-8") as f:
        f.write(json.dumps({"id": report.nodeid, "when": when, "outcome": report.outcome,
                            "xfail": hasattr(report, "wasxfail"), "msg": msg}) + "\\n")
def pytest_runtest_logreport(report):
    _write(report, report.when)
def pytest_collectreport(report):
    if report.outcome != "passed":   # a module skipped or broken at collection has no test reports
        _write(report, "collect")
"""


def phase_counts(path) -> tuple[dict[str, int], list[str]]:
    """Counts and skip reasons per test from the phase plugin's reports; {} if there are none."""
    tests: dict[str, dict[str, dict]] = {}
    try:
        lines = Path(path).read_text(encoding="utf-8").splitlines()
    except OSError:
        return {}, []
    for line in lines:
        try:
            r = json.loads(line)
        except ValueError:
            continue
        tests.setdefault(r["id"], {})[r["when"]] = r
    out: dict[str, int] = {}
    reasons: list[str] = []

    def add(kind, node=None, msg=""):
        out[kind] = out.get(kind, 0) + 1
        if kind == "skipped":
            reasons.append(f"SKIPPED {node.replace(' ', '_')}: {msg}")

    for node, ph in tests.items():
        if "collect" in ph:
            add("skipped", node, ph["collect"]["msg"]) if ph["collect"]["outcome"] == "skipped" else add("error")
            continue
        setup, call, teardown = ph.get("setup"), ph.get("call"), ph.get("teardown")
        if any(r["outcome"] == "failed" for r in (setup, teardown) if r):
            add("error")
        if call is None:
            if setup and setup["outcome"] == "skipped":
                add("skipped", node, setup["msg"])        # skip or xfail before the body: it never ran
                if teardown and teardown["outcome"] == "skipped":
                    add("skipped", node, teardown["msg"])  # a fixture set up before the skip can skip again on the way out
            continue
        if call["outcome"] == "failed":
            add("failed")
        elif call["outcome"] == "skipped":
            add("xfailed" if call["xfail"] else "skipped", node, call["msg"])
        else:
            add("xpassed" if call["xfail"] else "passed")
        if teardown and teardown["outcome"] == "skipped":
            add("skipped", node, teardown["msg"])         # counted, as pytest does; the body still ran
    return out, reasons


def _local_module(name: str, folder: Path):
    top = name.split(".")[0]
    cand = folder / f"{top}.py"
    return cand if cand.is_file() else None


def is_browser_path(path: Path, _seen=None) -> bool:
    """is_browser_file for a file on disk, following imports of sibling modules: a test file that takes its
    page fixture from a browser test module (from test_es_plus import page) drives the browser too."""
    seen = _seen if _seen is not None else set()
    path = Path(path)
    if path in seen:
        return False
    seen.add(path)
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    if is_browser_file(text):
        return True
    # pytest gives every test file the fixtures of each conftest.py in its folder and the folders above
    # it, so a browser page fixture defined there makes the test a browser test.
    if path.name != "conftest.py":
        d = path.parent
        while True:
            conf = d / "conftest.py"
            if conf.is_file() and is_browser_path(conf, seen):
                return True
            if d == ROOT or d.parent == d:
                break
            d = d.parent
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return False
    for node in ast.walk(tree):
        names = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level in (0, 1):
            # "from x import y" follows x; "from . import y" follows each sibling module y.
            names = [node.module] if node.module else [a.name for a in node.names]
        for n in names:
            mod = _local_module(n, path.parent)
            if mod and is_browser_path(mod, seen):
                return True
    return False


def is_browser_file(text: str) -> bool:
    """True for a test file that drives Playwright for Python: it imports playwright or playwright.* (sync
    or async API), or calls pytest.importorskip on it. Read from the syntax tree, so comments, docstrings
    and look-alike packages (playwright_stealth) do not count."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # a test file's own invalid escapes are not this script's concern
            tree = ast.parse(textwrap.dedent(text))
    except (SyntaxError, ValueError):
        return False
    for node in ast.walk(tree):
        if isinstance(node, ast.Import) and any(_is_playwright(a.name) for a in node.names):
            return True
        if isinstance(node, ast.ImportFrom) and node.level == 0 and _is_playwright(node.module):
            return True
        if isinstance(node, ast.Call) and node.args and isinstance(node.args[0], ast.Constant):
            f = node.func
            name = f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", "")
            if name in ("importorskip", "import_module", "__import__") and _is_playwright(node.args[0].value):
                return True
    return False


SUMMARY_RE = re.compile(r"\b(?:\d+ (?:passed|failed|skipped|errors?|deselected|xfailed|xpassed|warnings?)|no tests ran)\b"
                        r".*\bin [\d.]+s\b")


def summary_line(stdout: str, stderr: str = "") -> str:
    """pytest's final summary line ('== 2 passed, 1 skipped in 0.1s =='), read from stdout only: stderr
    written after it (atexit hooks, ResourceWarnings) must not hide the counts."""
    for l in reversed((stdout or "").splitlines()):
        if SUMMARY_RE.search(l):
            return l.strip()
    return ""


COUNT_RE = re.compile(r"\b(\d+) (passed|failed|skipped|errors?|deselected|xfailed|xpassed)\b")


def counts(line: str) -> dict[str, int]:
    """Counts from pytest's summary line, e.g. '3 passed, 2 skipped in 0.1s'."""
    out: dict[str, int] = {}
    for n, kind in COUNT_RE.findall(line or ""):
        kind = "error" if kind.startswith("error") else kind
        out[kind] = out.get(kind, 0) + int(n)
    return out


def classify(rc, c: dict[str, int]) -> str:
    """PASS, SKIP (every test skipped: pytest exits 0, or 5 when the skip came at collection) or FAIL."""
    ran = any(c.get(k) for k in ("passed", "failed", "error", "xfailed", "xpassed"))
    all_skipped = c.get("skipped", 0) > 0 and not ran
    if rc in (0, 5) and all_skipped:
        return "SKIP"
    # exit 0 with no test run (pytest.exit(returncode=0), os._exit(0), --collect-only in an app's addopts) is not a pass
    return "PASS" if rc == 0 and ran else "FAIL"


RS_SKIP_RE = re.compile(r"^SKIPPED \[\d+\] .*?:\d+: (.*)$")
JUNIT_SKIP_RE = re.compile(r"^SKIPPED \S+: (.*)$")


def forbidden_skips(output: str, pattern) -> list[str]:
    """Skip lines ('SKIPPED [n] file:line: reason' from pytest -rs, 'SKIPPED node: reason' from the JUnit
    report) whose REASON matches pattern; the file name is not searched (rob/tests/test_playwright.py
    skipped for 'needs R' is not a missing browser)."""
    if not pattern:
        return []
    rx = re.compile(pattern, re.I)
    hits = []
    for l in output.splitlines():
        l = l.strip()
        if not l.startswith("SKIPPED"):
            continue
        m = RS_SKIP_RE.match(l) or JUNIT_SKIP_RE.match(l)
        if m and rx.search(m.group(1)):
            hits.append(l)
    return hits


def threshold_errors(skipped: int, all_skipped: list[str], max_skipped, max_all_skipped: int) -> list[str]:
    errs = []
    if max_skipped is not None and skipped > max_skipped:
        errs.append(f"{skipped} tests skipped, more than --max-skipped {max_skipped}")
    if len(all_skipped) > max_all_skipped:
        errs.append(f"{len(all_skipped)} folder(s) ran no test (all skipped), more than --max-all-skipped "
                    f"{max_all_skipped}: {', '.join(all_skipped)}")
    return errs


def _is_test_name(f: str) -> bool:
    return f.endswith(".py") and (f.startswith("test_") or f.endswith("_test.py"))


def test_files(folder: Path) -> list[Path]:
    """Every pytest file (test_*.py or *_test.py) under folder, at any depth, as pytest collects them."""
    out = []
    for dirpath, dirnames, filenames in os.walk(folder):
        dirnames[:] = sorted(d for d in dirnames if d not in PRUNE and not d.startswith("."))
        out += [Path(dirpath) / f for f in filenames if _is_test_name(f)]
    return sorted(out)


def discover() -> list[Path]:
    """Every directory named tests that holds a pytest file at any depth, outermost only (pytest collects a
    nested tests/ with its parent)."""
    found = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in PRUNE and not d.startswith("."))
        p = Path(dirpath)
        if p.name == "tests" and p != ROOT and test_files(p):
            found.append(p)
            dirnames[:] = []
    return sorted(found)


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def main() -> int:
    # Child output can hold any character; never let printing it crash the runner.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true", help="print the plan and exit")
    ap.add_argument("--timeout", type=int, default=600, help="per-folder timeout in seconds")
    ap.add_argument("--browsers", action="store_true", help="run only the Playwright-for-Python test files")
    ap.add_argument("--max-skipped", type=int, default=None, help="fail when more tests than this are skipped")
    ap.add_argument("--max-all-skipped", type=int, default=0,
                    help="fail when more folders than this ran no test because all were skipped")
    ap.add_argument("--fail-on-skip-reason", default=None,
                    help="regex: a test skipped with a matching reason fails its folder (e.g. a missing browser)")
    args = ap.parse_args()

    excluded = {**SKIP, **{k: "PRE-EXISTING FAILURE: " + v for k, v in PREEXISTING_FAILURES.items()}}
    plan = []
    for folder in discover():
        r = rel(folder)
        if r in HANDLED_ELSEWHERE:
            print(f"ELSEWHERE {r}: {HANDLED_ELSEWHERE[r]}")
            continue
        if r in excluded:
            print(f"SKIP      {r}: {excluded[r]}")
            continue
        mine = {k: v for k, v in excluded.items() if k.split("::")[0].startswith(r + "/")}
        ignores = [k for k in mine if "::" not in k]
        deselects = [k for k in mine if "::" in k]
        for k in ignores + deselects:
            print(f"SKIP      {k}: {mine[k]}")
        files = test_files(folder)
        for f in files:
            k = rel(f)
            if k in ignores:
                continue
            browser = is_browser_path(f)
            if browser != args.browsers:
                ignores.append(k)
                if browser:
                    print(f"BROWSER   {k}: runs in the pytest-browsers job (--browsers)")
        if len({k for k in ignores} & {rel(f) for f in files}) == len(files):
            continue
        plan.append((r, ignores, [d for d in deselects if d.split("::")[0] not in ignores]))

    stale = [k for k in excluded
             if not (ROOT / k.split("::")[0]).exists()
             or ("::" in k and f"def {k.split('::')[1]}(" not in (ROOT / k.split("::")[0]).read_text(encoding="utf-8"))]
    if stale:
        print(f"ERROR: SKIP entries that no longer exist (remove them): {stale}")
        return 1

    print(f"\n{len(plan)} folders to run")
    if args.list:
        for r, ign, des in plan:
            print(f"  {r}" + (f"  (ignoring {len(ign)})" if ign else "") + (f"  (deselecting {len(des)})" if des else ""))
        return 0

    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
    failures, all_skipped, skipped_total = [], [], 0
    t_all = time.time()
    for r, ignores, deselects in plan:
        tmp = Path(tempfile.mkdtemp(prefix="rpf-"))
        junit, phases = tmp / "junit.xml", tmp / "phases.jsonl"
        (tmp / "rpf_phases.py").write_text(PHASE_PLUGIN, encoding="utf-8")
        cmd = [sys.executable, "-m", "pytest", r, "-q", "-rs", "-p", "no:cacheprovider", "-p", "rpf_phases",
               f"--junitxml={junit}"]
        # Collect what test_files() lists: the root pytest.ini names only test_*.py (for scripts in app roots), so a
        # *_test.py inside a tests folder was discovered here and then silently not run.
        cmd += ["-o", "python_files=test_*.py *_test.py"]
        for i in ignores:
            cmd += ["--ignore", i]
        if deselects:
            # -k, not --deselect: node ids are relative to whichever rootdir pytest picks,
            # and several apps carry their own pytest.ini, so a repo-relative id silently
            # fails to match. The module name is part of each test's keywords.
            cmd += ["-k", " and ".join(
                f"not ({Path(d.split('::')[0]).stem} and {d.split('::')[1]})" for d in deselects)]
        t0 = time.time()
        # Tests import sibling helpers (e.g. hub/shared/tests/_r_parity.py); the root
        # pytest.ini's --import-mode=importlib does not put the folder on sys.path.
        fenv = dict(env, RPF_PHASES=str(phases),
                    PYTHONPATH=os.pathsep.join(filter(None, [str(ROOT / r), str(tmp), env.get("PYTHONPATH")])))
        try:
            proc = subprocess.run(cmd, cwd=ROOT, env=fenv, capture_output=True, text=True,
                                  encoding="utf-8", errors="replace", timeout=args.timeout)
            rc, sout, out = proc.returncode, proc.stdout, proc.stdout + proc.stderr
        except subprocess.TimeoutExpired as e:
            rc = "TIMEOUT"
            sout = out = (e.stdout or "") if isinstance(e.stdout, str) else ""
        dt = time.time() - t0
        last = summary_line(sout)
        c, skip_reasons = phase_counts(phases)
        if not c and not phases.exists():   # a test cut short by pytest.exit has a setup report only; JUnit calls it passed
            c, skip_reasons = junit_counts(junit)   # no phase reports (plugin not loaded)
        if not c:
            c = counts(last)   # no report (timeout, crash before the session finished)
        if not last:
            last = ", ".join(f"{n} {k}" for k, n in c.items()) + " (from the JUnit report)" if c else ""
        skipped_total += c.get("skipped", 0)
        # pytest exit 5 = no test ran. Every test skipped is SKIP (counted against --max-all-skipped);
        # an empty folder still fails.
        status = classify(rc, c)
        bad_skips = forbidden_skips(out + "\n" + "\n".join(skip_reasons), args.fail_on_skip_reason)
        bad_skips = list(dict.fromkeys(bad_skips))
        if bad_skips:
            status = "FAIL"
        print(f"{status} rc={rc} {dt:6.1f}s {r} :: {last}", flush=True)
        for l in bad_skips[:10]:
            print(f"    forbidden skip: {l}")
        if status == "SKIP":
            all_skipped.append(r)
        if status == "FAIL":
            failures.append(r)
            print("----- output -----")
            print(out[-6000:])
            print("------------------", flush=True)

    print(f"\n{len(plan) - len(failures) - len(all_skipped)}/{len(plan)} folders passed, {len(all_skipped)} ran no test "
          f"(all skipped), {len(failures)} failed, in {time.time() - t_all:.0f}s")
    print(f"SKIPPED TESTS: {skipped_total} in total" + (f" (limit {args.max_skipped})" if args.max_skipped is not None else ""))
    errs = threshold_errors(skipped_total, all_skipped, args.max_skipped, args.max_all_skipped)
    for e in errs:
        print("ERROR: " + e)
    if failures:
        print("FAILED folders:\n  " + "\n  ".join(failures))
    return 1 if failures or errs else 0


if __name__ == "__main__":
    sys.exit(main())
