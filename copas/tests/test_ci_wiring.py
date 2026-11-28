"""Every copas test file is run by CI (review of P21 parity batch 1, P1-CI).

copas-integrity.yml named its test files one by one, so copas-input.test.mjs and
test_parity_inputs.py -- the batch-1 suites -- never ran in CI, and a change to
shared/copas-input.js did not even trigger the workflow. This test fails when a
test file in copas/tests is added without being wired in.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WF = ROOT / ".github" / "workflows" / "copas-integrity.yml"
TESTS = Path(__file__).parent
# Run by a different workflow (unwired-tests.yml), or a Playwright-runner spec, not node:test.
ELSEWHERE = {"copas-core-lbfgsb.test.mjs", "sanity.spec.mjs"}


def _wf() -> str:
    return WF.read_text(encoding="utf-8")


def test_every_node_test_file_is_run():
    wf = _wf()
    files = sorted(p.name for p in TESTS.iterdir()
                   if p.name.endswith((".test.mjs", ".test.cjs")) and p.name not in ELSEWHERE)
    assert files, "no node test files found"
    missing = [f for f in files if f"copas/tests/{f}" not in wf]
    assert not missing, f"not run by copas-integrity.yml: {missing}"


def test_every_pytest_file_is_run():
    wf = _wf()
    files = sorted(p.name for p in TESTS.glob("test_*.py"))
    run_all = "pytest copas/tests -q" in wf or "pytest copas/tests/ -q" in wf
    missing = [f for f in files if not run_all and f"copas/tests/{f}" not in wf]
    assert not missing, f"not run by copas-integrity.yml: {missing}"


def test_input_module_changes_trigger_the_workflow():
    wf = _wf()
    for p in ("'shared/copas-input.js'", "'shared/copas-core.js'", "'copas/**'"):
        assert p in wf, f"{p} missing from the workflow's paths:"
