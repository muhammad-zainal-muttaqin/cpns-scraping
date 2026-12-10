// Columnar natural-language search engine: query parser, word-snapped SIMD corpus matcher, bitsets, suggestions & relaxations.

const NON_ASCII = /[^\x00-\x7F]/;
const NON_ASCII_LETTER = /[\u00C0-\u024F\u0300-\u036f]/;
export function norm(value) {
  const s = String(value ?? '');
  if (!NON_ASCII.test(s)) return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return s.toLocaleLowerCase('id').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const STOP = new Set(
  'di ke dari yang yg dan untuk utk atau pada dengan dgn sebagai buat bagi ini itu formasi cpns casn pns asn lowongan loker penyandang orang cari mencari carikan saya aku gue gw mau ingin pengen pingin ada apa mana dong tolong semua daftar tampilkan lihat kerja bekerja posisi jabatan instansi wilayah daerah provinsi prov kota kabupaten kab penempatan lokasi s1 sarjana lulusan jurusan fresh graduate terbuka 2025 2026 tidak tak ga gak nggak enggak no perlu wajib butuh pakai pake kuota kebutuhan banyak pulau usia usianya umur umurnya tahun thn th gaji gajinya penghasilan penghasilannya pendapatan upah juta jt ribu rb rp min minimal minimum mulai diatas atas keatas lebih paling sedikit'.split(' '),
);
const terms = text => norm(text).split(' ').filter(t => t && !STOP.has(t));

const dp0 = new Float64Array(64), dp1 = new Float64Array(64), dp2 = new Float64Array(64);
export function distance(a, b, max, lb = b.length) {
  const la = a.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let before = null;
  let prev = lb < 64 ? dp0 : new Float64Array(lb + 1), cur = lb < 64 ? dp1 : new Float64Array(lb + 1), bkp = lb < 64 ? dp2 : new Float64Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let low = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      let v = prev[j] + 1;
      const ins = cur[j - 1] + 1; if (ins < v) v = ins;
      const sub = prev[j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1); if (sub < v) v = sub;
      if (before && j > 1 && ai === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        const tr = before[j - 2] + 0.5; if (tr < v) v = tr;
      }
      cur[j] = v; if (v < low) low = v;
    }
    if (low > max) return max + 1;
    const tmp = before || bkp; before = prev; prev = cur; cur = tmp;
  }
  return prev[lb];
}

const closeness = (t, w, max) => Math.min(distance(t, w, max), w.length > t.length ? distance(t, w, max, t.length) : Infinity);
function nearest(items, score, max) {
  let best = max + 1;
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const d = score(items[i], best <= max ? best : max);
    if (d <= max) { if (d < best) { best = d; out.length = 0; out.push(items[i]); } else if (d === best) out.push(items[i]); }
  }
  return out;
}

const TOKEN = /\p{L}+|\p{N}(?:[\p{N}.,]*\p{N})?/gu;
export function tokenize(text) {
  if (NON_ASCII.test(text)) {
    return [...text.matchAll(TOKEN)].map(m => ({ start: m.index, end: m.index + m[0].length, n: /^\p{N}/u.test(m[0]) ? m[0] : norm(m[0]) }));
  }
  const out = [], len = text.length;
  for (let i = 0; i < len;) {
    const c = text.charCodeAt(i);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
      let e = i + 1;
      while (e < len) { const k = text.charCodeAt(e); if ((k >= 65 && k <= 90) || (k >= 97 && k <= 122)) e++; else break; }
      out.push({ start: i, end: e, n: text.slice(i, e).toLowerCase() });
      i = e;
    } else if (c >= 48 && c <= 57) {
      let e = i + 1, lastDigit = e;
      while (e < len) {
        const k = text.charCodeAt(e);
        if (k >= 48 && k <= 57) { e++; lastDigit = e; }
        else if (k === 46 || k === 44) e++;
        else break;
      }
      out.push({ start: i, end: lastDigit, n: text.slice(i, lastDigit) });
      i = lastDigit;
    } else i++;
  }
  return out;
}

export function cut(text, start, end) {
  while (start > 0 && /[^\s\p{L}\p{N}]/u.test(text[start - 1])) start--;
  while (end < text.length && /[^\s\p{L}\p{N}]/u.test(text[end])) end++;
  while (end < text.length && /\s/.test(text[end])) end++;
  return { text: text.slice(0, start) + text.slice(end), start, removed: end - start };
}

const take = (slot, n) => typeof slot === 'string' ? (slot === n ? n : undefined) : slot instanceof Set ? (slot.has(n) ? n : undefined) : slot(n);
const opens = (slot, p) => typeof slot === 'string' ? slot.startsWith(p) : slot instanceof Set ? [...slot].some(w => w.startsWith(p)) : slot.open ? slot.open(p) : slot(p) !== undefined;

function attempt(rule, toks, i, caret) {
  const vals = [];
  for (let k = 0; k < rule.slots.length; k++) {
    const tok = toks[i + k];
    if (!tok) return { open: true, k, last: i + k - 1 };
    if (tok.end === caret) return opens(rule.slots[k], tok.n) ? { open: true, k, last: i + k } : null;
    const v = take(rule.slots[k], tok.n);
    if (v === undefined) return null;
    vals.push(v);
  }
  const entity = rule.make(vals);
  return entity ? { len: rule.slots.length, entity } : null;
}

function indexRules(rules) {
  const byWord = new Map(), dynamic = [];
  const add = (w, rule) => { let list = byWord.get(w); if (!list) byWord.set(w, list = []); list.push(rule); };
  for (const rule of rules) {
    const first = rule.slots[0];
    if (typeof first === 'string') add(first, rule);
    else if (first instanceof Set) for (const w of first) add(w, rule);
    else dynamic.push(rule);
  }
  return { byWord, dynamic, keys: [...byWord.keys()] };
}

function parseWithIndex(text, rIdx, forced = false, caret = text.length) {
  const toks = tokenize(text), at = forced ? -1 : caret, out = [];
  const { byWord, dynamic, keys } = rIdx;
  for (let i = 0; i < toks.length;) {
    let best = null;
    const opened = [], tok = toks[i];
    const check = rule => {
      const r = attempt(rule, toks, i, at);
      if (!r) return;
      if (r.open) opened.push([rule, r]);
      else if (!best || r.len > best.len) best = r;
    };
    if (tok.end === at) {
      const seen = new Set();
      for (let k = 0; k < keys.length; k++) {
        if (!keys[k].startsWith(tok.n)) continue;
        const list = byWord.get(keys[k]);
        for (let m = 0; m < list.length; m++) if (!seen.has(list[m])) { seen.add(list[m]); check(list[m]); }
      }
    } else {
      const list = byWord.get(tok.n);
      if (list) for (let m = 0; m < list.length; m++) check(list[m]);
    }
    for (let m = 0; m < dynamic.length; m++) check(dynamic[m]);
    if (best) {
      const longer = forced ? [] : opened.filter(([rule]) => rule.slots.length > best.len);
      out.push({ start: toks[i].start, end: toks[i + best.len - 1].end, entity: best.entity, commit: !longer.length });
      const reach = Math.max(i + best.len - 1, ...longer.map(([, r]) => r.last));
      if (reach >= i + best.len) out.push({ start: toks[i + best.len].start, end: toks[reach].end, hold: true });
      i = reach + 1;
    } else {
      const holds = forced ? [] : opened.filter(([rule, r]) => rule.hold && r.k > 0);
      if (holds.length) {
        const reach = Math.max(...holds.map(([, r]) => r.last));
        out.push({ start: toks[i].start, end: toks[reach].end, hold: true });
        i = reach + 1;
      } else i++;
    }
  }
  return out;
}

const W = (...ws) => (ws.length === 1 ? ws[0] : new Set(ws));
const AGE = W('usia','usianya','umur','umurnya'), YEAR = W('tahun','thn','th');
const SALARY = W('gaji','gajinya','penghasilan','penghasilannya','pendapatan','upah'), CMP = W('min','minimal','minimum','mulai','diatas');
const NO = W('tanpa','non','bebas','tidak','tak','ga','gak','nggak','enggak','no'), NEED = W('perlu','wajib','butuh','pakai','pake','ada');
const TEST = W('tes','test','sertifikat'), LANG = W('toefl','ielts','toeic','bahasa');
const UNITS = { juta: 1e6, jt: 1e6, j: 1e6, ribu: 1e3, rb: 1e3, k: 1e3 };
const unit = Object.assign(t => UNITS[t], { open: p => Object.keys(UNITS).some(u => u.startsWith(p)) });
const digits = p => /^\d[\d.,]*$/.test(p);
const age = Object.assign(t => /^\d{2}$/.test(t) && +t >= 15 && +t <= 60 ? +t : undefined, { open: p => /^[1-6]\d?$/.test(p) });
const amount = Object.assign(t => /^[1-9]\d{0,2}([.,]\d{1,2})?$/.test(t) ? parseFloat(t.replace(',', '.')) : undefined, { open: digits });
const rupiah = Object.assign(t => {
  const v = /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replaceAll('.', '')) : /^\d+$/.test(t) ? Number(t) : NaN;
  return v >= 1e6 && v <= 1e8 ? v : undefined;
}, { open: digits });
const money = value => { const v = Math.round(value); return v >= 1e6 && v <= 1e8 ? { key: 'salary', value: v } : undefined; };
const salSpecs = (prefix, hold = true) => [
  { slots: [...prefix, amount], make: a => money(a.at(-1) * 1e6), hold },
  { slots: [...prefix, amount, unit], make: a => money(a.at(-2) * a.at(-1)), hold },
  { slots: [...prefix, rupiah], make: a => money(a.at(-1)), hold },
];
const RULES = [
  { slots: [AGE, age], make: ([, a]) => ({ key: 'age', value: a }), hold: true },
  { slots: [AGE, age, YEAR], make: ([, a]) => ({ key: 'age', value: a }), hold: true },
  { slots: [age, YEAR], make: ([a]) => ({ key: 'age', value: a }) },
  ...salSpecs([SALARY]), ...salSpecs([SALARY, CMP]),
  ...salSpecs([SALARY, W('di','lebih'), W('atas','dari')]), ...salSpecs([SALARY, 'paling', 'sedikit']),
  { slots: ['rp', rupiah], make: ([, v]) => money(v), hold: true },
  { slots: ['rp', amount, unit], make: ([, v, m]) => money(v * m), hold: true },
  { slots: [amount, unit], make: ([v, m]) => money(v * m) },
  { slots: [rupiah], make: ([v]) => money(v) },
  ...[['keatas'], ['ke', 'atas']].flatMap(up => [
    { slots: [amount, unit, ...up], make: ([v, m]) => money(v * m) },
    { slots: [SALARY, amount, unit, ...up], make: ([, v, m]) => money(v * m), hold: true },
  ]),
  { slots: [W('disabilitas','difabel','disabel')], make: () => ({ key: 'disability', value: '1' }) },
  ...[[NO, LANG], [NO, TEST, LANG], [NO, NEED, LANG], [NO, NEED, TEST, LANG]].map(slots => ({ slots, make: () => ({ key: 'nolang', value: true }), hold: true })),
  ...[['lebih', 'dari', W('1','satu')], ['lebih', 'dari', W('1','satu'), 'orang'], [W('minimal','min','minimum'), W('2','dua'), 'orang'],
    [W('kuota','kebutuhan'), W('banyak','besar')], ['butuh', 'banyak']].map(slots => ({ slots, make: () => ({ key: 'multi', value: true }), hold: true })),
  ...[[W('jobdesc','jobdesk')], [W('ada','dengan','punya'), W('jobdesc','jobdesk')], [W('uraian','deskripsi'), W('tugas','pekerjaan')],
    [W('ada','dengan','punya'), W('uraian','deskripsi'), W('tugas','pekerjaan')]].map(slots => ({ slots, make: () => ({ key: 'task', value: true }) })),
  { slots: [W('tersimpan','disimpan','favorit','bookmark')], make: () => ({ key: 'saved', value: true }) },
];
const phrase = (text, entity) => ({ slots: text.split(' '), make: () => entity });

const DEV = ['pranata komputer','pemrograman','pengembang','aplikasi','perangkat lunak'];
const SYNONYMS = {
  prakom:['pranata komputer'], humas:['hubungan masyarakat'], programmer:DEV, developer:DEV, coding:DEV, koding:DEV, software:DEV,
  it:['teknologi informasi','informatika'], ti:['teknologi informasi','informatika'], tik:['teknologi informasi','informatika'],
  ilkom:['ilmu komputer'], cyber:['siber','sandi'], security:['siber','keamanan informasi','sandi'], keamanan:['siber','keamanan informasi','sandi'],
  jaringan:['jaringan','infrastruktur'], network:['jaringan','infrastruktur'], database:['basis data','database'],
  web:['website','laman','aplikasi'], digital:['digital','transformasi digital','spbe'],
};
const ROLE_ALIASES = {
  prakom:'pranata komputer', humas:'pranata hubungan masyarakat', 'pranata humas':'pranata hubungan masyarakat', arsip:'arsiparis',
  sandi:'sandiman', persandian:'sandiman', spbe:'penata kelola informatika spbe', hki:'analis kekayaan intelektual', 'kekayaan intelektual':'analis kekayaan intelektual',
  'analis imigrasi':'analis keimigrasian', diplomatik:'pranata informasi diplomatik', 'teknologi pembelajaran':'pengembang teknologi pembelajaran',
  perizinan:'penata perizinan', manggala:'manggala informatika',
};
const AGENCY_ALIASES = {
  kemenlu:'20', kejagung:'11', 'kejaksaan agung':'11', imipas:'16', 'mahkamah agung':'09', kemendikbud:'02', diknas:'02',
  kemkes:'03', kemhut:'05', klhk:'05', kemkop:'07', kemham:'17', kemkeu:'21', kemtan:'22', kemkum:'15', polisi:'24', kepolisian:'24',
  kemendiktisaintek:'25', diktisaintek:'25', dikti:'25',
};

function agencyPhrases(agencies, names) {
  const out = new Map();
  const add = (text, value) => { const p = norm(text); if (p && !out.has(p)) out.set(p, value); };
  for (const a of agencies) {
    const v = a.instansi ?? a.instansi_pdf;
    add(v, v);
    add(a.instansi_pdf.replace(/\(.*?\)/g, ''), v);
    for (const al of (a.instansi_pdf.match(/\((.*?)\)/)?.[1] ?? '').split('/')) add(al, v);
    for (const w of (a.sumber_pdf.split(' - ')[1] ?? '').split(/[^A-Za-z]+/)) if (w.length >= 2) add(w, v);
    for (const [al, kode] of Object.entries(AGENCY_ALIASES)) if (kode === a.kode) add(al, v);
  }
  for (const name of names) add(name, name);
  return [...out];
}

const LEVEL_TAIL = /\s+(ahli pertama|ahli muda|ahli madya|ahli utama|pemula|terampil|mahir|penyelia|asisten ahli|lektor kepala|lektor|profesor)$/i;
const roleBase = name => String(name ?? '').split(' - ')[0].trim().replace(LEVEL_TAIL, '').trim() || String(name ?? '');

const TYPES = { agency: 'Instansi', role: 'Jabatan', island: 'Pulau', region: 'Wilayah', disability: 'Disabilitas' };
const FLAGS_LABEL = { multi: 'Lebih dari satu kursi', nolang: 'Tanpa tes bahasa wajib', task: 'Ada uraian tugas', saved: 'Dalam perbandingan' };
const MANUAL = {
  jalur:'jalur formasi', instansi:'instansi', provinsi:'provinsi', kota:'kabupaten/kota', kuota:'batas kuota',
  gaji:'batas bawah penghasilan', gajiMaks:'batas atas penghasilan', usia:'usia', balance:'rasio kuota',
  underTenDegrees:'kurang dari 10 jurusan', jurusan:'batas jumlah jurusan', bahasa:'syarat bahasa',
  nonLang:'syarat bahasa tidak tercantum', skb:'tipe SKB', catOnly:'SKB CAT saja', long:'anti mentok', karier:'jenjang karier',
};
const NUM_FMT = new Intl.NumberFormat('id-ID');
export function describeIntent(e) {
  if (TYPES[e.key]) return `${TYPES[e.key]} · ${e.label || e.value}`;
  if (FLAGS_LABEL[e.key]) return FLAGS_LABEL[e.key];
  return e.key === 'age' ? `Usia ${e.value} tahun` : `Penghasilan ≥ Rp${NUM_FMT.format(e.value)}`;
}

const isAlnum = c => (c >= 97 && c <= 122) || (c >= 48 && c <= 57);

function buildCorpusFromArr(strings) {
  const n = strings.length, offsets = new Int32Array(n + 1);
  let pos = 0;
  for (let i = 0; i < n; i++) { offsets[i] = pos; pos += (strings[i]?.length || 0) + 1; }
  offsets[n] = pos;
  const joined = strings.join('\x00');
  const text = (NON_ASCII_LETTER.test(joined) ? strings.map(s => (NON_ASCII_LETTER.test(s) ? norm(s) : s)).join('\x00') : joined).toLowerCase() + '\x00';
  return { text, offsets, n, pref: null, full: null };
}

function buildCorpusFromRaw(raw, offsets, count, pref = null, full = null) {
  return { text: raw.toLowerCase() + '\x00', offsets, n: count, pref, full };
}

const PLAIN_ALNUM = /^[a-z0-9]+$/;
function scanCorpus(corpus, needle, wordStart, wordEnd, onHit) {
  const { text, offsets, n, pref } = corpus;
  const nlen = needle.length;
  let hits = 0, cur = 0;
  if (wordStart && !wordEnd && nlen <= 2 && PLAIN_ALNUM.test(needle)) {
    const re = new RegExp(`(?:^|[^a-z0-9])${needle}`, 'g');
    let m;
    while ((m = re.exec(text)) !== null) {
      const p = m.index + m[0].length - nlen;
      let lo;
      if (p < offsets[cur + 1]) {
        lo = cur;
      } else {
        let step = 1;
        while (cur + step < n && offsets[cur + step] <= p) { cur += step; step <<= 1; }
        lo = cur;
        let hi = Math.min(n - 1, cur + step);
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= p) lo = mid; else hi = mid - 1; }
      }
      onHit(lo);
      hits++;
      if (pref) {
        const absEnd = pref[lo] + (p - offsets[lo]) + nlen;
        for (let k = lo + 1; k < n && pref[k] >= absEnd; k++) onHit(k);
      }
      cur = lo + 1;
      if (cur >= n) break;
      re.lastIndex = offsets[cur] - 1;
    }
    return hits;
  }
  let p = 0;
  while ((p = text.indexOf(needle, p)) !== -1) {
    if (wordStart && p > 0 && isAlnum(text.charCodeAt(p - 1))) { p++; continue; }
    if (wordEnd && isAlnum(text.charCodeAt(p + nlen))) { p++; continue; }
    let lo;
    if (p < offsets[cur + 1]) {
      lo = cur;
    } else {
      let step = 1;
      while (cur + step < n && offsets[cur + step] <= p) { cur += step; step <<= 1; }
      lo = cur;
      let hi = Math.min(n - 1, cur + step);
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (offsets[m] <= p) lo = m; else hi = m - 1; }
    }
    onHit(lo);
    hits++;
    if (pref) {
      const absEnd = pref[lo] + (p - offsets[lo]) + nlen;
      for (let k = lo + 1; k < n && pref[k] >= absEnd; k++) onHit(k);
    }
    cur = lo + 1;
    p = offsets[cur];
  }
  return hits;
}

export function createStoreSearch(store, isSavedIdx) {
  const { N, meta, jab, inst, jumlah, pendList, lokasi, lokPref, lokSufRaw, lokOffsets, pendRaw, pendOffsets, jdRaw, jdOffsets, reg, jobdesc, salIdx, salMin, reqList, usiaIdx, usiaMin, usiaMax, flags, langCode, maskLo, maskHi, maskIsl, lokMask, regMask } = store;
  const REGIONS = meta.geo_regions, ISLANDS = meta.geo_islands;
  const REGION_IDX = new Map(REGIONS.map(([l], i) => [l, i]));
  const ISLAND_IDX = new Map(ISLANDS.map(([l], i) => [l, i]));
  const REGION_WORDS = new Map(REGIONS.map(([l, ...a]) => [l, [norm(l), ...a]]));

  const roleMap = new Map(), roleNames = [], roleNorm = [];
  const jabRole = new Uint16Array(meta.jabatan.length);
  for (let i = 0; i < meta.jabatan.length; i++) {
    const rb = roleBase(meta.jabatan[i]);
    let id = roleMap.get(rb);
    if (id === undefined) { id = roleNames.length; roleMap.set(rb, id); roleNames.push(rb); roleNorm.push(norm(rb)); }
    jabRole[i] = id;
  }

  const instMap = new Map(meta.instansi.map((s, i) => [s, i]));
  const outsideJavaAll = ISLANDS.map(([l]) => l).filter(v => v !== 'Jawa');
  const regionAlias = [...REGION_WORDS].flatMap(([l, ws]) => ws.map(p => [p, l]));
  const islandAlias = ISLANDS.flatMap(([l, ws]) => ws.map(p => [p, l]));
  const scopeMetaCache = {};

  function getScopeMeta(scope) {
    if (scopeMetaCache[scope]) return scopeMetaCache[scope];
    let agVals, rlPairs;
    if (scope === 'semua') {
      agVals = meta.instansi;
      rlPairs = roleNames.map((r, i) => [roleNorm[i], r]);
    } else {
      const src = store.ilkomIndices, hI = new Uint8Array(meta.instansi.length), hR = new Uint8Array(roleNames.length);
      for (let k = 0; k < src.length; k++) { hI[inst[src[k]]] = 1; hR[jabRole[jab[src[k]]]] = 1; }
      agVals = meta.instansi.filter((_, i) => hI[i]);
      rlPairs = [];
      for (let i = 0; i < roleNames.length; i++) if (hR[i]) rlPairs.push([roleNorm[i], roleNames[i]]);
    }
    const agencyAlias = agencyPhrases(meta.instansi_info, agVals);
    const roleAlias = rlPairs.slice();
    for (const [alias, base] of Object.entries(ROLE_ALIASES)) {
      const hit = rlPairs.find(([n]) => n.startsWith(base));
      if (hit) roleAlias.push([alias, hit[1]]);
    }
    const named = [['agency', agencyAlias], ['role', roleAlias], ['region', regionAlias], ['island', islandAlias]];
    const rules = [
      ...RULES,
      ...named.flatMap(([key, list]) => list.map(([p, value]) => phrase(p, { key, value }))),
      ...['luar jawa','luar pulau jawa','di luar jawa'].map(p => phrase(p, { key: 'island', values: outsideJavaAll, label: 'Luar Jawa' })),
    ];
    const wordsOf = new Map();
    for (const [key, list] of named) for (const [p, value] of list) wordsOf.set(`${key}\n${value}`, `${wordsOf.get(`${key}\n${value}`) ?? ''} ${p}`);
    const entities = [...wordsOf].map(([id, text]) => {
      const [key, value] = id.split('\n');
      const code = key === 'agency' ? (instMap.get(value) ?? -1) : key === 'role' ? (roleMap.get(value) ?? -1)
        : key === 'region' ? (REGION_IDX.get(value) ?? -1) : (ISLAND_IDX.get(value) ?? -1);
      return { key, value, code, words: [...new Set(text.trim().split(' '))], nameWords: norm(value).split(' ') };
    });
    return (scopeMetaCache[scope] = { rIdx: indexRules(rules), entities, wordsOf });
  }

  let corpora = null;
  const vocabCharCache = new Map();
  function getCorpora() {
    if (corpora) return corpora;
    const { wordsOf } = getScopeMeta('semua');
    corpora = [
      buildCorpusFromArr(meta.jabatan.map((s, i) => `${s} ${meta.jabatan_kode[i] || ''}`)),
      buildCorpusFromArr(meta.instansi.map(s => `${s} ${wordsOf.get(`agency\n${s}`) || ''}`)),
      buildCorpusFromArr(REGIONS.map(([l]) => wordsOf.get(`region\n${l}`) || '')),
      buildCorpusFromRaw(pendRaw, pendOffsets, meta.pendidikan.length),
      buildCorpusFromRaw(jdRaw, jdOffsets, meta.jobdescs.length),
      buildCorpusFromArr(meta.req_lists.map(arr => arr.map(x => x.nama || '').join(' '))),
      buildCorpusFromRaw(lokSufRaw, lokOffsets, meta.lokasi.length, lokPref, meta.lokasi),
    ];
    return corpora;
  }

  function getVocabForChar(ch) {
    let bucket = vocabCharCache.get(ch);
    if (bucket) return bucket;
    const cs = getCorpora(), seen = new Set();
    bucket = [];
    for (let c = 0; c < cs.length; c++) {
      const txt = cs[c].text, len = txt.length;
      let p = 0;
      while ((p = txt.indexOf(ch, p)) !== -1) {
        if (p === 0 || !isAlnum(txt.charCodeAt(p - 1))) {
          let e = p + 1;
          while (e < len && isAlnum(txt.charCodeAt(e))) e++;
          if (e - p >= 3) {
            const w = txt.slice(p, e);
            if (!seen.has(w)) { seen.add(w); bucket.push(w); }
          }
          p = e;
        } else p++;
      }
    }
    vocabCharCache.set(ch, bucket);
    return bucket;
  }

  const jabM = new Uint32Array(meta.jabatan.length), instM = new Uint32Array(meta.instansi.length);
  const plM = new Uint32Array(store.pendLen.length), jdM = new Uint32Array(meta.jobdescs.length);
  const reqM = new Uint32Array(meta.req_lists.length), lokM = new Uint32Array(meta.lokasi.length);
  const BIT_WORDS = (N + 31) >>> 5;
  let gen = 0;
  const lookupCache = new Map();

  function lookup(term, scope) {
    const cKey = `${scope}\0${term}`;
    let hit = lookupCache.get(cKey);
    if (hit) return hit;
    const cs = getCorpora(), src = scope === 'ilkom' ? store.ilkomIndices : store.allSeq, scopeLen = src.length;
    const pOff = store.prodiOff, pLists = store.prodiLists;
    const bits = new Uint32Array(BIT_WORDS);
    gen++;
    let hitMask = 0, rLo = 0, rHi = 0;
    const onHit = [
      id => { jabM[id] = gen; hitMask |= 1; },
      id => { instM[id] = gen; hitMask |= 2; },
      id => { if (id < 32) rLo |= 1 << id; else rHi |= 1 << (id - 32); },
      id => { hitMask |= 4; for (let k = pOff[id], end = pOff[id + 1]; k < end; k++) plM[pLists[k]] = gen; },
      id => { jdM[id] = gen; hitMask |= 8; },
      id => { reqM[id] = gen; hitMask |= 16; },
      id => { lokM[id] = gen; hitMask |= 32; },
    ];
    const scanNeedle = (needle, ws, we) => { let h = 0; for (let t = 0; t < 7; t++) h += scanCorpus(cs[t], needle, ws, we, onHit[t]); return h; };

    let directCount = scanNeedle(term, term.length < 3, false), codeMatched = 0;
    if (term === 'f') { bits.fill(0xFFFFFFFF); codeMatched = scopeLen; directCount++; }
    else if (/^\d+$/.test(term)) {
      const allowSub = term.length >= 3;
      for (let k = 0; k < scopeLen; k++) {
        const numStr = String(k + 1).padStart(3, '0');
        if (numStr.startsWith(term) || (allowSub && numStr.includes(term))) { const idx = src[k]; bits[idx >>> 5] |= 1 << (idx & 31); codeMatched++; }
      }
      if (codeMatched) directCount++;
    }

    let near = [];
    if (!directCount && term.length >= 4) {
      const max = term.length >= 8 ? 2 : 1;
      near = nearest(getVocabForChar(term[0]), (w, lim) => closeness(term, w, lim), max);
      for (let i = 0; i < near.length; i++) scanNeedle(near[i], true, true);
    }

    for (const ph of SYNONYMS[term] || []) {
      if (!ph.includes(' ')) { scanNeedle(ph, true, false); continue; }
      const fw = ph.slice(0, ph.indexOf(' ')), needle = ` ${ph}`;
      for (let t = 0; t < 7; t++) {
        const corpus = cs[t], mark = onHit[t];
        scanCorpus(corpus, fw, true, true, id => {
          const raw = corpus.full ? corpus.full[id] : corpus.text.slice(corpus.offsets[id], corpus.offsets[id + 1] - 1);
          if (` ${norm(raw)} `.includes(needle)) mark(id);
        });
      }
    }

    let count = 0;
    const hasReg = (rLo | rHi) !== 0;
    if (term === 'f') count = scopeLen;
    else if (hitMask || hasReg) {
      const hJ = hitMask & 1, hI = hitMask & 2, hP = hitMask & 4, hD = hitMask & 8, hR = hitMask & 16, hL = hitMask & 32;
      for (let k = 0; k < scopeLen; k++) {
        const i = src[k];
        let ok = (hJ && jabM[jab[i]] === gen) || (hI && instM[inst[i]] === gen) || (hL && lokM[lokasi[i]] === gen) ||
          (hP && plM[pendList[i]] === gen) || (hD && jobdesc[i] !== 0xFFFF && jdM[jobdesc[i]] === gen) || (hR && reqM[reqList[i]] === gen);
        if (!ok && hasReg) {
          const lm = lokMask[lokasi[i]], rgi = reg[i], rm = rgi === 0xFFFF ? -1 : regMask[rgi];
          ok = Boolean(((maskLo[lm] | (rm >= 0 ? maskLo[rm] : 0)) & rLo) || ((maskHi[lm] | (rm >= 0 ? maskHi[rm] : 0)) & rHi));
        }
        if (ok) { bits[i >>> 5] |= 1 << (i & 31); count++; }
        else if (codeMatched && (bits[i >>> 5] & (1 << (i & 31)))) count++;
      }
    } else count = codeMatched;

    hit = { term, bits, count, near };
    lookupCache.set(cKey, hit);
    return hit;
  }

  function compileQuery(query, scope, forced = true) {
    const spans = parseWithIndex(query, getScopeMeta(scope).rIdx, forced);
    const previews = spans.filter(s => s.entity);
    const instSet = new Set(), roleSet = new Set();
    let regLo = 0, regHi = 0, islMask = 0, disab = null;
    let fMulti = false, fNolang = false, fTask = false, fSaved = false, qAge = NaN, qSalary = NaN;
    for (const s of previews) {
      const { key, value, values = [value] } = s.entity;
      if (key === 'agency') for (const v of values) instSet.add(instMap.get(v) ?? -1);
      else if (key === 'role') for (const v of values) roleSet.add(roleMap.get(v) ?? -1);
      else if (key === 'region') for (const v of values) { const id = REGION_IDX.get(v); if (id !== undefined) { if (id < 32) regLo |= 1 << id; else regHi |= 1 << (id - 32); } }
      else if (key === 'island') for (const v of values) { const id = ISLAND_IDX.get(v); if (id !== undefined) islMask |= 1 << id; }
      else if (key === 'disability') disab = value;
      else if (key === 'multi') fMulti = true;
      else if (key === 'nolang') fNolang = true;
      else if (key === 'task') fTask = true;
      else if (key === 'saved') fSaved = true;
      else if (key === 'age') qAge = value;
      else if (key === 'salary') qSalary = value;
    }
    let rest = query;
    for (const s of [...spans].reverse()) rest = `${rest.slice(0, s.start)} ${rest.slice(s.end)}`;
    const restTerms = terms(rest);
    const looked = restTerms.length ? restTerms.map(t => lookup(t, scope)) : [];
    const hitTerms = looked.filter(t => t.count > 0), ignored = looked.filter(t => t.count === 0).map(t => t.term);
    const hasReg = (regLo | regHi) !== 0, hasInst = instSet.size > 0, hasRole = roleSet.size > 0;
    const hasAge = !Number.isNaN(qAge), hasSal = !Number.isNaN(qSalary);

    const pass = i => {
      if (hasInst && !instSet.has(inst[i])) return false;
      if (hasRole && !roleSet.has(jabRole[jab[i]])) return false;
      if (hasReg || islMask) {
        const lm = lokMask[lokasi[i]], rgi = reg[i], rm = rgi === 0xFFFF ? -1 : regMask[rgi];
        if (hasReg && !(((maskLo[lm] | (rm >= 0 ? maskLo[rm] : 0)) & regLo) || ((maskHi[lm] | (rm >= 0 ? maskHi[rm] : 0)) & regHi))) return false;
        if (islMask && !((maskIsl[lm] | (rm >= 0 ? maskIsl[rm] : 0)) & islMask)) return false;
      }
      if (disab !== null && String((flags[i] >> 1) & 1) !== disab) return false;
      if (fMulti && !(jumlah[i] > 1)) return false;
      if (fNolang && (langCode[i] === 2 || langCode[i] === 3)) return false;
      if (fTask && jobdesc[i] === 0xFFFF) return false;
      if (fSaved && !isSavedIdx(i)) return false;
      if (hasAge) { const ui = usiaIdx[i]; if (!(usiaMin[ui] && usiaMax[ui] && qAge >= usiaMin[ui] && qAge <= usiaMax[ui])) return false; }
      if (hasSal) { const smv = salMin[salIdx[i]]; if (!(smv >= 0 && smv >= qSalary)) return false; }
      for (let t = 0; t < hitTerms.length; t++) if (!(hitTerms[t].bits[i >>> 5] & (1 << (i & 31)))) return false;
      return true;
    };
    return { previews, terms: hitTerms, ignored, pass };
  }

  function resolveEffective(query, scope) {
    const parsed = compileQuery(query, scope, true);
    const corrections = new Map(parsed.terms.filter(t => t.near.length === 1).map(t => [t.term, t.near[0]]));
    let effective = parsed;
    if (corrections.size) {
      let corrected = query;
      for (const tok of tokenize(query).reverse()) {
        const repl = corrections.get(tok.n);
        if (repl && !parsed.previews.some(s => tok.start >= s.start && tok.end <= s.end)) {
          corrected = corrected.slice(0, tok.start) + repl + corrected.slice(tok.end);
        }
      }
      const interpreted = compileQuery(corrected, scope, true);
      if (interpreted.previews.length > parsed.previews.length) effective = interpreted;
    }
    return { parsed, effective, unknownOnly: Boolean(effective.ignored.length && !effective.terms.length && !effective.previews.length) };
  }

  function evaluate(query, rawFilters, scope, sortKey = 'quota') {
    const { parsed, effective, unknownOnly } = resolveEffective(query, scope);
    if (unknownOnly) return { indices: new Int32Array(0), count: 0, seats: 0, parsed, intents: effective.previews };
    const { indices, count, seats } = store.filterIndices(rawFilters, scope, sortKey, effective.pass);
    return { indices, count, seats, parsed, intents: effective.previews };
  }

  function relaxations(query, rawFilters, parsed, scope) {
    const options = [];
    const add = (label, nextQuery, nextFilters, key, reusePass = null) => {
      const q = nextQuery.trim();
      let count;
      if (!q) count = store.countMatches(nextFilters, scope);
      else if (reusePass) count = store.countMatches(nextFilters, scope, reusePass);
      else {
        const { effective, unknownOnly } = resolveEffective(nextQuery, scope);
        count = unknownOnly ? 0 : store.countMatches(nextFilters, scope, effective.pass);
      }
      if (count) options.push({ label, query: nextQuery, key, count });
    };
    const unknownOnlyOrig = Boolean(parsed.ignored.length && !parsed.terms.length && !parsed.previews.length);
    for (const [key, label] of Object.entries(MANUAL)) {
      const val = rawFilters[key];
      if (Array.isArray(val) ? val.length > 0 : Boolean(val)) {
        if (!unknownOnlyOrig) add(`Hapus ${label}`, query, { ...rawFilters, [key]: Array.isArray(val) ? [] : '' }, key, parsed.pass);
      }
    }
    for (const span of parsed.previews) add(`Hapus “${query.slice(span.start, span.end)}”`, cut(query, span.start, span.end).text, rawFilters);
    const toks = new Set([...parsed.terms.map(t => t.term), ...parsed.ignored]);
    for (const tok of tokenize(query)) if (toks.delete(tok.n)) add(`Hapus “${query.slice(tok.start, tok.end)}”`, cut(query, tok.start, tok.end).text, rawFilters);
    return options.sort((a, b) => b.count - a.count).slice(0, 4);
  }

  function covered(words, nameWords) {
    const free = nameWords.slice();
    let cnt = 0;
    for (const w of [...words].sort((a, b) => b.length - a.length)) {
      const idx = free.findIndex(x => x.startsWith(w));
      if (idx >= 0) { free.splice(idx, 1); cnt++; }
    }
    return cnt;
  }

  const instHist = new Uint32Array(meta.instansi.length), roleHist = new Uint32Array(roleNames.length);
  const regHist = new Uint32Array(REGIONS.length), islHist = new Uint32Array(ISLANDS.length);
  let lastHistKey = '', lastHistHasLoc = false;

  function suggest(query, rawFilters, scope, limit = 6) {
    const sm = getScopeMeta(scope);
    const taken = parseWithIndex(query, sm.rIdx, false).filter(s => s.entity || s.hold);
    const toks = tokenize(query);
    let first = toks.length;
    while (first > 0 && !taken.some(s => toks[first - 1].start >= s.start && toks[first - 1].end <= s.end)) first--;
    const tail = toks.slice(first);
    for (let k = Math.min(3, tail.length); k >= 1; k--) {
      const frag = tail.slice(-k);
      const words = frag.filter(t => !STOP.has(t.n) || t.end === query.length).map(t => t.n);
      if (!words.length) continue;
      let found = sm.entities.filter(e => words.every(w => e.words.some(x => x.startsWith(w))));
      if (!found.length) {
        const gap = (w, x) => x.startsWith(w) ? 0 : w.length >= 4 && w[0] === x[0] ? closeness(w, x, 1) : Infinity;
        found = nearest(sm.entities, e => Math.max(...words.map(w => Math.min(...e.words.map(x => gap(w, x))))), 1);
      }
      if (!found.length) continue;
      const prefixQ = query.slice(0, frag[0].start);
      const hasPrefix = prefixQ.trim().length > 0;
      const needLoc = found.some(e => e.key === 'region' || e.key === 'island');
      const histKey = `${scope}\0${prefixQ}\0${JSON.stringify(rawFilters)}`;
      const cacheable = !hasPrefix || !/tersimpan|disimpan|favorit|bookmark/i.test(prefixQ);
      if (!cacheable || histKey !== lastHistKey || (needLoc && !lastHistHasLoc)) {
        const F = hasPrefix ? compileQuery(prefixQ, scope, false) : null;
        instHist.fill(0); roleHist.fill(0);
        if (needLoc) { regHist.fill(0); islHist.fill(0); }
        store.forEachMatch(rawFilters, scope, F ? F.pass : null, i => {
          instHist[inst[i]]++;
          roleHist[jabRole[jab[i]]]++;
          if (needLoc) {
            const lm = lokMask[lokasi[i]], rgi = reg[i], rm = rgi === 0xFFFF ? -1 : regMask[rgi];
            let lo = maskLo[lm] | (rm >= 0 ? maskLo[rm] : 0);
            while (lo) { const b = 31 - Math.clz32(lo & -lo); regHist[b]++; lo &= lo - 1; }
            let hi = maskHi[lm] | (rm >= 0 ? maskHi[rm] : 0);
            while (hi) { const b = 31 - Math.clz32(hi & -hi); regHist[32 + b]++; hi &= hi - 1; }
            let im = maskIsl[lm] | (rm >= 0 ? maskIsl[rm] : 0);
            while (im) { const b = 31 - Math.clz32(im & -im); islHist[b]++; im &= im - 1; }
          }
        });
        lastHistKey = cacheable ? histKey : '';
        lastHistHasLoc = needLoc;
      }
      return found.map(e => ({
        key: e.key, value: e.value, type: TYPES[e.key], start: frag[0].start, end: frag.at(-1).end,
        exact: words.filter(w => e.words.includes(w)).length, named: covered(words, e.nameWords),
        count: e.code < 0 ? 0 : e.key === 'agency' ? instHist[e.code] : e.key === 'role' ? roleHist[e.code] : e.key === 'region' ? regHist[e.code] : islHist[e.code],
      })).sort((a, b) => b.exact - a.exact || b.named - a.named || b.count - a.count).slice(0, limit);
    }
    return [];
  }

  function warm(scope = 'semua') { getScopeMeta(scope); getCorpora(); }

  return { evaluate, relaxations, suggest, warm };
}
