from pathlib import Path
root=Path(__file__).resolve().parents[2]
for name in ['pairwise-qt','pi-fixes']:
    text=(root/f'tests/playwright/{name}.spec.mjs').read_text(encoding='utf-8')
    text=text.replace('from "@playwright/test"','from "./offline-fixture.mjs"')
    # Both scratch and original spec are two folders below this checkout root.
    (root/f'.codex-scratch/fxB/existing-{name}.spec.mjs').write_text(text,encoding='utf-8')
