'use strict';
// Mesin pencarian tanpa DOM: normalisasi teks, indeks kata dengan toleransi salah ketik, dan pengurai kata kunci terstruktur.
const Search = (() => {
  const NON_ASCII = /[^\x00-\x7F]/;
  const norm = value => {
    const s = String(value ?? '');
    if (!NON_ASCII.test(s)) return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return s.toLocaleLowerCase('id').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  };

  // Kata hubung, kata pengisi kalimat, dan kata kunci filter tidak dicari sebagai teks; kata kunci filter ditangani pengurai.
  const STOP = new Set(['di','ke','dari','yang','yg','dan','untuk','utk','atau','pada','dengan','dgn','sebagai','buat','bagi','ini','itu',
    'formasi','cpns','casn','pns','asn','lowongan','loker','penyandang','orang','cari','mencari','carikan','saya','aku','gue','gw','mau','ingin','pengen',
    'pingin','ada','apa','mana','dong','tolong','semua','daftar','tampilkan','lihat','kerja','bekerja','posisi','jabatan','instansi','wilayah','daerah',
    'provinsi','prov','kota','kabupaten','kab','penempatan','lokasi','s1','sarjana','lulusan','jurusan','fresh','graduate','terbuka','2025','2026',
    'tidak','tak','ga','gak','nggak','enggak','no','perlu','wajib','butuh','pakai','pake','kuota','kebutuhan','banyak','pulau',
    'usia','usianya','umur','umurnya','tahun','thn','th','gaji','gajinya','penghasilan','penghasilannya','pendapatan','upah','juta','jt','ribu','rb','rp',
    'min','minimal','minimum','mulai','diatas','atas','keatas','lebih','paling','sedikit']);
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

  // docs[i] adalah teks (string) atau daftar potongan teks/array untuk baris i.
  function createIndex(docs, synonyms = {}) {
    const strNorm = new Map();
    const strIds = new Map();
    const arrIds = new WeakMap();
    const wordToId = new Map();
    const vocab = [];
    const postings = [];
    let lastDoc = new Int32Array(256).fill(-1);

    const internWord = word => {
      let id = wordToId.get(word);
      if (id === undefined) {
        id = vocab.length;
        wordToId.set(word, id);
        vocab.push(word);
        postings.push([]);
        if (id >= lastDoc.length) {
          const grown = new Int32Array(lastDoc.length * 2).fill(-1);
          grown.set(lastDoc);
          lastDoc = grown;
        }
      }
      return id;
    };
    const normCached = s => {
      if (!s) return '';
      let v = strNorm.get(s);
      if (v === undefined) { v = norm(s); strNorm.set(s, v); }
      return v;
    };
    const idsOfStr = s => {
      if (!s) return [];
      let ids = strIds.get(s);
      if (ids === undefined) {
        const n = normCached(s);
        if (!n) ids = [];
        else {
          const parts = n.split(' ');
          const out = [];
          for (let j = 0; j < parts.length; j++) out.push(internWord(parts[j]));
          ids = out;
        }
        strIds.set(s, ids);
      }
      return ids;
    };
    const idsOfArr = arr => {
      let ids = arrIds.get(arr);
      if (ids !== undefined) return ids;
      const seen = new Set();
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        const parts = idsOfStr(typeof item === 'string' ? item : item?.nama);
        for (let j = 0; j < parts.length; j++) seen.add(parts[j]);
      }
      ids = [...seen];
      arrIds.set(arr, ids);
      return ids;
    };

    const docTextCache = new Array(docs.length);
    const getDocText = i => {
      let t = docTextCache[i];
      if (t !== undefined) return t;
      const d = docs[i];
      if (typeof d === 'string') {
        t = ` ${normCached(d)} `;
      } else {
        const parts = [];
        for (let k = 0; k < d.length; k++) {
          const chunk = d[k];
          if (!chunk) continue;
          if (Array.isArray(chunk)) {
            for (let m = 0; m < chunk.length; m++) {
              const s = typeof chunk[m] === 'string' ? chunk[m] : chunk[m]?.nama;
              const n = normCached(s);
              if (n) parts.push(n);
            }
          } else {
            const n = normCached(chunk);
            if (n) parts.push(n);
          }
        }
        t = ` ${parts.join(' ')} `;
      }
      docTextCache[i] = t;
      return t;
    };

    const addIds = (ids, docIdx) => {
      for (let j = 0; j < ids.length; j++) {
        const id = ids[j];
        if (lastDoc[id] !== docIdx) {
          lastDoc[id] = docIdx;
          postings[id].push(docIdx);
        }
      }
    };
    for (let i = 0; i < docs.length; i++) {
      const d = docs[i];
      if (typeof d === 'string') {
        addIds(idsOfStr(d), i);
      } else {
        for (let k = 0; k < d.length; k++) {
          const chunk = d[k];
          if (!chunk) continue;
          addIds(Array.isArray(chunk) ? idsOfArr(chunk) : idsOfStr(chunk), i);
        }
      }
    }

    const cache = new Map();
    function lookup(term) {
      if (cache.has(term)) return cache.get(term);
      const rows = new Set();
      const addId = id => {
        const list = postings[id];
        for (let i = 0; i < list.length; i++) rows.add(list[i]);
      };
      let directCount = 0;
      for (let i = 0; i < vocab.length; i++) {
        const w = vocab[i];
        if (w.startsWith(term) || (term.length >= 3 && w.includes(term))) {
          directCount++;
          addId(i);
        }
      }
      // Koreksi ejaan hanya dipakai bila kata yang diketik tidak ditemukan sama sekali.
      let near = [];
      if (!directCount && term.length >= 4) {
        const max = term.length >= 8 ? 2 : 1;
        near = nearest(vocab.filter(w => w[0] === term[0]), w => closeness(term, w, max), max);
        for (let i = 0; i < near.length; i++) addId(wordToId.get(near[i]));
      }
      const alike = synonyms[term] ?? [];
      for (const phrase of alike) {
        const sp = phrase.indexOf(' ');
        if (sp < 0) {
          for (let i = 0; i < vocab.length; i++) {
            if (vocab[i].startsWith(phrase)) addId(i);
          }
        } else {
          const firstId = wordToId.get(phrase.slice(0, sp));
          const cand = firstId === undefined ? null : postings[firstId];
          if (cand) {
            const needle = ` ${phrase}`;
            for (let i = 0; i < cand.length; i++) {
              const idx = cand[i];
              if (!rows.has(idx) && getDocText(idx).includes(needle)) rows.add(idx);
            }
          }
        }
      }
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

  const ruleIndexCache = new WeakMap();
  function indexRules(rules) {
    let idx = ruleIndexCache.get(rules);
    if (idx) return idx;
    const byWord = new Map();
    const dynamic = [];
    for (const rule of rules) {
      const first = rule.slots[0];
      if (first instanceof Set) {
        for (const w of first) {
          let list = byWord.get(w);
          if (!list) byWord.set(w, list = []);
          list.push(rule);
        }
      } else {
        dynamic.push(rule);
      }
    }
    idx = {byWord, dynamic, keys: [...byWord.keys()]};
    ruleIndexCache.set(rules, idx);
    return idx;
  }

  // Hasil: daftar rentang {start, end, entity, commit} atau {start, end, hold}.
  // commit: kecocokan lengkap dan tidak mungkin diperpanjang lagi. Tanpa commit, entitas tetap berlaku sebagai pratinjau.
  // hold: token yang sedang membentuk kata kunci filter, sehingga tidak dicari sebagai teks.
  function parse(text, rules, forced = false, caret = text.length) {
    const toks = tokenize(text);
    const at = forced ? -1 : caret;
    const out = [];
    const {byWord, dynamic, keys} = indexRules(rules);
    for (let i = 0; i < toks.length;) {
      let best = null;
      const opened = [];
      const tok = toks[i];
      const check = rule => {
        const r = attempt(rule, toks, i, at);
        if (!r) return;
        if (r.open) opened.push([rule, r]);
        else if (!best || r.len > best.len) best = r;
      };
      if (tok.end === at) {
        const seen = new Set();
        for (let k = 0; k < keys.length; k++) {
          if (keys[k].startsWith(tok.n)) {
            const list = byWord.get(keys[k]);
            for (let m = 0; m < list.length; m++) {
              if (!seen.has(list[m])) { seen.add(list[m]); check(list[m]); }
            }
          }
        }
      } else {
        const list = byWord.get(tok.n);
        if (list) for (let m = 0; m < list.length; m++) check(list[m]);
      }
      for (let m = 0; m < dynamic.length; m++) check(dynamic[m]);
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
  const AGE = W('usia', 'usianya', 'umur', 'umurnya'), YEAR = W('tahun', 'thn', 'th');
  const SALARY = W('gaji', 'gajinya', 'penghasilan', 'penghasilannya', 'pendapatan', 'upah'), CMP = W('min', 'minimal', 'minimum', 'mulai', 'diatas'), RP = W('rp');
  const CMP2 = [[W('di', 'lebih'), W('atas', 'dari')], [W('paling'), W('sedikit')]];
  const UP = [[W('keatas')], [W('ke'), W('atas')]];
  const NO = W('tanpa', 'non', 'bebas', 'tidak', 'tak', 'ga', 'gak', 'nggak', 'enggak', 'no'), NEED = W('perlu', 'wajib', 'butuh', 'pakai', 'pake', 'ada');
  const TEST = W('tes', 'test', 'sertifikat'), LANG = W('toefl', 'ielts', 'toeic', 'bahasa');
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
    ...CMP2.flatMap(cmp => [
      {slots: [SALARY, ...cmp, amount], make: a => money(a.at(-1) * 1e6), hold: true},
      {slots: [SALARY, ...cmp, amount, unit], make: a => money(a.at(-2) * a.at(-1)), hold: true},
      {slots: [SALARY, ...cmp, rupiah], make: a => money(a.at(-1)), hold: true},
    ]),
    ...UP.flatMap(up => [
      {slots: [amount, unit, ...up], make: ([v, m]) => money(v * m)},
      {slots: [SALARY, amount, unit, ...up], make: ([, v, m]) => money(v * m), hold: true},
    ]),
    {slots: [W('disabilitas', 'difabel', 'disabel')], make: () => ({key: 'disability', value: '1'})},
    ...[[NO, LANG], [NO, TEST, LANG], [NO, NEED, LANG], [NO, NEED, TEST, LANG]].map(slots => ({slots, make: () => ({key: 'nolang', value: true}), hold: true})),
    ...[[W('lebih'), W('dari'), W('1', 'satu')], [W('lebih'), W('dari'), W('1', 'satu'), W('orang')], [W('minimal', 'min', 'minimum'), W('2', 'dua'), W('orang')],
      [W('kuota', 'kebutuhan'), W('banyak', 'besar')], [W('butuh'), W('banyak')]].map(slots => ({slots, make: () => ({key: 'multi', value: true}), hold: true})),
    ...[[W('jobdesc', 'jobdesk')], [W('ada', 'dengan', 'punya'), W('jobdesc', 'jobdesk')], [W('uraian', 'deskripsi'), W('tugas', 'pekerjaan')],
      [W('ada', 'dengan', 'punya'), W('uraian', 'deskripsi'), W('tugas', 'pekerjaan')]].map(slots => ({slots, make: () => ({key: 'task', value: true})})),
    {slots: [W('tersimpan', 'disimpan', 'favorit', 'bookmark')], make: () => ({key: 'saved', value: true})},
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
  const ISLANDS = [
    ['Sumatera', ['sumatera', 'sumatra', 'pulau sumatera'], ['Aceh', 'Sumatera Utara', 'Sumatera Barat', 'Riau', 'Kepulauan Riau', 'Jambi', 'Sumatera Selatan', 'Kepulauan Bangka Belitung', 'Bengkulu', 'Lampung']],
    ['Jawa', ['jawa', 'pulau jawa'], ['Jakarta', 'Jawa Barat', 'Banten', 'Jawa Tengah', 'DI Yogyakarta', 'Jawa Timur']],
    ['Bali dan Nusa Tenggara', ['nusa tenggara', 'bali nusra', 'nusra', 'bali dan nusa tenggara'], ['Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur']],
    ['Kalimantan', ['kalimantan', 'borneo', 'pulau kalimantan'], ['Kalimantan Barat', 'Kalimantan Tengah', 'Kalimantan Selatan', 'Kalimantan Timur', 'Kalimantan Utara']],
    ['Sulawesi', ['sulawesi', 'celebes', 'pulau sulawesi'], ['Sulawesi Utara', 'Gorontalo', 'Sulawesi Tengah', 'Sulawesi Barat', 'Sulawesi Selatan', 'Sulawesi Tenggara']],
    ['Maluku', ['kepulauan maluku', 'pulau maluku'], ['Maluku', 'Maluku Utara']],
    ['Papua', ['tanah papua', 'pulau papua', 'papua raya'], ['Papua', 'Papua Barat', 'Papua Barat Daya', 'Papua Tengah', 'Papua Pegunungan', 'Papua Selatan']],
  ];
  const ISLAND_OF = new Map(ISLANDS.flatMap(([island, , provinces]) => provinces.map(p => [p, island])));
  // Kota, taman nasional, dan balai DAS yang tertulis di nama penempatan, dipetakan ke provinsi kantornya.
  const PLACE_REGION = {
    'banda aceh': 'Aceh', lhokseumawe: 'Aceh', medan: 'Sumatera Utara', binjai: 'Sumatera Utara', 'pematang siantar': 'Sumatera Utara', pematangsiantar: 'Sumatera Utara',
    padang: 'Sumatera Barat', bukittinggi: 'Sumatera Barat', pekanbaru: 'Riau', dumai: 'Riau', kampar: 'Riau', batam: 'Kepulauan Riau', 'tanjung pinang': 'Kepulauan Riau',
    tanjungpinang: 'Kepulauan Riau', palembang: 'Sumatera Selatan', 'lubuk linggau': 'Sumatera Selatan', lubuklinggau: 'Sumatera Selatan', 'pangkal pinang': 'Kepulauan Bangka Belitung',
    pangkalpinang: 'Kepulauan Bangka Belitung', 'bandar lampung': 'Lampung', serang: 'Banten', tangerang: 'Banten', cilegon: 'Banten',
    bandung: 'Jawa Barat', bogor: 'Jawa Barat', depok: 'Jawa Barat', bekasi: 'Jawa Barat', cirebon: 'Jawa Barat', tasikmalaya: 'Jawa Barat', sukabumi: 'Jawa Barat',
    semarang: 'Jawa Tengah', surakarta: 'Jawa Tengah', purwokerto: 'Jawa Tengah', baturraden: 'Jawa Tengah', magelang: 'Jawa Tengah', tegal: 'Jawa Tengah',
    sleman: 'DI Yogyakarta', bantul: 'DI Yogyakarta', surabaya: 'Jawa Timur', malang: 'Jawa Timur', kediri: 'Jawa Timur', jember: 'Jawa Timur', madiun: 'Jawa Timur',
    sidoarjo: 'Jawa Timur', banyuwangi: 'Jawa Timur', denpasar: 'Bali', mataram: 'Nusa Tenggara Barat', kupang: 'Nusa Tenggara Timur', 'labuan bajo': 'Nusa Tenggara Timur',
    ende: 'Nusa Tenggara Timur', maumere: 'Nusa Tenggara Timur', pontianak: 'Kalimantan Barat', singkawang: 'Kalimantan Barat', 'palangka raya': 'Kalimantan Tengah',
    palangkaraya: 'Kalimantan Tengah', banjarmasin: 'Kalimantan Selatan', banjarbaru: 'Kalimantan Selatan', samarinda: 'Kalimantan Timur', balikpapan: 'Kalimantan Timur',
    bontang: 'Kalimantan Timur', 'tanjung selor': 'Kalimantan Utara', tarakan: 'Kalimantan Utara', manado: 'Sulawesi Utara', bitung: 'Sulawesi Utara', palu: 'Sulawesi Tengah',
    mamuju: 'Sulawesi Barat', makassar: 'Sulawesi Selatan', parepare: 'Sulawesi Selatan', palopo: 'Sulawesi Selatan', kendari: 'Sulawesi Tenggara', baubau: 'Sulawesi Tenggara',
    ambon: 'Maluku', tual: 'Maluku', ternate: 'Maluku Utara', sofifi: 'Maluku Utara', jayapura: 'Papua', biak: 'Papua', manokwari: 'Papua Barat', sorong: 'Papua Barat Daya',
    nabire: 'Papua Tengah', timika: 'Papua Tengah', wamena: 'Papua Pegunungan', merauke: 'Papua Selatan',
    'gunung leuser': ['Aceh', 'Sumatera Utara'], 'batang gadis': 'Sumatera Utara', 'tesso nilo': 'Riau', 'bukit tiga puluh': ['Riau', 'Jambi'], 'bukit dua belas': 'Jambi',
    'kerinci seblat': 'Jambi', batanghari: 'Jambi', berbak: ['Jambi', 'Sumatera Selatan'], 'aliran sungai musi': 'Sumatera Selatan', ketahun: 'Bengkulu',
    'bukit barisan selatan': ['Lampung', 'Bengkulu'], 'ujung kulon': 'Banten', halimun: ['Jawa Barat', 'Banten'], 'gede pangrango': 'Jawa Barat', 'gunung ciremai': 'Jawa Barat',
    'citarum ciliwung': 'Jawa Barat', 'cimanuk citanduy': 'Jawa Barat', 'pemali jratun': 'Jawa Tengah', 'aliran sungai solo': 'Jawa Tengah',
    'serayu opak progo': ['DI Yogyakarta', 'Jawa Tengah'], 'gunung merapi': ['DI Yogyakarta', 'Jawa Tengah'], 'bromo tengger semeru': 'Jawa Timur', 'meru betiri': 'Jawa Timur',
    'unda anyar': 'Bali', 'gunung rinjani': 'Nusa Tenggara Barat', tambora: 'Nusa Tenggara Barat', 'dodokan moyosari': 'Nusa Tenggara Barat', kelimutu: 'Nusa Tenggara Timur',
    komodo: 'Nusa Tenggara Timur', 'betung kerihun': 'Kalimantan Barat', 'gunung palung': 'Kalimantan Barat', 'aliran sungai kapuas': 'Kalimantan Barat',
    'tanjung puting': 'Kalimantan Tengah', sebangau: 'Kalimantan Tengah', 'aliran sungai barito': 'Kalimantan Selatan', 'taman nasional kutai': 'Kalimantan Timur',
    'mahakam berau': 'Kalimantan Timur', 'kayan mentarang': 'Kalimantan Utara', tondano: 'Sulawesi Utara', 'bogani nani wartabone': ['Sulawesi Utara', 'Gorontalo'],
    'bone limboto': 'Gorontalo', 'lore lindu': 'Sulawesi Tengah', togean: 'Sulawesi Tengah', 'aliran sungai karama': 'Sulawesi Barat', 'bantimurung bulusaraung': 'Sulawesi Selatan',
    konaweha: 'Sulawesi Tenggara', 'rawa aopa': 'Sulawesi Tenggara', waehapu: 'Maluku', memberamo: 'Papua', wasur: 'Papua Selatan',
  };
  const DEV = ['pranata komputer', 'pemrograman', 'pengembang', 'aplikasi', 'perangkat lunak'];
  const SYNONYMS = {prakom: ['pranata komputer'], humas: ['hubungan masyarakat'], programmer: DEV, developer: DEV, coding: DEV, koding: DEV, software: DEV,
    it: ['teknologi informasi', 'informatika'], ti: ['teknologi informasi', 'informatika'], tik: ['teknologi informasi', 'informatika'],
    ilkom: ['ilmu komputer'], cyber: ['siber', 'sandi'], security: ['siber', 'keamanan informasi', 'sandi'], keamanan: ['siber', 'keamanan informasi', 'sandi'],
    jaringan: ['jaringan', 'infrastruktur'], network: ['jaringan', 'infrastruktur'], database: ['basis data', 'database'],
    web: ['website', 'laman', 'aplikasi'], digital: ['digital', 'transformasi digital', 'spbe']};
  const ROLE_ALIASES = {prakom: 'pranata komputer', humas: 'pranata hubungan masyarakat', 'pranata humas': 'pranata hubungan masyarakat', arsip: 'arsiparis',
    sandi: 'sandiman', persandian: 'sandiman', spbe: 'penata kelola informatika spbe', hki: 'analis kekayaan intelektual', 'kekayaan intelektual': 'analis kekayaan intelektual',
    'analis imigrasi': 'analis keimigrasian', diplomatik: 'pranata informasi diplomatik', 'teknologi pembelajaran': 'pengembang teknologi pembelajaran',
    perizinan: 'penata perizinan', manggala: 'manggala informatika'};
  const AGENCY_ALIASES = {kemenlu: '20', kejagung: '11', 'kejaksaan agung': '11', imipas: '16', 'mahkamah agung': '09', kemendikbud: '02', diknas: '02',
    kemkes: '03', kemhut: '05', klhk: '05', kemkop: '07', kemham: '17', kemkeu: '21', kemtan: '22', kemkum: '15', polisi: '24', kepolisian: '24',
    kemendiktisaintek: '25', diktisaintek: '25', dikti: '25'};
  const regionWords = new Map(REGIONS.map(([label, ...alias]) => [label, [norm(label), ...alias]]));
  // Frasa terpanjang diperiksa dulu lalu dikosongkan, sehingga "Papua Barat Daya" tidak ikut terhitung sebagai "Papua" atau "Papua Barat".
  const REGION_PHRASES = [...regionWords].flatMap(([label, words]) => words.map(p => [p, label])).sort((a, b) => b[0].length - a[0].length);
  // Nama pulau yang tersisa sesudah nama provinsi dikosongkan, misalnya "Wilayah Kalimantan", dihitung sebagai pulau.
  const ISLAND_PHRASES = ISLANDS.flatMap(([island, words]) => words.map(p => [p, island])).sort((a, b) => b[0].length - a[0].length);
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const REGION_LABEL = new Map(REGION_PHRASES);
  const REGION_RE = new RegExp(`(?<= )(${REGION_PHRASES.map(([p]) => escapeRe(p)).join('|')})(?= )`, 'g');
  const PLACE_KEYS = Object.keys(PLACE_REGION).sort((a, b) => b.length - a.length);
  const PLACE_RE = new RegExp(`(?<= )(${PLACE_KEYS.map(escapeRe).join('|')})(?= )`, 'g');
  const ISLAND_LABEL = new Map(ISLAND_PHRASES);
  const ISLAND_RE = new RegExp(`(?<= )(${ISLAND_PHRASES.map(([p]) => escapeRe(p)).join('|')})(?= )`, 'g');
  const locateCache = new Map();
  function locate(place) {
    const key = String(place ?? '');
    let cached = locateCache.get(key);
    if (cached) return cached;
    let text = ` ${norm(key)} `;
    const regions = new Set(), islands = new Set();
    text = text.replace(REGION_RE, m => { regions.add(REGION_LABEL.get(m)); return '|'; });
    for (const m of text.matchAll(PLACE_RE)) {
      const labels = PLACE_REGION[m[1]];
      if (Array.isArray(labels)) for (let i = 0; i < labels.length; i++) regions.add(labels[i]);
      else regions.add(labels);
    }
    for (const r of regions) islands.add(ISLAND_OF.get(r));
    for (const m of text.matchAll(ISLAND_RE)) islands.add(ISLAND_LABEL.get(m[1]));
    cached = {regions, islands};
    locateCache.set(key, cached);
    return cached;
  }
  const regionsOf = place => new Set(locate(place).regions);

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
  const reqCache = new WeakMap();
  const prepare = (raw, i) => {
    const rawReq = raw.persyaratan || [];
    let reqInfo = reqCache.get(rawReq);
    if (!reqInfo) {
      const list = rawReq.map(s => ({...s, nama: String(s.nama ?? '').trim()}));
      reqInfo = {list, hasLang: list.some(s => Number(s.mandatory) === 1 && LANG_TEST.test(s.nama))};
      reqCache.set(rawReq, reqInfo);
    }
    const base = locate(raw.lokasi_formasi ?? raw.lokasi_raw);
    let regions = base.regions, islands = base.islands;
    if (raw.region?.provinsi) {
      const declared = locate(raw.region.provinsi);
      if (declared.regions.size || declared.islands.size) {
        regions = new Set(base.regions);
        islands = new Set(base.islands);
        for (const region of declared.regions) regions.add(region);
        for (const island of declared.islands) islands.add(island);
      }
    }
    return {...raw, ix: i, no: i + 1, role: roleBase(raw.nama_jabatan),
      programs: Array.isArray(raw.pendidikan_list) ? raw.pendidikan_list : pieces(raw.nama_pendidikan),
      requirements: reqInfo.list,
      lang: raw.language ? ['admin','post'].includes(raw.language.type) : reqInfo.hasLang,
      regions, islands};
  };

  // Jabatan tanpa jenjang dan spesialisasi: "Dokter Ahli Pertama - Dokter (Umum)" menjadi "Dokter".
  const LEVEL_TAIL = /\s+(ahli pertama|ahli muda|ahli madya|ahli utama|pemula|terampil|mahir|penyelia|asisten ahli|lektor kepala|lektor|profesor)$/i;
  const roleBase = name => String(name ?? '').split(' - ')[0].trim().replace(LEVEL_TAIL, '').trim() || String(name ?? '');

  // Model filter: state berisi pilihan yang sudah dikunci; kueri menambah pratinjau dan kata bebas di atasnya.
  function createFinder(raw, agencies = [], {isSaved = () => false} = {}) {
    const rows = raw.map(prepare);
    const unique = field => [...new Set(rows.map(r => r[field]))];
    const facets = {
      agency: {values: unique('instansi'), test: (r, v) => r.instansi === v},
      role: {values: unique('role'), test: (r, v) => r.role === v},
      island: {values: ISLANDS.map(([label]) => label).filter(l => rows.some(r => r.islands.has(l))), test: (r, v) => r.islands.has(v)},
      region: {values: REGIONS.map(([label]) => label).filter(l => rows.some(r => r.regions.has(l))), test: (r, v) => r.regions.has(v)},
      disability: {values: ['1', '0', 'missing'], test: (r, v) => marker(r) === v},
    };
    const flags = {multi: r => r.jumlah > 1, nolang: r => !r.lang, task: r => !!String(r.jobdesc ?? '').trim(), saved: r => isSaved(r)};

    const agencyAlias = agencyPhrases(agencies, facets.agency.values);
    const roleAlias = facets.role.values.map(role => [norm(role), role]);
    for (const [alias, base] of Object.entries(ROLE_ALIASES)) { const role = facets.role.values.find(v => norm(v).startsWith(base)); if (role) roleAlias.push([alias, role]); }
    const regionAlias = [...regionWords].flatMap(([label, words]) => words.map(p => [p, label]));
    const islandAlias = ISLANDS.flatMap(([label, words]) => words.map(p => [p, label]));
    const named = [['agency', agencyAlias], ['role', roleAlias], ['region', regionAlias], ['island', islandAlias]];
    const outsideJava = facets.island.values.filter(v => v !== 'Jawa');
    const rules = [...RULES, ...named.flatMap(([key, list]) => list.map(([p, value]) => phrase(p, {key, value}))),
      ...['luar jawa', 'luar pulau jawa', 'di luar jawa'].map(p => phrase(p, {key: 'island', values: outsideJava, label: 'Luar Jawa'}))];

    const wordsOf = new Map();
    for (const [key, list] of named) for (const [p, value] of list) wordsOf.set(`${key}\n${value}`, `${wordsOf.get(`${key}\n${value}`) ?? ''} ${p}`);
    const entities = [...wordsOf].map(([id, text]) => { const [key, value] = id.split('\n'); return {key, value, words: [...new Set(text.trim().split(' '))]}; });
    let index = null;
    const getIndex = () => index ?? (index = createIndex(rows.map(r => [
      r.nama_jabatan, r.instansi, wordsOf.get(`agency\n${r.instansi}`), r.lokasi_formasi ?? r.lokasi_raw,
      ...[...r.regions].map(l => wordsOf.get(`region\n${l}`)),
      r.programs, r.jobdesc, r.jabatan_kode, code(r.no), r.requirements,
    ]), SYNONYMS));

    const blank = () => ({facets: Object.fromEntries(Object.keys(facets).map(k => [k, new Set()])), flags: new Set(), age: NaN, salary: NaN});
    function apply(state, {key, value, values = [value]}) {
      if (facets[key]) values.forEach(v => state.facets[key].add(v));
      else if (flags[key]) state.flags.add(key);
      else state[key] = value;
    }
    // Kata yang sama sekali tidak ada di data diabaikan agar kalimat bebas tidak mengosongkan hasil; kata itu dilaporkan lewat F.ignored.
    function read(query, state, {forced = false} = {}) {
      const spans = parse(query, rules, forced);
      const F = {facets: {}, flags: new Set(state.flags), age: state.age, salary: state.salary, previews: spans.filter(s => s.entity)};
      for (const k in facets) F.facets[k] = new Set(state.facets[k]);
      for (const s of F.previews) apply(F, s.entity);
      let rest = query;
      for (const s of [...spans].reverse()) rest = `${rest.slice(0, s.start)} ${rest.slice(s.end)}`;
      const restTerms = terms(rest);
      const looked = restTerms.length ? restTerms.map(getIndex().lookup) : [];
      F.terms = looked.filter(t => t.rows.size);
      F.ignored = looked.filter(t => !t.rows.size).map(t => t.term);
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
    function suggest(query, state, limit = 8, scope = () => true) {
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
        const baseRows = rows.filter(r => scope(r) && pass(r, F));
        const scored = found.map(e => {
          const test = facets[e.key].test;
          let count = 0;
          for (let i = 0; i < baseRows.length; i++) if (test(baseRows[i], e.value)) count++;
          return {...e, start: frag[0].start, end: frag.at(-1).end,
            exact: words.filter(w => e.words.includes(w)).length,
            named: covered(words, norm(e.value).split(' ')),
            count};
        });
        return scored.sort((a, b) => b.exact - a.exact || b.named - a.named || b.count - a.count).slice(0, limit);
      }
      return [];
    }
    // Penjelasan untuk hasil kosong: instansi tanpa formasi, atau daftar pelonggaran (hapus satu filter, turunkan penghasilan) beserta jumlah hasilnya.
    function why(F) {
      const absent = [...F.facets.agency].filter(v => !facets.agency.values.includes(v));
      if (absent.length) return {kind: 'agency', values: absent};
      const count = G => rows.filter(r => pass(r, G)).length;
      const options = [];
      for (const k in facets) if (F.facets[k].size) options.push({key: k, values: [...F.facets[k]], count: count({...F, facets: {...F.facets, [k]: new Set()}})});
      for (const k of F.flags) options.push({key: k, count: count({...F, flags: new Set([...F.flags].filter(x => x !== k))})});
      if (!Number.isNaN(F.age)) options.push({key: 'age', value: F.age, count: count({...F, age: NaN})});
      if (!Number.isNaN(F.salary)) {
        const floors = rows.filter(r => pass(r, {...F, salary: NaN}) && r.penghasilan_min != null).map(r => r.penghasilan_min);
        const to = floors.length ? Math.max(...floors) : NaN;
        options.push({key: 'salary', value: F.salary, to, count: count({...F, salary: to})});
      }
      for (const t of F.terms) options.push({key: 'term', value: t.term, count: count({...F, terms: F.terms.filter(x => x !== t)})});
      return {kind: 'relax', options: options.filter(o => o.count).sort((x, y) => y.count - x.count)};
    }
    const filter = (query, state, options) => { const F = read(query, state, options); return rows.filter(r => pass(r, F)); };
    return {rows, facets, flags, blank, apply, read, pass, commit, suggest, why, filter};
  }

  return {norm, terms, distance, createIndex, tokenize, parse, cut, phrase, RULES, regionsOf, agencyPhrases, marker, code, createFinder};
})();
export default Search;
