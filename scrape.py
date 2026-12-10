#!/usr/bin/env python3
"""Refresh the local S-1 Ilmu Komputer catalog from the official SSCASN API."""
import argparse
import json
import re
import tempfile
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
# The API rejects requests that do not look like they come from the SSCASN page.
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/131.0 Safari/537.36',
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
# Spellings that appear in SSCASN location strings, checked longest first.
PROVINCE_ALIASES = {
    **{name.upper(): pid for pid, name in PROVINCES.items()},
    'KEPULAUAN BANGKA BELITUNG': 'babel', 'BANGKA BELITUNG': 'babel',
    'DAERAH ISTIMEWA YOGYAKARTA': 'diy', 'D.I. YOGYAKARTA': 'diy', 'DKI JAKARTA': 'jakarta',
}
# Institutions and cities whose province the location string does not spell out.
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
# Words that mark a unit outside the head office, so a missing province is an error, not "pusat".
REGIONAL_UNIT = re.compile(r'\b(UNIVERSITAS|INSTITUT|POLITEKNIK|AKADEMI|SEKOLAH|SMA|SMK|BALAI|UPT|'
                           r'KANTOR WILAYAH|LEMBAGA LAYANAN)\b')
# Kabupaten/kota names (BPS codes, Papua split per UU 2022) for locations that name only a city.
KABKOTA = {k: v for k, v in json.loads((ROOT / 'kabkota.json').read_text(encoding='utf-8')).items() if k != 'BANJAR'}
SORTED_KABKOTA = tuple((re.compile(r'\b' + re.escape(name) + r'\b'), pid, name)
                       for name, pid in sorted(KABKOTA.items(), key=lambda kv: len(kv[0]), reverse=True))
# Units whose location string names neither a province nor a city (universities, parks, balai).
UNIT_LOKASI = json.loads((ROOT / 'unit-lokasi.json').read_text(encoding='utf-8'))
SORTED_UNITS = tuple(sorted(UNIT_LOKASI.items(), key=lambda kv: len(kv[0]), reverse=True))
# Kemenimipas numbers its UPT/Kanwil groups without naming places; placement is set after passing.
PENDING_UNIT = re.compile(r'UPT IMIGRASI DAN PEMASYARAKATAN \d+|KANTOR WILAYAH IMIGRASI DAN PEMASYARAKATAN \d+|KEMENTERIAN HUKUM - KANTOR WILAYAH$')
SNT_REGION = re.compile(r'SEKOLAH NASIONAL TERINTEGRASI REGIONAL (I{1,3}V?|IV)(?![A-Z])')
SNT_REGIONS = {
    'I': ('Regional I (Sumatera)', ['Aceh', 'Sumatera Utara', 'Riau', 'Jambi', 'Sumatera Barat', 'Lampung', 'Kepulauan Bangka Belitung']),
    'II': ('Regional II (Jawa dan Kalimantan)', ['Jawa Barat', 'Banten', 'Jawa Tengah', 'Jawa Timur', 'Kalimantan Timur', 'Kalimantan Utara', 'Kalimantan Barat']),
    'III': ('Regional III (Sulawesi)', ['Sulawesi Selatan', 'Gorontalo', 'Sulawesi Tengah', 'Sulawesi Utara', 'Sulawesi Tenggara']),
    'IV': ('Regional IV (Nusa Tenggara, Maluku, Papua)', ['Nusa Tenggara Timur', 'Maluku Utara', 'Papua Selatan']),
}
SORTED_PLACES = tuple((key, PLACES[key]) for key in sorted(PLACES, key=len, reverse=True))
SORTED_PROVINCE_ALIASES = tuple(
    (re.compile(r'\b' + re.escape(alias) + r'\b'), PROVINCE_ALIASES[alias])
    for alias in sorted(PROVINCE_ALIASES, key=len, reverse=True)
)


def fetch(url, headers):
    with urlopen(Request(url, headers=headers), timeout=180) as response:
        return json.load(response)


def write_json(filename, data):
    destination = ROOT / 'data' / filename
    destination.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False, mode='w', encoding='utf-8') as temp:
        json.dump(data, temp, ensure_ascii=False, separators=(',', ':'))
    path = Path(temp.name)
    path.chmod(0o644)
    path.replace(destination)


def split_list(value):
    return [part.strip() for part in (value or '').split('|') if part.strip()]


def location(raw):
    # Some agencies prefix the location with a numeric unit code: "6151 | Universitas Mataram | ...".
    parts = split_list(raw)
    if parts and parts[0].isdigit():
        parts = parts[1:]
    return ' | '.join(parts)


def region(lokasi, instansi):
    text = lokasi.upper()
    for key, (pid, city) in SORTED_PLACES:
        if key in text:
            return {'scope': 'Daerah / UPT', 'provinsi_id': pid, 'provinsi': PROVINCES[pid],
                    'kab_kota': city, 'parse_confidence': 'exact'}
    for pattern, pid in SORTED_PROVINCE_ALIASES:
        if pattern.search(text):
            return {'scope': 'Daerah / UPT', 'provinsi_id': pid, 'provinsi': PROVINCES[pid],
                    'kab_kota': f'Wilayah {PROVINCES[pid]}', 'parse_confidence': 'exact'}
    if PENDING_UNIT.search(text):
        return {'scope': 'Penempatan setelah lulus', 'provinsi_id': 'menyusul',
                'provinsi': 'Ditetapkan setelah kelulusan', 'kab_kota': 'Diumumkan instansi setelah lulus',
                'parse_confidence': 'official_pending'}
    regional = SNT_REGION.search(text)
    if regional:
        name, cover = SNT_REGIONS[regional.group(1)]
        return {'scope': 'Lintas provinsi', 'provinsi_id': 'regional', 'provinsi': f'Lintas provinsi · {name}',
                'kab_kota': 'Lokasi sekolah sesuai penetapan', 'cakupan': cover, 'parse_confidence': 'regional'}
    # Most specific segment first: "RSUP Dr. M. Djamil Padang | RSUD Tarempa" is in Anambas, not Padang.
    segments = [seg.strip() for seg in text.split('|')][::-1]
    for key, unit in ((k, u) for seg in segments for k, u in SORTED_UNITS if k in seg):
            place = {'scope': 'Daerah / UPT', 'provinsi_id': unit[0], 'provinsi': PROVINCES[unit[0]],
                     'kab_kota': unit[1], 'parse_confidence': 'unit'}
            if len(unit) > 2:
                place['cakupan'] = unit[2]
            return place
    for pattern, pid, name in ((p, i, n) for seg in segments for p, i, n in SORTED_KABKOTA if p.search(seg)):
            return {'scope': 'Daerah / UPT', 'provinsi_id': pid, 'provinsi': PROVINCES[pid],
                    'kab_kota': name.title(), 'parse_confidence': 'kabkota'}
    # Head-office directorates (e.g. "Direktorat Sekolah Dasar") are not schools.
    if REGIONAL_UNIT.search(re.sub(r'(SUB)?DIREKTORAT[^|]*', '', text).replace(instansi.upper(), '')):
        return None
    return {'scope': 'Kantor Pusat', 'provinsi_id': 'pusat', 'provinsi': 'Kantor Pusat / Nasional',
            'kab_kota': 'Pusat (Umumnya Jabodetabek)', 'parse_confidence': 'inferred_central'}


def compact_catalog(catalog):
    """Build a lossless deduplicated catalog representation for fast browser loading."""
    tables = {k: [] for k in ('instansi', 'jabatan', 'jenis', 'pendidikan', 'pendidikan_lists', 'regions', 'jobdescs', 'persyaratan_lists')}
    idx = {k: {} for k in tables}

    def intern(name, value, key=None):
        k = value if key is None else key
        pos = idx[name].get(k)
        if pos is None:
            pos = len(tables[name])
            idx[name][k] = pos
            tables[name].append(value)
        return pos

    rows = []
    for r in catalog['records']:
        pend_ids = [intern('pendidikan', p) for p in r['pendidikan_list']]
        pend_list_i = intern('pendidikan_lists', pend_ids, tuple(pend_ids))
        reg = r.get('region')
        reg_i = -1 if reg is None else intern('regions', reg, json.dumps(reg, sort_keys=True, ensure_ascii=False))
        jd = r.get('jobdesc')
        jd_i = -1 if jd is None else intern('jobdescs', jd)
        req = r.get('persyaratan') or []
        req_i = intern('persyaratan_lists', req, json.dumps(req, sort_keys=True, ensure_ascii=False))
        flags = (1 if r.get('is_butuh_str') else 0) | (2 if r.get('is_disabilitas') else 0)
        rows.append([
            r['id'], r.get('jabatan_kode'), intern('jabatan', r['nama_jabatan']),
            intern('instansi', r['instansi']), intern('jenis', r['jenis_formasi']),
            r['jumlah'], pend_list_i, r['lokasi_raw'], reg_i,
            r.get('penghasilan_min'), r.get('penghasilan_max'),
            r.get('usia_min'), r.get('usia_max'), flags, jd_i, req_i,
        ])
    return {
        'v': 1, 'source': catalog.get('source'), 'official_source': catalog.get('official_source'),
        'source_date': catalog.get('source_date'), 'downloaded_at': catalog.get('downloaded_at'),
        'records_scanned': catalog.get('records_scanned'), 'agency_capacity': catalog.get('agency_capacity'),
        'tables': tables, 'records': rows,
    }


# SSCASN asks every disability applicant for these, but the API does not list them per formation.
DISABILITY_DOCUMENTS = ('Surat Keterangan Disabilitas dari Unit Kesehatan Pemerintah + Surat Disabilitas',
                        'Link Video Disabilitas')


def requirements(raw):
    items = [{'nama': item['nama'], 'mandatory': bool(item.get('mandatory')),
              'wajib_label': 'Wajib' if item.get('mandatory') else None}
             for item in raw.get('persyaratan') or []]
    if raw['jenis_formasi'] == 'PENYANDANG DISABILITAS':
        listed = {item['nama'] for item in items}
        items += [{'nama': name, 'mandatory': True,
                   'wajib_label': 'Wajib bagi pelamar formasi PENYANDANG DISABILITAS'}
                  for name in DISABILITY_DOCUMENTS if name not in listed]
    return items


def convert(raw, previous):
    lokasi = location(raw['lokasi_formasi'])
    old = previous.get(raw['id'])
    # Keep the province already assigned to a known entry so filters stay stable between refreshes.
    place = old['region'] if old and old.get('region') else region(lokasi, raw['instansi'])
    return {
        'id': raw['id'], 'jabatan_kode': raw['jabatan_kode'], 'nama_jabatan': raw['nama_jabatan'],
        'instansi': raw['instansi'], 'jenis_formasi': raw['jenis_formasi'], 'jumlah': raw['jumlah'],
        'pendidikan_list': split_list(raw['nama_pendidikan']), 'lokasi_raw': lokasi, 'region': place,
        'penghasilan_min': raw.get('penghasilan_min'), 'penghasilan_max': raw.get('penghasilan_max'),
        'usia_min': raw.get('usia_min'), 'usia_max': raw.get('usia_max'),
        'is_butuh_str': raw.get('is_butuh_str') == '1', 'is_disabilitas': raw.get('is_disabilitas') == '1',
        'jobdesc': raw.get('jobdesc'),
        'persyaratan': requirements(raw),
    }


def write_all(records):
    """Every CPNS formation, all degrees: one small index plus one compact file per agency (loaded on demand)."""
    out = ROOT / 'data' / 'semua'
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.json'):
        old.unlink()
    rows = [r for r in records if r['jenis_pengadaan'] == 'CPNS']
    converted = []
    for raw in rows:
        lokasi = location(raw['lokasi_formasi'])
        rec = convert({**raw}, {})
        rec['region'] = region(lokasi, raw['instansi'])
        converted.append(rec)
    agencies = sorted({r['instansi'] for r in converted})
    groups = {k: {} for k in ('jabatan', 'jurusan', 'provinsi', 'jalur')}
    index_agencies = []
    for i, name in enumerate(agencies):
        items = sorted((r for r in converted if r['instansi'] == name),
                       key=lambda r: (r['nama_jabatan'], r['jenis_formasi'], r['lokasi_raw'], r['id']))
        compact = compact_catalog({'records': items})
        (out / f'{i}.json').write_text(json.dumps(compact, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        index_agencies.append([name, len(items), sum(r['jumlah'] for r in items)])
        for r in items:
            keys = {
                'jabatan': [r['nama_jabatan']],
                'jurusan': r['pendidikan_list'] or ['Tidak tercantum'],
                'provinsi': [(r['region'] or {}).get('provinsi') or 'Belum terpetakan'],
                'jalur': [r['jenis_formasi']],
            }
            for mode, names in keys.items():
                for key in set(names):
                    g = groups[mode].setdefault(key, [0, 0, set()])
                    g[0] += 1
                    g[1] += r['jumlah']
                    g[2].add(i)
    index = {
        'v': 1, 'source': API, 'official_source': OFFICIAL_PAGE,
        'source_date': datetime.now(timezone.utc).isoformat(),
        'formasi': len(converted), 'kursi': sum(r['jumlah'] for r in converted),
        'agencies': index_agencies,
        'groups': {mode: sorted([[k, v[0], v[1], sorted(v[2])] for k, v in g.items()], key=lambda x: -x[2])
                   for mode, g in groups.items()},
    }
    (out / 'index.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Semua jurusan: {len(converted):,} formasi, {len(agencies)} instansi, '
          f'{len(groups["jurusan"]):,} jurusan')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skip-pelamar', action='store_true', help='jangan unduh statistik pelamar LangitCASN')
    args = parser.parse_args()

    response = fetch(API, HEADERS)
    if response.get('error') or not isinstance(response.get('data'), list):
        raise ValueError(f'Respons API tidak dikenal: {response.get("message")}')
    records = response['data']
    if len({r['id'] for r in records}) != len(records):
        raise ValueError('ID formasi ganda pada respons API.')

    current = ROOT / 'data' / 'formasi.json'
    old_catalog = json.loads(current.read_text(encoding='utf-8')) if current.exists() else {'records': []}
    previous = {r['id']: r for r in old_catalog['records']}

    raw_match = [r for r in records if r['jenis_pengadaan'] == 'CPNS'
                 and DEGREE in [degree.upper() for degree in split_list(r['nama_pendidikan'])]]
    if not raw_match:
        raise ValueError('Tidak ditemukan kecocokan jurusan eksplisit.')
    match = [convert(r, previous) for r in raw_match]
    unmapped = sorted({r['lokasi_raw'] for r in match if r['region'] is None})
    if unmapped:
        raise ValueError('Wilayah belum terpetakan. Tambahkan ke PLACES:\n  ' + '\n  '.join(unmapped))
    match.sort(key=lambda r: (r['instansi'], r['nama_jabatan'], r['jenis_formasi'], r['lokasi_raw'], r['id']))

    capacity = Counter()
    for record in records:
        if record['jenis_pengadaan'] == 'CPNS':
            capacity[record['instansi']] += record['jumlah']
    now = datetime.now(timezone.utc).isoformat()
    catalog = {
        'source': API, 'official_source': OFFICIAL_PAGE, 'source_date': now, 'downloaded_at': now,
        'records_scanned': len(records), 'records': match, 'agency_capacity': dict(capacity),
    }
    write_json('formasi.json', catalog)
    write_all(records)
    write_json('formasi-compact.json', compact_catalog(catalog))
    if not args.skip_pelamar:
        write_json('pelamar-langitcasn.json', fetch(MIRROR + 'pelamar_snapshot.json', {'Accept': 'application/json'}))

    ids = {r['id'] for r in match}
    added = [r for r in match if r['id'] not in previous]
    removed = [r for r in old_catalog['records'] if r['id'] not in ids]
    print(f'{len(records):,} entri dibaca, {len(match):,} cocok, {sum(r["jumlah"] for r in match):,} kursi')
    print(f'Dibanding data sebelumnya: {len(added)} baru, {len(removed)} hilang')
    for r in added:
        print(f'  + {r["instansi"]} | {r["nama_jabatan"]} | {r["jenis_formasi"]} | {r["jumlah"]} | {r["lokasi_raw"]}')
    for r in removed:
        print(f'  - {r["instansi"]} | {r["nama_jabatan"]} | {r["jenis_formasi"]} | {r["jumlah"]} | {r["lokasi_raw"]}')
    print(Counter(r['jenis_formasi'] for r in match))


if __name__ == '__main__':
    main()
