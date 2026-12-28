from pathlib import Path
import subprocess,json,re
root=Path(__file__).resolve().parents[2]
files=subprocess.check_output(['git','ls-files'],cwd=root,text=True).splitlines()
copies=[]; consumers=[]
for f in files:
    if not f.endswith(('.js','.html')):continue
    p=root/f
    if not p.is_file():continue
    s=p.read_text(encoding='utf-8',errors='replace')
    if 'function estimateTau2_EB(' in s or 'function estimateTau2_DL(' in s:copies.append(f)
    if f.endswith('.html'):
        for script in re.findall(r'<script[^>]+src=[\"\']([^\"\']+)',s):
            if (p.parent/script).resolve()==(root/'Pairwiseai/app.js').resolve():consumers.append(f)
(root/'.codex-scratch/fxA/copies.json').write_text(json.dumps({'engine_copies':copies,'app_js_consumers':consumers},indent=2),encoding='utf-8')
print(json.dumps({'engine_copies':copies,'app_js_consumers':consumers},indent=2))
