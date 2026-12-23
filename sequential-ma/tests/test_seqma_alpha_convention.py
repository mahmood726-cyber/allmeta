"""sequential-ma: optional alpha convention selector (total alpha over both sides = default; per side = RTSA / ldbounds / gsDesign).

Requirements:
  * the default (selector untouched, or "total") gives exactly the numbers the page gave before the selector existed;
  * "per-side" gives the boundaries of the documented conversion: the spending function of alpha/2 on each side, i.e.
    for O'Brien-Fleming 2 - 2 Phi(z_{1-alpha/4} / sqrt t) per side (gsDesign sfLDOF at one-sided alpha/2, RTSA, ldbounds),
    equal to the RTSA 0.2.2 reference values in tests/fixtures/sequential-ma-ld-oracle.json;
  * Pocock, linear and one-sided designs do not depend on the convention (analytical identity);
  * the page's label and the R script it writes state the convention, and the script recomputes the same boundaries.
Browser part: node + playwright-core (ALLMETA_PLAYWRIGHT_CORE) + Chrome (ALLMETA_CHROME); skipped, with the reason, otherwise.
"""
from __future__ import annotations

import importlib.util as _ilu
import json
import re
import subprocess
from pathlib import Path
from statistics import NormalDist

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FIX = json.loads((ROOT / "tests" / "fixtures" / "sequential-ma-ld-oracle.json").read_text(encoding="utf-8"))
OBF = FIX["efficacy"][0]            # t = .2 .. 1, alpha .05 two-sided, O'Brien-Fleming: total and RTSA per_side reference values
N = NormalDist()

_spec = _ilu.spec_from_file_location("_seqma_user_path_ac", HERE / "test_seqma_r_user_path.py")
_up = _ilu.module_from_spec(_spec)
_spec.loader.exec_module(_up)
CHROME, NODE, _playwright_dir, server, _rscript, _node_script = (
    _up.CHROME, _up.NODE, _up._playwright_dir, _up.server, _up._rscript, _up._node_script)


def _engine(t, alpha=0.05, family="OBF", sided=2, convention=None):
    if NODE is None:
        pytest.skip("node not installed")
    opts = {"alpha": alpha, "family": family, "sided": sided}
    if convention is not None:
        opts["spendingConvention"] = convention
    js = ("const S = require(process.argv[1] + '/shared/sequential-ma.js');"
          "const o = JSON.parse(process.argv[3]);"
          "console.log(JSON.stringify(S.computeBoundary(JSON.parse(process.argv[2]).map(t => ({ t, z: 0 })), o)));")
    r = subprocess.run([NODE, "-e", js, str(ROOT), json.dumps(t), json.dumps(opts)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def _b(res):
    return [l["alpha_boundary"] for l in res["looks"]]


# ---- engine: default unchanged, per-side = documented conversion -------------------------------------------------

def test_default_boundaries_are_the_total_alpha_numbers_with_or_without_the_option():
    absent, total = _engine(OBF["t"]), _engine(OBF["t"], convention="total")
    assert _b(absent) == _b(total)
    assert absent["spendingConvention"] == "total"
    assert _b(absent) == pytest.approx(OBF["total"], abs=1e-6)
    # frozen golden values (seqma before the selector): 2.0635 at t = 1, 4.3826 at t = 0.2
    assert round(_b(absent)[-1], 4) == 2.0635 and round(_b(absent)[0], 4) == 4.3826


def test_per_side_boundaries_match_the_rtsa_reference_values():
    res = _engine(OBF["t"], convention="per-side")
    assert res["spendingConvention"] == "per-side"
    assert _b(res) == pytest.approx(OBF["per_side"], abs=1e-6)
    assert _b(res) != pytest.approx(OBF["total"], abs=1e-3)


@pytest.mark.parametrize("alpha", [0.05, 0.10, 0.01])
@pytest.mark.parametrize("t1", [0.25, 0.5])
def test_per_side_first_look_is_the_documented_closed_form(alpha, t1):
    """First look: per-side increment = 2 - 2 Phi(z_{1-alpha/4}/sqrt t) (gsDesign sfLDOF at one-sided alpha/2), and the
    boundary is its upper normal quantile. Independent of the engine: statistics.NormalDist."""
    inc = 2 * (1 - N.cdf(N.inv_cdf(1 - alpha / 4) / t1 ** 0.5))
    assert _b(_engine([t1, 1.0], alpha=alpha, convention="per-side"))[0] == pytest.approx(N.inv_cdf(1 - inc), abs=1e-9)
    inc_total = (2 - 2 * N.cdf(N.inv_cdf(1 - alpha / 2) / t1 ** 0.5)) / 2
    assert _b(_engine([t1, 1.0], alpha=alpha, convention="total"))[0] == pytest.approx(N.inv_cdf(1 - inc_total), abs=1e-9)


@pytest.mark.parametrize("alpha", [0.05, 0.02])
def test_single_look_at_full_information_is_the_fixed_sample_boundary_in_both_conventions(alpha):
    for conv in ("total", "per-side"):
        assert _b(_engine([1.0], alpha=alpha, convention=conv))[0] == pytest.approx(N.inv_cdf(1 - alpha / 2), abs=1e-9)


@pytest.mark.parametrize("family", ["POCOCK", "LINEAR"])
def test_pocock_and_linear_do_not_depend_on_the_convention(family):
    t = [0.25, 0.5, 0.75, 1.0]
    assert _b(_engine(t, family=family, convention="per-side")) == pytest.approx(_b(_engine(t, family=family, convention="total")), abs=1e-12)


def test_per_side_alpha_a_is_one_sided_alpha_a_at_the_first_look():
    """gsDesign one-sided alpha = a and the page's two-sided alpha = 2a in the per-side convention spend the same alpha per
    side, so their first-look boundaries coincide exactly (later looks differ only by the lower-tail mass)."""
    a, t = 0.025, [0.3, 0.6, 1.0]
    one = _b(_engine(t, alpha=a, sided=1, family="OBF"))
    two = _b(_engine(t, alpha=2 * a, sided=2, family="OBF", convention="per-side"))
    assert one[0] == pytest.approx(two[0], abs=1e-9)
    assert one[2] == pytest.approx(two[2], abs=2e-3)       # lower-tail crossings: tiny, nonzero
    assert two == pytest.approx(FIX["efficacy"][2]["per_side"], abs=2e-3)


def test_unknown_convention_value_falls_back_to_the_default():
    assert _b(_engine(OBF["t"], convention="bogus")) == _b(_engine(OBF["t"]))


# ---- page: selector, label, results ----------------------------------------------------------------------------

JS = r"""
const { chromium } = require(process.argv[1]);
const [base, chrome, stepsJson] = process.argv.slice(2), steps = JSON.parse(stepsJson);
(async () => {
  const b = await chromium.launch({ executablePath: chrome, headless: true, args: ['--headless=new'] });
  const p = await (await b.newContext()).newPage(); const out = [];
  await p.goto(base + 'sequential-ma/', { waitUntil: 'load' }); await p.waitForTimeout(1200);
  for (const s of steps) {
    if (s.src !== undefined) await p.fill('#src', s.src);
    if (s.family) await p.selectOption('#f-family', s.family);
    if (s.convention) await p.selectOption('#f-convention', s.convention);
    await p.click('#btn-run'); await p.waitForTimeout(300);
    out.push(await p.evaluate(() => ({
      options: Array.from(document.querySelectorAll('#f-convention option')).map(o => o.value),
      selected: document.getElementById('f-convention').value,
      overall: document.getElementById('overall').textContent,
      table: Array.from(document.querySelectorAll('#looks tbody tr')).map(r => Array.from(r.children).map(c => c.textContent)),
      result: window.__almLastSequentialMA ? window.__almLastSequentialMA() : null,
      footer: document.querySelector('footer').textContent })));
  }
  console.log(JSON.stringify(out)); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
"""


def _drive(server, steps):
    pw = _playwright_dir()
    if not pw or NODE is None or not Path(CHROME).exists():
        pytest.skip("node + playwright-core + Chrome needed")
    r = subprocess.run([NODE, "-e", JS, pw, server, CHROME, json.dumps(steps)], capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


TZ = "\n".join(f"{t}, 0.5" for t in OBF["t"])


def test_page_default_is_total_and_unchanged_and_per_side_is_selectable(server):
    default, per_side, back = _drive(server, [{"src": TZ}, {"convention": "per-side"}, {"convention": "total"}])
    assert default["options"] == ["total", "per-side"] and default["selected"] == "total"
    got = [l["alpha_boundary"] for l in default["result"]["looks"]]
    assert got == pytest.approx(OBF["total"], abs=1e-6)
    assert [r[3] for r in default["table"]] == [f"±{b:.3f}" for b in got]
    assert default["result"]["spendingConvention"] == "total"
    assert "total" in default["overall"].lower()
    ps = [l["alpha_boundary"] for l in per_side["result"]["looks"]]
    assert per_side["result"]["spendingConvention"] == "per-side"
    assert ps == pytest.approx(OBF["per_side"], abs=1e-6)
    assert [r[3] for r in per_side["table"]] == [f"±{b:.3f}" for b in ps]
    assert "per side" in per_side["overall"] and "RTSA" in per_side["overall"]
    assert [l["alpha_boundary"] for l in back["result"]["looks"]] == got      # switching back restores the default numbers


def test_footer_names_the_selector_and_no_longer_says_per_side_is_not_exposed(server):
    (st,) = _drive(server, [{}])
    assert "does not expose it" not in st["footer"]
    assert "α convention" in st["footer"] and "RTSA, ldbounds and gsDesign" in st["footer"]


# ---- the R script the page writes ------------------------------------------------------------------------------

def _script_for(tmp_path, convention, family="OBF", futility=False):
    rows = [{"kind": "tz", "t": t, "z": z} for t, z in zip([0.25, 0.5, 0.75, 1.0], [1.1, 1.85, 2.3, 2.45])]
    js = r"""
const S = require(process.argv[1] + '/shared/sequential-ma.js'), C = require(process.argv[1] + '/sequential-ma/rcheck.js');
const [rows, family, futility, conv, file] = [JSON.parse(process.argv[2]), process.argv[3], process.argv[4] === '1', process.argv[5], process.argv[6]];
const r = S.computeBoundary(rows.map(x => ({ t: x.t, z: x.z })), { alpha: 0.05, family, futility, beta: 0.2, spendingConvention: conv });
require('fs').writeFileSync(file, C.buildRScript({ rows, ris: null, alpha: 0.05, family, futility, convention: conv, result: r }));
console.log(JSON.stringify(r));
"""
    f = tmp_path / f"{convention}-{family}-{int(futility)}.R"
    out = subprocess.run([NODE, "-e", js, str(ROOT), json.dumps(rows), family, "1" if futility else "0", convention, str(f)],
                         capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr
    return f, json.loads(out.stdout)


def test_r_script_states_and_uses_the_convention(tmp_path):
    if NODE is None:
        pytest.skip("node not installed")
    f_total, _ = _script_for(tmp_path, "total")
    f_side, res = _script_for(tmp_path, "per-side")
    assert 'convention <- "total"' in f_total.read_text(encoding="utf-8")
    src = f_side.read_text(encoding="utf-8")
    assert 'convention <- "per-side"' in src and "PER SIDE" in src
    assert 'cumside <- function(x) if (convention == "per-side") spendf(family, alpha / 2, x)' in src
    assert res["spendingConvention"] == "per-side"


@pytest.mark.parametrize("convention", ["total", "per-side"])
@pytest.mark.parametrize("family,futility", [("OBF", False), ("OBF", True), ("POCOCK", False)])
def test_r_script_matches_the_page_in_fresh_r(tmp_path, convention, family, futility):
    f, _ = _script_for(tmp_path, convention, family, futility)
    out = _rscript(f)
    n, m = _up._match(out)
    assert n == m
