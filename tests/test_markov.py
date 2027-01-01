"""Markov decision regressions; synthetic two-state direct calculations."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def project():
    return dict(settings=dict(time_horizon=2, cycle_length=1, discount_rate_costs=.05,
                              discount_rate_qalys=.05, half_cycle_correction="none"),
                parameters={"u": {"value": .8}},
                states=dict(alive=dict(label="Alive", initial_probability=1, cost=0, utility="u"),
                            dead=dict(label="Mortality", type="absorbing", cost=0)),
                transitions={}, strategies={})


def model():
    p = project()
    p["transitions"] = {"ad": {"from": "alive", "to": "dead", "probability": .5},
                        "aa": {"from": "alive", "to": "alive", "probability": .5},
                        "dd": {"from": "dead", "to": "dead", "probability": 1}}
    return p


def js(p, expression="e.run(p)"):
    source = "const {MarkovEngine}=require('./HTA/src/engine/markov');" + f"""
const e=new MarkovEngine({{logger:{{warn(){{}}}}}}), p={json.dumps(p)};
try {{ console.log(JSON.stringify({expression})); }}
catch(e) {{ console.log(JSON.stringify({{error:e.message}})); }}
"""
    out = subprocess.run([NODE, "-e", source], cwd=ROOT, capture_output=True, text=True, check=True, timeout=20)
    return json.loads(out.stdout)


@pytest.mark.parametrize("path", ["incremental", "all"])
def test_equal_cost_less_effective_is_dominated(path):
    p = model()
    p["states"]["dead"]["utility"] = 0
    p["strategies"] = {"control": {"is_comparator": True, "parameter_overrides": {"u": .8}},
                       "treatment": {"parameter_overrides": {"u": .6}}}
    expected_delta = sum((.6 - .8) * .5**t / 1.05**t for t in range(2))
    if path == "incremental":
        result = js(p, "e.runIncremental(p,{u:.6},{u:.8}).incremental")
        assert result["costs"] == 0
        assert result["qalys"] == pytest.approx(expected_delta, abs=1e-12)
    else:
        result = js(p, "e.runAllStrategies(p).incremental.comparisons[0]")
        assert result["incremental_costs"] == 0
        assert result["incremental_qalys"] == pytest.approx(expected_delta, abs=1e-12)
    assert result["dominance"] == "dominated"


@pytest.mark.parametrize("probability", [1, "1", "complement"])
def test_absorbing_state_cannot_exit(probability):
    p = model()
    # With an absorbing row, survival is .5**t and rewards follow directly.
    p["states"]["dead"]["utility"] = 0
    assert js(p)["total_qalys"] == pytest.approx(sum(.8 * .5**t / 1.05**t for t in range(2)))
    p["transitions"]["dd"] = {"from": "dead", "to": "alive", "probability": probability}
    result = js(p)
    assert "error" in result, result
    assert "absorbing" in result["error"].lower() and "dead" in result["error"]


@pytest.mark.parametrize("explicit", [None, .2, "0.2"])
def test_absorbing_utility_uses_type_and_preserves_explicit_value(explicit):
    p = model()
    if explicit is not None:
        p["states"]["dead"]["utility"] = explicit
    u = 0 if explicit is None else float(explicit)
    expected = sum((.8 * .5**t + u * (1 - .5**t)) / 1.05**t for t in range(2))
    assert js(p)["total_qalys"] == pytest.approx(expected, abs=1e-12)


def test_absorbing_state_without_utility_is_named():
    p = model()  # labelled "Mortality": not a name the engine knows, so the reader is told how it is counted
    result = js(p)
    assert result["life_years"] == pytest.approx(sum(.5**t / 1.05**t for t in range(2)))  # none while dead
    assert any("absorbing state dead" in w["message"] and "counted as death" in w["message"] for w in result["warnings"])
    p["states"]["dead"]["label"] = "Dead"
    assert not any("absorbing state dead" in w["message"] for w in js(p)["warnings"])


def test_missing_nonabsorbing_utility_warns():
    p = model()
    del p["states"]["alive"]["utility"]
    p["states"]["dead"]["utility"] = 0
    result = js(p)
    assert result["total_qalys"] == pytest.approx(sum(.5**t / 1.05**t for t in range(2)))
    assert any("utility" in w["message"].lower() and "alive" in w["message"] for w in result["warnings"])
