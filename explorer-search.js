import Search from './search-engine.js?v=kemdiktisaintek-1';

const types = {agency:'Instansi', role:'Jabatan', island:'Pulau', region:'Wilayah', disability:'Disabilitas'};
const flags = {multi:'Lebih dari satu kursi', nolang:'Tanpa tes bahasa wajib', task:'Ada uraian tugas', saved:'Dalam perbandingan'};
const manual = {
  jalur:'jalur formasi', instansi:'instansi', provinsi:'provinsi', kota:'kabupaten/kota', kuota:'batas kuota',
  gaji:'batas bawah penghasilan', gajiMaks:'batas atas penghasilan', usia:'usia', balance:'rasio kuota',
  underTenDegrees:'kurang dari 10 jurusan', jurusan:'batas jumlah jurusan', bahasa:'syarat bahasa',
  nonLang:'syarat bahasa tidak tercantum', skb:'tipe SKB', catOnly:'SKB CAT saja', long:'anti mentok', karier:'jenjang karier',
};
const number = new Intl.NumberFormat('id-ID');

export function createExplorerSearch(records, agencies, matches, isSaved) {
  const adapted = records.map(record => ({
    ...record, lokasi_formasi:record.lokasi_raw, nama_pendidikan:record.pendidikan_list.join(' | '),
    persyaratan:record.persyaratan || [], is_disabilitas:record.is_disabilitas == null ? null : Number(record.is_disabilitas),
  }));
  const finder = Search.createFinder(adapted, agencies, {isSaved});
  const initial = finder.blank();

  function evaluate(query, filters) {
    const parsed = finder.read(query, initial, {forced:true});
    const corrections = new Map(parsed.terms.filter(term => term.near.length === 1).map(term => [term.term,term.near[0]]));
    let effective = parsed;
    if (corrections.size) {
      let corrected = query;
      for (const token of Search.tokenize(query).reverse()) {
        const replacement = corrections.get(token.n);
        const alreadyParsed = parsed.previews.some(span => token.start >= span.start && token.end <= span.end);
        if (replacement && !alreadyParsed) corrected = corrected.slice(0,token.start) + replacement + corrected.slice(token.end);
      }
      const interpreted = finder.read(corrected, initial, {forced:true});
      if (interpreted.previews.length > parsed.previews.length) effective = interpreted;
    }
    const unknownOnly = effective.ignored.length && !effective.terms.length && !effective.previews.length;
    const rows = unknownOnly ? [] : finder.rows.filter(record => matches(record,filters) && finder.pass(record,effective));
    return {parsed, intents:effective.previews, rows};
  }

  function relaxations(query, filters, parsed) {
    const options = [];
    function add(label, nextQuery, nextFilters, key) {
      const count = evaluate(nextQuery,nextFilters).rows.length;
      if (count) options.push({label, query:nextQuery, key, count});
    }
    for (const [key,label] of Object.entries(manual)) {
      const value = filters[key];
      const active = Array.isArray(value) ? value.length > 0 : Boolean(value);
      if (active) add(`Hapus ${label}`,query,{...filters,[key]:Array.isArray(value) ? [] : ''},key);
    }
    for (const span of parsed.previews) {
      add(`Hapus “${query.slice(span.start,span.end)}”`,Search.cut(query,span.start,span.end).text,filters);
    }
    const tokens = new Set([...parsed.terms.map(term => term.term),...parsed.ignored]);
    for (const token of Search.tokenize(query)) {
      if (tokens.delete(token.n)) add(`Hapus “${query.slice(token.start,token.end)}”`,Search.cut(query,token.start,token.end).text,filters);
    }
    return options.sort((a,b) => b.count - a.count).slice(0,4);
  }

  return {
    evaluate, relaxations,
    suggest(query, filters) {
      return finder.suggest(query, initial, 6, record => matches(record,filters))
        .map(item => ({...item, type:types[item.key]}));
    },
  };
}

export function describeIntent(entity) {
  const {key, value, label} = entity;
  if (types[key]) return `${types[key]} · ${label || value}`;
  if (flags[key]) return flags[key];
  return key === 'age' ? `Usia ${value} tahun` : `Penghasilan ≥ Rp${number.format(value)}`;
}
