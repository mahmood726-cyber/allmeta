"""sequential-ma, y / SE / N input format: information fraction and cumulative Z against R (review of 8 Dec 2026, B7).

Before this fix, rows "y_cum, se_cum, n_cum" were turned into looks with t = N / (N of the LAST row), so the last row
entered was always at t = 1 and spent all of alpha whatever the required information size, and the boundary at
every look depended on how many later looks had been typed in. The page's default example, three numbers per row,
was read in this format (y = 0.30, SE = 4.2, ...) and showed cumulative Z of 0.07 to 0.20.

TSA (Wetterslev 2008, 2017) and the page's own description use t = cumulative information / required information
size (RIS). Oracle: sequential-ma/tests/fixtures/seqma-information-fraction-oracle.R (metafor rma() on the cumulative
trials of dat.egger2001, magnesium in MI; RIS 4011; Lan-DeMets O'Brien-Fleming and Pocock boundaries by recursive
numerical integration in base R). The ldbounds / gsDesign cross-check is seqma-information-fraction-oracle_pc2.R.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import importlib.util as _ilu
import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ORACLE = json.loads((HERE / "fixtures" / "seqma-information-fraction-oracle.json").read_text(encoding="utf-8"))

_spec = _ilu.spec_from_file_location("_seqma_user_path_if", HERE / "test_seqma_r_user_path.py")
_up = _ilu.module_from_spec(_spec)
_spec.loader.exec_module(_up)
CHROME, NODE, _playwright_dir, server = _up.CHROME, _up.NODE, _up._playwright_dir, _up.server

ROWS = [{"y_cum": c["fe"]["y"], "se_cum": c["fe"]["se"], "n_cum": c["n_cum"]} for c in ORACLE["cumulative"]]
RIS = ORACLE["ris"]


def _node(src: str):
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, "-e", src, str(ROOT)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def _engine(rows, ris, family="OBF"):
    return _node("""
const S = require(process.argv[1] + '/shared/sequential-ma.js');
const looks = S.looksFromRows(%s, { ris: %s });
const r = S.computeBoundary(looks, { alpha: 0.05, family: %s });
console.log(JSON.stringify({ looks, r }));
""" % (json.dumps(rows), json.dumps(ris), json.dumps(family)))


def test_information_fraction_is_cumulative_n_over_ris_and_z_is_metafor_cumulative_z():
    out = _engine(ROWS, RIS)
    assert [l["t"] for l in out["looks"]] == pytest.approx(ORACLE["t_ris"], abs=1e-12)
    assert [l["z"] for l in out["looks"]] == pytest.approx([c["fe"]["z"] for c in ORACLE["cumulative"]], abs=1e-9)
    # the last look (LIMIT-2) is past the RIS, not "t = 1 because it is the last row"
    assert out["looks"][-1]["t"] == pytest.approx(4342 / 4011, abs=1e-12)


@pytest.mark.parametrize("family,key", [("OBF", "obf"), ("POCOCK", "pocock")])
def test_boundaries_match_base_r_recursive_integration(family, key):
    r = _engine(ROWS, RIS, family)["r"]
    assert [l["alpha_boundary"] for l in r["looks"]] == pytest.approx(ORACLE[key]["bound"], abs=1e-6)
    assert [l["spend_alpha"] for l in r["looks"]] == pytest.approx(ORACLE[key]["spent"], abs=1e-12)


def test_boundary_at_a_look_does_not_depend_on_later_looks():
    """Analysing only the first two looks (before the later trials exist) must give the same two boundaries, and
    must not spend all alpha at look 2 (t = 0.335)."""
    r = _engine(ROWS[:2], RIS)["r"]
    assert [l["alpha_boundary"] for l in r["looks"]] == pytest.approx(ORACLE["obf_first2"]["bound"], abs=1e-6)
    assert [l["alpha_boundary"] for l in r["looks"]] == pytest.approx(ORACLE["obf"]["bound"][:2], abs=1e-6)
    assert sum(l["spend_alpha"] for l in r["looks"]) < 0.002


def test_rows_without_a_required_information_size_are_refused():
    out = _node("""
const S = require(process.argv[1] + '/shared/sequential-ma.js');
let msg = null;
try { S.looksFromRows([{ y_cum: 0.3, se_cum: 0.1, n_cum: 100 }, { y_cum: 0.3, se_cum: 0.08, n_cum: 200 }]); }
catch (e) { msg = e.message; }
console.log(JSON.stringify(msg));
""")
    assert out and "required information size" in out


# ---- the page ------------------------------------------------------------------------------------------------------

PAGE_JS = r"""
const { chromium } = require(process.argv[1]);
const [base, chrome, stepsJson] = process.argv.slice(2), steps = JSON.parse(stepsJson);
(async () => {
  const b = await chromium.launch({ executablePath: chrome, headless: true, args: ['--headless=new'] });
  const p = await (await b.newContext()).newPage(); const out = [];
  await p.goto(base + 'sequential-ma/', { waitUntil: 'load' }); await p.waitForTimeout(1000);
  for (const s of steps) {
    if (s.src !== undefined) await p.fill('#src', s.src);
    if (s.ris !== undefined) await p.fill('#f-ris', s.ris);
    if (s.family !== undefined) await p.selectOption('#f-family', s.family);
    if (s.src !== undefined || s.ris !== undefined) { await p.click('#btn-run'); await p.waitForTimeout(300); }
    out.push(await p.evaluate(() => {
      const f = window.__almLastSequentialMA, r = typeof f === 'function' ? f() : null, ris = document.getElementById('f-ris');
      return { ris: ris ? ris.value : null, overall: document.getElementById('overall').textContent,
        rows: document.querySelectorAll('#looks tbody tr').length,
        looks: r ? r.looks.map(l => ({ t: l.t, z: l.z, b: l.alpha_boundary, spent: l.spend_alpha, d: l.decision })) : null };
    }));
  }
  console.log(JSON.stringify(out)); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
"""


def _page(server, steps):
    pw = _playwright_dir()
    if not pw or NODE is None or not Path(CHROME).exists():
        pytest.skip("node + playwright-core + Chrome needed")
    r = subprocess.run([NODE, "-e", PAGE_JS, pw, server, CHROME, json.dumps(steps)], capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_default_example_is_read_as_cumulative_effect_se_n_with_its_ris(server):
    (st,) = _page(server, [{}])
    assert st["ris"] == str(RIS), st
    looks = st["looks"]
    assert looks and len(looks) == 4, st
    assert [l["t"] for l in looks] == pytest.approx(ORACLE["t_ris"], abs=1e-9)
    # the example's y and SE are rma() to 6 decimals: Z agrees with metafor's zval to < 1e-4
    assert [l["z"] for l in looks] == pytest.approx([c["fe"]["z"] for c in ORACLE["cumulative"]], abs=1e-4)
    assert [l["b"] for l in looks] == pytest.approx(ORACLE["obf"]["bound"], abs=1e-6)
    assert [l["d"] for l in looks] == ["continue", "continue", "reject-H0", "after-stop"]
    assert "4011" in st["overall"]


def test_pasted_rows_use_the_entered_ris_and_early_looks_keep_their_alpha(server):
    two = "\n".join("%r, %r, %d" % (r["y_cum"], r["se_cum"], r["n_cum"]) for r in ROWS[:2])
    st, missing = _page(server, [{"src": two, "ris": str(RIS), "family": "OBF"}, {"src": two, "ris": ""}])
    assert [l["t"] for l in st["looks"]] == pytest.approx(ORACLE["t_ris"][:2], abs=1e-12)
    assert [l["b"] for l in st["looks"]] == pytest.approx(ORACLE["obf_first2"]["bound"], abs=1e-6)
    assert sum(l["spent"] for l in st["looks"]) < 0.002
    # no RIS: refuse rather than invent one
    assert missing["looks"] is None and missing["rows"] == 0, missing
    assert missing["overall"].startswith("Cannot compute boundaries") and "required information size" in missing["overall"], missing


HERO_JS = r"""
const { chromium } = require(process.argv[1]);
const [base, chrome] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ executablePath: chrome, headless: true, args: ['--headless=new'] });
  const p = await (await b.newContext()).newPage();
  await p.goto(base + 'sequential-ma/', { waitUntil: 'load' }); await p.waitForTimeout(1000);
  await p.selectOption('#alm-hero-mount select[data-alm-hero]', 'sequential_demo'); await p.waitForTimeout(300);
  console.log(JSON.stringify(await p.evaluate(() => ({ ris: document.getElementById('f-ris').value,
    t: window.__almLastSequentialMA() && window.__almLastSequentialMA().looks.map(l => l.t) }))));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
"""


def test_hero_dataset_sets_its_own_ris(server):
    """The 'Accumulating mortality MA' example is described as looks at 20/40/60/80/100 % information: it carries
    RIS = 1000 patients, which loading it puts in the RIS field (the page re-runs)."""
    pw = _playwright_dir()
    if not pw or NODE is None or not Path(CHROME).exists():
        pytest.skip("node + playwright-core + Chrome needed")
    r = subprocess.run([NODE, "-e", HERO_JS, pw, server, CHROME], capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stderr
    st = json.loads(r.stdout)
    assert st["ris"] == "1000" and st["t"] == pytest.approx([0.2, 0.4, 0.6, 0.8, 1.0], abs=1e-12), st
