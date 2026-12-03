'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Search = require('../search.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const embedded = id => JSON.parse(html.match(new RegExp(`<script id="${id}" type="application/json">(.*?)</script>`, 's'))[1]);
const raw = embedded('formasi-data').data;
const agencies = embedded('instansi-data');
const finder = Search.createFinder(raw, agencies);
const ids = rows => rows.map(r => r.id).sort();
const lower = s => s.toLowerCase();

test('satu kalimat menyaring instansi, wilayah, dan usia sekaligus', () => {
  const got = finder.filter('bps sumatera utara usia 30 ', finder.blank());
  const want = raw.filter(r => r.instansi === 'Badan Pusat Statistik' && lower(r.lokasi_formasi).includes('sumatera utara') && r.usia_min <= 30 && r.usia_max >= 30);
  assert.ok(want.length > 0);
  assert.deepEqual(ids(got), ids(want));
});

test('salah ketik memberi hasil yang sama dengan ejaan benar', () => {
  const right = finder.filter('pranata komputer', finder.blank());
  assert.ok(right.length > 0);
  assert.deepEqual(ids(finder.filter('pranta komptuer', finder.blank())), ids(right));
  assert.deepEqual(ids(finder.filter('kehutnan', finder.blank())), ids(finder.filter('kehutanan', finder.blank())));
  assert.deepEqual(ids(finder.filter('kemenkue', finder.blank())), ids(raw.filter(r => r.instansi === 'Kementerian Keuangan')));
});

test('saran dengan ejaan mirip mendahulukan kandidat terdekat walau jumlahnya nol', () => {
  const state = finder.blank();
  state.facets.role.add('Arsiparis Ahli Pertama');
  assert.equal(finder.suggest('kemenkue', state)[0].value, 'Kementerian Keuangan');
});

test('mengunci kata kunci ke filter tidak mengubah hasil', () => {
  for (const query of ['bps usia 25 tahun pranata', 'prakom jawa barat gaji 6 juta arsip', 'kemenkeu tanpa toefl ', 'papua barat daya ']) {
    const before = finder.filter(query, finder.blank(), {forced: true});
    const state = finder.blank();
    const after = finder.commit(query, state, {forced: true});
    assert.deepEqual(ids(finder.filter(after.query, state)), ids(before), query);
  }
});

test('komitmen memindahkan kata kunci ke state dan menyisakan kata bebas', () => {
  const state = finder.blank();
  const out = finder.commit('bps usia 25 tahun pranata', state);
  assert.equal(out.query, 'pranata');
  assert.deepEqual([...state.facets.agency], ['Badan Pusat Statistik']);
  assert.equal(state.age, 25);
});

test('singkatan instansi dari nama berkas pengumuman dikenali', () => {
  for (const [alias, name] of [['kemenkeu', 'Kementerian Keuangan'], ['kemenhut', 'Kementerian Kehutanan'], ['bkkbn', raw.find(r => /Keluarga Berencana/.test(r.instansi)).instansi], ['ma', 'Mahkamah Agung RI']]) {
    const got = finder.filter(`${alias} `, finder.blank());
    assert.deepEqual(ids(got), ids(raw.filter(r => r.instansi === name)), alias);
  }
});

test('instansi tanpa formasi S-1 Ilmu Komputer memberi hasil kosong dengan alasannya', () => {
  const F = finder.read('kemenkes ', finder.blank());
  assert.equal(finder.rows.filter(r => finder.pass(r, F)).length, 0);
  assert.deepEqual(finder.why(F), {kind: 'agency', values: ['Kementerian Kesehatan']});
});

test('kata yang tidak ada di data diabaikan dan dilaporkan', () => {
  const F = finder.read('arsiparis qwertyx', finder.blank());
  assert.deepEqual(F.ignored, ['qwertyx']);
  assert.deepEqual(ids(finder.filter('arsiparis qwertyx', finder.blank())), ids(finder.filter('arsiparis', finder.blank())));
});

test('kata pengisi kalimat tidak mempersempit hasil', () => {
  assert.deepEqual(ids(finder.filter('saya cari lowongan pranata komputer s1 yang ada di bps tahun 2026', finder.blank())), ids(finder.filter('pranata komputer bps ', finder.blank())));
});

test('mengetik "lebih dari 1 orang" sama dengan mencentang butuh lebih dari 1 orang', () => {
  const typed = finder.blank();
  typed.flags.add('nolang');
  typed.salary = 8e6;
  const ticked = finder.blank();
  ticked.flags = new Set(['nolang', 'multi']);
  ticked.salary = 8e6;
  const want = finder.filter('', ticked);
  assert.ok(want.length > 0);
  assert.deepEqual(ids(finder.filter('lebih dari 1 orang minimal', typed)), ids(want));
});

test('hasil kosong menawarkan pelonggaran setiap filter beserta jumlah hasilnya', () => {
  const state = finder.blank();
  state.facets.region.add('Kalimantan Selatan');
  state.flags.add('nolang');
  state.salary = 8e6;
  const F = finder.read('', state);
  assert.equal(finder.rows.filter(r => finder.pass(r, F)).length, 0);
  const {kind, options} = finder.why(F);
  assert.equal(kind, 'relax');
  assert.deepEqual(options.map(o => o.count), options.map(o => o.count).sort((a, b) => b - a));
  const region = options.find(o => o.key === 'region');
  const noRegion = finder.blank();
  noRegion.flags.add('nolang');
  noRegion.salary = 8e6;
  assert.equal(region.count, finder.filter('', noRegion).length);
  const salary = options.find(o => o.key === 'salary');
  const kalsel = raw.filter(r => /kalimantan selatan|banjarbaru|banjarmasin|sungai barito/i.test(r.lokasi_formasi) && finder.flags.nolang(finder.rows[raw.indexOf(r)]));
  assert.equal(salary.to, Math.max(...kalsel.map(r => r.penghasilan_min).filter(v => v != null)));
  assert.ok(salary.to < 8e6);
  assert.equal(salary.count, finder.filter('', {...state, salary: salary.to}).length);
  assert.ok(salary.count > 0);
});

test('kata ketikan yang mengosongkan hasil ditawarkan untuk dihapus', () => {
  const state = finder.blank();
  state.flags.add('nolang');
  state.salary = 8e6;
  const {options} = finder.why(finder.read('pranata', state));
  assert.deepEqual(options.find(o => o.key === 'term'), {key: 'term', value: 'pranata', count: finder.filter('', state).length});
});

test('pulau menyaring semua provinsi di pulau itu dan kantor yang menyebut wilayah pulau', () => {
  const kalimantan = finder.filter('kalimantan ', finder.blank(), {forced: true});
  const provinces = ['Kalimantan Barat', 'Kalimantan Tengah', 'Kalimantan Selatan', 'Kalimantan Timur', 'Kalimantan Utara'];
  assert.ok(finder.rows.filter(r => provinces.some(p => r.regions.has(p))).every(r => kalimantan.includes(r)));
  assert.ok(kalimantan.some(r => /wilayah kalimantan/i.test(r.lokasi_formasi)));
  assert.ok(kalimantan.every(r => /kalimantan|banjar|samarinda|pontianak|balikpapan|tarakan|palangka|barito|kapuas|sebangau|tanjung puting|palung|kutai|mahakam|kayan|betung/i.test(r.lokasi_formasi)));
  const state = finder.blank();
  finder.commit('kalimantan', state, {forced: true});
  assert.deepEqual([...state.facets.island], ['Kalimantan']);
});

test('luar jawa mengecualikan formasi di pulau Jawa', () => {
  const state = finder.blank();
  finder.commit('luar jawa', state, {forced: true});
  const got = finder.filter('', state);
  assert.ok(got.length > 0);
  assert.ok(got.every(r => !['Jakarta', 'Jawa Barat', 'Banten', 'Jawa Tengah', 'DI Yogyakarta', 'Jawa Timur'].some(p => r.regions.has(p))));
});

test('taman nasional, balai DAS, dan kota kantor dihitung ke provinsinya', () => {
  const region = place => finder.rows.find(r => r.lokasi_formasi.includes(place)).regions;
  assert.ok(region('Gunung Rinjani').has('Nusa Tenggara Barat'));
  assert.ok(region('Bromo Tengger Semeru').has('Jawa Timur'));
  assert.ok(region('Daerah Aliran Sungai Barito').has('Kalimantan Selatan'));
  assert.ok(region('Ujung Kulon').has('Banten'));
});

test('ragam penulisan filter dalam bahasa sehari-hari', () => {
  const same = (typed, build) => { const s = finder.blank(); build(s); assert.deepEqual(ids(finder.filter(typed, finder.blank(), {forced: true})), ids(finder.filter('', s)), typed); };
  for (const typed of ['tidak perlu toefl', 'gak wajib tes bahasa', 'no toefl', 'bebas toefl']) same(typed, s => s.flags.add('nolang'));
  for (const typed of ['gaji di atas 6 juta', 'gaji lebih dari 6 jt', 'gajinya minimal 6 juta', '6 juta ke atas']) same(typed, s => { s.salary = 6e6; });
  for (const typed of ['ada uraian tugas', 'ada jobdesc']) same(typed, s => s.flags.add('task'));
  for (const typed of ['kuota banyak', 'lebih dari satu orang']) same(typed, s => s.flags.add('multi'));
  same('umurnya 30', s => { s.age = 30; });
});

test('wilayah tidak tertukar dengan provinsi yang namanya lebih panjang', () => {
  const state = finder.blank();
  state.facets.region.add('Papua Barat');
  const got = finder.filter('', state);
  assert.ok(got.length > 0);
  assert.ok(got.every(r => !/papua barat daya/i.test(r.lokasi_formasi)));
  state.facets.region = new Set(['Riau']);
  assert.ok(finder.filter('', state).every(r => !/kepulauan riau/i.test(r.lokasi_formasi)));
});

test('kota kantor dihitung ke provinsinya', () => {
  const kupang = raw.filter(r => /\bkupang\b/i.test(r.lokasi_formasi));
  assert.ok(kupang.length > 0);
  const state = finder.blank();
  state.facets.region.add('Nusa Tenggara Timur');
  const ntt = new Set(ids(finder.filter('', state)));
  assert.ok(kupang.every(r => ntt.has(r.id)));
});

test('pilihan dalam satu kelompok digabung, antarkelompok dipersempit', () => {
  const state = finder.blank();
  state.facets.agency = new Set(['Badan Pusat Statistik', 'Kementerian Keuangan']);
  assert.deepEqual(ids(finder.filter('', state)), ids(raw.filter(r => ['Badan Pusat Statistik', 'Kementerian Keuangan'].includes(r.instansi))));
  state.flags.add('multi');
  assert.deepEqual(ids(finder.filter('', state)), ids(raw.filter(r => ['Badan Pusat Statistik', 'Kementerian Keuangan'].includes(r.instansi) && r.jumlah > 1)));
});

test('gaji dan usia menyaring menurut batas yang tercantum', () => {
  const rich = finder.filter('gaji 8 juta ', finder.blank());
  assert.deepEqual(ids(rich), ids(raw.filter(r => r.penghasilan_min >= 8e6)));
  const old = finder.filter('usia 33 ', finder.blank());
  assert.deepEqual(ids(old), ids(raw.filter(r => r.usia_min <= 33 && r.usia_max >= 33)));
  assert.ok(old.length < raw.length);
});

test('saran mengikuti potongan kata terakhir dan menampilkan jumlah formasi', () => {
  const keu = finder.suggest('kementerian keu', finder.blank());
  assert.equal(keu[0].value, 'Kementerian Keuangan');
  assert.equal(keu[0].count, raw.filter(r => r.instansi === 'Kementerian Keuangan').length);
  const jawa = finder.suggest('arsiparis jawa', finder.blank()).filter(s => s.key === 'region').map(s => s.value).sort();
  assert.deepEqual(jawa, ['Jawa Barat', 'Jawa Tengah', 'Jawa Timur']);
  assert.equal(finder.suggest('kemenkue', finder.blank())[0].value, 'Kementerian Keuangan');
});

test('saran mendahulukan nama yang memuat setiap kata ketikan sebelum nama yang hanya cocok lewat singkatan', () => {
  const full = s => Search.norm(s.value).split(' ').some(w => w.startsWith('ke') && w !== 'kementerian');
  const order = finder.suggest('kementerian ke', finder.blank(), 20).map(full);
  assert.ok(order.includes(false));
  assert.deepEqual(order, [...order].sort((a, b) => b - a));
});

test('saran tidak menawarkan pilihan yang sudah aktif', () => {
  const state = finder.blank();
  state.facets.region.add('Jawa Barat');
  assert.ok(finder.suggest('jawa', state).every(s => s.value !== 'Jawa Barat'));
});
