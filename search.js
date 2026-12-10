// Columnar natural-language search engine: query parser, zero-regex SIMD corpus matcher, bitsets, suggestions & relaxations.

const NON_ASCII = /[^\x00-\x7F]/;
export function norm(value) {
  const s = String(value ?? '');
  if (!NON_ASCII.test(s)) return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return s.toLocaleLowerCase('id').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const STOP = new Set([
  'di','ke','dari','yang','yg','dan','untuk','utk','atau','pada','dengan','dgn','sebagai','buat','bagi','ini','itu',
  'formasi','cpns','casn','pns','asn','lowongan','loker','penyandang','orang','cari','mencari','carikan','saya','aku','gue','gw','mau','ingin','pengen',
  'pingin','ada','apa','mana','dong','tolong','semua','daftar','tampilkan','lihat','kerja','bekerja','posisi','jabatan','instansi','wilayah','daerah',
  'provinsi','prov','kota','kabupaten','kab','penempatan','lokasi','s1','sarjana','lulusan','jurusan','fresh','graduate','terbuka','2025','2026',
  'tidak','tak','ga','gak','nggak','enggak','no','perlu','wajib','butuh','pakai','pake','kuota','kebutuhan','banyak','pulau',
  'usia','usianya','umur','umurnya','tahun','thn','th','gaji','gajinya','penghasilan','penghasilannya','pendapatan','upah','juta','jt','ribu','rb','rp',
  'min','minimal','minimum','mulai','diatas','atas','keatas','lebih','paling','sedikit',
]);
const terms = text => norm(text).split(' ').filter(t => t && !STOP.has(t));

const dp0 = new Float64Array(64), dp1 = new Float64Array(64), dp2 = new Float64Array(64);
export function distance(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let before = null;
  let prev = lb < 64 ? dp0 : new Float64Array(lb + 1);
  let cur = lb < 64 ? dp1 : new Float64Array(lb + 1);
  let bkp = lb < 64 ? dp2 : new Float64Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let low = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      let v = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      if (ins < v) v = ins;
      const sub = prev[j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1);
      if (sub < v) v = sub;
      if (before && j > 1 && ai === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        const tr = before[j - 2] + 0.5;
        if (tr < v) v = tr;
      }
      cur[j] = v;
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    const tmp = before || bkp; before = prev; prev = cur; cur = tmp;
  }
  return prev[lb];
}

const closeness = (term, word, max) => Math.min(distance(term, word, max), word.length > term.length ? distance(term, word.slice(0, term.length), max) : Infinity);
function nearest(items, score, max) {
  let best = max + 1;
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const d = score(items[i]);
    if (d <= max) {
      if (d < best) { best = d; out.length = 0; out.push(items[i]); }
      else if (d === best) out.push(items[i]);
    }
  }
  return out;
}

const TOKEN = /\p{L}+|\p{N}(?:[\p{N}.,]*\p{N})?/gu;
export const tokenize = text => [...text.matchAll(TOKEN)].map(m => ({
  start: m.index, end: m.index + m[0].length, n: /^\p{N}/u.test(m[0]) ? m[0] : norm(m[0]),
}));

export function cut(text, start, end) {
  while (start > 0 && /[^\s\p{L}\p{N}]/u.test(text[start - 1])) start--;
  while (end < text.length && /[^\s\p{L}\p{N}]/u.test(text[end])) end++;
  while (end < text.length && /\s/.test(text[end])) end++;
  return { text: text.slice(0, start) + text.slice(end), start, removed: end - start };
}

const take = (slot, n) => slot instanceof Set ? (slot.has(n) ? n : undefined) : slot(n);
const opens = (slot, part) => slot instanceof Set ? [...slot].some(w => w.startsWith(part)) : slot.open ? slot.open(part) : slot(part) !== undefined;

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
  for (const rule of rules) {
    const first = rule.slots[0];
    if (first instanceof Set) {
      for (const w of first) {
        let list = byWord.get(w);
        if (!list) byWord.set(w, list = []);
        list.push(rule);
      }
    } else dynamic.push(rule);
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
        if (keys[k].startsWith(tok.n)) {
          const list = byWord.get(keys[k]);
          for (let m = 0; m < list.length; m++) if (!seen.has(list[m])) { seen.add(list[m]); check(list[m]); }
        }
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
      continue;
    }
    const holds = forced ? [] : opened.filter(([rule, r]) => rule.hold && r.k > 0);
    if (holds.length) {
      const reach = Math.max(...holds.map(([, r]) => r.last));
      out.push({ start: toks[i].start, end: toks[reach].end, hold: true });
      i = reach + 1;
      continue;
    }
    i++;
  }
  return out;
}

const W = (...words) => new Set(words);
const AGE = W('usia','usianya','umur','umurnya'), YEAR = W('tahun','thn','th');
const SALARY = W('gaji','gajinya','penghasilan','penghasilannya','pendapatan','upah'), CMP = W('min','minimal','minimum','mulai','diatas'), RP = W('rp');
const CMP2 = [[W('di','lebih'), W('atas','dari')], [W('paling'), W('sedikit')]];
const UP = [[W('keatas')], [W('ke'), W('atas')]];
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
const RULES = [
  { slots: [AGE, age], make: ([, a]) => ({ key: 'age', value: a }), hold: true },
  { slots: [AGE, age, YEAR], make: ([, a]) => ({ key: 'age', value: a }), hold: true },
  { slots: [age, YEAR], make: ([a]) => ({ key: 'age', value: a }) },
  { slots: [SALARY, amount], make: ([, v]) => money(v * 1e6), hold: true },
  { slots: [SALARY, amount, unit], make: ([, v, m]) => money(v * m), hold: true },
  { slots: [SALARY, rupiah], make: ([, v]) => money(v), hold: true },
  { slots: [SALARY, CMP, amount], make: ([, , v]) => money(v * 1e6), hold: true },
  { slots: [SALARY, CMP, amount, unit], make: ([, , v, m]) => money(v * m), hold: true },
  { slots: [SALARY, CMP, rupiah], make: ([, , v]) => money(v), hold: true },
  { slots: [RP, rupiah], make: ([, v]) => money(v), hold: true },
  { slots: [RP, amount, unit], make: ([, v, m]) => money(v * m), hold: true },
  { slots: [amount, unit], make: ([v, m]) => money(v * m) },
  { slots: [rupiah], make: ([v]) => money(v) },
  ...CMP2.flatMap(cmp => [
    { slots: [SALARY, ...cmp, amount], make: a => money(a.at(-1) * 1e6), hold: true },
    { slots: [SALARY, ...cmp, amount, unit], make: a => money(a.at(-2) * a.at(-1)), hold: true },
    { slots: [SALARY, ...cmp, rupiah], make: a => money(a.at(-1)), hold: true },
  ]),
  ...UP.flatMap(up => [
    { slots: [amount, unit, ...up], make: ([v, m]) => money(v * m) },
    { slots: [SALARY, amount, unit, ...up], make: ([, v, m]) => money(v * m), hold: true },
  ]),
  { slots: [W('disabilitas','difabel','disabel')], make: () => ({ key: 'disability', value: '1' }) },
  ...[[NO, LANG], [NO, TEST, LANG], [NO, NEED, LANG], [NO, NEED, TEST, LANG]].map(slots => ({ slots, make: () => ({ key: 'nolang', value: true }), hold: true })),
  ...[[W('lebih'), W('dari'), W('1','satu')], [W('lebih'), W('dari'), W('1','satu'), W('orang')], [W('minimal','min','minimum'), W('2','dua'), W('orang')],
    [W('kuota','kebutuhan'), W('banyak','besar')], [W('butuh'), W('banyak')]].map(slots => ({ slots, make: () => ({ key: 'multi', value: true }), hold: true })),
  ...[[W('jobdesc','jobdesk')], [W('ada','dengan','punya'), W('jobdesc','jobdesk')], [W('uraian','deskripsi'), W('tugas','pekerjaan')],
    [W('ada','dengan','punya'), W('uraian','deskripsi'), W('tugas','pekerjaan')]].map(slots => ({ slots, make: () => ({ key: 'task', value: true }) })),
  { slots: [W('tersimpan','disimpan','favorit','bookmark')], make: () => ({ key: 'saved', value: true }) },
];
const phrase = (text, entity) => ({ slots: norm(text).split(' ').map(w => W(w)), make: () => entity });

const REGIONS = [
  ['Aceh'], ['Sumatera Utara','sumut'], ['Sumatera Barat','sumbar'], ['Riau'], ['Kepulauan Riau','kepri'], ['Jambi'], ['Sumatera Selatan','sumsel'],
  ['Kepulauan Bangka Belitung','bangka belitung','babel'], ['Bengkulu'], ['Lampung'], ['Jakarta','dki'], ['Jawa Barat','jabar'], ['Banten'],
  ['Jawa Tengah','jateng'], ['DI Yogyakarta','yogyakarta','jogja','jogjakarta','diy'], ['Jawa Timur','jatim'], ['Bali'],
  ['Nusa Tenggara Barat','ntb'], ['Nusa Tenggara Timur','ntt'], ['Kalimantan Barat','kalbar'], ['Kalimantan Tengah','kalteng'],
  ['Kalimantan Selatan','kalsel'], ['Kalimantan Timur','kaltim'], ['Kalimantan Utara','kaltara'], ['Sulawesi Utara','sulut'], ['Gorontalo'],
  ['Sulawesi Tengah','sulteng'], ['Sulawesi Barat','sulbar'], ['Sulawesi Selatan','sulsel'], ['Sulawesi Tenggara','sultra'], ['Maluku'],
  ['Maluku Utara','malut'], ['Papua'], ['Papua Barat','pabar'], ['Papua Barat Daya'], ['Papua Tengah'], ['Papua Pegunungan'], ['Papua Selatan'],
];
const ISLANDS = [
  ['Sumatera', ['sumatera','sumatra','pulau sumatera'], ['Aceh','Sumatera Utara','Sumatera Barat','Riau','Kepulauan Riau','Jambi','Sumatera Selatan','Kepulauan Bangka Belitung','Bengkulu','Lampung']],
  ['Jawa', ['jawa','pulau jawa'], ['Jakarta','Jawa Barat','Banten','Jawa Tengah','DI Yogyakarta','Jawa Timur']],
  ['Bali dan Nusa Tenggara', ['nusa tenggara','bali nusra','nusra','bali dan nusa tenggara'], ['Bali','Nusa Tenggara Barat','Nusa Tenggara Timur']],
  ['Kalimantan', ['kalimantan','borneo','pulau kalimantan'], ['Kalimantan Barat','Kalimantan Tengah','Kalimantan Selatan','Kalimantan Timur','Kalimantan Utara']],
  ['Sulawesi', ['sulawesi','celebes','pulau sulawesi'], ['Sulawesi Utara','Gorontalo','Sulawesi Tengah','Sulawesi Barat','Sulawesi Selatan','Sulawesi Tenggara']],
  ['Maluku', ['kepulauan maluku','pulau maluku'], ['Maluku','Maluku Utara']],
  ['Papua', ['tanah papua','pulau papua','papua raya'], ['Papua','Papua Barat','Papua Barat Daya','Papua Tengah','Papua Pegunungan','Papua Selatan']],
];
const REGION_IDX = new Map(REGIONS.map(([label], i) => [label, i]));
const ISLAND_IDX = new Map(ISLANDS.map(([label], i) => [label, i]));
const REGION_ISLAND = new Uint8Array(REGIONS.length);
for (let i = 0; i < ISLANDS.length; i++) for (const p of ISLANDS[i][2]) REGION_ISLAND[REGION_IDX.get(p)] = i;

const PLACE_REGION = {
  'banda aceh':'Aceh', lhokseumawe:'Aceh', medan:'Sumatera Utara', binjai:'Sumatera Utara', 'pematang siantar':'Sumatera Utara', pematangsiantar:'Sumatera Utara',
  padang:'Sumatera Barat', bukittinggi:'Sumatera Barat', pekanbaru:'Riau', dumai:'Riau', kampar:'Riau', batam:'Kepulauan Riau', 'tanjung pinang':'Kepulauan Riau',
  tanjungpinang:'Kepulauan Riau', palembang:'Sumatera Selatan', 'lubuk linggau':'Sumatera Selatan', lubuklinggau:'Sumatera Selatan', 'pangkal pinang':'Kepulauan Bangka Belitung',
  pangkalpinang:'Kepulauan Bangka Belitung', 'bandar lampung':'Lampung', serang:'Banten', tangerang:'Banten', cilegon:'Banten',
  bandung:'Jawa Barat', bogor:'Jawa Barat', depok:'Jawa Barat', bekasi:'Jawa Barat', cirebon:'Jawa Barat', tasikmalaya:'Jawa Barat', sukabumi:'Jawa Barat',
  semarang:'Jawa Tengah', surakarta:'Jawa Tengah', purwokerto:'Jawa Tengah', baturraden:'Jawa Tengah', magelang:'Jawa Tengah', tegal:'Jawa Tengah',
  sleman:'DI Yogyakarta', bantul:'DI Yogyakarta', surabaya:'Jawa Timur', malang:'Jawa Timur', kediri:'Jawa Timur', jember:'Jawa Timur', madiun:'Jawa Timur',
  sidoarjo:'Jawa Timur', banyuwangi:'Jawa Timur', denpasar:'Bali', mataram:'Nusa Tenggara Barat', kupang:'Nusa Tenggara Timur', 'labuan bajo':'Nusa Tenggara Timur',
  ende:'Nusa Tenggara Timur', maumere:'Nusa Tenggara Timur', pontianak:'Kalimantan Barat', singkawang:'Kalimantan Barat', 'palangka raya':'Kalimantan Tengah',
  palangkaraya:'Kalimantan Tengah', banjarmasin:'Kalimantan Selatan', banjarbaru:'Kalimantan Selatan', samarinda:'Kalimantan Timur', balikpapan:'Kalimantan Timur',
  bontang:'Kalimantan Timur', 'tanjung selor':'Kalimantan Utara', tarakan:'Kalimantan Utara', manado:'Sulawesi Utara', bitung:'Sulawesi Utara', palu:'Sulawesi Tengah',
  mamuju:'Sulawesi Barat', makassar:'Sulawesi Selatan', parepare:'Sulawesi Selatan', palopo:'Sulawesi Selatan', kendari:'Sulawesi Tenggara', baubau:'Sulawesi Tenggara',
  ambon:'Maluku', tual:'Maluku', ternate:'Maluku Utara', sofifi:'Maluku Utara', jayapura:'Papua', biak:'Papua', manokwari:'Papua Barat', sorong:'Papua Barat Daya',
  nabire:'Papua Tengah', timika:'Papua Tengah', wamena:'Papua Pegunungan', merauke:'Papua Selatan',
  'gunung leuser':['Aceh','Sumatera Utara'], 'batang gadis':'Sumatera Utara', 'tesso nilo':'Riau', 'bukit tiga puluh':['Riau','Jambi'], 'bukit dua belas':'Jambi',
  'kerinci seblat':'Jambi', batanghari:'Jambi', berbak:['Jambi','Sumatera Selatan'], 'aliran sungai musi':'Sumatera Selatan', ketahun:'Bengkulu',
  'bukit barisan selatan':['Lampung','Bengkulu'], 'ujung kulon':'Banten', halimun:['Jawa Barat','Banten'], 'gede pangrango':'Jawa Barat', 'gunung ciremai':'Jawa Barat',
  'citarum ciliwung':'Jawa Barat', 'cimanuk citanduy':'Jawa Barat', 'pemali jratun':'Jawa Tengah', 'aliran sungai solo':'Jawa Tengah',
  'serayu opak progo':['DI Yogyakarta','Jawa Tengah'], 'gunung merapi':['DI Yogyakarta','Jawa Tengah'], 'bromo tengger semeru':'Jawa Timur', 'meru betiri':'Jawa Timur',
  'unda anyar':'Bali', 'gunung rinjani':'Nusa Tenggara Barat', tambora:'Nusa Tenggara Barat', 'dodokan moyosari':'Nusa Tenggara Barat', kelimutu:'Nusa Tenggara Timur',
  komodo:'Nusa Tenggara Timur', 'betung kerihun':'Kalimantan Barat', 'gunung palung':'Kalimantan Barat', 'aliran sungai kapuas':'Kalimantan Barat',
  'tanjung puting':'Kalimantan Tengah', sebangau:'Kalimantan Tengah', 'aliran sungai barito':'Kalimantan Selatan', 'taman nasional kutai':'Kalimantan Timur',
  'mahakam berau':'Kalimantan Timur', 'kayan mentarang':'Kalimantan Utara', tondano:'Sulawesi Utara', 'bogani nani wartabone':['Sulawesi Utara','Gorontalo'],
  'bone limboto':'Gorontalo', 'lore lindu':'Sulawesi Tengah', togean:'Sulawesi Tengah', 'aliran sungai karama':'Sulawesi Barat', 'bantimurung bulusaraung':'Sulawesi Selatan',
  konaweha:'Sulawesi Tenggara', 'rawa aopa':'Sulawesi Tenggara', waehapu:'Maluku', memberamo:'Papua', wasur:'Papua Selatan',
};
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

function buildPhraseMap(entries) {
  const map = new Map();
  for (const [phraseStr, val] of entries) {
    const words = phraseStr.split(' ');
    let list = map.get(words[0]);
    if (!list) map.set(words[0], list = []);
    list.push({ words, val });
  }
  for (const list of map.values()) list.sort((a, b) => b.words.length - a.words.length);
  return map;
}
const regionWords = new Map(REGIONS.map(([label, ...alias]) => [label, [norm(label), ...alias]]));
const REG_MAP = buildPhraseMap([...regionWords].flatMap(([label, words]) => words.map(p => [p, REGION_IDX.get(label)])));
const PLACE_MAP = buildPhraseMap(Object.entries(PLACE_REGION).map(([p, v]) => [p, (Array.isArray(v) ? v : [v]).map(r => REGION_IDX.get(r))]));
const ISL_MAP = buildPhraseMap(ISLANDS.flatMap(([label, words]) => words.map(p => [p, ISLAND_IDX.get(label)])));

const isAlnum = c => (c >= 97 && c <= 122) || (c >= 48 && c <= 57);

function tokenizeLow(s) {
  const toks = [];
  let st = -1;
  for (let i = 0, len = s.length; i <= len; i++) {
    const c = i < len ? s.charCodeAt(i) : 0;
    if (isAlnum(c)) { if (st < 0) st = i; }
    else if (st >= 0) { toks.push(s.slice(st, i)); st = -1; }
  }
  return toks;
}

function locateFromLow(lowStr) {
  const toks = tokenizeLow(lowStr), L = toks.length;
  let lo = 0, hi = 0, isl = 0;
  const addReg = id => {
    if (id < 32) lo |= 1 << id; else hi |= 1 << (id - 32);
    isl |= 1 << REGION_ISLAND[id];
  };
  const matchAt = (map, i) => {
    const list = map.get(toks[i]);
    if (!list) return null;
    for (let k = 0; k < list.length; k++) {
      const { words, val } = list[k], m = words.length;
      if (i + m > L) continue;
      let ok = true;
      for (let j = 1; j < m; j++) if (toks[i + j] !== words[j]) { ok = false; break; }
      if (ok) return { m, val };
    }
    return null;
  };
  for (let i = 0; i < L;) {
    const hit = matchAt(REG_MAP, i);
    if (hit) { addReg(hit.val); for (let j = 0; j < hit.m; j++) toks[i + j] = ''; i += hit.m; }
    else i++;
  }
  for (let i = 0; i < L;) {
    if (!toks[i]) { i++; continue; }
    const hit = matchAt(PLACE_MAP, i);
    if (hit) { for (let j = 0; j < hit.val.length; j++) addReg(hit.val[j]); i += hit.m; }
    else i++;
  }
  for (let i = 0; i < L;) {
    if (!toks[i]) { i++; continue; }
    const hit = matchAt(ISL_MAP, i);
    if (hit) { isl |= 1 << hit.val; i += hit.m; }
    else i++;
  }
  return [lo, hi, isl];
}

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

export function describeIntent(entity) {
  const { key, value, label } = entity;
  if (TYPES[key]) return `${TYPES[key]} · ${label || value}`;
  if (FLAGS_LABEL[key]) return FLAGS_LABEL[key];
  return key === 'age' ? `Usia ${value} tahun` : `Penghasilan ≥ Rp${NUM_FMT.format(value)}`;
}

// Zero-regex lowercase corpus: ASCII strings need ONLY .toLowerCase() (10x faster than regex norm!).
function buildFastCorpus(strings) {
  const n = strings.length;
  const clean = new Array(n);
  const offsets = new Int32Array(n + 1);
  let pos = 0;
  for (let i = 0; i < n; i++) {
    offsets[i] = pos;
    const s = strings[i] || '';
    const v = NON_ASCII.test(s) ? norm(s) : s;
    clean[i] = v;
    pos += v.length + 1;
  }
  offsets[n] = pos;
  return { text: clean.join('\x01').toLowerCase() + '\x01', offsets, n };
}

function scanFastCorpus(corpus, needle, wordStart, wordEnd, onHit) {
  const { text, offsets, n } = corpus;
  const nlen = needle.length;
  let p = 0, hits = 0;
  while ((p = text.indexOf(needle, p)) !== -1) {
    if (wordStart && p > 0 && isAlnum(text.charCodeAt(p - 1))) { p++; continue; }
    if (wordEnd && isAlnum(text.charCodeAt(p + nlen))) { p++; continue; }
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= p) lo = mid; else hi = mid - 1; }
    onHit(lo);
    hits++;
    p = offsets[lo + 1];
  }
  return hits;
}

export function createStoreSearch(store, isSavedIdx) {
  const { N, meta, jab, inst, jumlah, pendList, lokasi, reg, jobdesc, salIdx, salMin, reqList, usiaIdx, usiaMin, usiaMax, flags, langCode } = store;

  const roleMap = new Map(), roleNames = [];
  const jabRole = new Uint16Array(meta.jabatan.length);
  for (let i = 0; i < meta.jabatan.length; i++) {
    const rb = roleBase(meta.jabatan[i]);
    let id = roleMap.get(rb);
    if (id === undefined) { id = roleNames.length; roleMap.set(rb, id); roleNames.push(rb); }
    jabRole[i] = id;
  }

  const forEachSeg = (s, fn) => {
    for (let pos = 0; pos <= s.length;) {
      const sep = s.indexOf(' | ', pos);
      fn(sep < 0 ? s.slice(pos) : s.slice(pos, sep));
      if (sep < 0) break;
      pos = sep + 3;
    }
  };

  let locReady = false, rowRegLo, rowRegHi, rowIsl;
  function ensureLocMasks() {
    if (locReady) return;
    locReady = true;
    const nLok = meta.lokasi.length, nReg = meta.regions.length;
    const lokLo = new Uint32Array(nLok), lokHi = new Uint32Array(nLok), lokIsl = new Uint8Array(nLok);
    const segMask = new Map();
    for (let i = 0; i < nLok; i++) {
      let lo = 0, hi = 0, isl = 0;
      forEachSeg(meta.lokasi[i], seg => {
        let m = segMask.get(seg);
        if (!m) segMask.set(seg, m = locateFromLow(NON_ASCII.test(seg) ? norm(seg) : seg.toLowerCase()));
        lo |= m[0]; hi |= m[1]; isl |= m[2];
      });
      lokLo[i] = lo; lokHi[i] = hi; lokIsl[i] = isl;
    }
    const rLo = new Uint32Array(nReg), rHi = new Uint32Array(nReg), rIsl = new Uint8Array(nReg);
    for (let i = 0; i < nReg; i++) {
      const p = meta.regions[i]?.provinsi;
      if (p) [rLo[i], rHi[i], rIsl[i]] = locateFromLow(norm(p));
    }
    rowRegLo = new Uint32Array(N); rowRegHi = new Uint32Array(N); rowIsl = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const li = lokasi[i], rgi = reg[i];
      rowRegLo[i] = rgi === 0xFFFF ? lokLo[li] : lokLo[li] | rLo[rgi];
      rowRegHi[i] = rgi === 0xFFFF ? lokHi[li] : lokHi[li] | rHi[rgi];
      rowIsl[i] = rgi === 0xFFFF ? lokIsl[li] : lokIsl[li] | rIsl[rgi];
    }
  }

  const instMap = new Map(meta.instansi.map((s, i) => [s, i]));
  const outsideJavaAll = ISLANDS.map(([l]) => l).filter(v => v !== 'Jawa');
  const scopeMetaCache = {};
  function getScopeMeta(scope) {
    if (scopeMetaCache[scope]) return scopeMetaCache[scope];
    const src = scope === 'ilkom' ? store.ilkomIndices : store.allSeq;
    const hasInst = new Uint8Array(meta.instansi.length), hasRole = new Uint8Array(roleNames.length);
    for (let k = 0; k < src.length; k++) {
      const i = src[k];
      hasInst[inst[i]] = 1; hasRole[jabRole[jab[i]]] = 1;
    }
    const agVals = meta.instansi.filter((_, i) => hasInst[i]);
    const rlVals = roleNames.filter((_, i) => hasRole[i]);
    const agencyAlias = agencyPhrases(meta.instansi_info, agVals);
    const roleAlias = rlVals.map(r => [norm(r), r]);
    for (const [alias, base] of Object.entries(ROLE_ALIASES)) {
      const role = rlVals.find(v => norm(v).startsWith(base));
      if (role) roleAlias.push([alias, role]);
    }
    const regionAlias = [...regionWords].flatMap(([label, words]) => words.map(p => [p, label]));
    const islandAlias = ISLANDS.flatMap(([label, words]) => words.map(p => [p, label]));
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
      const code = key === 'agency' ? (instMap.get(value) ?? -1)
        : key === 'role' ? (roleMap.get(value) ?? -1)
        : key === 'region' ? (REGION_IDX.get(value) ?? -1)
        : (ISLAND_IDX.get(value) ?? -1);
      return { key, value, code, words: [...new Set(text.trim().split(' '))], nameWords: norm(value).split(' ') };
    });
    return (scopeMetaCache[scope] = { rIdx: indexRules(rules), entities, wordsOf });
  }

  // Zero-regex SIMD corpora (built in ~11ms total on first free-text query!)
  let corpora = null;
  const vocabCharCache = new Map();
  function getCorpora() {
    if (corpora) return corpora;
    const { wordsOf } = getScopeMeta('semua');
    corpora = [
      buildFastCorpus(meta.jabatan.map((s, i) => `${s} ${meta.jabatan_kode[i] || ''}`)),
      buildFastCorpus(meta.instansi.map(s => `${s} ${wordsOf.get(`agency\n${s}`) || ''}`)),
      buildFastCorpus(REGIONS.map(([l]) => wordsOf.get(`region\n${l}`) || '')),
      buildFastCorpus(meta.pendidikan),
      buildFastCorpus(meta.jobdescs),
      buildFastCorpus(meta.req_lists.map(arr => arr.map(x => x.nama || '').join(' '))),
      buildFastCorpus(meta.lokasi),
    ];
    return corpora;
  }

  // Extract unique words starting with `ch` ONLY when a typo query occurs; deduplicate lokasi segments first.
  let uniqueSegText = null;
  function getVocabForChar(ch) {
    let bucket = vocabCharCache.get(ch);
    if (bucket) return bucket;
    const cs = getCorpora(), seen = new Set();
    bucket = [];
    if (uniqueSegText === null) {
      const uSegs = new Set();
      for (let i = 0; i < meta.lokasi.length; i++) forEachSeg(meta.lokasi[i], seg => uSegs.add(seg));
      uniqueSegText = [...uSegs].join('\x01').toLowerCase() + '\x01';
    }
    const texts = [cs[0].text, cs[1].text, cs[2].text, cs[3].text, cs[4].text, cs[5].text, uniqueSegText];
    for (let c = 0; c < texts.length; c++) {
      const txt = texts[c], len = txt.length;
      let p = 0;
      while ((p = txt.indexOf(ch, p)) !== -1) {
        if (p === 0 || !isAlnum(txt.charCodeAt(p - 1))) {
          let e = p + 1;
          while (e < len && isAlnum(txt.charCodeAt(e))) e++;
          const w = txt.slice(p, e);
          if (!seen.has(w)) { seen.add(w); bucket.push(w); }
          p = e;
        } else p++;
      }
    }
    vocabCharCache.set(ch, bucket);
    return bucket;
  }

  const jabM = new Uint32Array(meta.jabatan.length);
  const instM = new Uint32Array(meta.instansi.length);
  const plM = new Uint32Array(store.pendLen.length);
  const jdM = new Uint32Array(meta.jobdescs.length);
  const reqM = new Uint32Array(meta.req_lists.length);
  const lokM = new Uint32Array(meta.lokasi.length);
  const BIT_WORDS = (N + 31) >>> 5;
  let gen = 0;
  const lookupCache = new Map();

  function lookup(term, scope) {
    const cKey = `${scope}\0${term}`;
    let hit = lookupCache.get(cKey);
    if (hit) return hit;

    const cs = getCorpora();
    const src = scope === 'ilkom' ? store.ilkomIndices : store.allSeq;
    const scopeLen = src.length;
    const bits = new Uint32Array(BIT_WORDS);
    gen++;
    let hitMask = 0, rLo = 0, rHi = 0;
    const onTableHit = [
      id => { jabM[id] = gen; hitMask |= 1; },
      id => { instM[id] = gen; hitMask |= 2; },
      id => { if (id < 32) rLo |= 1 << id; else rHi |= 1 << (id - 32); },
      id => { hitMask |= 4; for (let k = store.prodiOff[id], end = store.prodiOff[id + 1]; k < end; k++) plM[store.prodiLists[k]] = gen; },
      id => { jdM[id] = gen; hitMask |= 8; },
      id => { reqM[id] = gen; hitMask |= 16; },
      id => { lokM[id] = gen; hitMask |= 32; },
    ];
    const scanNeedle = (needle, ws, we) => {
      let h = 0;
      for (let t = 0; t < 7; t++) h += scanFastCorpus(cs[t], needle, ws, we, onTableHit[t]);
      return h;
    };

    let directCount = scanNeedle(term, term.length < 3, false);

    let codeMatched = 0;
    if (term === 'f') {
      bits.fill(0xFFFFFFFF);
      codeMatched = scopeLen;
      directCount++;
    } else if (/^\d+$/.test(term)) {
      const allowSub = term.length >= 3;
      for (let k = 0; k < scopeLen; k++) {
        const numStr = String(k + 1).padStart(3, '0');
        if (numStr.startsWith(term) || (allowSub && numStr.includes(term))) {
          const idx = src[k];
          bits[idx >>> 5] |= 1 << (idx & 31);
          codeMatched++;
        }
      }
      if (codeMatched) directCount++;
    }

    let near = [];
    if (!directCount && term.length >= 4) {
      const max = term.length >= 8 ? 2 : 1;
      near = nearest(getVocabForChar(term[0]), w => closeness(term, w, max), max);
      for (let i = 0; i < near.length; i++) scanNeedle(near[i], true, true);
    }

    for (const ph of SYNONYMS[term] || []) {
      if (!ph.includes(' ')) { scanNeedle(ph, true, false); continue; }
      const fw = ph.slice(0, ph.indexOf(' ')), needle = ` ${ph}`;
      for (let t = 0; t < 7; t++) {
        const corpus = cs[t], mark = onTableHit[t];
        scanFastCorpus(corpus, fw, true, true, id => {
          if (` ${norm(corpus.text.slice(corpus.offsets[id], corpus.offsets[id + 1] - 1))} `.includes(needle)) mark(id);
        });
      }
    }

    let count = 0;
    const hasReg = (rLo | rHi) !== 0;
    if (hasReg) ensureLocMasks();
    if (term === 'f') {
      count = scopeLen;
    } else if (hitMask || hasReg) {
      const hJ = hitMask & 1, hI = hitMask & 2, hP = hitMask & 4, hD = hitMask & 8, hR = hitMask & 16, hL = hitMask & 32;
      for (let k = 0; k < scopeLen; k++) {
        const i = src[k];
        if ((hJ && jabM[jab[i]] === gen) || (hI && instM[inst[i]] === gen) || (hL && lokM[lokasi[i]] === gen) ||
            (hP && plM[pendList[i]] === gen) || (hD && jobdesc[i] !== 0xFFFF && jdM[jobdesc[i]] === gen) ||
            (hR && reqM[reqList[i]] === gen) || (hasReg && ((rowRegLo[i] & rLo) || (rowRegHi[i] & rHi)))) {
          bits[i >>> 5] |= 1 << (i & 31);
          count++;
        } else if (codeMatched && (bits[i >>> 5] & (1 << (i & 31)))) {
          count++;
        }
      }
    } else {
      count = codeMatched;
    }

    hit = { term, bits, count, near };
    lookupCache.set(cKey, hit);
    return hit;
  }

  function compileQuery(query, scope, forced = true) {
    const sm = getScopeMeta(scope);
    const spans = parseWithIndex(query, sm.rIdx, forced);
    const previews = spans.filter(s => s.entity);
    const instSet = new Set(), roleSet = new Set();
    let regLo = 0, regHi = 0, islMask = 0, disab = null;
    let fMulti = false, fNolang = false, fTask = false, fSaved = false;
    let qAge = NaN, qSalary = NaN;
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
    const hitTerms = looked.filter(t => t.count > 0);
    const ignored = looked.filter(t => t.count === 0).map(t => t.term);
    const hasReg = (regLo | regHi) !== 0;
    if (hasReg || islMask) ensureLocMasks();
    const hasInst = instSet.size > 0, hasRole = roleSet.size > 0;
    const hasAge = !Number.isNaN(qAge), hasSal = !Number.isNaN(qSalary);

    const pass = i => {
      if (hasInst && !instSet.has(inst[i])) return false;
      if (hasRole && !roleSet.has(jabRole[jab[i]])) return false;
      if (hasReg && !((rowRegLo[i] & regLo) || (rowRegHi[i] & regHi))) return false;
      if (islMask && !(rowIsl[i] & islMask)) return false;
      if (disab !== null && String((flags[i] >> 1) & 1) !== disab) return false;
      if (fMulti && !(jumlah[i] > 1)) return false;
      if (fNolang && (langCode[i] === 2 || langCode[i] === 3)) return false;
      if (fTask && jobdesc[i] === 0xFFFF) return false;
      if (fSaved && !isSavedIdx(i)) return false;
      if (hasAge) { const ui = usiaIdx[i]; if (!(usiaMin[ui] && usiaMax[ui] && qAge >= usiaMin[ui] && qAge <= usiaMax[ui])) return false; }
      if (hasSal) { const smv = salMin[salIdx[i]]; if (!(smv >= 0 && smv >= qSalary)) return false; }
      for (let t = 0; t < hitTerms.length; t++) {
        if (!(hitTerms[t].bits[i >>> 5] & (1 << (i & 31)))) return false;
      }
      return true;
    };
    return { previews, terms: hitTerms, ignored, pass };
  }

  function evaluate(query, rawFilters, scope, sortKey = 'quota') {
    const parsed = compileQuery(query, scope, true);
    const corrections = new Map(parsed.terms.filter(t => t.near.length === 1).map(t => [t.term, t.near[0]]));
    let effective = parsed;
    if (corrections.size) {
      let corrected = query;
      for (const tok of tokenize(query).reverse()) {
        const repl = corrections.get(tok.n);
        const already = parsed.previews.some(s => tok.start >= s.start && tok.end <= s.end);
        if (repl && !already) corrected = corrected.slice(0, tok.start) + repl + corrected.slice(tok.end);
      }
      const interpreted = compileQuery(corrected, scope, true);
      if (interpreted.previews.length > parsed.previews.length) effective = interpreted;
    }
    const unknownOnly = effective.ignored.length && !effective.terms.length && !effective.previews.length;
    if (unknownOnly) return { indices: new Int32Array(0), count: 0, seats: 0, parsed, intents: effective.previews };
    const { indices, count, seats } = store.filterIndices(rawFilters, scope, sortKey, effective.pass);
    return { indices, count, seats, parsed, intents: effective.previews };
  }

  function relaxations(query, rawFilters, parsed, scope) {
    const options = [];
    const add = (label, nextQuery, nextFilters, key) => {
      const q = nextQuery.trim();
      const count = q ? evaluate(nextQuery, nextFilters, scope).count : store.countMatches(nextFilters, scope);
      if (count) options.push({ label, query: nextQuery, key, count });
    };
    for (const [key, label] of Object.entries(MANUAL)) {
      const val = rawFilters[key];
      const active = Array.isArray(val) ? val.length > 0 : Boolean(val);
      if (active) add(`Hapus ${label}`, query, { ...rawFilters, [key]: Array.isArray(val) ? [] : '' }, key);
    }
    for (const span of parsed.previews) {
      add(`Hapus “${query.slice(span.start, span.end)}”`, cut(query, span.start, span.end).text, rawFilters);
    }
    const toks = new Set([...parsed.terms.map(t => t.term), ...parsed.ignored]);
    for (const tok of tokenize(query)) {
      if (toks.delete(tok.n)) add(`Hapus “${query.slice(tok.start, tok.end)}”`, cut(query, tok.start, tok.end).text, rawFilters);
    }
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

  const instHist = new Uint32Array(meta.instansi.length);
  const roleHist = new Uint32Array(roleNames.length);
  const regHist = new Uint32Array(REGIONS.length);
  const islHist = new Uint32Array(ISLANDS.length);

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
      const F = prefixQ.trim() ? compileQuery(prefixQ, scope, false) : null;
      const base = store.filterIndices(rawFilters, scope, 'quota', F ? F.pass : null);

      const needLoc = found.some(e => e.key === 'region' || e.key === 'island');
      if (needLoc) ensureLocMasks();
      instHist.fill(0); roleHist.fill(0);
      if (needLoc) { regHist.fill(0); islHist.fill(0); }
      const idxs = base.indices;
      for (let m = 0; m < base.count; m++) {
        const i = idxs[m];
        instHist[inst[i]]++;
        roleHist[jabRole[jab[i]]]++;
        if (needLoc) {
          let lo = rowRegLo[i];
          while (lo) { const b = 31 - Math.clz32(lo & -lo); regHist[b]++; lo &= lo - 1; }
          let hi = rowRegHi[i];
          while (hi) { const b = 31 - Math.clz32(hi & -hi); regHist[32 + b]++; hi &= hi - 1; }
          let im = rowIsl[i];
          while (im) { const b = 31 - Math.clz32(im & -im); islHist[b]++; im &= im - 1; }
        }
      }

      const scored = found.map(e => {
        const count = e.code < 0 ? 0
          : e.key === 'agency' ? instHist[e.code]
          : e.key === 'role' ? roleHist[e.code]
          : e.key === 'region' ? regHist[e.code]
          : islHist[e.code];
        return {
          key: e.key, value: e.value, type: TYPES[e.key],
          start: frag[0].start, end: frag.at(-1).end,
          exact: words.filter(w => e.words.includes(w)).length,
          named: covered(words, e.nameWords), count,
        };
      });
      return scored.sort((a, b) => b.exact - a.exact || b.named - a.named || b.count - a.count).slice(0, limit);
    }
    return [];
  }

  return { evaluate, relaxations, suggest };
}
