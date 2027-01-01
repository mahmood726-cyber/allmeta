"""EVSI regressions; synthetic inputs with exact conditional expectations."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


@pytest.mark.parametrize("constant", [True, False])
def test_uninformative_parameter_has_zero_value(constant):
    rows = [{"params": {"x": 0 if constant else i % 2},
             "nmb": 100 if i < 20 else -100} for i in range(40)]
    mean = sum(r["nmb"] for r in rows) / len(rows)
    groups = [[r["nmb"] for r in rows if r["params"]["x"] == x]
              for x in sorted({r["params"]["x"] for r in rows})]
    expected = sum(len(g) / len(rows) * max(0, sum(g) / len(g)) for g in groups) - max(0, mean)
    evpi = sum(max(0, r["nmb"]) for r in rows) / len(rows) - max(0, mean)
    source = "const {EVSIEngine}=require('./HTA/src/engine/evsi');" + f"""
const e = new EVSIEngine(), psa = {{iterations:{json.dumps(rows)},evpi:{evpi}}};
console.log(JSON.stringify(e.compute(psa, {{parameter:'x',sampleSize:100,dataModel:'normal'}})));
"""
    out = subprocess.run([NODE, "-e", source], cwd=ROOT, capture_output=True, text=True, check=True, timeout=20)
    result = json.loads(out.stdout)
    assert result["evppi"] == pytest.approx(expected, abs=1e-12)
    # Every conditional mean is the overall mean, so posterior learning cannot change the decision.
    assert result["evsi"] == pytest.approx(expected, abs=1e-12)
