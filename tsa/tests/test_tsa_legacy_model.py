"""tsa: a JSON file or saved state from before the random-effects option has no "model" field (Codex review of #890).

Before: the import and the saved-state restore skip missing fields, so an old file kept whichever cumulative model
was on screen; the same file then gave "Crossed: Yes" under fixed effect and "No" under random effects.
Requirement: a state without "model" is read as fixed effect (the only model when it was saved); a state that
names a model keeps it.
"""
from __future__ import annotations

import importlib.util as _ilu
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
_spec = _ilu.spec_from_file_location("_tsa_legacy_engine", HERE / "test_tsa_engine.py")
ENG = _ilu.module_from_spec(_spec)
_spec.loader.exec_module(ENG)

HARNESS = r"""
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = process.argv[1], html = fs.readFileSync(page, 'utf8');
const saved = JSON.parse(process.argv[2]), imported = JSON.parse(process.argv[3]);
const els = {}, listeners = {};
const el = (id) => els[id] || (els[id] = { id, value: '', innerHTML: '', style: {}, classList: { add() {}, remove() {} },
  addEventListener(t, f) { (listeners[id + ':' + t] ||= []).push(f); }, appendChild() {}, removeChild() {},
  setAttribute() {}, querySelector() { return null; }, click() {} });
el('f-model').value = 'DL';   // the user had random effects selected
const doc = { readyState: 'complete', getElementById: el, querySelector: () => el('_q'), querySelectorAll: () => [],
  addEventListener() {}, createElement: () => el('_c'), body: el('_b') };
class FileReader { readAsText(f) { this.result = f.text; this.onload(); } }
const ctx = { document: doc, console, Math, JSON, setTimeout() {}, FileReader,
  Toast: { show() {} }, localStorage: { getItem() { return saved ? JSON.stringify(saved) : null; }, setItem() {} } };
ctx.window = ctx; vm.createContext(ctx);
for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  const src = (m[1].match(/src="([^"]+)"/) || [])[1];
  if (src) { if (src.endsWith('sequential-ma.js') || src.endsWith('ma-core.js') || src.endsWith('upper-tail.js')) vm.runInContext(fs.readFileSync(path.resolve(path.dirname(page), src), 'utf8'), ctx); }
  else if (m[2].includes('__almTsaCompute')) vm.runInContext(m[2], ctx);
}
const afterRestore = els['f-model'].value;
el('f-model').value = 'DL';
for (const f of listeners['file-import:change'] || []) f({ target: { files: [{ text: JSON.stringify(imported) }], value: '' } });
console.log(JSON.stringify({ afterRestore, afterImport: els['f-model'].value }));
"""

OLD = {"_schema": "tsa-v1", "data": "A, -0.5, 0.25\nB, -0.3, 0.2", "risMode": "auto", "delta": "0.5", "alpha": "0.05",
       "power": "0.8", "risManual": "200", "diversity": "1.00", "title": "old"}


def _run(saved, imported):
    if ENG.NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([ENG.NODE, "-e", HARNESS, str(HERE.parent / "index.html"), json.dumps(saved), json.dumps(imported)],
                       capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_old_state_without_model_is_read_as_fixed_effect():
    out = _run(OLD, OLD)
    assert out == {"afterRestore": "FE", "afterImport": "FE"}


def test_state_naming_a_model_keeps_it():
    out = _run(dict(OLD, model="DL"), dict(OLD, model="DL"))
    assert out == {"afterRestore": "DL", "afterImport": "DL"}


def test_manual_diversity_warning_only_applies_to_fixed_effect():
    if ENG.NODE is None:
        pytest.skip("node not installed")
    run = HARNESS.replace("console.log(JSON.stringify({ afterRestore,",
                          "console.log(JSON.stringify({ warn: els['warn-banner'].innerHTML, state: ctx.__almTsaRState(), afterRestore,")
    outs = {}
    for model, diversity in [("DL", "0.30"), ("DL", "1"), ("FE", "0.30")]:
        state = dict(OLD, model=model, diversity=diversity)
        r = subprocess.run([ENG.NODE, "-e", run, str(HERE.parent / "index.html"),
                            json.dumps(state), json.dumps(state)],
                           capture_output=True, text=True, encoding="utf-8", timeout=120)
        assert r.returncode == 0, r.stderr
        outs[model, diversity] = json.loads(r.stdout.strip().splitlines()[-1])
    dl = outs["DL", "0.30"]
    assert dl["state"]["page"] == outs["DL", "1"]["state"]["page"]
    assert "is not applied" in dl["warn"]
    assert "must be" not in dl["warn"], dl["warn"]
    assert outs["FE", "0.30"]["state"] is None
    assert "must be" in outs["FE", "0.30"]["warn"]


def test_dl_warns_when_estimates_dwarf_their_ses():
    # Codex minor note on #890: with effects near 1e6 and SEs near 1e-4, DL tau^2 and D^2 keep few reliable digits.
    if ENG.NODE is None:
        pytest.skip("node not installed")
    run = HARNESS.replace("console.log(JSON.stringify({ afterRestore,", "console.log(JSON.stringify({ warn: els['warn-banner'].innerHTML, afterRestore,")
    big = dict(OLD, model="DL", data="A, 1000000.001, 0.0001\nB, 1000000.002, 0.0001\nC, 1000000.0015, 0.0001")
    small = dict(OLD, model="DL")
    outs = []
    for st in (big, small):
        r = subprocess.run([ENG.NODE, "-e", run, str(HERE.parent / "index.html"), json.dumps(st), json.dumps(st)],
                           capture_output=True, text=True, encoding="utf-8", timeout=120)
        assert r.returncode == 0, r.stderr
        outs.append(json.loads(r.stdout.strip().splitlines()[-1])["warn"])
    assert "lose precision" in outs[0]
    assert "lose precision" not in outs[1]


# Codex review of #890 at f2cca178: the shared "Restore draft?" banner (shared/autosave.js) restores only the fields
# the draft holds, so a draft saved before the model menu existed left random effects selected.
AUTOSAVE = r"""
const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync(process.argv[1], 'utf8'), values = JSON.parse(process.argv[2]);
const events = [];
const model = { id: 'f-model', value: 'DL', dispatchEvent(e) { events.push(e.type); } };
let opts = null;
const ctx = { document: { readyState: 'complete', getElementById: id => id === 'f-model' ? model : null },
  Event: class { constructor(t) { this.type = t; } }, AlmAutosave: { install(o) { opts = o; } } };
ctx.window = ctx; vm.createContext(ctx);
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (m[1].includes('AlmAutosave.install')) vm.runInContext(m[1], ctx);
if (opts && typeof opts.onRestore === 'function') opts.onRestore(Object.keys(values).length, values);
console.log(JSON.stringify({ model: model.value, events }));
"""


def _restore_draft(values):
    if ENG.NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([ENG.NODE, "-e", AUTOSAVE, str(HERE.parent / "index.html"), json.dumps(values)],
                       capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_restored_draft_without_model_is_read_as_fixed_effect():
    out = _restore_draft({"f-data": "A, -0.5, 0.25\nB, -0.3, 0.2", "f-delta": "0.5"})
    assert out["model"] == "FE"
    assert "input" in out["events"]          # the page re-renders under the restored model


def test_restored_draft_naming_a_model_keeps_it():
    assert _restore_draft({"f-data": "A, -0.5, 0.25", "f-model": "DL"})["model"] == "DL"
