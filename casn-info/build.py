"""Gabungkan casn-info/NN.json menjadi casn-info/instansi.json dan sematkan ke index.html."""
import json, re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent
web = root.parent
REQUIRED = ['kode', 'sumber_pdf', 'instansi', 'instansi_pdf', 'jabatan_relevan', 'syarat_umum',
            'dokumen', 'jadwal', 'tahapan', 'bobot', 'kelulusan', 'ketentuan_penting', 'kontak']

formasi = json.loads((web / 'scraping-output/formasi-s1-ilmu-komputer.json').read_text('utf-8'))['data']
known = {r['instansi'] for r in formasi}

items, problems = [], []
for f in sorted(root.glob('[0-9][0-9].json')):
    d = json.loads(f.read_text('utf-8'))
    missing = [k for k in REQUIRED if k not in d]
    if missing: problems.append(f'{f.name}: kunci hilang {missing}')
    if d.get('instansi') is not None and d['instansi'] not in known:
        problems.append(f'{f.name}: instansi "{d["instansi"]}" tidak cocok dengan data web')
    b = d.get('bobot') or {}
    if b.get('skd') is not None and b.get('skb') is not None and b['skd'] + b['skb'] != 100:
        problems.append(f'{f.name}: bobot SKD+SKB = {b["skd"] + b["skb"]}')
    items.append(d)

covered = {d['instansi'] for d in items if d.get('instansi')}
for name in sorted(known - covered): problems.append(f'tanpa pengumuman: {name}')
for p in problems: print('PERIKSA', p)

payload = json.dumps(items, ensure_ascii=False, separators=(',', ':'))
(root / 'instansi.json').write_text(json.dumps(items, ensure_ascii=False, indent=1), 'utf-8')
html = (web / 'index.html').read_text('utf-8')
tag = '<script id="instansi-data" type="application/json">'
safe = payload.replace('</', '<\\/')
if tag in html:
    html = re.sub(re.escape(tag) + r'.*?</script>', lambda _: tag + safe + '</script>', html, count=1, flags=re.S)
else:
    html = html.replace('<script src="dashboard.js">', tag + safe + '</script>\n<script src="dashboard.js">', 1)
(web / 'index.html').write_text(html, 'utf-8')
print(f'{len(items)} instansi disematkan.')
sys.exit(1 if any(not p.startswith('tanpa') for p in problems) else 0)
