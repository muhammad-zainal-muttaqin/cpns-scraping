'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Search = require('../search.js');

const rules = [
  ...Search.RULES,
  Search.phrase('bps', {key: 'agency', value: 'Badan Pusat Statistik'}),
  Search.phrase('ma', {key: 'agency', value: 'Mahkamah Agung RI'}),
  Search.phrase('prakom', {key: 'role', value: 'Pranata Komputer Ahli Pertama'}),
  Search.phrase('pranata komputer', {key: 'role', value: 'Pranata Komputer Ahli Pertama'}),
  Search.phrase('pranata komputer ahli pertama', {key: 'role', value: 'Pranata Komputer Ahli Pertama'}),
  Search.phrase('papua', {key: 'region', value: 'Papua'}),
  Search.phrase('papua barat', {key: 'region', value: 'Papua Barat'}),
  Search.phrase('jawa barat', {key: 'region', value: 'Jawa Barat'}),
];
const entities = (text, forced) => Search.parse(text, rules, forced).filter(m => m.entity).map(m => [text.slice(m.start, m.end), m.entity.key, m.entity.value, m.commit]);
const held = text => Search.parse(text, rules).filter(m => m.hold).map(m => text.slice(m.start, m.end));

test('mengenali usia, gaji, instansi, dan wilayah dalam satu kalimat', () => {
  assert.deepEqual(entities('bps jawa barat usia 25 gaji 6 juta pranata '), [
    ['bps', 'agency', 'Badan Pusat Statistik', true],
    ['jawa barat', 'region', 'Jawa Barat', true],
    ['usia 25', 'age', 25, true],
    ['gaji 6 juta', 'salary', 6000000, true],
  ]);
});

test('menulis gaji dalam berbagai bentuk', () => {
  for (const [text, value] of [['6jt ', 6e6], ['gaji 6,5 juta ', 6.5e6], ['rp6.000.000 ', 6e6], ['penghasilan minimal 7 jt ', 7e6], ['gaji 8 ', 8e6], ['7500000 ', 7.5e6]]) {
    assert.deepEqual(entities(text).map(e => e[2]), [value], text);
  }
});

test('menulis usia dalam berbagai bentuk', () => {
  for (const text of ['usia 27 ', 'umur 27 tahun ', '27 tahun ', '27th ']) assert.deepEqual(entities(text).map(e => e[2]), [27], text);
});

test('menulis kebutuhan lebih dari satu orang', () => {
  for (const text of ['lebih dari 1 orang ', 'lebih dari satu orang ', 'minimal 2 orang ']) assert.deepEqual(entities(text).map(e => [e[1], e[3]]), [['multi', true]], text);
});

test('kata terakhir yang masih diketik tidak diterapkan', () => {
  assert.deepEqual(entities('bps'), []);
  assert.deepEqual(entities('prak'), []);
});

test('kata di posisi kursor dianggap masih diketik walau berada di tengah teks', () => {
  const at = (text, caret) => Search.parse(text, rules, false, caret).filter(m => m.entity).map(m => text.slice(m.start, m.end));
  assert.deepEqual(at('pranata ma bandung', 10), []);
  assert.deepEqual(at('pranata ma bandung', 18), ['ma']);
  assert.deepEqual(at('usia 2 bandung', 6), []);
  assert.deepEqual(Search.parse('usia 2 bandung', rules, false, 6).filter(m => m.hold).map(m => 'usia 2 bandung'.slice(m.start, m.end)), ['usia 2']);
});

test('frasa yang masih bisa diperpanjang menjadi pratinjau, bukan komitmen', () => {
  assert.deepEqual(entities('papua '), [['papua', 'region', 'Papua', false]]);
  assert.deepEqual(entities('pranata komputer '), [['pranata komputer', 'role', 'Pranata Komputer Ahli Pertama', false]]);
  assert.deepEqual(entities('papua bar'), [['papua', 'region', 'Papua', false]]);
  assert.deepEqual(held('papua bar'), ['bar']);
});

test('frasa berkomitmen begitu kata berikutnya tidak memperpanjangnya', () => {
  assert.deepEqual(entities('pranata komputer band'), [['pranata komputer', 'role', 'Pranata Komputer Ahli Pertama', true]]);
  assert.deepEqual(entities('papua barat '), [['papua barat', 'region', 'Papua Barat', true]]);
});

test('Enter memaksa komitmen untuk kecocokan lengkap', () => {
  assert.deepEqual(entities('papua', true), [['papua', 'region', 'Papua', true]]);
  assert.deepEqual(entities('usia 30', true), [['usia 30', 'age', 30, true]]);
});

test('kata kunci filter yang belum lengkap ditahan dari pencarian teks', () => {
  assert.deepEqual(held('usia 2'), ['usia 2']);
  assert.deepEqual(held('tanpa tes'), ['tanpa tes']);
  assert.deepEqual(held('analis'), []);
});

test('kode formasi dan angka kecil tetap menjadi teks', () => {
  assert.deepEqual(entities('f 012 2 orang '), []);
});

test('memotong rentang beserta tanda baca dan spasi', () => {
  assert.equal(Search.cut('pranata ≥6jt bandung', 9, 12).text, 'pranata bandung');
  assert.equal(Search.cut('pranata bps ', 8, 11).text, 'pranata ');
});

test('pencarian teks toleran terhadap salah ketik dan sinonim', () => {
  const ix = Search.createIndex(['Pranata Komputer Ahli Pertama Badan Pusat Statistik', 'Arsiparis Ahli Pertama Kementerian Kehutanan', 'Analis Kebijakan Kementerian Keuangan'], {programmer: ['pranata komputer']});
  assert.deepEqual([...ix.lookup('pranta').rows], [0]);
  assert.deepEqual([...ix.lookup('komptuer').rows], [0]);
  assert.deepEqual([...ix.lookup('kehutnan').rows], [1]);
  assert.deepEqual([...ix.lookup('kemen').rows].sort(), [1, 2]);
  assert.deepEqual([...ix.lookup('programmer').rows], [0]);
  assert.deepEqual([...ix.lookup('zzzz').rows], []);
  assert.deepEqual(ix.lookup('pranta').near, ['pranata']);
});

test('koreksi ejaan hanya memakai kandidat terdekat, dengan huruf tertukar sebagai salah ketik termurah', () => {
  const ix = Search.createIndex(['kemenkeu', 'kemenkum', 'kemenhut', 'kemendukbangga']);
  assert.deepEqual(ix.lookup('kemenkue').near, ['kemenkeu']);
  assert.deepEqual([...ix.lookup('kemenkue').rows], [0]);
});

test('kata yang dieja benar tidak menarik kata lain yang mirip', () => {
  const ix = Search.createIndex(['Pengelola Data Statistik', 'Sumber Daya Manusia', 'Dana Desa']);
  assert.deepEqual([...ix.lookup('data').rows], [0]);
  assert.deepEqual(ix.lookup('data').near, []);
});

test('kata hubung dan kata kunci filter tidak dicari sebagai teks', () => {
  assert.deepEqual(Search.terms('Arsiparis di BPS usia'), ['arsiparis', 'bps']);
});
