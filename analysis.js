// Career ladders, allowances, language/SKB rules, odds, workload, and monthly THP projection.

export const official = {
  sscasn: 'https://sscasn.bkn.go.id/daftar-formasi/',
  selection: 'https://data-jdih.menpan.go.id/dokumen/2026kepmenpanrb674.pdf',
  career: 'https://jdih.menpan.go.id/common/dokumen/2023permenpanrb001.pdf',
  implementer: 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-republik-indonesia-nomor-45-tahun-2022-tentang-1522',
  prosecutor: 'https://rekrutmen.kejaksaan.go.id/media/pengumuman/2026/PENG-1_2026_Pengadaan_CPNS_2026_signed.pdf',
  court: 'https://rekrutmen.mahkamahagung.go.id/index.php/cpns2026',
  salary: 'https://peraturan.bpk.go.id/Details/276755/pp-no-5-tahun-2024',
  probation: 'https://peraturan.bpk.go.id/Home/Download/57655/PP%20NO%207%20TH%201977.pdf#page=3',
  meal: 'https://jdih.kemenkeu.go.id/dok/pmk-32-tahun-2025',
  courtFaq: 'https://rekrutmen.mahkamahagung.go.id/faq?jalur=cpns2026',
  dosen: 'https://peraturan.bpk.go.id/Details/45369/uu-no-14-tahun-2005',
  general: 'https://peraturan.go.id/files/ps12-2006.pdf',
};

let JF_DATA = {};
let SKB_BY_AGENCY = new Map();

export function initRules(jfData, skbRules) {
  JF_DATA = jfData || {};
  SKB_BY_AGENCY = new Map();
  for (const r of skbRules || []) {
    const compiled = { ...r, isWild: r.pattern === '.*', re: r.pattern === '.*' ? null : new RegExp(r.pattern, 'i') };
    let list = SKB_BY_AGENCY.get(r.instansi);
    if (!list) SKB_BY_AGENCY.set(r.instansi, list = []);
    list.push(compiled);
  }
}

const LADDERS = {
  keahlian: [
    ['Ahli Pertama', ['III/a', 'III/b'], 8], ['Ahli Muda', ['III/c', 'III/d'], 9],
    ['Ahli Madya', ['IV/a', 'IV/b', 'IV/c'], 11], ['Ahli Utama', ['IV/d', 'IV/e'], 13],
  ],
  keterampilan: [
    ['Pemula', ['II/a'], 5], ['Terampil', ['II/b', 'II/c', 'II/d'], 6],
    ['Mahir', ['III/a', 'III/b'], 7], ['Penyelia', ['III/c', 'III/d'], 8],
  ],
  dosen: [
    ['Asisten Ahli', ['III/b'], 9], ['Lektor', ['III/c', 'III/d'], 11],
    ['Lektor Kepala', ['IV/a', 'IV/b', 'IV/c'], 13], ['Profesor', ['IV/d', 'IV/e'], 15],
  ],
};
const LEVEL_WORDS = [
  ['AHLI PERTAMA', 'keahlian', 0], ['AHLI MUDA', 'keahlian', 1], ['AHLI MADYA', 'keahlian', 2], ['AHLI UTAMA', 'keahlian', 3],
  ['PEMULA', 'keterampilan', 0], ['TERAMPIL', 'keterampilan', 1], ['MAHIR', 'keterampilan', 2], ['PENYELIA', 'keterampilan', 3],
  ['ASISTEN AHLI', 'dosen', 0], ['LEKTOR KEPALA', 'dosen', 2], ['LEKTOR', 'dosen', 1], ['PROFESOR', 'dosen', 3],
].map(([w, kind, idx]) => [new RegExp(`\\b${w}\\b`), kind, idx]);

const IMPLEMENTER_PEAK = { 'II/a': 'III/b', 'II/b': 'III/b', 'II/c': 'III/c', 'II/d': 'III/c' };

const CAREER_SOURCES = [
  [/^analis keimigrasian\b/i, 'https://peraturan.bpk.go.id/Download/131814/Peraturan%20BKN%20Nomor%2046%20Tahun%202019.pdf#page=6'],
  [/^pengembang teknologi pembelajaran\b/i, 'https://peraturan.bpk.go.id/Download/163750/Permen%20PANRB%20No.%203%20Tahun%202021.pdf#page=30'],
  [/^pranata hubungan masyarakat\b/i, 'https://peraturan.bpk.go.id/Download/195294/Perpres%20Nomor%2036%20Tahun%202022.pdf#page=5'],
  [/^analis kebijakan\b/i, 'https://jdih.menpan.go.id/common/dokumen/2024permenpanrb018.pdf#page=5'],
  [/^perencana\b/i, 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-republik-indonesia-nomor-20-1966'],
  [/^sandiman\b/i, 'https://peraturan.bpk.go.id/Download/135309/Permenpan%20Nomor%2018%20Tahun%202019.pdf#page=72'],
  [/^pranata komputer\b/i, 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-nomor-32-tahun-2020-tentang-1076'],
  [/^pranata informasi diplomatik\b/i, 'https://jdih.kemlu.go.id/panel/assets/eb268c46-55f3-4272-856c-bae7d4a64812#page=36'],
];

const KIND_TEXT = {
  keahlian: 'Jabatan fungsional keahlian. Naik jenjang lewat angka kredit dan kinerja, uji kompetensi, serta ketersediaan formasi pada jenjang tujuan.',
  keterampilan: 'Jabatan fungsional keterampilan berhenti di Penyelia (III/d). Untuk naik ke golongan IV, pegawai yang sudah S-1/D-IV dapat pindah ke jenjang keahlian lewat uji kompetensi (perpindahan jabatan, PermenPANRB 1/2023).',
  dosen: 'Jabatan akademik dosen naik lewat angka kredit Tridharma (pendidikan, penelitian, pengabdian). Setelah sertifikasi dosen, ada tunjangan profesi 1× gaji pokok; profesor mendapat tunjangan kehormatan 2× gaji pokok (UU 14/2005).',
};

const PELAKSANA_CAREER_BASE = {
  type: 'implementer', kind: 'pelaksana', label: 'Pelaksana · naik lewat pindah ke JF', ladder: [],
  text: 'Jabatan pelaksana tidak punya jenjang fungsional. Pangkat tertinggi bergantung pada pendidikan (SMA III/b, D-3 III/c, S-1 III/d). Naik lebih tinggi lewat perpindahan ke jabatan fungsional (uji kompetensi) atau promosi jabatan struktural.',
  url: official.implementer,
};

export function parseJabatan(name) {
  const clean = name.toUpperCase().replace(/\s+/g, ' ').trim();
  const [head, ...rest] = clean.split(' - ');
  const spec = rest.join(' - ');
  for (let i = 0; i < LEVEL_WORDS.length; i++) {
    const [re, kind, index] = LEVEL_WORDS[i];
    if (re.test(head)) {
      return { base: head.replace(re, '').replace(/\s+/g, ' ').trim() || head, kind, entry: index, spec };
    }
  }
  return { base: head, kind: 'pelaksana', entry: 0, spec };
}

export function ladderOf(namaJabatan) {
  const job = parseJabatan(namaJabatan);
  if (job.kind === 'pelaksana') return { job, kind: 'pelaksana', levels: [], data: null };
  const data = JF_DATA[job.base] || null;
  const full = LADDERS[job.kind];
  let last = full.length - 1;
  if (data) {
    while (last > job.entry && data.levels?.[full[last][0]] == null) last--;
  }
  const levels = full.slice(job.entry, last + 1).map(([name, grades, cls]) => ({
    name, grades, cls, allowance: data?.levels?.[name] ?? null,
  }));
  return { job: { ...job, entry: 0 }, kind: job.kind, levels, data };
}

export function careerForTitle(namaJabatan) {
  const lad = ladderOf(namaJabatan);
  if (lad.kind === 'pelaksana') return { ...PELAKSANA_CAREER_BASE, ladderData: lad };
  const sourced = CAREER_SOURCES.find(([re]) => re.test(namaJabatan));
  const top = lad.levels.at(-1), entry = lad.levels[lad.job.entry] || lad.levels[0];
  const peak = top.grades.at(-1);
  const type = lad.kind === 'keterampilan' ? 'skilled' : peak === 'IV/e' ? 'principal' : peak.startsWith('IV') ? 'middle' : 'skilled';
  return {
    type, kind: lad.kind, ladderData: lad,
    label: `${entry.name} → ${top.name} · hingga ${peak}`,
    ladder: lad.levels.map(l => `${l.name} (${l.grades[0]}${l.grades.length > 1 ? '–' + l.grades.at(-1) : ''})`),
    text: KIND_TEXT[lad.kind] + (lad.job.spec ? ` Spesialisasi: ${lad.job.spec.toLowerCase()}.` : ''),
    url: sourced?.[1] || lad.data?.url || (lad.kind === 'dosen' ? official.dosen : official.career),
  };
}
export const careerOf = record => careerForTitle(record.nama_jabatan);

const SKD_THRESHOLDS = {
  UMUM: 'TWK 65, TIU 80, dan TKP 166',
  'LULUSAN TERBAIK': 'nilai kumulatif 311 dan TIU 85',
  'PENYANDANG DISABILITAS': 'nilai kumulatif 286 dan TIU 60',
  'PUTRA/PUTRI PAPUA': 'nilai kumulatif 286 dan TIU 60',
};
export const skdThreshold = route => SKD_THRESHOLDS[route];

export function allowanceOf(record) {
  const lad = record.career?.ladderData || ladderOf(record.nama_jabatan);
  if (lad.kind === 'pelaksana') {
    return { functional: false, levels: [], basis: 'Perpres 12/2006 tunjangan umum', url: official.general, verified: true };
  }
  const levels = lad.levels.map(l => l.allowance);
  return {
    functional: true, kind: lad.kind, levels, names: lad.levels.map(l => l.name), entry: lad.job.entry,
    amount: levels[lad.job.entry] ?? null, basis: lad.data?.perpres || null, url: lad.data?.url || null,
    note: lad.data?.note || '', verified: true, bkn: lad.data?.bkn || null,
    general: levels.some(v => v == null), generalUrl: official.general,
  };
}

const LANG_TERMS = /\b(toefl|ielts|toeic|ept|cefr|toafl|duolingo|bahasa inggris|bahasa asing)\b/i;
const MA_SYS = /penata kelola sistem/i;
const BIN_LN = /intelijen luar negeri/i;
const LANG_NONE = {
  type: 'none', label: 'Syarat bahasa tidak tercantum',
  text: 'Pencarian dalam syarat SSCASN untuk baris ini tidak menemukan sertifikat bahasa. Periksa ketentuan instansi, termasuk syarat setelah SKD.',
  url: official.sscasn,
};
const LANG_MA_POST = {
  type: 'post', label: 'Sertifikat bahasa setelah SKD',
  text: 'Menurut FAQ MA, sertifikat untuk jabatan ini menunjukkan minimal TOEFL PBT/ITP 450, iBT 45, atau IELTS 5,0. Ikuti ketentuan unggah dan bawa Certificate of Achievement saat SKB Potensi Akademik.',
  url: official.courtFaq,
};
const LANG_BIN_LN = {
  type: 'admin', label: 'TOEFL untuk penempatan Deputi Luar Negeri',
  text: 'Ringkasan pengumuman BIN menyebut TOEFL minimal 500 untuk penempatan Deputi Bidang Intelijen Luar Negeri. Cek lampiran instansi untuk bentuk dan masa berlaku sertifikat.',
  url: 'https://casn.reqolbi.my.id/',
};

export function reqLangInfo(reqs) {
  const matches = (reqs || []).filter(item => LANG_TERMS.test(item.nama || ''));
  const required = matches.filter(item => item.mandatory !== false);
  return {
    reqObj: required.length ? { type: 'admin', label: 'Syarat bahasa saat daftar', text: required.map(i => i.nama).join(' '), url: official.sscasn } : null,
    optObj: matches.length ? { type: 'optional', label: 'Bahasa tercantum sebagai opsional', text: matches.map(i => i.nama).join(' '), url: official.sscasn } : null,
  };
}

export function languageForParts(reqInfo, instansi, namaJabatan, lokasiRaw) {
  if (reqInfo.reqObj) return reqInfo.reqObj;
  if (instansi === 'Mahkamah Agung RI' && MA_SYS.test(namaJabatan)) return LANG_MA_POST;
  if (instansi === 'Badan Intelijen Negara' && BIN_LN.test(lokasiRaw)) return LANG_BIN_LN;
  return reqInfo.optObj || LANG_NONE;
}

const NON_CAT = /wawancara|psiko|praktik|kesamaptaan|potensi akademik|portofolio|esai|microteaching|mengajar|kesegaran|kebugaran|tes kesehatan|sertifikat kompetensi|bahasa asing/i;

export function buildDocByAgency(docs) {
  const byAgency = new Map();
  for (const item of docs || []) {
    if (item.instansi && /pengumuman/i.test(item.name) && !byAgency.has(item.instansi)) {
      byAgency.set(item.instansi, item);
    }
  }
  return byAgency;
}

export function selectionForPair(instansi, namaJabatan, docByAgency) {
  const document = docByAgency.get(instansi);
  const own = SKB_BY_AGENCY.get(instansi);
  if (own) {
    const specific = [];
    for (let i = 0; i < own.length; i++) {
      const r = own[i];
      if (!r.isWild && r.re.test(namaJabatan)) specific.push(r);
    }
    const hits = specific.slice();
    for (let i = 0; i < own.length; i++) {
      const r = own[i];
      if (r.isWild && !(r.fallback && specific.length)) hits.push(r);
    }
    if (hits.length) {
      const type = hits.some(r => r.type === 'extra' || NON_CAT.test(r.text)) ? 'extra' : 'cat';
      return {
        type,
        label: hits.find(r => r.label)?.label || (type === 'cat' ? 'SKB CAT saja' : 'CAT dan SKB tambahan'),
        text: [...new Set(hits.map(r => r.text))].join(' '),
        url: hits[0].url || document?.url || official.sscasn,
      };
    }
  }
  return {
    type: 'unknown', label: 'Tipe SKB perlu dicek',
    text: 'Rincian SKB khusus untuk formasi ini belum diverifikasi. Periksa pengumuman terbaru untuk jenis, bobot, dan ketentuan tes tambahan.',
    url: document?.url || official.sscasn,
  };
}

// --- Per-formation insight, odds, workload, and THP projection ---
export const GRADE_PAY = {
  'II/a': 2184000, 'II/b': 2276400, 'II/c': 2372700, 'II/d': 2473100,
  'III/a': 2785700, 'III/b': 2903600, 'III/c': 3026400, 'III/d': 3154400,
  'IV/a': 3287800, 'IV/b': 3426900, 'IV/c': 3571900, 'IV/d': 3722900, 'IV/e': 3880400,
};
const GRADE_PAY_MAX = {
  'II/a': 3643400, 'II/b': 3797500, 'II/c': 3958200, 'II/d': 4125600,
  'III/a': 4575200, 'III/b': 4768800, 'III/c': 4970500, 'III/d': 5180700,
  'IV/a': 5399900, 'IV/b': 5628300, 'IV/c': 5866400, 'IV/d': 6114500, 'IV/e': 6373200,
};
const GRADE_ORDER = Object.keys(GRADE_PAY);
const GRADE_IDX = Object.fromEntries(GRADE_ORDER.map((g, i) => [g, i]));
const WORK_DAYS = 22, RICE_PER_PERSON = 72420, PROBATION = 0.8;
const ratioFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const CENTRAL = new Set(['pusat', 'jakarta']);
const JAVA_BALI = new Set(['jabar', 'jateng', 'jatim', 'diy', 'banten', 'bali']);
const REMOTE = new Set(['papua', 'papbar', 'papbar_daya', 'pap_sel', 'pap_tengah', 'pap_peg', 'maluku', 'malut', 'ntt']);

export const isGradeII = g => g.startsWith('II/');
export const mealPerDay = g => isGradeII(g) ? 35000 : 37000;
export const mealTax = g => isGradeII(g) ? 0 : 0.05;
export const generalAllowance = g => isGradeII(g) ? 180000 : 185000;

const LEVEL_TESTS = [
  [/^S-?3\b|DOKTOR/i, 'III/c'], [/^S-?2\b|MAGISTER|SPESIALIS/i, 'III/b'],
  [/^(S-?1|D-?IV|D-?4|SARJANA|PROFESI|DOKTER)/i, 'III/a'],
  [/^(D-?III|D-?3|DIPLOMA III)/i, 'II/c'], [/^(D-?II|D-?2)\b/i, 'II/b'], [/^(D-?I|D-?1)\b/i, 'II/a'],
  [/^(SMA|SMK|SLTA|MA\b|SMU|PAKET C|SEDERAJAT)/i, 'II/a'],
];

export function grade(record) {
  let minIdx = 99;
  const list = record.pendidikan_list || [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i].trim();
    for (let j = 0; j < LEVEL_TESTS.length; j++) {
      if (LEVEL_TESTS[j][0].test(s)) {
        const idx = GRADE_IDX[LEVEL_TESTS[j][1]];
        if (idx < minIdx) minIdx = idx;
        break;
      }
    }
  }
  const byEd = minIdx < 99 ? GRADE_ORDER[minIdx] : null;
  if (byEd && byEd !== 'III/a') return byEd;
  return record.penghasilan_min >= GRADE_PAY['III/b'] && record.penghasilan_min < GRADE_PAY['III/c'] ? 'III/b' : 'III/a';
}

export function chance(record, agencyStats) {
  const factors = [];
  const add = (label, points) => factors.push({ label, points });
  const seats = record.jumlah, deg = record.pendidikan_list.length;
  add(`${seats} kursi pada formasi ini`, seats >= 25 ? 15 : seats >= 10 ? 10 : seats >= 5 ? 6 : seats >= 2 ? 0 : -8);
  add(`${deg} jurusan memenuhi syarat`, deg <= 3 ? 6 : deg <= 9 ? 2 : deg <= 19 ? -2 : -6);
  add(record.jenis_formasi === 'UMUM' ? 'Jalur umum, terbuka untuk semua pelamar' : `Jalur ${record.jenis_formasi.toLowerCase()}, kelompok pelamar terbatas`,
    record.jenis_formasi === 'UMUM' ? -4 : 8);
  const prov = record.region?.provinsi_id;
  if (CENTRAL.has(prov)) add('Penempatan pusat atau DKI Jakarta, banyak diminati pelamar nasional', -7);
  else if (JAVA_BALI.has(prov)) add('Penempatan Jawa atau Bali', -4);
  else if (REMOTE.has(prov)) add('Penempatan Papua, Maluku, atau NTT, peminat cenderung lebih sedikit', 7);
  else if (prov) add('Penempatan luar Jawa', 4);
  const top = record.penghasilan_max || record.penghasilan_min || 0;
  if (top >= 10000000) add('Penghasilan tinggi menarik lebih banyak pelamar', -4);
  else if (top && top < 7000000) add('Penghasilan di bawah rata-rata katalog', 2);
  if (agencyStats?.ratio) {
    const r = agencyStats.ratio;
    add(`Pelamar submit di instansi ${ratioFmt.format(r)} kali jumlah kursinya`, r > 20 ? -8 : r > 10 ? -4 : r > 5 ? 0 : 4);
  }
  const score = clamp(50 + factors.reduce((s, f) => s + f.points, 0), 5, 95);
  return { score, label: score >= 70 ? 'Longgar' : score >= 50 ? 'Sedang' : score >= 35 ? 'Ketat' : 'Sangat ketat', factors, skbSeats: seats * 3 };
}

const WORK_RULES = [
  [/manggala agni/i, 20, 'Pengendalian kebakaran hutan dan lahan: siaga dan patroli lapangan, intens di musim kemarau'],
  [/polisi kehutanan/i, 18, 'Patroli dan pengamanan kawasan hutan, operasi lapangan di lokasi terpencil'],
  [/pengaman pemasyarakatan|pembina keamanan pemasyarakatan/i, 18, 'Penjagaan lapas/rutan dengan sistem shift termasuk malam dan hari libur'],
  [/dokter|perawat|bidan|radiografer|penata anestesi|asisten penata anestesi|teknisi transfusi|teknisi elektromedis|fisikawan medis|apoteker|asisten apoteker|pranata laboratorium kesehatan|perekam medis|nutrisionis|fisioterapis|terapis|okupasi|ortotis/i, 16, 'Layanan kesehatan dengan jadwal jaga/shift dan panggilan darurat'],
  [/jaksa|analis perkara|pengelola penanganan perkara/i, 14, 'Penanganan perkara dengan tenggat persidangan'],
  [/^pemeriksa ahli|^pemeriksa terampil|^pemeriksa$/i, 14, 'Pemeriksaan keuangan negara dengan penugasan ke luar kota berkala'],
  [/dosen/i, 12, 'Tridharma: mengajar, membimbing, meneliti, dan pengabdian; padat saat ujian, akreditasi, dan tenggat publikasi'],
  [/guru/i, 10, 'Mengajar terjadwal 24–40 jam tatap muka per minggu ditambah administrasi pembelajaran'],
  [/statistisi|asisten statistisi/i, 10, 'Survei dan sensus lapangan berkala'],
  [/penyuluh|petugas lapangan keluarga berencana|pengawas|inspektur mutu|pengendali ekosistem|pengendali organisme/i, 10, 'Kunjungan lapangan rutin ke wilayah binaan'],
  [/kelasi|juru mesin kapal|nakhoda|mualim/i, 18, 'Tugas di kapal dengan pelayaran berhari-hari'],
  [/intelijen|sandiman/i, 18, 'Tugas intelijen atau persandian dengan piket dan kerahasiaan tinggi'],
  [/keimigrasian/i, 15, 'Layanan imigrasi di bandara, pelabuhan, atau pos lintas batas dengan sistem shift'],
  [/auditor|pengawas/i, 14, 'Pemeriksaan ke satuan kerja lain dengan perjalanan dinas berkala'],
  [/pranata komputer|penata kelola sistem|penata kelola informatika|manggala informatika/i, 10, 'Dukungan sistem dan jaringan yang dapat menuntut penanganan gangguan di luar jam kerja'],
  [/hubungan masyarakat|diplomatik/i, 8, 'Peliputan acara pimpinan dan publikasi yang mengikuti agenda instansi'],
  [/perencana|analis kebijakan|analis kerja sama|analis kekayaan/i, 6, 'Siklus perencanaan, anggaran, dan pelaporan dengan tenggat periodik'],
  [/penelaah teknis/i, 4, 'Penyiapan bahan dan telaahan sesuai permintaan pimpinan'],
  [/arsiparis|laboratorium|teknologi pembelajaran|perizinan/i, 2, 'Pekerjaan rutin di unit kerja dengan beban relatif stabil'],
];
const AGENCY_WORK = [
  [/Kejaksaan|Mahkamah Agung/i, 8, 'Jadwal persidangan dan penyelesaian berkas perkara memengaruhi jam kerja'],
  [/Badan Pusat Statistik/i, 8, 'Sensus dan survei lapangan berkala'],
  [/Kehutanan|Kelautan/i, 6, 'Unit pelaksana teknis di daerah dengan kegiatan lapangan'],
  [/Imigrasi dan Pemasyarakatan/i, 6, 'Unit layanan dan pemasyarakatan beroperasi di luar jam kantor'],
  [/Badan Gizi Nasional/i, 6, 'Pemantauan layanan pemenuhan gizi di daerah'],
];

export function workload(record) {
  const factors = [{ label: 'Standar jam kerja ASN 37,5 jam per minggu', points: 48 }];
  const role = WORK_RULES.find(([re]) => re.test(record.nama_jabatan));
  if (role) factors.push({ label: role[2], points: role[1] });
  const agency = AGENCY_WORK.find(([re]) => re.test(record.instansi));
  if (agency) factors.push({ label: agency[2], points: agency[1] });
  if (/SMA Unggul Garuda/i.test(record.lokasi_raw)) factors.push({ label: 'Sekolah berasrama, wajib tinggal di lingkungan sekolah', points: 12 });
  else if (record.region?.provinsi_id && record.region.provinsi_id !== 'pusat') factors.push({ label: 'Unit daerah atau UPT dengan jumlah pegawai lebih sedikit', points: 4 });
  const score = clamp(factors.reduce((s, f) => s + f.points, 0), 0, 100);
  return { score, label: score >= 70 ? 'Padat' : score >= 58 ? 'Sedang' : 'Normal', factors, field: factors.length > 1 && factors.slice(1).some(f => f.points >= 8) };
}

export function pay(record) {
  const entry = grade(record), base = GRADE_PAY[entry];
  const low = record.penghasilan_min || 0, high = record.penghasilan_max || low;
  const meal = mealPerDay(entry) * WORK_DAYS;
  return {
    entry, base, probationBase: Math.round(base * PROBATION), low, high,
    extra: low ? [Math.max(0, low - base), Math.max(0, high - base)] : null,
    probationRange: low ? [Math.round(low * PROBATION), Math.round(high * PROBATION)] : null,
    meal, mealNet: Math.round(meal * (1 - mealTax(entry))), mealPerDay: mealPerDay(entry),
    spouse: Math.round(base * 0.1), child: Math.round(base * 0.02), rice: RICE_PER_PERSON,
  };
}

export function careerPath(record, career) {
  const lad = career.ladderData, byEd = grade(record), implementer = !lad || lad.kind === 'pelaksana';
  let entry = byEd, peak;
  if (implementer) peak = IMPLEMENTER_PEAK[byEd] || 'III/d';
  else {
    const le = (lad.levels[lad.job.entry] || lad.levels[0]).grades[0];
    if (GRADE_IDX[le] > GRADE_IDX[entry]) entry = le;
    peak = lad.levels.at(-1).grades.at(-1);
  }
  const steps = [];
  for (let i = GRADE_IDX[entry], year = 0; i <= GRADE_IDX[peak]; i++, year += 4) {
    steps.push({ year, grade: GRADE_ORDER[i], base: GRADE_PAY[GRADE_ORDER[i]] });
  }
  return { entry, peak, implementer, steps };
}

const EXIT_WORDS = /mengundurkan|pindah|mutasi|ikatan|denda|ganti rugi|sanksi|ijazah asli|tidak boleh mendaftar|tidak boleh melamar/i;
export function exitRules(info) {
  if (!info) return [];
  const seen = new Map();
  for (const text of [...(info.ketentuan_penting || []), ...(info.syarat_umum?.daftar || [])]) {
    if (!EXIT_WORDS.test(text)) continue;
    const key = text.replace(/[.;\s]+$/, '').toLowerCase();
    if (!seen.has(key)) seen.set(key, text);
  }
  return [...seen.values()];
}

export function basePay(g, years) {
  const min = GRADE_PAY[g], max = GRADE_PAY_MAX[g];
  return Math.round(min * Math.pow(max / min, Math.min(16, Math.floor(years / 2)) / 16) / 100) * 100;
}

const TUKIN_TABLES = {
  standard: { 5: 3134250, 6: 3510400, 7: 3915950, 8: 4595150, 9: 5079200, 10: 5979200, 11: 8757600, 12: 9896000, 13: 10936000, 14: 17064000, 15: 19280000 },
  lower: { 5: 2493000, 6: 2702000, 7: 2928000, 8: 3319000, 9: 3781000, 10: 4551000, 11: 5183000, 12: 7271000, 13: 8562000 },
  kemenkeu: { 7: 3320000, 8: 3980000, 9: 4179000, 10: 4690000, 11: 6050000, 12: 6790000, 13: 7610000 },
  bpkp: { 5: 4607000, 6: 4837000, 7: 5079000, 8: 6349000, 9: 7474000, 10: 8458000, 11: 10947000, 12: 12370000, 13: 13670000 },
  bpk: { 5: 4807000, 6: 5764000, 7: 6633000, 8: 7523000, 9: 9360000, 10: 10760000, 11: 12370000, 12: 16000000, 13: 20010000 },
  ma: { 7: 3050000, 8: 3420000, 9: 3840000, 10: 4300000, 11: 4820000, 12: 5400000, 13: 6050000 },
};
const TUKIN_KEYS = new Map(Object.values(TUKIN_TABLES).map(t => [t, Object.keys(t).map(Number).sort((a, b) => a - b)]));
const AGENCY_TUKIN = [
  [/Kementerian Keuangan/i, 'kemenkeu', 'Perpres 156/2014 jo. 111/2017 (non-DJP)', 'https://peraturan.bpk.go.id/Details/73433'],
  [/Badan Pengawasan Keuangan/i, 'bpkp', 'Perpres 34/2023', 'https://peraturan.bpk.go.id/Details/251081/perpres-no-34-tahun-2023'],
  [/Badan Intelijen Negara/i, 'bpkp', 'Perpres 203/2024', 'https://peraturan.bpk.go.id/Download/371129/Perpres%20Nomor%20203%20Tahun%202024.pdf'],
  [/Badan Pemeriksa Keuangan/i, 'bpk', 'Perpres 188/2014', 'https://peraturan.bpk.go.id/Download/67591/Perpres%20Nomor%20188%20Tahun%202014.pdf'],
  [/Mahkamah Agung/i, 'ma', 'Perpres 8/2020 (skema maksimal)', 'https://peraturan.bpk.go.id/Details/131389/perpres-no-8-tahun-2020'],
  [/Kementerian Agama/i, 'lower', 'Perpres 130/2018', 'https://peraturan.go.id/files/ps130-2018.pdf'],
  [/Kepolisian/i, 'lower', 'Perpres 103/2018 (PNS Polri)', 'https://setkab.go.id/wp-content/uploads/2018/11/Perpres-Nomor-103-Tahun-2018-1.pdf'],
  [/Kementerian Kesehatan/i, 'standard', 'Perpres 127/2018; kelas per jabatan KMK 899/2025. RS vertikal BLU membayar remunerasi', 'https://peraturan.go.id/files/ps127-2018.pdf'],
  [/Siber dan Sandi/i, 'standard', 'Perpres 12/2020', 'https://peraturan.bpk.go.id/Download/122186/Perpres%20Nomor%2012%20Tahun%202020.pdf'],
  [/Badan Pusat Statistik/i, 'standard', 'Perpres 99/2018', 'https://peraturan.bpk.go.id/Details/94389'],
  [/Badan Gizi Nasional/i, 'standard', 'Perpres 74/2025', 'https://peraturan.bpk.go.id/Search?keywords=perpres+74+2025'],
  [/Pertanian/i, 'standard', 'Perpres 121/2018', 'https://jdih.setkab.go.id/PUUdoc/175651/Perpres_Nomor_121_Tahun_2018.pdf'],
  [/Pendidikan Dasar/i, 'standard', 'Perpres 18/2025', 'https://jdih.kemendikdasmen.go.id/'],
  [/Pendidikan Tinggi/i, 'standard', 'Perpres 19/2025 (dosen: tukin dikurangi tunjangan profesi)', 'https://peraturan.bpk.go.id/Search?keywords=perpres+19+2025'],
  [/Koperasi/i, 'standard', 'Perpres 50/2024', 'https://peraturan.bpk.go.id/Details/282692/perpres-no-50-tahun-2024'],
  [/Luar Negeri/i, 'standard', 'Perpres 124/2018', 'https://peraturan.bpk.go.id/Download/88508/Perpres%20Nomor%20124%20Tahun%202018.pdf'],
  [/Kejaksaan/i, 'standard', 'Perpres 29/2020', 'https://peraturan.bpk.go.id/Download/122999/Perpres%20Nomor%2029%20Tahun%202020.pdf'],
  [/Kelautan/i, 'standard', 'Perpres 131/2017', 'https://setkab.go.id/wp-content/uploads/2017/12/Perpres_Nomor_131_Tahun_2017.pdf'],
  [/Kependudukan/i, 'standard', 'Perpres 4/2024', 'https://peraturan.bpk.go.id/Download/334890/Perpres%20Nomor%204%20Tahun%202024.pdf'],
  [/Imigrasi/i, 'standard', 'Perpres 30/2025', 'https://peraturan.bpk.go.id/Download/401570/Perpres%20Nomor%2030%20Tahun%202025.pdf'],
  [/Kehutanan/i, 'standard', 'Perpres 34/2025', 'https://peraturan.bpk.go.id/Download/401491/Perpres%20Nomor%2034%20Tahun%202025.pdf'],
  [/Hak Asasi/i, 'standard', 'Perpres 29/2025', 'https://peraturan.bpk.go.id/Search?keywords=perpres+29+2025'],
  [/Kementerian Hukum/i, 'standard', 'Perpres 28/2025', 'https://peraturan.bpk.go.id/Search?keywords=perpres+28+2025'],
];

export function tukinAt(table, cls) {
  if (table[cls] !== undefined) return table[cls];
  const keys = TUKIN_KEYS.get(table) || Object.keys(table).map(Number).sort((a, b) => a - b);
  let best = keys[0];
  for (let i = 0; i < keys.length; i++) if (keys[i] <= cls) best = keys[i];
  return table[best];
}

export function tukinScheme(record, career) {
  const lad = career?.ladderData, functional = lad && lad.kind !== 'pelaksana';
  const rule = AGENCY_TUKIN.find(([re]) => re.test(record.instansi));
  if (!rule) throw new Error(`Tabel tukin belum terpetakan: ${record.instansi}`);
  const table = TUKIN_TABLES[rule[1]];
  const g = grade(record), base = GRADE_PAY[g];
  const iMin = record.penghasilan_min - base, iMax = record.penghasilan_max - base;
  const match = Object.entries(table).find(([, v]) => Math.abs(iMin - v) < 1000 || Math.abs(iMax - v) < 1000);
  const ladderClass = functional ? (lad.levels[lad.job.entry] || lad.levels[0]).cls : null;
  const pelaksanaClass = { 'II/a': 5, 'II/b': 5, 'II/c': 6, 'II/d': 6 }[g] || 7;
  const entryClass = match ? +match[0] : functional ? ladderClass : pelaksanaClass;
  return { table, entryClass, shift: functional ? entryClass - ladderClass : 0, basis: rule[2], url: rule[3], verified: true, matched: Boolean(match) };
}

export function takeHome({ base, allowance, tukin, mealNet, probation }) {
  const gapok = probation ? Math.round(base * PROBATION) : base;
  const gross = gapok + allowance + tukin + mealNet;
  const cut = Math.round(gapok * 0.08 + Math.min(gapok + allowance + tukin, 12000000) * 0.01);
  return { gapok, gross, cut, net: gross - cut };
}

export function projection(record, path, allowance, career = record.career) {
  const scheme = tukinScheme(record, career), lad = career?.ladderData, functional = allowance.functional;
  const prof = career?.kind === 'dosen' || lad?.job.base === 'GURU';
  return path.steps.map(step => {
    const probation = step.year === 0;
    const level = functional ? lad.levels[Math.max(0, lad.levels.findIndex(l => l.grades.includes(step.grade)))] : null;
    const cls = functional ? level.cls + scheme.shift : scheme.entryClass;
    const base = basePay(step.grade, step.year), general = generalAllowance(step.grade);
    const allow = probation || !functional ? general : (level.allowance ?? general);
    const profession = prof && step.year >= 4 ? base : 0;
    const honor = career?.kind === 'dosen' && level?.name === 'Profesor' ? 2 * base : 0;
    const tukinFull = Math.max(0, tukinAt(scheme.table, cls) - profession);
    const tukin = probation ? Math.round(tukinFull * PROBATION) : tukinFull;
    const mealNet = Math.round(mealPerDay(step.grade) * WORK_DAYS * (1 - mealTax(step.grade)));
    const t = takeHome({ base, allowance: allow + profession + honor, tukin, mealNet, probation });
    const bonus = 2 * (t.gapok + allow + tukin);
    return {
      ...step, base, level: functional ? level.name : 'Pelaksana', cls, allow,
      profession: profession + honor, tukin, mealNet, ...t,
      yearly: t.net * 12 + bonus, averaged: Math.round((t.net * 12 + bonus) / 12),
    };
  });
}
