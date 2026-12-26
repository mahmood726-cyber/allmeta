"""Every CI job executing chart decoders must install their dependencies."""
from pathlib import Path
import shlex

import pytest
import yaml


@pytest.mark.parametrize("workflow,job", [
    ("unwired-tests.yml", "pytest"),
    ("shared-tests.yml", "shared-tests"),
    ("all-node-unit-tests.yml", "unit"),
])
@pytest.mark.parametrize("dependency", ["Pillow", "PyMuPDF"])
def test_chart_decoder_dependencies_installed(workflow, job, dependency):
    root = Path(__file__).resolve().parents[1]
    config = yaml.safe_load((root / ".github/workflows" / workflow).read_text(encoding="utf-8"))
    installed = set()
    for step in config["jobs"][job]["steps"]:
        for line in step.get("run", "").splitlines():
            tokens = shlex.split(line)
            if tokens[:4] == ["python", "-m", "pip", "install"]:
                args = tokens[4:]
                installed.update(token.split("==")[0].lower() for token in args if not token.startswith("-"))
                # A requirements file counts too: read the packages it pins (paths are relative to the repo root).
                for flag, value in zip(args, args[1:]):
                    if flag in ("-r", "--requirement"):
                        for requirement in (root / value).read_text(encoding="utf-8").splitlines():
                            requirement = requirement.split("#")[0].strip()
                            if requirement:
                                installed.add(requirement.split("==")[0].lower())
    assert dependency.lower() in installed, f"{workflow}:{job} must install {dependency}"


def test_chart_node_controls_install_chromium():
    root = Path(__file__).resolve().parents[1]
    config = yaml.safe_load((root / ".github/workflows/all-node-unit-tests.yml").read_text(encoding="utf-8"))
    commands = [step.get("run", "") for step in config["jobs"]["unit"]["steps"]]
    assert any("npx playwright install --with-deps chromium" in command for command in commands)
