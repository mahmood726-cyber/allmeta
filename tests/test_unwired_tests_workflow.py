"""The R-enabled pytest job must provision root and per-app parity dependencies."""
from pathlib import Path
import re
import shlex

import pytest
import yaml


ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def r_setup_code():
    workflow = yaml.safe_load(
        (ROOT / ".github/workflows/unwired-tests.yml").read_text(encoding="utf-8")
    )
    steps = workflow["jobs"]["pytest"]["steps"]
    setup = next(i for i, step in enumerate(steps)
                 if step.get("uses", "").startswith("r-lib/actions/setup-r@"))
    root_tests = next(i for i, step in enumerate(steps)
                      if "python -m pytest tests " in step.get("run", ""))
    expressions = []
    for step in steps[setup + 1:root_tests]:
        args = shlex.split(step.get("run", ""))
        if args and args[0] == "Rscript":
            assert not step.get("continue-on-error", False)
            expressions.extend(args[i + 1] for i, arg in enumerate(args) if arg == "-e")
    assert expressions, "R packages must be prepared before the root pytest suite"
    return "\n".join(expressions)


@pytest.mark.parametrize("package", ["metafor", "jsonlite", "meta", "Hmisc", "netmeta"])
def test_r_parity_packages_are_installed(r_setup_code, package):
    calls = re.findall(r"install\.packages\(c\(([^)]*)\)\)", r_setup_code)
    installed = {name for call in calls for name in re.findall(r'[\"\']([^\"\']+)[\"\']', call)}
    assert package in installed, f"pytest job does not install {package}"


@pytest.mark.parametrize("package", ["metafor", "jsonlite", "meta", "Hmisc", "netmeta"])
def test_r_parity_packages_are_load_checked(r_setup_code, package):
    assert re.search(rf"\blibrary\(\s*{package}\s*\)", r_setup_code), (
        f"pytest job does not verify library({package})"
    )
