#!/usr/bin/env node
// Comprehensive regression, invariant, property-based, and differential oracle test suite.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeCatalogBin } from '../store.js';
import * as A from '../analysis.js';
import { createStoreSearch, norm, distance, tokenize, cut, describeIntent } from '../search.js';
import { escapeHtml, renderDetailView, renderCompareHtml, renderAgencySummary } from '../ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawBuf = fs.readFileSync(path.join(ROOT, 'data/catalog.bin'));
const store = await decodeCatalogBin(rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength));
const search = createStoreSearch(store, () => false);

let passed = 0;
function test(name, fn) {
  fn();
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

console.log(`\nALL ${passed} TESTS PASSED.`);
