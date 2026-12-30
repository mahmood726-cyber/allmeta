"""Hub layout contract: every catalogue entry is in exactly one of 10 groups,
retired/unlisted pages are off the hub, and the front door is wired."""
from __future__ import annotations
import json, shutil, subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

JS = """
global.window = {};
require('./hub/projects.js'); require('./hub/groups.js');
const w = window;
const key = p => String(p.folder).replace(/^allmeta\\//, '');
console.log(JSON.stringify({
  keys: w.HTML_APPS_PROJECTS.map(key),
  groups: w.HUB_GROUPS.map(g => g.id),
  labels: Object.fromEntries(w.HUB_GROUPS.map(g => [g.label, g.id])),
  categories: Object.fromEntries(w.HTML_APPS_PROJECTS.map(p => [key(p), p.category])),
  drafts: w.HTML_APPS_PROJECTS.filter(p => p.draft === true).map(key),
  groupOf: w.HUB_GROUP_OF, retired: w.HUB_RETIRED, unlisted: w.HUB_UNLISTED, front: w.HUB_FRONT_DOOR
}));
"""

@pytest.fixture(scope="module")
def d():
    r = subprocess.run([NODE, "-e", JS], capture_output=True, text=True, cwd=str(ROOT), timeout=30, check=True)
    return json.loads(r.stdout.strip().splitlines()[-1])

def test_ten_groups(d):
    assert len(d["groups"]) == 10

def test_every_listed_entry_has_a_valid_group(d):
    off = set(d["retired"]) | set(d["unlisted"])
    # app.js also groups an entry whose category already equals a group label.
    missing = [k for k in d["keys"] if k not in off and
               d["groupOf"].get(k, d["labels"].get(d["categories"][k])) not in d["groups"]]
    assert missing == [], f"add these to hub/groups.js: {missing}"

def test_no_stale_group_keys(d):
    stale = [k for k in d["groupOf"] if k not in set(d["keys"])]
    assert stale == []

def test_off_hub_lists_exist_and_do_not_overlap(d):
    assert len(d["retired"]) == 7 and len(d["unlisted"]) == 3
    assert set(d["retired"]).isdisjoint(d["unlisted"])
    for k in d["retired"] + d["unlisted"]:
        assert k in d["keys"], k
        assert k not in d["groupOf"], k
        assert (ROOT / k).is_dir(), f"page folder must stay: {k}"

def test_front_door_is_listed_and_linked(d):
    assert d["front"] in d["groupOf"]
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert 'href="./analyse-my-data/"' in html and 'id="front-door"' in html
    assert html.index("groups.js") < html.index("hub/app.js")

def test_readme_listed_count_matches(d):
    listed = len([k for k in d["keys"] if k not in set(d["retired"]) | set(d["unlisted"])])
    # This scoped draft adds exactly one entry; the release README is unchanged.
    assert d["drafts"] == ["new-methods"]
    assert d["keys"].count("new-methods") == 1
    assert f"shows {listed - 1} of them under 10 groups" in (ROOT / "README.md").read_text(encoding="utf-8")
