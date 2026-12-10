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
    'Origin': 'https://sscasn.bkn.go.id',
    'Referer': 'https://sscasn.bkn.go.id/',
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


def fetch(url, headers):
    with urlopen(Request(url, headers=headers), timeout=180) as response:
        return json.load(response)


def atomic_write(path, data, binary=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    mode = 'wb' if binary else 'w'
    kw = {} if binary else {'encoding': 'utf-8'}
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode=mode, **kw) as tmp:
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
    if parts and parts[0].isdigit():
        parts = parts[1:]
    return ' | '.join(parts)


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
    place = old['region'] if old and old.get('region') else region(lokasi, raw['instansi'])
    return {
        'id': raw['id'], 'jabatan_kode': raw['jabatan_kode'], 'nama_jabatan': raw['nama_jabatan'],
        'instansi': raw['instansi'], 'jenis_formasi': raw['jenis_formasi'], 'jumlah': raw['jumlah'],
        'pendidikan_list': split_list(raw['nama_pendidikan']), 'lokasi_raw': lokasi, 'region': place,
        'penghasilan_min': raw.get('penghasilan_min'), 'penghasilan_max': raw.get('penghasilan_max'),
        'usia_min': raw.get('usia_min'), 'usia_max': raw.get('usia_max'),
        'is_butuh_str': raw.get('is_butuh_str') == '1', 'is_disabilitas': raw.get('is_disabilitas') == '1',
        'jobdesc': raw.get('jobdesc'), 'persyaratan': requirements(raw),
    }


def load_jf_data():
    src = json.loads((ROOT / 'jf-tunjangan.json').read_text(encoding='utf-8'))
    return {
        e['name'].upper(): {
            'perpres': e.get('perpres'), 'url': e.get('url'),
            'levels': {k: v for k, v in (e.get('levels') or {}).items() if k in JF_LEVELS and isinstance(v, int)},
            'note': e.get('public') or '', 'bkn': e.get('bkn'),
        }
        for e in src
    }


def write_catalog_bin(all_records, ilkom_ids, meta_extra):
    """Pack all formations + metadata into one lossless columnar binary file (CPN2 + deflate-raw)."""
    n = len(all_records)
    # Pre-sort large string tables so deflate achieves better dictionary sharing and #prodi is sorted.
    tables = {
        'instansi': [], 'jabatan': [], 'jabatan_kode': [], 'jenis': [],
        'pendidikan': sorted({p for r in all_records for p in r['pendidikan_list']}),
        'lokasi': sorted({r['lokasi_raw'] for r in all_records}),
        'jobdescs': sorted({r['jobdesc'] for r in all_records if r['jobdesc'] is not None}),
        'regions': [], 'req_lists': [], 'pend_lists': [],
    }
    tidx = {k: {v: i for i, v in enumerate(vals)} for k, vals in tables.items() if k not in ('jabatan_kode', 'pend_lists', 'regions', 'req_lists')}
    tidx.update({'jab_pair': {}, 'regions': {}, 'req_lists': {}, 'pend_lists': {}, 'sal': {}, 'usia': {}})
    sal_pairs, usia_pairs = [], []

    def intern(name, value, key=None):
        kk = value if key is None else key
        pos = tidx[name].get(kk)
        if pos is None:
            pos = len(tables[name])
            tidx[name][kk] = pos
            tables[name].append(value)
        return pos

    uuids = bytearray(n * 16)
    c_jab, c_jml, c_pl, c_lok = bytearray(n * 2), bytearray(n * 2), bytearray(n * 2), bytearray(n * 2)
    c_reg, c_jd, c_sal, c_req = bytearray(n * 2), bytearray(n * 2), bytearray(n * 2), bytearray(n * 2)
    c_inst, c_jenis, c_usia, c_flg = bytearray(n), bytearray(n), bytearray(n), bytearray(n)

    for i, r in enumerate(all_records):
        uuids[i * 16:(i + 1) * 16] = bytes.fromhex(r['id'].replace('-', ''))
        jpair = (r['nama_jabatan'], r.get('jabatan_kode'))
        ji = tidx['jab_pair'].get(jpair)
        if ji is None:
            ji = len(tables['jabatan'])
            tidx['jab_pair'][jpair] = ji
            tables['jabatan'].append(r['nama_jabatan'])
            tables['jabatan_kode'].append(r.get('jabatan_kode'))
        ii = intern('instansi', r['instansi'])
        jei = intern('jenis', r['jenis_formasi'])
        pids = tuple(tidx['pendidikan'][p] for p in r['pendidikan_list'])
        pli = intern('pend_lists', pids)
        li = tidx['lokasi'][r['lokasi_raw']]
        reg = r.get('region')
        ri = 0xFFFF if reg is None else intern('regions', reg, json.dumps(reg, sort_keys=True, ensure_ascii=False))
        jdi = 0xFFFF if r.get('jobdesc') is None else tidx['jobdescs'][r['jobdesc']]
        req = r.get('persyaratan') or []
        rqi = intern('req_lists', req, json.dumps(req, sort_keys=True, ensure_ascii=False))
        sp = (-1 if r.get('penghasilan_min') is None else r['penghasilan_min'],
              -1 if r.get('penghasilan_max') is None else r['penghasilan_max'])
        si = tidx['sal'].get(sp)
        if si is None:
            si = len(sal_pairs)
            tidx['sal'][sp] = si
            sal_pairs.append(sp)
        up = (r.get('usia_min') or 0, r.get('usia_max') or 0)
        ui = tidx['usia'].get(up)
        if ui is None:
            ui = len(usia_pairs)
            tidx['usia'][up] = ui
            usia_pairs.append(up)
        flg = (1 if r.get('is_butuh_str') else 0) | (2 if r.get('is_disabilitas') else 0) | (4 if r['id'] in ilkom_ids else 0)

        struct.pack_into('<H', c_jab, i * 2, ji)
        struct.pack_into('<H', c_jml, i * 2, r['jumlah'])
        struct.pack_into('<H', c_pl, i * 2, pli)
        struct.pack_into('<H', c_lok, i * 2, li)
        struct.pack_into('<H', c_reg, i * 2, ri)
        struct.pack_into('<H', c_jd, i * 2, jdi)
        struct.pack_into('<H', c_sal, i * 2, si)
        struct.pack_into('<H', c_req, i * 2, rqi)
        c_inst[i], c_jenis[i], c_usia[i], c_flg[i] = ii, jei, ui, flg

    pl_off = bytearray((len(tables['pend_lists']) + 1) * 4)
    flat_pids = []
    for i, pids in enumerate(tables['pend_lists']):
        struct.pack_into('<I', pl_off, i * 4, len(flat_pids))
        flat_pids.extend(pids)
    struct.pack_into('<I', pl_off, len(tables['pend_lists']) * 4, len(flat_pids))

    # Front-code sorted lokasi (char-prefix length + NUL-joined suffixes): 4.6x smaller raw, faster inflate & decode!
    loks = tables['lokasi']
    lok_pref = bytearray(len(loks))
    lok_sufs = []
    prev_lok = ''
    for i, s in enumerate(loks):
        p = 0
        lim = min(len(prev_lok), len(s), 255)
        while p < lim and prev_lok[p] == s[p]:
            p += 1
        lok_pref[i] = p
        lok_sufs.append(s[p:])
        prev_lok = s
    lok_suf_bytes = '\x00'.join(lok_sufs).encode('utf-8')

    meta_bytes = json.dumps({
        'instansi': tables['instansi'], 'jabatan': tables['jabatan'], 'jabatan_kode': tables['jabatan_kode'],
        'jenis': tables['jenis'], 'pendidikan': tables['pendidikan'],
        'regions': tables['regions'], 'jobdescs': tables['jobdescs'], 'req_lists': tables['req_lists'],
        **meta_extra,
        'referensi': json.loads((ROOT / 'data' / 'referensi.json').read_text(encoding='utf-8')),
        'instansi_info': json.loads((ROOT / 'data' / 'instansi.json').read_text(encoding='utf-8')),
        'snapshots': [json.loads((ROOT / 'data' / f).read_text(encoding='utf-8'))
                      for f in ('pelamar-2026-12-08.json', 'pelamar-2026-12-04.json', 'pelamar-langitcasn.json')],
        'logos': json.loads((ROOT / 'assets' / 'logos' / 'index.json').read_text(encoding='utf-8')),
        'jf_data': load_jf_data(),
        'skb_rules': json.loads((ROOT / 'skb-rules.json').read_text(encoding='utf-8')),
    }, ensure_ascii=False, separators=(',', ':')).encode('utf-8')

    body = bytearray(40)
    def append_aligned(chunk):
        body.extend(chunk)
        rem = len(body) & 3
        if rem:
            body.extend(b'\x00' * (4 - rem))

    append_aligned(struct.pack(f'<{len(sal_pairs)}i', *(p[0] for p in sal_pairs)))
    append_aligned(struct.pack(f'<{len(sal_pairs)}i', *(p[1] for p in sal_pairs)))
    append_aligned(pl_off)
    append_aligned(struct.pack(f'<{len(flat_pids)}H', *flat_pids))
    for col in (c_jab, c_jml, c_pl, c_lok, c_reg, c_jd, c_sal, c_req, c_inst, c_jenis, c_usia, c_flg):
        append_aligned(col)
    append_aligned(bytes(p[0] for p in usia_pairs))
    append_aligned(bytes(p[1] for p in usia_pairs))
    append_aligned(lok_pref)
    lok_suf_off = len(body)
    append_aligned(lok_suf_bytes)
    meta_off = len(body)
    body.extend(meta_bytes)

    struct.pack_into('<10I', body, 0, n, len(tables['pend_lists']), len(flat_pids),
                     len(sal_pairs), len(usia_pairs), meta_off, len(meta_bytes),
                     len(loks), lok_suf_off, len(lok_suf_bytes))
    comp = zlib.compress(bytes(body), 9)[2:-4]  # deflate-raw
    out = b'CPN2' + struct.pack('<2I', n, len(comp)) + bytes(uuids) + comp
    dest = ROOT / 'data' / 'catalog.bin'
    atomic_write(dest, out, binary=True)
    print(f'catalog.bin: {n:,} formasi, {len(tables["pendidikan"]):,} jurusan, {len(out):,} bytes ({len(out)/1024:.1f} KB)')


def unpack_catalog_bin(path):
    """Unpack an existing CPN2 catalog.bin into full lossless record dicts for offline metadata repacking."""
    raw = path.read_bytes()
    if raw[:4] != b'CPN2':
        raise ValueError('Format catalog.bin tidak dikenal')
    n, comp_len = struct.unpack_from('<2I', raw, 4)
    uuids = raw[12:12 + n * 16]
    body = zlib.decompress(raw[12 + n * 16:12 + n * 16 + comp_len], -15)
    _, n_pl, n_flat, n_sal, n_usia, meta_off, meta_len, n_lok, lok_off, lok_len = struct.unpack_from('<10I', body, 0)
    off = 40
    def take(fmt, count):
        nonlocal off
        sz = struct.calcsize(f'<{count}{fmt}')
        vals = struct.unpack_from(f'<{count}{fmt}', body, off)
        off = (off + sz + 3) & ~3
        return vals
    sal_min, sal_max = take('i', n_sal), take('i', n_sal)
    pl_off, pl_flat = take('I', n_pl + 1), take('H', n_flat)
    c_jab, c_jml, c_pl, c_lok = take('H', n), take('H', n), take('H', n), take('H', n)
    c_reg, c_jd, c_sal, c_req = take('H', n), take('H', n), take('H', n), take('H', n)
    c_inst, c_jenis, c_usia, c_flg = take('B', n), take('B', n), take('B', n), take('B', n)
    usia_min, usia_max, lok_pref = take('B', n_usia), take('B', n_usia), take('B', n_lok)
    loks = body[lok_off:lok_off + lok_len].decode('utf-8').split('\x00')
    for i in range(1, n_lok):
        if lok_pref[i]:
            loks[i] = loks[i - 1][:lok_pref[i]] + loks[i]
    meta = json.loads(body[meta_off:meta_off + meta_len].decode('utf-8'))
    pend_lists = [[meta['pendidikan'][pl_flat[k]] for k in range(pl_off[p], pl_off[p + 1])] for p in range(n_pl)]
    recs, ilkom_ids = [], set()
    for i in range(n):
        hx = uuids[i * 16:(i + 1) * 16].hex()
        rid = f'{hx[:8]}-{hx[8:12]}-{hx[12:16]}-{hx[16:20]}-{hx[20:]}'
        if c_flg[i] & 4:
            ilkom_ids.add(rid)
        si, ui = c_sal[i], c_usia[i]
        recs.append({
            'id': rid, 'jabatan_kode': meta['jabatan_kode'][c_jab[i]], 'nama_jabatan': meta['jabatan'][c_jab[i]],
            'instansi': meta['instansi'][c_inst[i]], 'jenis_formasi': meta['jenis'][c_jenis[i]],
            'jumlah': c_jml[i], 'pendidikan_list': pend_lists[c_pl[i]], 'lokasi_raw': loks[c_lok[i]],
            'region': None if c_reg[i] == 0xFFFF else meta['regions'][c_reg[i]],
            'penghasilan_min': None if sal_min[si] < 0 else sal_min[si],
            'penghasilan_max': None if sal_max[si] < 0 else sal_max[si],
            'usia_min': usia_min[ui] or None, 'usia_max': usia_max[ui] or None,
            'is_butuh_str': bool(c_flg[i] & 1), 'is_disabilitas': bool(c_flg[i] & 2),
            'jobdesc': None if c_jd[i] == 0xFFFF else meta['jobdescs'][c_jd[i]],
            'persyaratan': meta['req_lists'][c_req[i]],
        })
    return recs, ilkom_ids, {'records_scanned': meta.get('records_scanned'), 'agency_capacity': meta.get('agency_capacity')}


def pack_from_local(src_root):
    bin_path = src_root / 'data' / 'catalog.bin'
    recs, ilkom_ids, extra = unpack_catalog_bin(bin_path)
    write_catalog_bin(recs, ilkom_ids, extra)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skip-pelamar', action='store_true', help='jangan unduh statistik pelamar LangitCASN')
    parser.add_argument('--pack-only', type=Path, nargs='?', const=ROOT, help='kemas ulang data/catalog.bin dari berkas JSON lokal')
    args = parser.parse_args()
    if args.pack_only is not None:
        return pack_from_local(args.pack_only)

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
    catalog = {
        'source': API, 'official_source': OFFICIAL_PAGE, 'source_date': now, 'downloaded_at': now,
        'records_scanned': len(records), 'records': match, 'agency_capacity': dict(capacity),
    }
    write_json('formasi.json', catalog)
    if not args.skip_pelamar:
        write_json('pelamar-langitcasn.json', fetch(MIRROR + 'pelamar_snapshot.json', {'Accept': 'application/json'}))
    write_catalog_bin(all_converted, {r['id'] for r in match}, {
        'records_scanned': len(records), 'agency_capacity': dict(capacity),
    })

    ids = {r['id'] for r in match}
    added = [r for r in match if r['id'] not in previous]
    removed = [r for r in old_catalog['records'] if r['id'] not in ids]
    print(f'{len(records):,} entri dibaca, {len(match):,} cocok, {sum(r["jumlah"] for r in match):,} kursi')
    print(f'Dibanding data sebelumnya: {len(added)} baru, {len(removed)} hilang')


if __name__ == '__main__':
    main()
