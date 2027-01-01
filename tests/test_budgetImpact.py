"""Budget impact regressions, with direct annual expenditure calculations."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def run(config):
    source = "const {BudgetImpactEngine}=require('./HTA/src/engine/budgetImpact');" + f"""
try {{ console.log(JSON.stringify(new BudgetImpactEngine().run({json.dumps(config)}))); }}
catch(e) {{ console.log(JSON.stringify({{error:e.message}})); }}
"""
    out = subprocess.run([NODE, "-e", source], cwd=ROOT, capture_output=True, text=True, check=True, timeout=20)
    return json.loads(out.stdout)


def config():
    return dict(population=100, prevalence=1, timeHorizon=2, uptake=[.5, .51],
                newTx={"drugCost": 100}, currentTx={"drugCost": 0}, discountRate=.1)


def test_primary_peak_is_undiscounted():
    c = config()
    annual = [c["population"] * c["prevalence"] * u * (100 - 0) for u in c["uptake"]]
    result = run(c)
    assert [r["incremental"] for r in result["yearlyBudget"]] == pytest.approx(annual)
    assert result["summary"]["peakYear"] == annual.index(max(annual)) + 1
    assert result["summary"]["peakBudget"] == pytest.approx(max(annual))


@pytest.mark.parametrize("tx", ["newTx", "currentTx"])
def test_unknown_cost_key_rejected(tx):
    c = config()
    # A known key must contribute patients * cost, before testing its misspelling.
    c[tx] = {"drugCost": 1000}
    expected = 50 * (c["newTx"]["drugCost"] - c["currentTx"]["drugCost"])
    assert run(c)["yearlyBudget"][0]["incremental"] == pytest.approx(expected)
    c[tx] = {"drug": 1000}
    result = run(c)
    assert "error" in result, result
    assert "drug" in result["error"] and tx in result["error"]
