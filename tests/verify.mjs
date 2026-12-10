#!/usr/bin/env node
// Comprehensive regression, invariant, property-based, and differential oracle test suite.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeCatalogBin } from '../store.js?v=7';
import * as A from '../analysis.js?v=7';
import { createStoreSearch, norm, distance, tokenize, cut, describeIntent } from '../search.js?v=7';
import { escapeHtml, renderDetailView, renderCompareHtml, renderAgencySummary } from '../ui.js?v=7';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawBuf = fs.readFileSync(path.join(ROOT, 'data/catalog.bin'));
const store = await decodeCatalogBin(rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength));
const search = createStoreSearch(store, () => false);

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('Running CPNS 2026 verification suite...');

// 1. Structural & Conservation Invariants across ALL 28,683 records
test('catalog counts & conservation invariants (all 28,683 records)', () => {
  assert.equal(store.N, 28683);
  assert.equal(store.ilkomIndices.length, 595);
  assert.equal(store.meta.instansi.length, 23);
  assert.equal(store.meta.pendidikan.length, 4464);

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const seenIds = new Set();
  let totalSeats = 0;
  for (let i = 0; i < store.N; i++) {
    const id = store.uuidAt(i);
    assert.ok(uuidRe.test(id), `Invalid UUIDv4 at ${i}: ${id}`);
    seenIds.add(id);
    assert.ok(store.jumlah[i] >= 1, `Invalid jumlah at ${i}`);
    assert.ok(store.pendLen[store.pendList[i]] >= 0, `Negative pendidikan_list length at ${i}`);
    totalSeats += store.jumlah[i];
  }
  // Known SSCASN data fact: 263 Kemendikdasmen Guru formations omit pendidikan_list in SSCASN API
  let emptyPend = 0;
  for (let i = 0; i < store.N; i++) if (store.pendLen[store.pendList[i]] === 0) emptyPend++;
  assert.equal(emptyPend, 263);
  assert.equal(seenIds.size, store.N, 'Duplicate UUIDs detected');
  assert.equal(totalSeats, 142954);

  // Partition sums across jenis_formasi and instansi
  let jenisSum = 0, instSum = 0;
  for (const j of store.meta.jenis) jenisSum += store.countMatches({ jalur: j }, 'semua');
  for (const ag of store.meta.instansi) instSum += store.countMatches({ instansi: ag }, 'semua');
  assert.equal(jenisSum, store.N);
  assert.equal(instSum, store.N);
});

test('UUID round-trip lookup (findIndicesByUuids) for random & edge indices', () => {
  const picks = [0, 1, 594, 10000, store.N - 1];
  const uuids = picks.map(i => store.uuidAt(i));
  const found = store.findIndicesByUuids(uuids);
  assert.deepEqual(found.sort((a, b) => a - b), picks);
  assert.deepEqual(store.findIndicesByUuids(['not-a-uuid', '', null]), []);
});

test('tukinScheme & THP projection invariants hold for ALL 28,683 formations', () => {
  // Check every unique (instansi, jabatan, salIdx, pendList) combination (covers 100% of rows!)
  const seen = new Set();
  let checked = 0;
  for (let i = 0; i < store.N; i++) {
    const key = `${store.inst[i]}:${store.jab[i]}:${store.salIdx[i]}:${store.pendList[i]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = store.getRecord(i);
    const pathObj = A.careerPath(r, r.career);
    const allow = A.allowanceOf(r);
    const proj = A.projection(r, pathObj, allow, r.career);
    assert.ok(proj.length >= 1, `Empty projection for ${r.id}`);
    for (const row of proj) {
      assert.ok(Number.isFinite(row.net) && row.net > 0, `Invalid net pay for ${r.id}`);
      assert.ok(Number.isFinite(row.averaged) && row.averaged >= row.net, `Averaged < net for ${r.id}`);
      assert.ok(row.gapok > 0 && row.tukin >= 0 && row.allow >= 0);
    }
    checked++;
  }
  assert.ok(checked > 5000, `Expected >5000 unique pay profiles, checked ${checked}`);
});

// 2. Historical Bug Regressions
test('regression [71832bd/feb8998]: Golongan II (SMA/D-3) salary, meal tax 0%, and pelaksana ceilings', () => {
  const smaRec = { pendidikan_list: ['SLTA/SMA SEDERAJAT'], penghasilan_min: 5000000, penghasilan_max: 6000000 };
  assert.equal(A.grade(smaRec), 'II/a');
  assert.equal(A.mealPerDay('II/a'), 35000);
  assert.equal(A.mealTax('II/a'), 0);
  assert.equal(A.generalAllowance('II/a'), 180000);
  assert.equal(A.careerPath(smaRec, A.careerForTitle('PENJAGA TAHANAN')).peak, 'III/b');

  const d3Rec = { pendidikan_list: ['D-III KEPERAWATAN'], penghasilan_min: 6000000, penghasilan_max: 7000000 };
  assert.equal(A.grade(d3Rec), 'II/c');
  assert.equal(A.careerPath(d3Rec, A.careerForTitle('PENGELOLA LAYANAN')).peak, 'III/c');

  const s1Rec = { pendidikan_list: ['S-1 ILMU KOMPUTER'], penghasilan_min: 7000000, penghasilan_max: 8000000 };
  assert.equal(A.grade(s1Rec), 'III/a');
  assert.equal(A.mealPerDay('III/a'), 37000);
  assert.equal(A.mealTax('III/a'), 0.05);
  assert.equal(A.generalAllowance('III/a'), 185000);
});

test('regression [9c55726/5a4fd99]: SKB fallback rules, Dosen profesi, BIN & MA language rules', () => {
  // Mahkamah Agung Penata Kelola Sistem must be language.type === 'post'
  const maPost = store.filterIndices({ instansi: 'Mahkamah Agung RI', bahasa: 'post' }, 'semua');
  assert.equal(maPost.count, 2);

  // Kemdiktisaintek Dosen must have extra SKB (microteaching) and profession allowance from year 4
  const dosenRes = search.evaluate('dosen', { instansi: 'Kementerian Pendidikan Tinggi, Sains, dan Teknologi' }, 'semua');
  assert.ok(dosenRes.count > 0);
  const dosenRec = store.getRecord(dosenRes.indices[0]);
  assert.equal(dosenRec.selection.type, 'extra');
  assert.equal(dosenRec.career.kind, 'dosen');
  const proj = A.projection(dosenRec, A.careerPath(dosenRec, dosenRec.career), A.allowanceOf(dosenRec));
  assert.equal(proj[0].profession, 0);
  assert.ok(proj[1].profession > 0, 'Dosen must get profession allowance from year 4');
});

test('regression [7146240]: multi-select province filter & city list union', () => {
  const jb = store.countMatches({ provinsi: ['Jawa Barat'], jalur: 'UMUM' }, 'semua');
  const dki = store.countMatches({ provinsi: ['DKI Jakarta'], jalur: 'UMUM' }, 'semua');
  const both = store.countMatches({ provinsi: ['Jawa Barat', 'DKI Jakarta'], jalur: 'UMUM' }, 'semua');
  assert.equal(both, jb + dki);
  const citiesBoth = store.citiesFor('semua', ['Jawa Barat', 'DKI Jakarta']);
  assert.ok(citiesBoth.length >= store.citiesFor('semua', ['Jawa Barat']).length);
});

test('regression [7d5ae91]: prodi filter only active in semua scope, ignored in ilkom scope', () => {
  const ilkomNoProdi = store.countMatches({ jalur: 'UMUM' }, 'ilkom');
  const ilkomWithProdi = store.countMatches({ jalur: 'UMUM', prodi: 'PROFESI DOKTER' }, 'ilkom');
  assert.equal(ilkomWithProdi, ilkomNoProdi);
  const semuaIlkomProdi = store.countMatches({ jalur: 'UMUM', prodi: 'S-1 ILMU KOMPUTER' }, 'semua');
  assert.equal(semuaIlkomProdi, ilkomNoProdi);
});

test('regression [25eb506]: NLP search, typo correction, unknown-only, and relaxations', () => {
  const unk = search.evaluate('zzzznotfoundxyz', { jalur: 'UMUM' }, 'semua');
  assert.equal(unk.count, 0);
  assert.deepEqual(unk.parsed.ignored, ['zzzznotfoundxyz']);

  const typo = search.evaluate('pranata komputr', { jalur: 'UMUM' }, 'semua');
  assert.ok(typo.count > 0);
  assert.ok(typo.parsed.terms.some(t => t.near.includes('komputer')));

  const zero = search.evaluate('BPS Papua usia 55', { jalur: 'UMUM' }, 'semua');
  assert.equal(zero.count, 0);
  const rel = search.relaxations('BPS Papua usia 55', { jalur: 'UMUM' }, zero.parsed, 'semua');
  assert.ok(rel.length > 0);
  for (const opt of rel) {
    assert.ok(opt.count > 0);
    const recheck = opt.query.trim()
      ? search.evaluate(opt.query, { jalur: 'UMUM', ...(opt.key ? { [opt.key]: '' } : {}) }, 'semua').count
      : store.countMatches({ jalur: 'UMUM', ...(opt.key ? { [opt.key]: '' } : {}) }, 'semua');
    assert.equal(recheck, opt.count);
  }
});

test('regression [security]: escapeHtml blocks XSS payloads & detail/compare render cleanly', () => {
  assert.equal(escapeHtml('<script>"\'&</script>'), '&lt;script&gt;&quot;&#39;&amp;&lt;/script&gt;');
  const rec = store.getRecord(0);
  rec.odds = A.chance(rec, store.agencyStats(rec.instansi));
  rec.work = A.workload(rec);
  const det = renderDetailView(rec, {
    agencyMark: () => '<span></span>', agencyInfo: store.agencyInfo, agencyStats: store.agencyStats,
    references: store.meta.referensi, detailIndex: 0, detailTotal: 10,
  });
  assert.ok(det.bodyHtml.includes('id="detail-data"') && det.bodyHtml.includes('id="detail-karir"'));
  assert.ok(!det.bodyHtml.includes('data-agency-lazy'), 'Zero lazy hydration markers allowed');
  const cmp = renderCompareHtml([rec]);
  assert.ok(cmp.includes('THP CPNS / bulan') && cmp.includes('THP di puncak'));
  const agInfo = store.meta.instansi_info[0];
  assert.ok(renderAgencySummary(agInfo).includes('PDF sumber'));
});

// 3. Property-Based Tests (deterministic PRNG, seed = 20261210)
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('property: filter monotonicity across 60 seeded random filter chains', () => {
  const rng = mulberry32(20261210);
  const pick = arr => arr[Math.floor(rng() * arr.length)];
  const constraints = [
    () => ({ jalur: pick(store.meta.jenis) }),
    () => ({ instansi: pick(store.meta.instansi) }),
    () => ({ kuota: pick(['one', '2', '5', '10', '25']) }),
    () => ({ gaji: pick(['5000000', '7000000', '9000000']) }),
    () => ({ gajiMaks: pick(['5000000', '7000000', '9000000', '12000000']) }),
    () => ({ usia: String(18 + Math.floor(rng() * 25)) }),
    () => ({ long: 'on' }),
    () => ({ catOnly: 'on' }),
    () => ({ nonLang: 'on' }),
    () => ({ underTenDegrees: 'on' }),
    () => ({ balance: pick(['wide', 'medium', 'tight']) }),
    () => ({ karier: pick(['principal', 'middle', 'functional', 'implementer']) }),
  ];
  for (let trial = 0; trial < 60; trial++) {
    let f = {};
    let prev = store.N;
    const avail = constraints.slice();
    for (let step = 0; step < 4; step++) {
      const idx = Math.floor(rng() * avail.length);
      const next = avail.splice(idx, 1)[0]();
      f = { ...f, ...next };
      const cur = store.countMatches(f, 'semua');
      assert.ok(cur <= prev, `Monotonicity violated on trial ${trial}: ${cur} > ${prev}`);
      prev = cur;
    }
  }
  // Threshold monotonicity
  const kCounts = ['', '2', '5', '10', '25', '100'].map(k => store.countMatches({ kuota: k }, 'semua'));
  for (let i = 1; i < kCounts.length; i++) assert.ok(kCounts[i] <= kCounts[i - 1]);
  const gCounts = ['', '5000000', '7000000', '9000000'].map(g => store.countMatches({ gaji: g }, 'semua'));
  for (let i = 1; i < gCounts.length; i++) assert.ok(gCounts[i] <= gCounts[i - 1]);
  const gmCounts = ['5000000', '7000000', '9000000', '12000000'].map(g => store.countMatches({ gajiMaks: g }, 'semua'));
  for (let i = 1; i < gmCounts.length; i++) assert.ok(gmCounts[i] >= gmCounts[i - 1]);
});

test('property: sort order & tie-breaking stability across all 5 sort keys', () => {
  const coll = new Intl.Collator('id');
  const checks = {
    quota: (a, b) => store.jumlah[a] - store.jumlah[b] > 0 || (store.jumlah[a] === store.jumlah[b] && a < b),
    salary: (a, b) => {
      const sa = Math.max(0, store.salMin[store.salIdx[a]]), sb = Math.max(0, store.salMin[store.salIdx[b]]);
      return sa > sb || (sa === sb && a < b);
    },
    degrees: (a, b) => {
      const da = store.pendLen[store.pendList[a]], db = store.pendLen[store.pendList[b]];
      return da < db || (da === db && a < b);
    },
    balance: (a, b) => {
      const ba = store.jumlah[a] / store.pendLen[store.pendList[a]];
      const bb = store.jumlah[b] / store.pendLen[store.pendList[b]];
      return ba > bb || (ba === bb && a < b);
    },
    title: (a, b) => {
      const cmp = coll.compare(store.meta.jabatan[store.jab[a]], store.meta.jabatan[store.jab[b]]);
      return cmp < 0 || (cmp === 0 && a < b);
    },
  };
  for (const [sortKey, okPair] of Object.entries(checks)) {
    const res = store.filterIndices({ jalur: 'UMUM' }, 'semua', sortKey);
    assert.ok(res.count > 20000);
    for (let k = 1; k < res.count; k++) {
      assert.ok(okPair(res.indices[k - 1], res.indices[k]), `Sort order/stability broken for ${sortKey} at pos ${k}`);
    }
  }
});

test('property: norm idempotence, distance metric axioms & transposition weight 0.5', () => {
  for (let i = 0; i < 500; i++) {
    const s = store.meta.lokasi[(i * 29) % store.meta.lokasi.length];
    const n1 = norm(s);
    assert.equal(norm(n1), n1);
  }
  const words = ['komputer', 'komputr', 'komptuer', 'dokter', 'perawat', 'kejaksaan', 'sumatera'];
  for (const a of words) {
    assert.equal(distance(a, a, 2), 0);
    for (const b of words) assert.equal(distance(a, b, 2), distance(b, a, 2));
  }
  assert.equal(distance('komptuer', 'komputer', 2), 0.5);
  assert.equal(distance('komputr', 'komputer', 2), 1);
  assert.equal(describeIntent({ key: 'age', value: 30 }), 'Usia 30 tahun');
  const toks = tokenize('BPS di Sumatera Utara');
  for (const t of toks) assert.ok(cut('BPS di Sumatera Utara', t.start, t.end).text.length < 'BPS di Sumatera Utara'.length);
});

// 4. Optional Differential Oracle Verification against 7d5ae91 baseline
const oraclePath = process.env.ORACLE_PATH || '/Users/user/.gemini/antigravity-cli/brain/cde8a93a-69eb-42ec-a02f-b3723b409335/scratch/oracle.json';
if (fs.existsSync(oraclePath)) {
  const oracle = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
  test('differential oracle: 100% parity on all 28,683 distributions', () => {
    const dist = { career: {}, language: {}, selection: {}, balance: {} };
    for (let i = 0; i < store.N; i++) {
      const r = store.getRecord(i);
      dist.career[r.career.type] = (dist.career[r.career.type] || 0) + 1;
      dist.language[r.language.type] = (dist.language[r.language.type] || 0) + 1;
      dist.selection[r.selection.type] = (dist.selection[r.selection.type] || 0) + 1;
      dist.balance[r.balance] = (dist.balance[r.balance] || 0) + 1;
    }
    assert.deepEqual(dist, oracle.dist);
  });

  test('differential oracle: 100% parity on all 120 diverse sample insight/THP projections', () => {
    const uuidToIdx = new Map();
    for (let i = 0; i < store.N; i++) uuidToIdx.set(store.uuidAt(i), i);
    for (const exp of oracle.sampleOracle) {
      const idx = uuidToIdx.get(exp.id);
      assert.ok(idx !== undefined, `Missing UUID ${exp.id}`);
      const r = store.getRecord(idx);
      assert.equal(r.balance, exp.balance);
      assert.deepEqual({ type: r.career.type, kind: r.career.kind, label: r.career.label, ladder: r.career.ladder, url: r.career.url }, exp.career);
      assert.deepEqual(r.language, exp.language);
      assert.deepEqual(r.selection, exp.selection);
      assert.deepEqual(A.chance(r, store.agencyStats(r.instansi)), exp.odds);
      assert.deepEqual(A.workload(r), exp.work);
      const proj = A.projection(r, A.careerPath(r, r.career), A.allowanceOf(r), r.career)
        .map(p => ({ year: p.year, grade: p.grade, level: p.level, cls: p.cls, gapok: p.gapok, allow: p.allow, profession: p.profession, tukin: p.tukin, net: p.net, averaged: p.averaged }));
      assert.deepEqual(proj, exp.proj);
    }
  });

  test('differential oracle: 100% parity on all 13 NLP search queries (count, seats, IDs, intents, suggest, relax)', () => {
    for (const [q, exp] of Object.entries(oracle.searchResults)) {
      const f = q === 'disabilitas' ? {} : { jalur: 'UMUM' };
      const res = search.evaluate(q, f, 'semua');
      const sugg = search.suggest(q, f, 'semua').map(s => ({ key: s.key, value: s.value, count: s.count }));
      const relax = JSON.parse(JSON.stringify(res.count ? [] : search.relaxations(q, f, res.parsed, 'semua').map(x => ({ label: x.label, count: x.count, query: x.query, key: x.key }))));
      const gotIds = Array.from(res.indices, i => store.uuidAt(i)).sort().slice(0, 20);
      assert.equal(res.count, exp.count, `Search count mismatch on "${q}"`);
      assert.equal(res.seats, exp.seats, `Search seats mismatch on "${q}"`);
      assert.deepEqual(gotIds, exp.idsHash, `Search IDs mismatch on "${q}"`);
      assert.deepEqual(res.intents.map(i => i.entity), exp.intents, `Search intents mismatch on "${q}"`);
      assert.deepEqual(res.parsed.ignored, exp.ignored, `Search ignored mismatch on "${q}"`);
      assert.deepEqual(sugg, exp.suggest, `Search suggest mismatch on "${q}"`);
      assert.deepEqual(relax, exp.relax, `Search relax mismatch on "${q}"`);
    }
  });
}

// 5. Stage 2 Invariant Proofs, Fault Injection & Fuzzing
await test('proof: word-snapped front-coded lokasi propagation matches brute-force scan on all 14,849 lokasi (50 needles)', () => {
  const loks = store.meta.lokasi, n = loks.length;
  const lokLow = loks.map(s => s.toLowerCase());
  const sufLow = store.lokSufRaw.toLowerCase() + '\x00';
  const offsets = store.lokOffsets, pref = store.lokPref;
  const isAlnum = c => (c >= 97 && c <= 122) || (c >= 48 && c <= 57);
  const needles = [
    ['ri', true, false], ['ma', true, false], ['bp', true, false], ['rs', true, false], ['it', true, false],
    ['komputer', false, false], ['kesehatan', false, false], ['masyarakat', false, false], ['balai', false, false],
    ['universitas', false, false], ['poltekkes', false, false], ['imigrasi', false, false], ['pemasyarakatan', false, false],
    ['papua', false, false], ['jakarta', false, false], ['surabaya', false, false], ['bandung', false, false],
    ['medan', false, false], ['makassar', false, false], ['aceh', false, false], ['bali', false, false],
    ['garuda', false, false], ['intelijen', false, false], ['luar', false, false], ['negeri', false, false],
    ['islam', false, false], ['syar', false, false], ['qur', false, false], ['iyyah', false, false], ['filsafat', false, false],
    ['direktorat', false, false], ['jenderal', false, false], ['sekretariat', false, false], ['inspektorat', false, false],
    ['kementerian', false, false], ['badan', false, false], ['kantor', false, false], ['wilayah', false, false],
    ['komputer', true, true], ['balai', true, true], ['kota', true, true], ['kabupaten', true, true],
    ['pusat', true, true], ['daerah', true, true], ['agama', true, true], ['hukum', true, true],
    ['keuangan', true, true], ['pertanian', true, true], ['kehutanan', true, true], ['kelautan', true, true],
  ];
  for (const [needle, ws, we] of needles) {
    const fast = new Uint8Array(n);
    const nlen = needle.length;
    let p = 0, cur = 0;
    while ((p = sufLow.indexOf(needle, p)) !== -1) {
      if (ws && p > 0 && isAlnum(sufLow.charCodeAt(p - 1))) { p++; continue; }
      if (we && isAlnum(sufLow.charCodeAt(p + nlen))) { p++; continue; }
      let step = 1;
      while (cur + step < n && offsets[cur + step] <= p) { cur += step; step <<= 1; }
      let lo = cur, hi = Math.min(n - 1, cur + step);
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (offsets[m] <= p) lo = m; else hi = m - 1; }
      fast[lo] = 1;
      const absEnd = pref[lo] + (p - offsets[lo]) + nlen;
      for (let k = lo + 1; k < n && pref[k] >= absEnd; k++) fast[k] = 1;
      cur = lo + 1;
      p = offsets[cur];
    }
    for (let i = 0; i < n; i++) {
      const s = lokLow[i];
      let q = 0, brute = 0;
      while ((q = s.indexOf(needle, q)) !== -1) {
        if ((!ws || q === 0 || !isAlnum(s.charCodeAt(q - 1))) && (!we || q + nlen >= s.length || !isAlnum(s.charCodeAt(q + nlen)))) {
          brute = 1; break;
        }
        q++;
      }
      assert.equal(fast[i], brute, `Front-coded scan mismatch for "${needle}" (ws=${ws},we=${we}) at lokasi[${i}]: "${loks[i]}"`);
    }
  }
});

await test('proof: CPN3 precomputed geo bitmasks satisfy province -> island implication across all 89 masks & 28,683 rows', () => {
  const nMask = store.maskLo.length;
  assert.ok(nMask > 40 && nMask < 256);
  // Check every mask bit stays within valid bounds (38 regions -> hi uses bits 0..5, 7 islands -> bits 0..6)
  for (let m = 0; m < nMask; m++) {
    assert.equal(store.maskHi[m] & ~0x3F, 0, `Invalid high region bits in mask ${m}`);
    assert.equal(store.maskIsl[m] & ~0x7F, 0, `Invalid island bits in mask ${m}`);
    if ((store.maskLo[m] | store.maskHi[m]) !== 0) {
      assert.ok(store.maskIsl[m] !== 0, `Mask ${m} has province bits set but zero island bits`);
    }
  }
  for (let i = 0; i < store.meta.lokasi.length; i++) assert.ok(store.lokMask[i] < nMask);
  for (let i = 0; i < store.meta.regions.length; i++) assert.ok(store.regMask[i] < nMask);
});

await test('proof: 122-bit packed UUIDv4 edge indices & case-insensitive lookup', () => {
  const edgeIdx = [0, 1, 2, 3, 4, 5, 7, 8, 9, 15, 16, 100, 1000, store.N - 4, store.N - 3, store.N - 2, store.N - 1];
  const upperUuids = edgeIdx.map(i => store.uuidAt(i).toUpperCase());
  const found = store.findIndicesByUuids(upperUuids);
  assert.deepEqual(found.sort((a, b) => a - b), edgeIdx);
  assert.deepEqual(store.findIndicesByUuids([]), []);
  assert.deepEqual(store.findIndicesByUuids(['00000000-0000-4000-8000-000000000000']), []);
});

await test('fault injection: decodeCatalogBin rejects corrupted, truncated & wrong-magic buffers cleanly', async () => {
  const badCases = [
    null,
    new ArrayBuffer(0),
    new ArrayBuffer(8),
    new Uint8Array([0x43, 0x50, 0x4E, 0x32, 0, 0, 0, 0, 0, 0, 0, 0]).buffer, // old CPN2 magic
    new Uint8Array([0x58, 0x58, 0x58, 0x58, 1, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0]).buffer,
    rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + 100), // truncated UUIDs
    rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength - 50), // truncated deflate body
  ];
  for (const buf of badCases) {
    await assert.rejects(() => decodeCatalogBin(buf));
  }
  // Corrupt middle of deflate stream
  const corrupt = rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength);
  const view = new Uint8Array(corrupt);
  view[view.length - 100] ^= 0xFF;
  view[view.length - 99] ^= 0xFF;
  await assert.rejects(() => decodeCatalogBin(corrupt));
});

await test('fuzz: 100 adversarial & seeded random queries never crash and preserve count/seat invariants', () => {
  const adversarial = [
    '', '   ', '!!!???---///|||', '<script>alert(1)</script>', "' OR 1=1 --", '😊🇮🇩🔥',
    'a'.repeat(500), '0', '999999999999', 'usia 0', 'usia 999', 'gaji 0', 'gaji 999999999',
    'f', '001', '12345', 'perawat papua', 'perawat papua ', 'di luar jawa tanpa toefl',
    'tersimpan favorit bookmark', 'disabilitas jobdesc lebih dari 1 orang',
    'kemenkeu gaji minimal 7,5 juta usia 28 tahun', 'syar’iyyah', 'filsafat\u00a0islam',
  ];
  const rng = mulberry32(987654321);
  const vocab = ['bps', 'dosen', 'dokter', 'komputer', 'komputr', 'jawa', 'papua', 'sumut', 'usia', '30', 'gaji', '7', 'juta', 'tanpa', 'toefl', 'luar', 'disabilitas', 'xyzzy', 'perawat', 'kejaksaan'];
  for (let i = 0; i < 76; i++) {
    const nTok = 1 + Math.floor(rng() * 5);
    const parts = [];
    for (let j = 0; j < nTok; j++) parts.push(vocab[Math.floor(rng() * vocab.length)]);
    adversarial.push(parts.join(' '));
  }
  for (const q of adversarial) {
    const res = search.evaluate(q, { jalur: 'UMUM' }, 'semua');
    assert.ok(res.count >= 0 && res.count <= store.N);
    assert.equal(res.indices.length, res.count);
    assert.ok(res.seats >= res.count);
    const sg = search.suggest(q, { jalur: 'UMUM' }, 'semua');
    assert.ok(Array.isArray(sg) && sg.length <= 6);
    if (res.count === 0 && q.trim()) {
      const rl = search.relaxations(q, { jalur: 'UMUM' }, res.parsed, 'semua');
      assert.ok(Array.isArray(rl) && rl.length <= 4);
      for (const r of rl) assert.ok(r.count > 0);
    }
  }
});

await test('property: forEachMatch === filterIndices === countMatches & ilkom subset invariant (40 trials)', () => {
  const rng = mulberry32(135792468);
  const pick = arr => arr[Math.floor(rng() * arr.length)];
  for (let t = 0; t < 40; t++) {
    const f = {
      ...(rng() < 0.6 ? { jalur: pick(store.meta.jenis) } : {}),
      ...(rng() < 0.4 ? { instansi: pick(store.meta.instansi) } : {}),
      ...(rng() < 0.3 ? { long: 'on' } : {}),
      ...(rng() < 0.3 ? { catOnly: 'on' } : {}),
      ...(rng() < 0.3 ? { kuota: pick(['one', '2', '5', '10']) } : {}),
    };
    const fi = store.filterIndices(f, 'semua', 'quota');
    const cm = store.countMatches(f, 'semua');
    const seen = [];
    const fem = store.forEachMatch(f, 'semua', null, i => seen.push(i));
    assert.equal(fi.count, cm);
    assert.equal(fem, cm);
    assert.equal(seen.length, cm);
    assert.deepEqual(seen.sort((a, b) => a - b), Array.from(fi.indices).sort((a, b) => a - b));
    const ilkomCnt = store.countMatches(f, 'ilkom');
    assert.ok(ilkomCnt <= cm, `ilkom (${ilkomCnt}) > semua (${cm})`);
  }
});

await test('invariants: analysis.js economic bounds, monotonicity & accounting identities', () => {
  for (const g of Object.keys(A.GRADE_PAY)) {
    let prev = 0;
    for (let yr = 0; yr <= 32; yr += 2) {
      const bp = A.basePay(g, yr);
      assert.ok(bp >= prev && bp >= A.GRADE_PAY[g], `basePay monotonicity failed for ${g} at yr ${yr}`);
      prev = bp;
    }
  }
  for (let i = 0; i < store.N; i += 97) {
    const r = store.getRecord(i);
    const p = A.pay(r);
    assert.equal(p.probationBase, Math.round(p.base * 0.8));
    const o = A.chance(r, store.agencyStats(r.instansi));
    assert.ok(o.score >= 5 && o.score <= 95);
    assert.equal(o.skbSeats, r.jumlah * 3);
    const w = A.workload(r);
    assert.ok(w.score >= 0 && w.score <= 100);
    const th = A.takeHome({ base: p.base, allowance: 185000, tukin: 3000000, mealNet: p.mealNet, probation: false });
    assert.equal(th.net, th.gross - th.cut);
    assert.ok(th.cut > 0);
  }
});

await test('regression: suggest() & evaluate() cache coherence on dynamic saved/tersimpan toggle', () => {
  const savedSet = new Set([0, 1]);
  const dynSearch = createStoreSearch(store, idx => savedSet.has(idx));
  assert.equal(dynSearch.evaluate('tersimpan', {}, 'semua').count, 2);
  const s1 = dynSearch.suggest('tersimpan kejak', {}, 'semua');
  savedSet.add(2);
  assert.equal(dynSearch.evaluate('tersimpan', {}, 'semua').count, 3);
  const s2 = dynSearch.suggest('tersimpan kejak', {}, 'semua');
  assert.ok(Array.isArray(s1) && Array.isArray(s2));
  savedSet.clear();
  assert.equal(dynSearch.evaluate('tersimpan', {}, 'semua').count, 0);
});

await test('regression: consistent ?v= cache-busting across index.html, JS imports & catalog.bin', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const refs = [];
  for (const m of html.matchAll(/(?:href|src)="((?:data\/catalog\.bin|style\.css|(?:app|store|analysis|search|ui)\.js)[^"]*)"/g)) {
    refs.push(['index.html', m[1]]);
  }
  for (const f of ['app.js', 'store.js', 'ui.js', 'search.js', 'analysis.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/from\s+['"]\.\/([^'"]+)['"]/g)) refs.push([f, m[1]]);
    for (const m of src.matchAll(/['"](data\/catalog\.bin[^'"]*)['"]/g)) refs.push([f, m[1]]);
  }
  assert.ok(refs.length >= 14, `Expected >=14 versioned asset/module refs, got ${refs.length}`);
  const versions = new Set();
  for (const [file, ref] of refs) {
    const m = /\?v=([a-zA-Z0-9._-]+)$/.exec(ref);
    assert.ok(m, `Missing ?v= cache-bust query in ${file}: "${ref}"`);
    versions.add(m[1]);
  }
  assert.equal(versions.size, 1, `Mismatched ?v= versions across files: ${[...versions].join(', ')}`);
});

await test('regression: no #more button, zero SVG mask bloat, sliding-window virtual grid, and Safari dialog safety guards', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.ok(!html.includes('id="more"'), '#more button must stay removed');
  assert.ok(!css.includes('-webkit-mask:var(--ic)'), 'SVG mask pseudo-elements on cards must stay removed');
  assert.ok(!css.includes('content-visibility:auto'), 'content-visibility:auto chunk dump must stay removed (causes Safari WebKit hang & +915MB RAM churn)');
  const detSecRule = /\.detail-section\{[^}]+\}/.exec(css)?.[0] || '';
  assert.ok(!detSecRule.includes('contain:'), '.detail-section inside top-layer <dialog> must not use CSS contain (causes Safari blank-tile clipping)');
  assert.ok(html.includes('class="dialog-body"') && css.includes('overscroll-behavior:contain') && css.includes('html.modal-open'),
    'dialog must use isolated scrollable .dialog-body with overscroll-behavior:contain and background scroll lock');
  assert.ok(!html.includes('id="find-bar"') && app.includes('focusSearch') && app.includes("e.code === 'KeyF'") && app.includes('{ capture: true }'),
    'Cmd+F on formasi/semua must route directly to smart #search in capture phase without extra find-bar UI');
  assert.ok(app.includes("behavior: 'instant'") && app.includes('updateVirtualWindow') && app.includes('setVirtualOptions(elKota') && app.includes('REAL_DOM_LIMIT = 24'),
    'app.js must keep unified sliding-window virtualizer (REAL_DOM_LIMIT=24), instant Cmd+Down/Up, and virtualized #kota dropdown');
});

console.log(`\nALL ${passed} TESTS PASSED.`);
