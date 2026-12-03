'use strict';
// Mesin pencarian tanpa DOM: normalisasi teks, indeks kata dengan toleransi salah ketik, dan pengurai kata kunci terstruktur.
const Search = (() => {
  const norm = value => String(value ?? '').toLocaleLowerCase('id').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // Kata hubung dan kata kunci filter tidak dicari sebagai teks; kata kunci filter ditangani pengurai.
  const STOP = new Set(['di','ke','dari','yang','dan','untuk','atau','pada','dengan','sebagai','formasi','cpns','casn','lowongan','penyandang',
    'usia','umur','tahun','thn','th','gaji','penghasilan','pendapatan','upah','juta','jt','ribu','rb','rp','min','minimal','minimum','mulai','diatas','atas','lebih']);
  const terms = text => norm(text).split(' ').filter(t => t && !STOP.has(t));

  // Jarak Damerau (varian OSA); dua huruf tertukar berbobot 0,5 karena itu salah ketik paling umum. Berhenti lebih awal begitu seluruh baris melewati batas.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let before = null, prev = Array.from({length: b.length + 1}, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (before && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 0.5);
        row.push(v);
        low = Math.min(low, v);
      }
      if (low > max) return max + 1;
      before = prev;
      prev = row;
    }
    return prev[b.length];
  }

  // Jarak kata ketikan ke kata utuh atau ke awalan kata yang lebih panjang (pengguna mungkin belum selesai mengetik).
  const closeness = (term, word, max) => Math.min(distance(term, word, max), word.length > term.length ? distance(term, word.slice(0, term.length), max) : Infinity);
  function nearest(items, score, max) {
    const scored = items.map(item => [item, score(item)]).filter(([, d]) => d <= max);
    const best = Math.min(...scored.map(([, d]) => d));
    return scored.filter(([, d]) => d === best).map(([item]) => item);
  }

  // docs[i] adalah seluruh teks yang dapat dicari untuk baris i.
  function createIndex(docs, synonyms = {}) {
    const texts = docs.map(doc => ` ${norm(doc)} `);
    const postings = new Map();
    texts.forEach((text, i) => {
      for (const word of new Set(text.trim().split(' '))) if (word) (postings.get(word) ?? postings.set(word, []).get(word)).push(i);
    });
    const vocab = [...postings.keys()];
    const cache = new Map();
    function lookup(term) {
      if (cache.has(term)) return cache.get(term);
      const rows = new Set();
      const add = word => postings.get(word).forEach(i => rows.add(i));
      const direct = vocab.filter(w => w.startsWith(term) || (term.length >= 3 && w.includes(term)));
      direct.forEach(add);
      // Koreksi ejaan hanya dipakai bila kata yang diketik tidak ditemukan sama sekali.
      let near = [];
      if (!direct.length && term.length >= 4) {
        const max = term.length >= 8 ? 2 : 1;
        near = nearest(vocab.filter(w => w[0] === term[0]), w => closeness(term, w, max), max);
        near.forEach(add);
      }
      const alike = synonyms[term] ?? [];
      for (const phrase of alike) texts.forEach((text, i) => { if (text.includes(` ${phrase}`)) rows.add(i); });
      const hit = {term, rows, near, marks: [term, ...near, ...alike]};
      cache.set(term, hit);
      return hit;
    }
    return {lookup, vocab};
  }

  // Pengurai: aturan berisi slot berurutan. Slot berupa Set kata harfiah atau fungsi token -> nilai (undefined bila tidak cocok).
  const TOKEN = /\p{L}+|\p{N}(?:[\p{N}.,]*\p{N})?/gu;
  const tokenize = text => [...text.matchAll(TOKEN)].map(m => ({start: m.index, end: m.index + m[0].length, n: /^\p{N}/u.test(m[0]) ? m[0] : norm(m[0])}));
  const take = (slot, n) => slot instanceof Set ? (slot.has(n) ? n : undefined) : slot(n);
  const opens = (slot, part) => slot instanceof Set ? [...slot].some(w => w.startsWith(part)) : slot.open ? slot.open(part) : slot(part) !== undefined;

  // Token yang berakhir tepat di posisi kursor dianggap masih diketik. last: indeks token terakhir yang sudah diperiksa aturan terbuka.
  function attempt(rule, toks, i, caret) {
    const vals = [];
    for (let k = 0; k < rule.slots.length; k++) {
      const tok = toks[i + k];
      if (!tok) return {open: true, k, last: i + k - 1};
      if (tok.end === caret) return opens(rule.slots[k], tok.n) ? {open: true, k, last: i + k} : null;
      const v = take(rule.slots[k], tok.n);
      if (v === undefined) return null;
      vals.push(v);
    }
    const entity = rule.make(vals);
    return entity ? {len: rule.slots.length, entity} : null;
  }

  // Hasil: daftar rentang {start, end, entity, commit} atau {start, end, hold}.
  // commit: kecocokan lengkap dan tidak mungkin diperpanjang lagi. Tanpa commit, entitas tetap berlaku sebagai pratinjau.
  // hold: token yang sedang membentuk kata kunci filter, sehingga tidak dicari sebagai teks.
  function parse(text, rules, forced = false, caret = text.length) {
    const toks = tokenize(text);
    const at = forced ? -1 : caret;
    const out = [];
    for (let i = 0; i < toks.length;) {
      let best = null;
      const opened = [];
      for (const rule of rules) {
        const r = attempt(rule, toks, i, at);
        if (!r) continue;
        if (r.open) opened.push([rule, r]);
        else if (!best || r.len > best.len) best = r;
      }
      if (best) {
        const longer = forced ? [] : opened.filter(([rule]) => rule.slots.length > best.len);
        out.push({start: toks[i].start, end: toks[i + best.len - 1].end, entity: best.entity, commit: !longer.length});
        const reach = Math.max(i + best.len - 1, ...longer.map(([, r]) => r.last));
        if (reach >= i + best.len) out.push({start: toks[i + best.len].start, end: toks[reach].end, hold: true});
        i = reach + 1;
        continue;
      }
      const holds = forced ? [] : opened.filter(([rule, r]) => rule.hold && r.k > 0);
      if (holds.length) {
        const reach = Math.max(...holds.map(([, r]) => r.last));
        out.push({start: toks[i].start, end: toks[reach].end, hold: true});
        i = reach + 1;
        continue;
      }
      i++;
    }
    return out;
  }

  // Menghapus rentang beserta tanda baca yang menempel dan spasi sesudahnya; spasi sebelumnya tetap agar pengguna bisa lanjut mengetik.
  function cut(text, start, end) {
    while (start > 0 && /[^\s\p{L}\p{N}]/u.test(text[start - 1])) start--;
    while (end < text.length && /[^\s\p{L}\p{N}]/u.test(text[end])) end++;
    while (end < text.length && /\s/.test(text[end])) end++;
    return {text: text.slice(0, start) + text.slice(end), start, removed: end - start};
  }

  const W = (...words) => new Set(words);
  const AGE = W('usia', 'umur'), YEAR = W('tahun', 'thn', 'th');
  const SALARY = W('gaji', 'penghasilan', 'pendapatan', 'upah'), CMP = W('min', 'minimal', 'minimum', 'mulai', 'diatas', 'lebih'), RP = W('rp');
  const NO = W('tanpa', 'non', 'bebas'), TEST = W('tes', 'test', 'sertifikat'), LANG = W('toefl', 'ielts', 'toeic', 'bahasa');
  const UNITS = {juta: 1e6, jt: 1e6, j: 1e6, ribu: 1e3, rb: 1e3, k: 1e3};
  const unit = Object.assign(t => UNITS[t], {open: part => Object.keys(UNITS).some(u => u.startsWith(part))});
  const digits = part => /^\d[\d.,]*$/.test(part);
  const age = Object.assign(t => /^\d{2}$/.test(t) && +t >= 15 && +t <= 60 ? +t : undefined, {open: part => /^[1-6]\d?$/.test(part)});
  // Angka kecil (6, 6,5, 6.5) dibaca dalam juta bila tanpa satuan.
  const amount = Object.assign(t => /^[1-9]\d{0,2}([.,]\d{1,2})?$/.test(t) ? parseFloat(t.replace(',', '.')) : undefined, {open: digits});
  const rupiah = Object.assign(t => {
    const v = /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replaceAll('.', '')) : /^\d+$/.test(t) ? Number(t) : NaN;
    return v >= 1e6 && v <= 1e8 ? v : undefined;
  }, {open: digits});
  const money = value => { const v = Math.round(value); return v >= 1e6 && v <= 1e8 ? {key: 'salary', value: v} : undefined; };
  const RULES = [
    {slots: [AGE, age], make: ([, a]) => ({key: 'age', value: a}), hold: true},
    {slots: [AGE, age, YEAR], make: ([, a]) => ({key: 'age', value: a}), hold: true},
    {slots: [age, YEAR], make: ([a]) => ({key: 'age', value: a})},
    {slots: [SALARY, amount], make: ([, v]) => money(v * 1e6), hold: true},
    {slots: [SALARY, amount, unit], make: ([, v, m]) => money(v * m), hold: true},
    {slots: [SALARY, rupiah], make: ([, v]) => money(v), hold: true},
    {slots: [SALARY, CMP, amount], make: ([, , v]) => money(v * 1e6), hold: true},
    {slots: [SALARY, CMP, amount, unit], make: ([, , v, m]) => money(v * m), hold: true},
    {slots: [SALARY, CMP, rupiah], make: ([, , v]) => money(v), hold: true},
    {slots: [RP, rupiah], make: ([, v]) => money(v), hold: true},
    {slots: [RP, amount, unit], make: ([, v, m]) => money(v * m), hold: true},
    {slots: [amount, unit], make: ([v, m]) => money(v * m)},
    {slots: [rupiah], make: ([v]) => money(v)},
    {slots: [W('disabilitas', 'difabel', 'disabel')], make: () => ({key: 'disability', value: '1'})},
    {slots: [NO, LANG], make: () => ({key: 'nolang', value: true}), hold: true},
    {slots: [NO, TEST, LANG], make: () => ({key: 'nolang', value: true}), hold: true},
  ];
  const phrase = (text, entity) => ({slots: norm(text).split(' ').map(w => W(w)), make: () => entity});

  // Kosakata CPNS. Wilayah dikenali dari nama provinsi, singkatan umum, dan kota kantor yang muncul di nama penempatan.
  const REGIONS = [
    ['Aceh'], ['Sumatera Utara', 'sumut'], ['Sumatera Barat', 'sumbar'], ['Riau'], ['Kepulauan Riau', 'kepri'], ['Jambi'], ['Sumatera Selatan', 'sumsel'],
    ['Kepulauan Bangka Belitung', 'bangka belitung', 'babel'], ['Bengkulu'], ['Lampung'], ['Jakarta', 'dki'], ['Jawa Barat', 'jabar'], ['Banten'],
    ['Jawa Tengah', 'jateng'], ['DI Yogyakarta', 'yogyakarta', 'jogja', 'jogjakarta', 'diy'], ['Jawa Timur', 'jatim'], ['Bali'],
    ['Nusa Tenggara Barat', 'ntb'], ['Nusa Tenggara Timur', 'ntt'], ['Kalimantan Barat', 'kalbar'], ['Kalimantan Tengah', 'kalteng'],
    ['Kalimantan Selatan', 'kalsel'], ['Kalimantan Timur', 'kaltim'], ['Kalimantan Utara', 'kaltara'], ['Sulawesi Utara', 'sulut'], ['Gorontalo'],
    ['Sulawesi Tengah', 'sulteng'], ['Sulawesi Barat', 'sulbar'], ['Sulawesi Selatan', 'sulsel'], ['Sulawesi Tenggara', 'sultra'], ['Maluku'],
    ['Maluku Utara', 'malut'], ['Papua'], ['Papua Barat', 'pabar'], ['Papua Barat Daya'], ['Papua Tengah'], ['Papua Pegunungan'], ['Papua Selatan'],
  ];
  const CITY_REGION = {bandung: 'Jawa Barat', bogor: 'Jawa Barat', surabaya: 'Jawa Timur', medan: 'Sumatera Utara', makassar: 'Sulawesi Selatan',
    palembang: 'Sumatera Selatan', denpasar: 'Bali', padang: 'Sumatera Barat', banjarbaru: 'Kalimantan Selatan', samarinda: 'Kalimantan Timur',
    kupang: 'Nusa Tenggara Timur', mataram: 'Nusa Tenggara Barat', jayapura: 'Papua', palu: 'Sulawesi Tengah', manokwari: 'Papua Barat'};
  const SYNONYMS = {prakom: ['pranata komputer'], humas: ['hubungan masyarakat'], programmer: ['pranata komputer', 'pemrograman', 'pengembang'],
    developer: ['pranata komputer', 'pemrograman', 'pengembang'], it: ['teknologi informasi', 'informatika'], ti: ['teknologi informasi', 'informatika'],
    ilkom: ['ilmu komputer'], cyber: ['siber']};
  const ROLE_ALIASES = {prakom: 'pranata komputer', humas: 'pranata hubungan masyarakat', 'pranata humas': 'pranata hubungan masyarakat'};
  const AGENCY_ALIASES = {kemenlu: '20', kejagung: '11', 'kejaksaan agung': '11', imipas: '16', 'mahkamah agung': '09'};
  const regionWords = new Map(REGIONS.map(([label, ...alias]) => [label, [norm(label), ...alias]]));
  // Frasa terpanjang diperiksa dulu lalu dikosongkan, sehingga "Papua Barat Daya" tidak ikut terhitung sebagai "Papua" atau "Papua Barat".
  const REGION_PHRASES = [...regionWords].flatMap(([label, words]) => words.map(p => [p, label])).sort((a, b) => b[0].length - a[0].length);
  function regionsOf(place) {
    let text = ` ${norm(place)} `;
    const found = new Set();
    for (const [p, label] of REGION_PHRASES) if (text.includes(` ${p} `)) { found.add(label); text = text.replaceAll(` ${p} `, ' | '); }
    for (const [city, label] of Object.entries(CITY_REGION)) if (text.includes(` ${city} `)) found.add(label);
    return found;
  }

  // Alias instansi: nama di data formasi, nama di pengumuman, isi kurung, singkatan pada nama berkas PDF, dan alias tambahan.
  function agencyPhrases(agencies, names) {
    const out = new Map();
    const add = (text, value) => { const p = norm(text); if (p && !out.has(p)) out.set(p, value); };
    for (const a of agencies) {
      const value = a.instansi ?? a.instansi_pdf;
      add(value, value);
      add(a.instansi_pdf.replace(/\(.*?\)/g, ''), value);
      for (const alias of (a.instansi_pdf.match(/\((.*?)\)/)?.[1] ?? '').split('/')) add(alias, value);
      for (const word of (a.sumber_pdf.split(' - ')[1] ?? '').split(/[^A-Za-z]+/)) if (word.length >= 2) add(word, value);
      for (const [alias, kode] of Object.entries(AGENCY_ALIASES)) if (kode === a.kode) add(alias, value);
    }
    for (const name of names) add(name, name);
    return [...out];
  }

  const LANG_TEST = /\b(TOEFL|IELTS|TOEIC)\b/i;
  const pieces = value => [...new Set(String(value ?? '').split('|').map(s => s.trim()).filter(Boolean))];
  const code = no => `F-${String(no).padStart(3, '0')}`;
  const marker = r => r.is_disabilitas === null || r.is_disabilitas === undefined || r.is_disabilitas === '' ? 'missing' : String(r.is_disabilitas);
  const prepare = (raw, i) => {
    const requirements = raw.persyaratan.map(s => ({...s, nama: String(s.nama ?? '').trim()}));
    return {...raw, ix: i, no: i + 1, programs: pieces(raw.nama_pendidikan), requirements,
      lang: requirements.some(s => Number(s.mandatory) === 1 && LANG_TEST.test(s.nama)), regions: regionsOf(raw.lokasi_formasi)};
  };

  // Model filter: state berisi pilihan yang sudah dikunci; kueri menambah pratinjau dan kata bebas di atasnya.
  function createFinder(raw, agencies = [], {isSaved = () => false} = {}) {
    const rows = raw.map(prepare);
    const unique = field => [...new Set(rows.map(r => r[field]))];
    const facets = {
      agency: {values: unique('instansi'), test: (r, v) => r.instansi === v},
      role: {values: unique('nama_jabatan'), test: (r, v) => r.nama_jabatan === v},
      region: {values: REGIONS.map(([label]) => label).filter(l => rows.some(r => r.regions.has(l))), test: (r, v) => r.regions.has(v)},
      disability: {values: ['1', '0', 'missing'], test: (r, v) => marker(r) === v},
    };
    const flags = {multi: r => r.jumlah > 1, nolang: r => !r.lang, task: r => !!String(r.jobdesc ?? '').trim(), saved: r => isSaved(r)};

    const agencyAlias = agencyPhrases(agencies, facets.agency.values);
    const roleAlias = facets.role.values.flatMap(role => { const full = norm(role); return [[full, role], [full.replace(/ ahli pertama$/, ''), role]]; });
    for (const [alias, base] of Object.entries(ROLE_ALIASES)) { const role = facets.role.values.find(v => norm(v).startsWith(base)); if (role) roleAlias.push([alias, role]); }
    const regionAlias = [...regionWords].flatMap(([label, words]) => words.map(p => [p, label]));
    const named = [['agency', agencyAlias], ['role', roleAlias], ['region', regionAlias]];
    const rules = [...RULES, ...named.flatMap(([key, list]) => list.map(([p, value]) => phrase(p, {key, value})))];

    const wordsOf = new Map();
    for (const [key, list] of named) for (const [p, value] of list) wordsOf.set(`${key}\n${value}`, `${wordsOf.get(`${key}\n${value}`) ?? ''} ${p}`);
    const entities = [...wordsOf].map(([id, text]) => { const [key, value] = id.split('\n'); return {key, value, words: [...new Set(text.trim().split(' '))]}; });
    const index = createIndex(rows.map(r => [r.nama_jabatan, r.instansi, wordsOf.get(`agency\n${r.instansi}`), r.lokasi_formasi,
      ...[...r.regions].map(l => wordsOf.get(`region\n${l}`)), r.nama_pendidikan, r.jobdesc, r.jabatan_kode, code(r.no), ...r.requirements.map(s => s.nama)].join(' ')), SYNONYMS);

    const blank = () => ({facets: Object.fromEntries(Object.keys(facets).map(k => [k, new Set()])), flags: new Set(), age: NaN, salary: NaN});
    function apply(state, {key, value}) {
      if (facets[key]) state.facets[key].add(value);
      else if (flags[key]) state.flags.add(key);
      else state[key] = value;
    }
    function read(query, state) {
      const spans = parse(query, rules);
      const F = {facets: {}, flags: new Set(state.flags), age: state.age, salary: state.salary, previews: spans.filter(s => s.entity)};
      for (const k in facets) F.facets[k] = new Set(state.facets[k]);
      for (const s of F.previews) apply(F, s.entity);
      let rest = query;
      for (const s of [...spans].reverse()) rest = `${rest.slice(0, s.start)} ${rest.slice(s.end)}`;
      F.terms = terms(rest).map(index.lookup);
      return F;
    }
    function pass(r, F, skip) {
      for (const k in facets) if (k !== skip && F.facets[k].size && ![...F.facets[k]].some(v => facets[k].test(r, v))) return false;
      for (const k of F.flags) if (k !== skip && !flags[k](r)) return false;
      if (!Number.isNaN(F.age) && !(r.usia_min != null && r.usia_max != null && F.age >= r.usia_min && F.age <= r.usia_max)) return false;
      if (!Number.isNaN(F.salary) && !(r.penghasilan_min != null && r.penghasilan_min >= F.salary)) return false;
      return F.terms.every(t => t.rows.has(r.ix));
    }
    // Memindahkan kecocokan yang sudah pasti dari kotak pencarian ke state. Hasil penyaringan tidak berubah.
    function commit(query, state, {forced = false, caret = query.length} = {}) {
      const done = parse(query, rules, forced, caret).filter(s => s.entity && s.commit);
      for (const s of [...done].reverse()) {
        const c = cut(query, s.start, s.end);
        query = c.text;
        if (caret > c.start) caret = Math.max(c.start, caret - c.removed);
        apply(state, s.entity);
      }
      return {query, caret, entities: done.map(s => s.entity)};
    }
    // Jumlah kata ketikan yang menjadi awal kata nama yang berbeda-beda; kata terpanjang dipasangkan lebih dulu.
    function covered(words, name) {
      const free = [...name];
      return [...words].sort((a, b) => b.length - a.length).filter(w => {
        const i = free.findIndex(x => x.startsWith(w));
        return i >= 0 && free.splice(i, 1);
      }).length;
    }
    // Saran untuk 1 sampai 3 kata terakhir yang belum ditafsirkan.
    function suggest(query, state, limit = 8) {
      const taken = parse(query, rules).filter(s => s.entity || s.hold);
      const toks = tokenize(query);
      let first = toks.length;
      while (first > 0 && !taken.some(s => toks[first - 1].start >= s.start && toks[first - 1].end <= s.end)) first--;
      const tail = toks.slice(first);
      for (let k = Math.min(3, tail.length); k >= 1; k--) {
        const frag = tail.slice(-k), words = frag.filter(t => !STOP.has(t.n) || t.end === query.length).map(t => t.n);
        if (!words.length) continue;
        const open = entities.filter(e => !state.facets[e.key].has(e.value));
        let found = open.filter(e => words.every(w => e.words.some(x => x.startsWith(w))));
        if (!found.length) {
          const gap = (w, x) => x.startsWith(w) ? 0 : w.length >= 4 && w[0] === x[0] ? closeness(w, x, 1) : Infinity;
          found = nearest(open, e => Math.max(...words.map(w => Math.min(...e.words.map(x => gap(w, x))))), 1);
        }
        if (!found.length) continue;
        const F = read(query.slice(0, frag[0].start), state);
        const scored = found.map(e => ({...e, start: frag[0].start, end: frag.at(-1).end,
          exact: words.filter(w => e.words.includes(w)).length,
          named: covered(words, norm(e.value).split(' ')),
          count: rows.filter(r => pass(r, F, e.key) && facets[e.key].test(r, e.value)).length}));
        return scored.sort((a, b) => b.exact - a.exact || b.named - a.named || b.count - a.count).slice(0, limit);
      }
      return [];
    }
    // Penjelasan untuk hasil kosong: kata yang tidak ada di data, instansi tanpa formasi, atau kombinasi filter.
    function why(F) {
      const words = F.terms.filter(t => !t.rows.size).map(t => t.term);
      if (words.length) return {kind: 'term', values: words};
      const absent = [...F.facets.agency].filter(v => !facets.agency.values.includes(v));
      if (absent.length) return {kind: 'agency', values: absent};
      return {kind: 'combo', values: []};
    }
    return {rows, facets, flags, blank, apply, read, pass, commit, suggest, why, filter: (query, state) => { const F = read(query, state); return rows.filter(r => pass(r, F)); }};
  }

  return {norm, terms, distance, createIndex, tokenize, parse, cut, phrase, RULES, regionsOf, agencyPhrases, marker, code, createFinder};
})();
if (typeof module !== 'undefined') module.exports = Search;
