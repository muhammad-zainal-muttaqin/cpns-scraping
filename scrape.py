#!/usr/bin/env python3
"""Refresh the local S-1 Ilmu Komputer catalog from public LangitCASN files."""
import argparse
import json
import re
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
SOURCE = 'https://casn.reqolbi.my.id/data/'
DEGREE = 'S-1 ILMU KOMPUTER'


def download(filename):
    request = Request(SOURCE + filename, headers={'Accept': 'application/json'})
    with urlopen(request, timeout=90) as response:
        return json.load(response)


def write_json(filename, data):
    destination = ROOT / 'data' / filename
    destination.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False, mode='w', encoding='utf-8') as temp:
        json.dump(data, temp, ensure_ascii=False, separators=(',', ':'))
    path = Path(temp.name)
    path.chmod(0o644)
    path.replace(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    manifest = download('formasi.manifest.json')
    parts = manifest['parts']
    if not parts or any(not re.fullmatch(r'formasi\.part-\d+\.json', part) for part in parts):
        raise ValueError('Daftar bagian katalog berubah.')
    first_status = download('sync_status.json')
    with ThreadPoolExecutor(max_workers=3) as pool:
        chunks = list(pool.map(download, parts))
    status = download('sync_status.json')
    if first_status.get('payload_sha256') != status.get('payload_sha256') or manifest != download('formasi.manifest.json'):
        raise ValueError('Katalog berubah saat diunduh. Jalankan ulang.')
    snapshot = download('pelamar_snapshot.json')
    records = [record for chunk in chunks for record in chunk]
    if len(records) != manifest['total_records'] or len({r['id'] for r in records}) != len(records):
        raise ValueError('Jumlah atau ID katalog tidak sesuai manifest.')
    match = [r for r in records if r['jenis_pengadaan'] == 'CPNS'
             and DEGREE in [degree.strip().upper() for degree in r['pendidikan_list']]]
    if not match:
        raise ValueError('Tidak ditemukan kecocokan jurusan eksplisit.')
    keys = ('id', 'jabatan_kode', 'nama_jabatan', 'instansi', 'jenis_formasi', 'jumlah',
            'pendidikan_list', 'lokasi_raw', 'region', 'penghasilan_min', 'penghasilan_max',
            'usia_min', 'usia_max', 'is_butuh_str', 'is_disabilitas', 'jobdesc', 'persyaratan')
    match = [{key: record.get(key) for key in keys} for record in match]
    match.sort(key=lambda r: (r['instansi'], r['nama_jabatan'], r['jenis_formasi'], r['lokasi_raw'], r['id']))
    capacity = Counter()
    for record in records:
        if record['jenis_pengadaan'] == 'CPNS':
            capacity[record['instansi']] += record['jumlah']
    write_json('formasi.json', {
        'source': SOURCE, 'official_source': status.get('source_url'),
        'source_date': status.get('last_scraped_at'), 'downloaded_at': datetime.now(timezone.utc).isoformat(),
        'records_scanned': len(records), 'records': match,
        'agency_capacity': dict(capacity),
    })
    write_json('pelamar-langitcasn.json', snapshot)
    print(f'{len(records):,} entri dibaca, {len(match):,} cocok, {sum(r["jumlah"] for r in match):,} kursi')
    print(Counter(r['jenis_formasi'] for r in match))


if __name__ == '__main__':
    main()
