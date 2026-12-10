#!/usr/bin/env python3
"""Refresh CPNS 2026 data from SSCASN API and pack data/catalog.bin (all 28.7k formations, lossless)."""
import argparse
import json
import re
import struct
import tempfile
import zlib
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
EVENT_ID = '01a1f6d0-b9de-7098-8ffc-ea929f5ad285'
API = f'https://api-rekrutmen.bkn.go.id/portal/api/spf/{EVENT_ID}'
OFFICIAL_PAGE = 'https://sscasn.bkn.go.id/daftar-formasi/'
MIRROR = 'https://casn.reqolbi.my.id/data/'
DEGREE = 'S-1 ILMU KOMPUTER'
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Origin': 'https://sscasn.bkn.go.id', 'Referer': 'https://sscasn.bkn.go.id/',
    'Accept': 'application/json, text/plain, */*',
}

PROVINCES = {
    'aceh': 'Aceh', 'sumut': 'Sumatera Utara', 'sumbar': 'Sumatera Barat', 'riau': 'Riau',
    'jambi': 'Jambi', 'sumsel': 'Sumatera Selatan', 'bengkulu': 'Bengkulu', 'lampung': 'Lampung',
    'babel': 'Kep. Bangka Belitung', 'kepri': 'Kepulauan Riau', 'jakarta': 'DKI Jakarta',
    'jabar': 'Jawa Barat', 'jateng': 'Jawa Tengah', 'diy': 'DI Yogyakarta', 'jatim': 'Jawa Timur',
    'banten': 'Banten', 'bali': 'Bali', 'ntb': 'Nusa Tenggara Barat', 'ntt': 'Nusa Tenggara Timur',
    'kalbar': 'Kalimantan Barat', 'kalteng': 'Kalimantan Tengah', 'kalsel': 'Kalimantan Selatan',
    'kaltim': 'Kalimantan Timur', 'kaltara': 'Kalimantan Utara', 'sulut': 'Sulawesi Utara',
    'sulteng': 'Sulawesi Tengah', 'sulsel': 'Sulawesi Selatan', 'sultra': 'Sulawesi Tenggara',
    'gorontalo': 'Gorontalo', 'sulbar': 'Sulawesi Barat', 'maluku': 'Maluku', 'malut': 'Maluku Utara',
    'papua': 'Papua', 'papbar': 'Papua Barat', 'pap_sel': 'Papua Selatan', 'pap_tengah': 'Papua Tengah',
    'pap_peg': 'Papua Pegunungan', 'papbar_daya': 'Papua Barat Daya',
}
PROVINCE_ALIASES = {
    **{name.upper(): pid for pid, name in PROVINCES.items()},
    'KEPULAUAN BANGKA BELITUNG': 'babel', 'BANGKA BELITUNG': 'babel',
    'DAERAH ISTIMEWA YOGYAKARTA': 'diy', 'D.I. YOGYAKARTA': 'diy', 'DKI JAKARTA': 'jakarta',
}
PLACES = {
    'UNIVERSITAS INDONESIA': ('jabar', 'Depok'), 'UNIVERSITAS NEGERI MEDAN': ('sumut', 'Medan'),
    'UNIVERSITAS SUMATERA UTARA': ('sumut', 'Medan'), 'UNIVERSITAS PALANGKA RAYA': ('kalteng', 'Palangka Raya'),
    'UNIVERSITAS PATTIMURA': ('maluku', 'Ambon'), 'UNIVERSITAS NUSA CENDANA': ('ntt', 'Kupang'),
    'UNIVERSITAS SINGAPERBANGSA KARAWANG': ('jabar', 'Karawang'), 'INSTITUT PERTANIAN BOGOR': ('jabar', 'Bogor'),
    'INSTITUT TEKNOLOGI BACHARUDDIN JUSUF HABIBIE': ('sulsel', 'Parepare'),
    'UNIVERSITAS PEMBANGUNAN NASIONAL "VETERAN" JAKARTA': ('jakarta', 'Jakarta'),
    'POLITEKNIK PERTANIAN NEGERI PANGKAJENE KEPULAUAN': ('sulsel', 'Pangkajene Kepulauan'),
    'AKADEMI KOMUNITAS NEGERI REJANG LEBONG': ('bengkulu', 'Rejang Lebong'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XVII': ('papbar', 'Manokwari'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XVI': ('gorontalo', 'Gorontalo'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XV': ('ntt', 'Kupang'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XIV': ('papua', 'Jayapura'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XIII': ('aceh', 'Banda Aceh'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XII': ('maluku', 'Ambon'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH XI': ('kalsel', 'Banjarmasin'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH X': ('sumbar', 'Padang'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH IX': ('sulsel', 'Makassar'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH VIII': ('bali', 'Denpasar'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH VII': ('jatim', 'Surabaya'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH VI': ('jateng', 'Semarang'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH V': ('diy', 'Yogyakarta'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH IV': ('jabar', 'Bandung'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH III': ('jakarta', 'Jakarta'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH II': ('sumsel', 'Palembang'),
    'LEMBAGA LAYANAN PENDIDIKAN TINGGI WILAYAH I': ('sumut', 'Medan'),
}
REGIONAL_UNIT = re.compile(r'\b(UNIVERSITAS|INSTITUT|POLITEKNIK|AKADEMI|SEKOLAH|SMA|SMK|BALAI|UPT|KANTOR WILAYAH|LEMBAGA LAYANAN)\b')
KABKOTA = {k: v for k, v in json.loads((ROOT / 'kabkota.json').read_text(encoding='utf-8')).items() if k != 'BANJAR'}
SORTED_KABKOTA = tuple((re.compile(r'\b' + re.escape(n) + r'\b'), pid, n) for n, pid in sorted(KABKOTA.items(), key=lambda kv: -len(kv[0])))
SORTED_UNITS = tuple(sorted(json.loads((ROOT / 'unit-lokasi.json').read_text(encoding='utf-8')).items(), key=lambda kv: -len(kv[0])))
PENDING_UNIT = re.compile(r'UPT IMIGRASI DAN PEMASYARAKATAN \d+|KANTOR WILAYAH IMIGRASI DAN PEMASYARAKATAN \d+|KEMENTERIAN HUKUM - KANTOR WILAYAH$')
SNT_REGION = re.compile(r'SEKOLAH NASIONAL TERINTEGRASI REGIONAL (I{1,3}V?|IV)(?![A-Z])')
SNT_REGIONS = {
    'I': ('Regional I (Sumatera)', ['Aceh', 'Sumatera Utara', 'Riau', 'Jambi', 'Sumatera Barat', 'Lampung', 'Kepulauan Bangka Belitung']),
    'II': ('Regional II (Jawa dan Kalimantan)', ['Jawa Barat', 'Banten', 'Jawa Tengah', 'Jawa Timur', 'Kalimantan Timur', 'Kalimantan Utara', 'Kalimantan Barat']),
    'III': ('Regional III (Sulawesi)', ['Sulawesi Selatan', 'Gorontalo', 'Sulawesi Tengah', 'Sulawesi Utara', 'Sulawesi Tenggara']),
    'IV': ('Regional IV (Nusa Tenggara, Maluku, Papua)', ['Nusa Tenggara Timur', 'Maluku Utara', 'Papua Selatan']),
}
SORTED_PLACES = tuple((k, PLACES[k]) for k in sorted(PLACES, key=len, reverse=True))
SORTED_PROVINCE_ALIASES = tuple((re.compile(r'\b' + re.escape(a) + r'\b'), PROVINCE_ALIASES[a]) for a in sorted(PROVINCE_ALIASES, key=len, reverse=True))
DISABILITY_DOCS = ('Surat Keterangan Disabilitas dari Unit Kesehatan Pemerintah + Surat Disabilitas', 'Link Video Disabilitas')
JF_LEVELS = ('Pemula', 'Terampil', 'Mahir', 'Penyelia', 'Ahli Pertama', 'Ahli Muda', 'Ahli Madya', 'Ahli Utama', 'Asisten Ahli', 'Lektor', 'Lektor Kepala', 'Profesor')

# Search geographic taxonomy (precomputed into catalog.bin bitmasks for zero-cost browser geo filtering).
GEO_REGIONS = [
    ['Aceh'], ['Sumatera Utara', 'sumut'], ['Sumatera Barat', 'sumbar'], ['Riau'], ['Kepulauan Riau', 'kepri'], ['Jambi'],
    ['Sumatera Selatan', 'sumsel'], ['Kepulauan Bangka Belitung', 'bangka belitung', 'babel'], ['Bengkulu'], ['Lampung'],
    ['Jakarta', 'dki'], ['Jawa Barat', 'jabar'], ['Banten'], ['Jawa Tengah', 'jateng'],
    ['DI Yogyakarta', 'yogyakarta', 'jogja', 'jogjakarta', 'diy'], ['Jawa Timur', 'jatim'], ['Bali'],
    ['Nusa Tenggara Barat', 'ntb'], ['Nusa Tenggara Timur', 'ntt'], ['Kalimantan Barat', 'kalbar'],
    ['Kalimantan Tengah', 'kalteng'], ['Kalimantan Selatan', 'kalsel'], ['Kalimantan Timur', 'kaltim'],
    ['Kalimantan Utara', 'kaltara'], ['Sulawesi Utara', 'sulut'], ['Gorontalo'], ['Sulawesi Tengah', 'sulteng'],
    ['Sulawesi Barat', 'sulbar'], ['Sulawesi Selatan', 'sulsel'], ['Sulawesi Tenggara', 'sultra'], ['Maluku'],
    ['Maluku Utara', 'malut'], ['Papua'], ['Papua Barat', 'pabar'], ['Papua Barat Daya'], ['Papua Tengah'],
    ['Papua Pegunungan'], ['Papua Selatan'],
]
GEO_ISLANDS = [
    ('Sumatera', ['sumatera', 'sumatra', 'pulau sumatera'], ['Aceh', 'Sumatera Utara', 'Sumatera Barat', 'Riau', 'Kepulauan Riau', 'Jambi', 'Sumatera Selatan', 'Kepulauan Bangka Belitung', 'Bengkulu', 'Lampung']),
    ('Jawa', ['jawa', 'pulau jawa'], ['Jakarta', 'Jawa Barat', 'Banten', 'Jawa Tengah', 'DI Yogyakarta', 'Jawa Timur']),
    ('Bali dan Nusa Tenggara', ['nusa tenggara', 'bali nusra', 'nusra', 'bali dan nusa tenggara'], ['Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur']),
    ('Kalimantan', ['kalimantan', 'borneo', 'pulau kalimantan'], ['Kalimantan Barat', 'Kalimantan Tengah', 'Kalimantan Selatan', 'Kalimantan Timur', 'Kalimantan Utara']),
    ('Sulawesi', ['sulawesi', 'celebes', 'pulau sulawesi'], ['Sulawesi Utara', 'Gorontalo', 'Sulawesi Tengah', 'Sulawesi Barat', 'Sulawesi Selatan', 'Sulawesi Tenggara']),
    ('Maluku', ['kepulauan maluku', 'pulau maluku'], ['Maluku', 'Maluku Utara']),
    ('Papua', ['tanah papua', 'pulau papua', 'papua raya'], ['Papua', 'Papua Barat', 'Papua Barat Daya', 'Papua Tengah', 'Papua Pegunungan', 'Papua Selatan']),
]
GEO_PLACES = {
    'banda aceh': 'Aceh', 'lhokseumawe': 'Aceh', 'medan': 'Sumatera Utara', 'binjai': 'Sumatera Utara',
    'pematang siantar': 'Sumatera Utara', 'pematangsiantar': 'Sumatera Utara', 'padang': 'Sumatera Barat',
    'bukittinggi': 'Sumatera Barat', 'pekanbaru': 'Riau', 'dumai': 'Riau', 'kampar': 'Riau', 'batam': 'Kepulauan Riau',
    'tanjung pinang': 'Kepulauan Riau', 'tanjungpinang': 'Kepulauan Riau', 'palembang': 'Sumatera Selatan',
    'lubuk linggau': 'Sumatera Selatan', 'lubuklinggau': 'Sumatera Selatan', 'pangkal pinang': 'Kepulauan Bangka Belitung',
    'pangkalpinang': 'Kepulauan Bangka Belitung', 'bandar lampung': 'Lampung', 'serang': 'Banten', 'tangerang': 'Banten',
    'cilegon': 'Banten', 'bandung': 'Jawa Barat', 'bogor': 'Jawa Barat', 'depok': 'Jawa Barat', 'bekasi': 'Jawa Barat',
    'cirebon': 'Jawa Barat', 'tasikmalaya': 'Jawa Barat', 'sukabumi': 'Jawa Barat', 'semarang': 'Jawa Tengah',
    'surakarta': 'Jawa Tengah', 'purwokerto': 'Jawa Tengah', 'baturraden': 'Jawa Tengah', 'magelang': 'Jawa Tengah',
    'tegal': 'Jawa Tengah', 'sleman': 'DI Yogyakarta', 'bantul': 'DI Yogyakarta', 'surabaya': 'Jawa Timur',
    'malang': 'Jawa Timur', 'kediri': 'Jawa Timur', 'jember': 'Jawa Timur', 'madiun': 'Jawa Timur', 'sidoarjo': 'Jawa Timur',
    'banyuwangi': 'Jawa Timur', 'denpasar': 'Bali', 'mataram': 'Nusa Tenggara Barat', 'kupang': 'Nusa Tenggara Timur',
    'labuan bajo': 'Nusa Tenggara Timur', 'ende': 'Nusa Tenggara Timur', 'maumere': 'Nusa Tenggara Timur',
    'pontianak': 'Kalimantan Barat', 'singkawang': 'Kalimantan Barat', 'palangka raya': 'Kalimantan Tengah',
    'palangkaraya': 'Kalimantan Tengah', 'banjarmasin': 'Kalimantan Selatan', 'banjarbaru': 'Kalimantan Selatan',
    'samarinda': 'Kalimantan Timur', 'balikpapan': 'Kalimantan Timur', 'bontang': 'Kalimantan Timur',
    'tanjung selor': 'Kalimantan Utara', 'tarakan': 'Kalimantan Utara', 'manado': 'Sulawesi Utara',
    'bitung': 'Sulawesi Utara', 'palu': 'Sulawesi Tengah', 'mamuju': 'Sulawesi Barat', 'makassar': 'Sulawesi Selatan',
    'parepare': 'Sulawesi Selatan', 'palopo': 'Sulawesi Selatan', 'kendari': 'Sulawesi Tenggara',
    'baubau': 'Sulawesi Tenggara', 'ambon': 'Maluku', 'tual': 'Maluku', 'ternate': 'Maluku Utara',
    'sofifi': 'Maluku Utara', 'jayapura': 'Papua', 'biak': 'Papua', 'manokwari': 'Papua Barat',
    'sorong': 'Papua Barat Daya', 'nabire': 'Papua Tengah', 'timika': 'Papua Tengah', 'wamena': 'Papua Pegunungan',
    'merauke': 'Papua Selatan', 'gunung leuser': ['Aceh', 'Sumatera Utara'], 'batang gadis': 'Sumatera Utara',
    'tesso nilo': 'Riau', 'bukit tiga puluh': ['Riau', 'Jambi'], 'bukit dua belas': 'Jambi', 'kerinci seblat': 'Jambi',
    'batanghari': 'Jambi', 'berbak': ['Jambi', 'Sumatera Selatan'], 'aliran sungai musi': 'Sumatera Selatan',
    'ketahun': 'Bengkulu', 'bukit barisan selatan': ['Lampung', 'Bengkulu'], 'ujung kulon': 'Banten',
    'halimun': ['Jawa Barat', 'Banten'], 'gede pangrango': 'Jawa Barat', 'gunung ciremai': 'Jawa Barat',
    'citarum ciliwung': 'Jawa Barat', 'cimanuk citanduy': 'Jawa Barat', 'pemali jratun': 'Jawa Tengah',
    'aliran sungai solo': 'Jawa Tengah', 'serayu opak progo': ['DI Yogyakarta', 'Jawa Tengah'],
    'gunung merapi': ['DI Yogyakarta', 'Jawa Tengah'], 'bromo tengger semeru': 'Jawa Timur', 'meru betiri': 'Jawa Timur',
    'unda anyar': 'Bali', 'gunung rinjani': 'Nusa Tenggara Barat', 'tambora': 'Nusa Tenggara Barat',
    'dodokan moyosari': 'Nusa Tenggara Barat', 'kelimutu': 'Nusa Tenggara Timur', 'komodo': 'Nusa Tenggara Timur',
    'betung kerihun': 'Kalimantan Barat', 'gunung palung': 'Kalimantan Barat', 'aliran sungai kapuas': 'Kalimantan Barat',
    'tanjung puting': 'Kalimantan Tengah', 'sebangau': 'Kalimantan Tengah', 'aliran sungai barito': 'Kalimantan Selatan',
    'taman nasional kutai': 'Kalimantan Timur', 'mahakam berau': 'Kalimantan Timur', 'kayan mentarang': 'Kalimantan Utara',
    'tondano': 'Sulawesi Utara', 'bogani nani wartabone': ['Sulawesi Utara', 'Gorontalo'], 'bone limboto': 'Gorontalo',
    'lore lindu': 'Sulawesi Tengah', 'togean': 'Sulawesi Tengah', 'aliran sungai karama': 'Sulawesi Barat',
    'bantimurung bulusaraung': 'Sulawesi Selatan', 'konaweha': 'Sulawesi Tenggara', 'rawa aopa': 'Sulawesi Tenggara',
    'waehapu': 'Maluku', 'memberamo': 'Papua', 'wasur': 'Papua Selatan',
}


def build_geo_locator():
    reg_idx = {r[0]: i for i, r in enumerate(GEO_REGIONS)}
    reg_isl = [0] * len(GEO_REGIONS)
    for ii, (_, _, provs) in enumerate(GEO_ISLANDS):
        for p in provs:
            reg_isl[reg_idx[p]] = ii

    def pmap(entries):
        m = {}
        for ph, val in entries:
            ws = ph.split()
            m.setdefault(ws[0], []).append((ws, val))
        for lst in m.values():
            lst.sort(key=lambda x: -len(x[0]))
        return m

    rm = pmap([(w, i) for i, r in enumerate(GEO_REGIONS) for w in [r[0].lower(), *r[1:]]])
    pm = pmap([(p, [reg_idx[x] for x in (v if isinstance(v, list) else [v])]) for p, v in GEO_PLACES.items()])
    im = pmap([(w, i) for i, (_, ws, _) in enumerate(GEO_ISLANDS) for w in ws])

    def locate(text):
        toks = re.findall(r'[a-z0-9]+', (text or '').lower())
        n, lo, hi, isl = len(toks), 0, 0, 0
        def add(rid):
            nonlocal lo, hi, isl
            if rid < 32: lo |= 1 << rid
            else: hi |= 1 << (rid - 32)
            isl |= 1 << reg_isl[rid]
        def scan(mp, clear=False, is_isl=False):
            nonlocal isl
            i = 0
            while i < n:
                if not toks[i]:
                    i += 1
                    continue
                hit = next(((len(ws), v) for ws, v in mp.get(toks[i], ()) if i + len(ws) <= n and toks[i:i + len(ws)] == ws), None)
                if hit:
                    ln, val = hit
                    if is_isl: isl |= 1 << val
                    elif isinstance(val, list):
                        for r in val: add(r)
                    else: add(val)
                    if clear:
                        for j in range(ln): toks[i + j] = ''
                    i += ln
                else:
                    i += 1
        scan(rm, clear=True)
        scan(pm)
        scan(im, is_isl=True)
        return lo, hi, isl

    return locate


def fetch(url, headers):
    with urlopen(Request(url, headers=headers), timeout=180) as response:
        return json.load(response)


def atomic_write(path, data, binary=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode='wb' if binary else 'w',
                                     **({} if binary else {'encoding': 'utf-8'})) as tmp:
        tmp.write(data)
    tmp_path = Path(tmp.name)
    tmp_path.chmod(0o644)
    tmp_path.replace(path)


def write_json(filename, data):
    atomic_write(ROOT / 'data' / filename, json.dumps(data, ensure_ascii=False, separators=(',', ':')))


def split_list(value):
    return [part.strip() for part in (value or '').split('|') if part.strip()]


def location(raw):
    parts = split_list(raw)
    return ' | '.join(parts[1:] if parts and parts[0].isdigit() else parts)


def region(lokasi, instansi):
    text = lokasi.upper()
    for key, (pid, city) in SORTED_PLACES:
        if key in text:
            return {'scope': 'Daerah / UPT', 'provinsi_id': pid, 'provinsi': PROVINCES[pid], 'kab_kota': city, 'parse_confidence': 'exact'}
    for pattern, pid in SORTED_PROVINCE_ALIASES:
        if pattern.search(text):
            return {'scope': 'Daerah / UPT', 'provinsi_id': pid, 'provinsi': PROVINCES[pid], 'kab_kota': f'Wilayah {PROVINCES[pid]}', 'parse_confidence': 'exact'}
    if PENDING_UNIT.search(text):
        return {'scope': 'Penempatan setelah lulus', 'provinsi_id': 'menyusul', 'provinsi': 'Ditetapkan setelah kelulusan', 'kab_kota': 'Diumumkan instansi setelah lulus', 'parse_confidence': 'official_pending'}
    regional = SNT_REGION.search(text)
    if regional:
        name, cover = SNT_REGIONS[regional.group(1)]
        return {'scope': 'Lintas provinsi', 'provinsi_id': 'regional', 'provinsi': f'Lintas provinsi · {name}', 'kab_kota': 'Lokasi sekolah sesuai penetapan', 'cakupan': cover, 'parse_confidence': 'regional'}
    segments = [seg.strip() for seg in text.split('|')][::-1]
    for key, unit in ((k, u) for seg in segments for k, u in SORTED_UNITS if k in seg):
        place = {'scope': 'Daerah / UPT', 'provinsi_id': unit[0], 'provinsi': PROVINCES[unit[0]], 'kab_kota': unit[1], 'parse_confidence': 'unit'}
        if len(unit) > 2:
            place['cakupan'] = unit[2]
        return place
    for pattern, pid, name in ((p, i, n) for seg in segments for p, i, n in SORTED_KABKOTA if p.search(seg)):
        return {'scope': 'Daerah / UPT', 'provinsi_id': pid, 'provinsi': PROVINCES[pid], 'kab_kota': name.title(), 'parse_confidence': 'kabkota'}
    if REGIONAL_UNIT.search(re.sub(r'(SUB)?DIREKTORAT[^|]*', '', text).replace(instansi.upper(), '')):
        return None
    return {'scope': 'Kantor Pusat', 'provinsi_id': 'pusat', 'provinsi': 'Kantor Pusat / Nasional', 'kab_kota': 'Pusat (Umumnya Jabodetabek)', 'parse_confidence': 'inferred_central'}


def requirements(raw):
    items = [{'nama': i['nama'], 'mandatory': bool(i.get('mandatory')), 'wajib_label': 'Wajib' if i.get('mandatory') else None}
             for i in raw.get('persyaratan') or []]
    if raw['jenis_formasi'] == 'PENYANDANG DISABILITAS':
        listed = {i['nama'] for i in items}
        items += [{'nama': n, 'mandatory': True, 'wajib_label': 'Wajib bagi pelamar formasi PENYANDANG DISABILITAS'}
                  for n in DISABILITY_DOCS if n not in listed]
    return items


def convert(raw, previous):
    lokasi = location(raw['lokasi_formasi'])
    old = previous.get(raw['id'])
    return {
        'id': raw['id'], 'jabatan_kode': raw['jabatan_kode'], 'nama_jabatan': raw['nama_jabatan'],
        'instansi': raw['instansi'], 'jenis_formasi': raw['jenis_formasi'], 'jumlah': raw['jumlah'],
        'pendidikan_list': split_list(raw['nama_pendidikan']), 'lokasi_raw': lokasi,
        'region': old['region'] if old and old.get('region') else region(lokasi, raw['instansi']),
        'penghasilan_min': raw.get('penghasilan_min'), 'penghasilan_max': raw.get('penghasilan_max'),
        'usia_min': raw.get('usia_min'), 'usia_max': raw.get('usia_max'),
        'is_butuh_str': raw.get('is_butuh_str') == '1', 'is_disabilitas': raw.get('is_disabilitas') == '1',
        'jobdesc': raw.get('jobdesc'), 'persyaratan': requirements(raw),
    }


def load_jf_data():
    return {
        e['name'].upper(): {
            'perpres': e.get('perpres'), 'url': e.get('url'),
            'levels': {k: v for k, v in (e.get('levels') or {}).items() if k in JF_LEVELS and isinstance(v, int)},
            'note': e.get('public') or '', 'bkn': e.get('bkn'),
        }
        for e in json.loads((ROOT / 'jf-tunjangan.json').read_text(encoding='utf-8'))
    }


def pack_u16_split(vals, delta=False):
    if delta:
        vals = [(vals[i] - (vals[i - 1] if i else 0)) & 0xFFFF for i in range(len(vals))]
    return bytes(v & 0xFF for v in vals) + bytes((v >> 8) & 0xFF for v in vals)


def unpack_u16_split(buf, off, n, delta=False):
    lo, hi = buf[off:off + n], buf[off + n:off + 2 * n]
    vals = [lo[i] | (hi[i] << 8) for i in range(n)]
    if delta:
        acc = 0
        for i in range(n):
            acc = (acc + vals[i]) & 0xFFFF
            vals[i] = acc
    return vals


def pack_uuids_v4(records):
    n = len(records)
    main = bytearray(n * 14)
    extra = bytearray((n * 10 + 7) // 8)
    for i, r in enumerate(records):
        b = bytes.fromhex(r['id'].replace('-', ''))
        if (b[6] >> 4) != 4 or (b[8] >> 6) != 2:
            raise ValueError(f'UUID bukan v4: {r["id"]}')
        main[i * 14:i * 14 + 6] = b[0:6]
        main[i * 14 + 6] = b[7]
        main[i * 14 + 7:i * 14 + 14] = b[9:16]
        v = (b[6] & 0x0F) | ((b[8] & 0x3F) << 4)
        bit = (i & 3) * 10
        bo = (i >> 2) * 5 + (bit >> 3)
        sh = bit & 7
        extra[bo] |= (v << sh) & 0xFF
        extra[bo + 1] |= (v >> (8 - sh)) & 0xFF
        if sh > 6 and bo + 2 < len(extra):
            extra[bo + 2] |= (v >> (16 - sh)) & 0xFF
    return bytes(main) + bytes(extra)


def unpack_uuids_v4(raw, off, n):
    m_end = off + n * 14
    main, extra = raw[off:m_end], raw[m_end:m_end + (n * 10 + 7) // 8]
    out = []
    for i in range(n):
        bit = (i & 3) * 10
        bo = (i >> 2) * 5 + (bit >> 3)
        sh = bit & 7
        w = extra[bo] | (extra[bo + 1] << 8) | ((extra[bo + 2] if bo + 2 < len(extra) else 0) << 16)
        v = (w >> sh) & 0x3FF
        b = main[i * 14:i * 14 + 6] + bytes([0x40 | (v & 0x0F), main[i * 14 + 6], 0x80 | (v >> 4)]) + main[i * 14 + 7:i * 14 + 14]
        hx = b.hex()
        out.append(f'{hx[:8]}-{hx[8:12]}-{hx[12:16]}-{hx[16:20]}-{hx[20:]}')
    return out


def is_ascii_alnum(ch):
    return ('a' <= ch <= 'z') or ('A' <= ch <= 'Z') or ('0' <= ch <= '9')


def write_catalog_bin(all_records, ilkom_ids, meta_extra):
    """Pack all formations + metadata + precomputed geo masks into lossless CPN3 binary."""
    n = len(all_records)
    tables = {
        'instansi': [], 'jabatan': [], 'jabatan_kode': [], 'jenis': [],
        'pendidikan': sorted({p for r in all_records for p in r['pendidikan_list']}),
        'lokasi': sorted({r['lokasi_raw'] for r in all_records}),
        'jobdescs': sorted({r['jobdesc'] for r in all_records if r['jobdesc'] is not None}),
        'regions': [], 'req_items': [], 'req_lists': [], 'pend_lists': [],
    }
    tidx = {k: {v: i for i, v in enumerate(tables[k])} for k in ('instansi', 'jenis', 'pendidikan', 'lokasi', 'jobdescs')}
    tidx.update({k: {} for k in ('jab_pair', 'regions', 'req_items', 'req_lists', 'pend_lists', 'sal', 'usia')})
    sal_pairs, usia_pairs = [], []

    def intern(name, value, key=None):
        kk = value if key is None else key
        pos = tidx[name].get(kk)
        if pos is None:
            pos = len(tables[name])
            tidx[name][kk] = pos
            tables[name].append(value)
        return pos

    c_jab, c_jml, c_pl, c_lok, c_reg, c_jd, c_sal, c_req = ([] for _ in range(8))
    c_inst, c_jenis, c_usia, c_flg = bytearray(n), bytearray(n), bytearray(n), bytearray(n)

    for i, r in enumerate(all_records):
        jpair = (r['nama_jabatan'], r.get('jabatan_kode'))
        ji = tidx['jab_pair'].get(jpair)
        if ji is None:
            ji = len(tables['jabatan'])
            tidx['jab_pair'][jpair] = ji
            tables['jabatan'].append(r['nama_jabatan'])
            tables['jabatan_kode'].append(r.get('jabatan_kode'))
        c_jab.append(ji)
        c_jml.append(r['jumlah'])
        c_pl.append(intern('pend_lists', tuple(tidx['pendidikan'][p] for p in r['pendidikan_list'])))
        c_lok.append(tidx['lokasi'][r['lokasi_raw']])
        reg = r.get('region')
        c_reg.append(0xFFFF if reg is None else intern('regions', reg, json.dumps(reg, sort_keys=True, ensure_ascii=False)))
        c_jd.append(0xFFFF if r.get('jobdesc') is None else tidx['jobdescs'][r['jobdesc']])
        req_ids = tuple(intern('req_items', it, (it.get('nama'), bool(it.get('mandatory')), it.get('wajib_label')))
                        for it in (r.get('persyaratan') or []))
        c_req.append(intern('req_lists', list(req_ids), req_ids))
        sp = (-1 if r.get('penghasilan_min') is None else r['penghasilan_min'],
              -1 if r.get('penghasilan_max') is None else r['penghasilan_max'])
        si = tidx['sal'].get(sp)
        if si is None:
            si = len(sal_pairs); tidx['sal'][sp] = si; sal_pairs.append(sp)
        c_sal.append(si)
        up = (r.get('usia_min') or 0, r.get('usia_max') or 0)
        ui = tidx['usia'].get(up)
        if ui is None:
            ui = len(usia_pairs); tidx['usia'][up] = ui; usia_pairs.append(up)
        c_inst[i] = intern('instansi', r['instansi'])
        c_jenis[i] = intern('jenis', r['jenis_formasi'])
        c_usia[i] = ui
        c_flg[i] = (1 if r.get('is_butuh_str') else 0) | (2 if r.get('is_disabilitas') else 0) | (4 if r['id'] in ilkom_ids else 0)

    pend_lens = [len(pids) for pids in tables['pend_lists']]
    flat_pids = [pid for pids in tables['pend_lists'] for pid in pids]

    # Word-snapped front-coding for lokasi: lossless display + direct 4.6x smaller SIMD corpus search!
    loks = tables['lokasi']
    lok_pref, lok_sufs, prev_lok = bytearray(len(loks)), [], ''
    for i, s in enumerate(loks):
        lim, p = min(len(prev_lok), len(s), 255), 0
        while p < lim and prev_lok[p] == s[p]:
            p += 1
        if p > 0 and ((p < len(prev_lok) and is_ascii_alnum(prev_lok[p])) or (p < len(s) and is_ascii_alnum(s[p]))):
            while p > 0 and is_ascii_alnum(prev_lok[p - 1]):
                p -= 1
        lok_pref[i] = p
        lok_sufs.append(s[p:])
        prev_lok = s

    # Precompute geo bitmasks (only ~89 unique triples, ~3.8 KB deflated -> 0ms browser geo init!)
    locate, seg_cache, mask_map, mask_list = build_geo_locator(), {}, {}, []
    def intern_mask(t):
        idx = mask_map.get(t)
        if idx is None:
            idx = len(mask_list); mask_map[t] = idx; mask_list.append(t)
        return idx

    lok_mask = bytearray(len(loks))
    for i, s in enumerate(loks):
        lo = hi = isl = 0
        for seg in s.split(' | '):
            m = seg_cache.get(seg)
            if m is None:
                m = seg_cache[seg] = locate(seg)
            lo |= m[0]; hi |= m[1]; isl |= m[2]
        lok_mask[i] = intern_mask((lo, hi, isl))
    reg_mask = bytearray(intern_mask(locate(r.get('provinsi', '') if r else '')) for r in tables['regions'])
    if len(mask_list) > 255:
        raise ValueError(f'Too many geo masks: {len(mask_list)}')

    lok_suf_bytes = '\x00'.join(lok_sufs).encode('utf-8')
    pend_bytes = '\x00'.join(tables['pendidikan']).encode('utf-8')
    jd_bytes = '\x00'.join(tables['jobdescs']).encode('utf-8')
    meta_bytes = json.dumps({
        'instansi': tables['instansi'], 'jabatan': tables['jabatan'], 'jabatan_kode': tables['jabatan_kode'],
        'jenis': tables['jenis'], 'regions': tables['regions'],
        'req_items': tables['req_items'], 'req_lists': tables['req_lists'], **meta_extra,
        'referensi': json.loads((ROOT / 'data' / 'referensi.json').read_text(encoding='utf-8')),
        'instansi_info': json.loads((ROOT / 'data' / 'instansi.json').read_text(encoding='utf-8')),
        'snapshots': [json.loads((ROOT / 'data' / f).read_text(encoding='utf-8'))
                      for f in ('pelamar-2026-12-08.json', 'pelamar-2026-12-04.json', 'pelamar-langitcasn.json')],
        'logos': json.loads((ROOT / 'assets' / 'logos' / 'index.json').read_text(encoding='utf-8')),
        'jf_data': load_jf_data(),
        'skb_rules': json.loads((ROOT / 'skb-rules.json').read_text(encoding='utf-8')),
        'geo_regions': GEO_REGIONS,
        'geo_islands': [[name, aliases] for name, aliases, _ in GEO_ISLANDS],
    }, ensure_ascii=False, separators=(',', ':')).encode('utf-8')

    body = bytearray(64)
    def add_chunk(chunk):
        off = len(body)
        body.extend(chunk)
        rem = len(body) & 3
        if rem:
            body.extend(b'\x00' * (4 - rem))
        return off

    add_chunk(struct.pack(f'<{len(sal_pairs)}i', *(p[0] for p in sal_pairs)))
    add_chunk(struct.pack(f'<{len(sal_pairs)}i', *(p[1] for p in sal_pairs)))
    add_chunk(struct.pack(f'<{len(mask_list)}I', *(m[0] for m in mask_list)))
    add_chunk(struct.pack(f'<{len(flat_pids)}H', *flat_pids))
    for col in (c_jab, c_reg, c_jd, c_sal, c_req):
        add_chunk(struct.pack(f'<{n}H', *col))
    add_chunk(pack_u16_split(pend_lens))
    add_chunk(pack_u16_split(c_jml))
    add_chunk(pack_u16_split(c_pl))
    add_chunk(pack_u16_split(c_lok, delta=True))
    for col in (c_inst, c_jenis, c_usia, c_flg, bytes(p[0] for p in usia_pairs), bytes(p[1] for p in usia_pairs),
                bytes(m[1] for m in mask_list), bytes(m[2] for m in mask_list), lok_pref, lok_mask, reg_mask):
        add_chunk(col)
    lok_off = add_chunk(lok_suf_bytes)
    pend_off = add_chunk(pend_bytes)
    jd_off = add_chunk(jd_bytes)
    meta_off = add_chunk(meta_bytes)

    struct.pack_into('<16I', body, 0, n, len(pend_lens), len(flat_pids), len(sal_pairs), len(usia_pairs),
                     len(mask_list), len(tables['regions']), len(loks),
                     lok_off, len(lok_suf_bytes), pend_off, len(pend_bytes), jd_off, len(jd_bytes), meta_off, len(meta_bytes))
    comp = zlib.compress(bytes(body), 9)[2:-4]
    out = b'CPN3' + struct.pack('<2I', n, len(comp)) + pack_uuids_v4(all_records) + comp
    atomic_write(ROOT / 'data' / 'catalog.bin', out, binary=True)
    print(f'catalog.bin: {n:,} formasi, {len(tables["pendidikan"]):,} jurusan, {len(out):,} bytes ({len(out)/1024:.1f} KB)')


def unpack_catalog_bin(path):
    """Unpack an existing CPN3 catalog.bin into full lossless record dicts for offline repacking."""
    raw = path.read_bytes()
    if raw[:4] != b'CPN3':
        raise ValueError('Format catalog.bin tidak dikenal')
    n, comp_len = struct.unpack_from('<2I', raw, 4)
    uuid_len = n * 14 + (n * 10 + 7) // 8
    uuids = unpack_uuids_v4(raw, 12, n)
    body = zlib.decompress(raw[12 + uuid_len:12 + uuid_len + comp_len], -15)
    (_, n_pl, n_flat, n_sal, n_usia, n_mask, n_reg, n_lok,
     lok_off, lok_len, pend_off, pend_len_b, jd_off, jd_len_b, meta_off, meta_len) = struct.unpack_from('<16I', body, 0)
    off = 64
    def take(fmt, count):
        nonlocal off
        sz = struct.calcsize(f'<{count}{fmt}')
        vals = struct.unpack_from(f'<{count}{fmt}', body, off)
        off = (off + sz + 3) & ~3
        return vals
    def take_split(count, delta=False):
        nonlocal off
        vals = unpack_u16_split(body, off, count, delta)
        off = (off + count * 2 + 3) & ~3
        return vals

    sal_min, sal_max, _ = take('i', n_sal), take('i', n_sal), take('I', n_mask)
    pl_flat = take('H', n_flat)
    c_jab, c_reg, c_jd, c_sal, c_req = (take('H', n) for _ in range(5))
    pend_lens = take_split(n_pl)
    c_jml, c_pl, c_lok = take_split(n), take_split(n), take_split(n, delta=True)
    c_inst, c_jenis, c_usia, c_flg = (take('B', n) for _ in range(4))
    usia_min, usia_max = take('B', n_usia), take('B', n_usia)
    take('B', n_mask); take('B', n_mask)
    lok_pref = take('B', n_lok)
    loks = body[lok_off:lok_off + lok_len].decode('utf-8').split('\x00')
    for i in range(1, n_lok):
        if lok_pref[i]:
            loks[i] = loks[i - 1][:lok_pref[i]] + loks[i]
    pendidikan = body[pend_off:pend_off + pend_len_b].decode('utf-8').split('\x00')
    jobdescs = body[jd_off:jd_off + jd_len_b].decode('utf-8').split('\x00')
    meta = json.loads(body[meta_off:meta_off + meta_len].decode('utf-8'))
    req_lists = [[meta['req_items'][k] for k in ids] for ids in meta['req_lists']]
    pend_lists, pos = [], 0
    for ln in pend_lens:
        pend_lists.append([pendidikan[pl_flat[k]] for k in range(pos, pos + ln)])
        pos += ln
    recs, ilkom_ids = [], set()
    for i in range(n):
        if c_flg[i] & 4:
            ilkom_ids.add(uuids[i])
        si, ui = c_sal[i], c_usia[i]
        recs.append({
            'id': uuids[i], 'jabatan_kode': meta['jabatan_kode'][c_jab[i]], 'nama_jabatan': meta['jabatan'][c_jab[i]],
            'instansi': meta['instansi'][c_inst[i]], 'jenis_formasi': meta['jenis'][c_jenis[i]],
            'jumlah': c_jml[i], 'pendidikan_list': pend_lists[c_pl[i]], 'lokasi_raw': loks[c_lok[i]],
            'region': None if c_reg[i] == 0xFFFF else meta['regions'][c_reg[i]],
            'penghasilan_min': None if sal_min[si] < 0 else sal_min[si],
            'penghasilan_max': None if sal_max[si] < 0 else sal_max[si],
            'usia_min': usia_min[ui] or None, 'usia_max': usia_max[ui] or None,
            'is_butuh_str': bool(c_flg[i] & 1), 'is_disabilitas': bool(c_flg[i] & 2),
            'jobdesc': None if c_jd[i] == 0xFFFF else jobdescs[c_jd[i]],
            'persyaratan': req_lists[c_req[i]],
        })
    return recs, ilkom_ids, {'records_scanned': meta.get('records_scanned'), 'agency_capacity': meta.get('agency_capacity')}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skip-pelamar', action='store_true', help='jangan unduh statistik pelamar LangitCASN')
    parser.add_argument('--pack-only', type=Path, nargs='?', const=ROOT, help='kemas ulang data/catalog.bin dari berkas lokal')
    args = parser.parse_args()
    if args.pack_only is not None:
        recs, ilkom_ids, extra = unpack_catalog_bin(args.pack_only / 'data' / 'catalog.bin')
        return write_catalog_bin(recs, ilkom_ids, extra)

    response = fetch(API, HEADERS)
    if response.get('error') or not isinstance(response.get('data'), list):
        raise ValueError(f'Respons API tidak dikenal: {response.get("message")}')
    records = response['data']
    if len({r['id'] for r in records}) != len(records):
        raise ValueError('ID formasi ganda pada respons API.')

    current = ROOT / 'data' / 'formasi.json'
    old_catalog = json.loads(current.read_text(encoding='utf-8')) if current.exists() else {'records': []}
    previous = {r['id']: r for r in old_catalog['records']}
    cpns = [r for r in records if r['jenis_pengadaan'] == 'CPNS']
    all_converted = sorted((convert(r, previous) for r in cpns),
                           key=lambda r: (r['instansi'], r['nama_jabatan'], r['jenis_formasi'], r['lokasi_raw'], r['id']))
    match = [r for r in all_converted if DEGREE in [d.upper() for d in r['pendidikan_list']]]
    if not match:
        raise ValueError('Tidak ditemukan kecocokan jurusan eksplisit.')
    unmapped = sorted({r['lokasi_raw'] for r in match if r['region'] is None})
    if unmapped:
        raise ValueError('Wilayah belum terpetakan. Tambahkan ke PLACES:\n  ' + '\n  '.join(unmapped))

    capacity = Counter()
    for r in cpns:
        capacity[r['instansi']] += r['jumlah']
    now = datetime.now(timezone.utc).isoformat()
    write_json('formasi.json', {
        'source': API, 'official_source': OFFICIAL_PAGE, 'source_date': now, 'downloaded_at': now,
        'records_scanned': len(records), 'records': match, 'agency_capacity': dict(capacity),
    })
    if not args.skip_pelamar:
        write_json('pelamar-langitcasn.json', fetch(MIRROR + 'pelamar_snapshot.json', {'Accept': 'application/json'}))
    write_catalog_bin(all_converted, {r['id'] for r in match}, {'records_scanned': len(records), 'agency_capacity': dict(capacity)})
    ids = {r['id'] for r in match}
    print(f'{len(records):,} entri dibaca, {len(match):,} cocok, {sum(r["jumlah"] for r in match):,} kursi')
    print(f'Dibanding data sebelumnya: {sum(r["id"] not in previous for r in match)} baru, {sum(r["id"] not in ids for r in old_catalog["records"])} hilang')


if __name__ == '__main__':
    main()
