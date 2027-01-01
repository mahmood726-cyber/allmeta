"""Copula marginal moments checked against analytic distribution moments."""
import json
import math
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def run(dist):
    source = "const {CorrelatedPSAEngine}=require('./HTA/src/engine/correlatedPSA');" + f"""
try {{
 const e=new CorrelatedPSAEngine({{seed:12345}});
 const r=e.runCorrelatedPSA(p=>({{costs:p.x,qalys:1}}),[{{name:'x',dist:{json.dumps(dist)}}}],[[1]],8);
 console.log(JSON.stringify(r.iterations.map(r=>r.params.x)));
}} catch(e) {{console.log(JSON.stringify({{error:e.message}}));}}
"""
    out = subprocess.run([NODE, "-e", source], cwd=ROOT, capture_output=True, text=True, check=True, timeout=60)
    return json.loads(out.stdout)


@pytest.mark.parametrize("kind,mean,se", [("beta", .3, .1), ("gamma", 100, 20), ("lognormal", 100, 20)])
def test_moment_spec_samples_valid_distribution(kind, mean, se):
    values = run(dict(type=kind, mean=mean, se=se))
    assert isinstance(values, list), values
    assert all(v is not None and math.isfinite(v) for v in values)
    normals = run(dict(type="normal", mean=0, sd=1))
    for value, z in zip(values, normals):
        u = (1 + math.erf(z / math.sqrt(2))) / 2
        if kind == "beta":
            # These moments imply Beta(6,14); its CDF is a binomial tail.
            concentration = mean * (1 - mean) / se**2 - 1
            alpha = round(mean * concentration)
            beta = round((1 - mean) * concentration)
            cdf = sum(math.comb(alpha + beta - 1, j) * value**j *
                      (1 - value)**(alpha + beta - 1 - j)
                      for j in range(alpha, alpha + beta))
            assert cdf == pytest.approx(u, abs=1e-6)
        elif kind == "gamma":
            # Integer-shape gamma is Erlang: CDF = 1 - exp(-x/scale) sum_k (x/scale)^k/k!.
            shape, scale = round((mean / se)**2), se**2 / mean
            x = value / scale
            cdf = 1 - math.exp(-x) * sum(x**k / math.factorial(k) for k in range(shape))
            assert cdf == pytest.approx(u, abs=1e-6)
        else:
            sigma2 = math.log1p(se**2 / mean**2)
            expected = math.exp(math.log(mean) - sigma2 / 2 + math.sqrt(sigma2) * z)
            assert value == pytest.approx(expected, abs=1e-6)
        assert value > 0 and (kind != "beta" or value < 1)



@pytest.mark.parametrize("kind,mean,se", [("beta", .3, .5), ("gamma", -100, 20), ("lognormal", 0, 20)])
def test_incompatible_moments_rejected(kind, mean, se):
    # Beta variance is strictly below m(1-m); positive-support means must be positive.
    assert se*se >= mean*(1-mean) if kind == "beta" else mean <= 0
    result = run(dict(type=kind, mean=mean, se=se))
    assert isinstance(result, dict) and "error" in result, result
    assert kind in result["error"].lower()
