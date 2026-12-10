import { ladderOf } from './jabatan.js';
import { SKB_RULES } from './skb-rules.js';
export const official = {
  sscasn: 'https://sscasn.bkn.go.id/daftar-formasi/',
  selection: 'https://data-jdih.menpan.go.id/dokumen/2026kepmenpanrb674.pdf',
  career: 'https://jdih.menpan.go.id/common/dokumen/2023permenpanrb001.pdf',
  implementer: 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-republik-indonesia-nomor-45-tahun-2022-tentang-1522',
  prosecutor: 'https://rekrutmen.kejaksaan.go.id/media/pengumuman/2026/PENG-1_2026_Pengadaan_CPNS_2026_signed.pdf',
  court: 'https://rekrutmen.mahkamahagung.go.id/index.php/cpns2026',
  payTable: 'https://peraturan.bpk.go.id/Details/276755/pp-no-5-tahun-2024',
  probationPay: 'https://peraturan.bpk.go.id/Home/Download/57655/PP%20NO%207%20TH%201977.pdf#page=3',
  courtFaq: 'https://rekrutmen.mahkamahagung.go.id/faq?jalur=cpns2026',
};

const careerSources = [
  [/^analis keimigrasian\b/i, 'principal', 'https://peraturan.bpk.go.id/Download/131814/Peraturan%20BKN%20Nomor%2046%20Tahun%202019.pdf#page=6'],
  [/^pengembang teknologi pembelajaran\b/i, 'principal', 'https://peraturan.bpk.go.id/Download/163750/Permen%20PANRB%20No.%203%20Tahun%202021.pdf#page=30'],
  [/^pranata hubungan masyarakat\b/i, 'middle', 'https://peraturan.bpk.go.id/Download/195294/Perpres%20Nomor%2036%20Tahun%202022.pdf#page=5'],
  [/^analis kebijakan\b/i, 'principal', 'https://jdih.menpan.go.id/common/dokumen/2024permenpanrb018.pdf#page=5'],
  [/^perencana\b/i, 'principal', 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-republik-indonesia-nomor-20-1966'],
  [/^sandiman\b/i, 'principal', 'https://peraturan.bpk.go.id/Download/135309/Permenpan%20Nomor%2018%20Tahun%202019.pdf#page=72'],
  [/^pranata komputer\b/i, 'principal', 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-nomor-32-tahun-2020-tentang-1076'],
  [/^pranata informasi diplomatik\b/i, 'middle', 'https://jdih.kemlu.go.id/panel/assets/eb268c46-55f3-4272-856c-bae7d4a64812#page=36'],
];

const KIND_TEXT = {
  keahlian: 'Jabatan fungsional keahlian. Naik jenjang lewat angka kredit dan kinerja, uji kompetensi, serta ketersediaan formasi pada jenjang tujuan.',
  keterampilan: 'Jabatan fungsional keterampilan berhenti di Penyelia (III/d). Untuk naik ke golongan IV, pegawai yang sudah S-1/D-IV dapat pindah ke jenjang keahlian lewat uji kompetensi (perpindahan jabatan, PermenPANRB 1/2023).',
  dosen: 'Jabatan akademik dosen naik lewat angka kredit Tridharma (pendidikan, penelitian, pengabdian). Setelah sertifikasi dosen, ada tunjangan profesi 1× gaji pokok; profesor mendapat tunjangan kehormatan 2× gaji pokok (UU 14/2005).',
};
const LADDER_URL = {
  keahlian: official.career, keterampilan: official.career,
  dosen: 'https://peraturan.bpk.go.id/Details/45369/uu-no-14-tahun-2005',
};

export function careerOf(record) {
  const lad = ladderOf(record);
  if (lad.kind === 'pelaksana') {
    return {type:'implementer', kind:'pelaksana', label:'Pelaksana · naik lewat pindah ke JF', ladder:[], ladderData: lad,
      text:'Jabatan pelaksana tidak punya jenjang fungsional. Pangkat tertinggi bergantung pada pendidikan (SMA III/b, D-3 III/c, S-1 III/d). Naik lebih tinggi lewat perpindahan ke jabatan fungsional (uji kompetensi) atau promosi jabatan struktural.',
      url: official.implementer};
  }
  const sourced = careerSources.find(([pattern]) => pattern.test(record.nama_jabatan));
  const top = lad.levels.at(-1), entry = lad.levels[lad.job.entry] || lad.levels[0];
  const peak = top.grades.at(-1);
  const type = lad.kind === 'keterampilan' ? 'skilled' : peak === 'IV/e' ? 'principal' : peak.startsWith('IV') ? 'middle' : 'skilled';
  return {
    type, kind: lad.kind, ladderData: lad,
    label: `${entry.name} → ${top.name} · hingga ${peak}`,
    ladder: lad.levels.map(l => `${l.name} (${l.grades[0]}${l.grades.length > 1 ? '–' + l.grades.at(-1) : ''})`),
    text: KIND_TEXT[lad.kind] + (lad.job.spec ? ` Spesialisasi: ${lad.job.spec.toLowerCase()}.` : ''),
    url: sourced?.[2] || lad.data?.url || LADDER_URL[lad.kind],
  };
}

export function skdThreshold(route) {
  const thresholds = {
    'UMUM':'TWK 65, TIU 80, dan TKP 166',
    'LULUSAN TERBAIK':'nilai kumulatif 311 dan TIU 85',
    'PENYANDANG DISABILITAS':'nilai kumulatif 286 dan TIU 60',
    'PUTRA/PUTRI PAPUA':'nilai kumulatif 286 dan TIU 60',
  };
  return thresholds[route];
}

// Pelaksana tanpa tunjangan jabatan menerima tunjangan umum (Perpres 12/2006).
const GENERAL = ['Perpres 12/2006 tunjangan umum', 'https://peraturan.go.id/files/ps12-2006.pdf'];

export function allowanceOf(record) {
  const lad = record.career?.ladderData || ladderOf(record);
  if (lad.kind === 'pelaksana') {
    return {functional:false, levels:[], basis:GENERAL[0], url:GENERAL[1], verified:true};
  }
  const levels = lad.levels.map(l => l.allowance);
  return {functional:true, kind: lad.kind, levels, names: lad.levels.map(l => l.name), entry: lad.job.entry,
    amount: levels[lad.job.entry] ?? null, basis: lad.data?.perpres || null, url: lad.data?.url || null,
    note: lad.data?.note || '', verified: true, bkn: lad.data?.bkn || null,
    // Jenjang without a tunjangan Perpres are paid tunjangan umum (Perpres 12/2006 Pasal 2).
    general: levels.some(v => v == null), generalUrl: GENERAL[1]};
}

const reqLangCache = new WeakMap();
const LANG_TERMS = /\b(toefl|ielts|toeic|ept|cefr|toafl|duolingo|bahasa inggris|bahasa asing)\b/i;

export function languageOf(record) {
  const reqs = record.persyaratan || [];
  let cached = reqLangCache.get(reqs);
  if (!cached) {
    const matches = reqs.filter(item => LANG_TERMS.test(item.nama || ''));
    const required = matches.filter(item => item.mandatory !== false);
    cached = {
      requiredText: required.length ? required.map(item => item.nama).join(' ') : '',
      optionalText: matches.length ? matches.map(item => item.nama).join(' ') : '',
    };
    reqLangCache.set(reqs, cached);
  }
  if (cached.requiredText) {
    return {type:'admin', label:'Syarat bahasa saat daftar', text:cached.requiredText, url:official.sscasn};
  }
  if (record.instansi === 'Mahkamah Agung RI' && /penata kelola sistem/i.test(record.nama_jabatan)) {
    return {type:'post', label:'Sertifikat bahasa setelah SKD',
      text:'Menurut FAQ MA, sertifikat untuk jabatan ini menunjukkan minimal TOEFL PBT/ITP 450, iBT 45, atau IELTS 5,0. Ikuti ketentuan unggah dan bawa Certificate of Achievement saat SKB Potensi Akademik.', url:official.courtFaq};
  }
  if (record.instansi === 'Badan Intelijen Negara' && /intelijen luar negeri/i.test(record.lokasi_raw)) {
    return {type:'admin',label:'TOEFL untuk penempatan Deputi Luar Negeri',
      text:'Ringkasan pengumuman BIN menyebut TOEFL minimal 500 untuk penempatan Deputi Bidang Intelijen Luar Negeri. Cek lampiran instansi untuk bentuk dan masa berlaku sertifikat.',url:'https://casn.reqolbi.my.id/'};
  }
  if (cached.optionalText) {
    return {type:'optional', label:'Bahasa tercantum sebagai opsional',text:cached.optionalText,url:official.sscasn};
  }
  return {type:'none',label:'Syarat bahasa tidak tercantum',
    text:'Pencarian dalam syarat SSCASN untuk baris ini tidak menemukan sertifikat bahasa. Periksa ketentuan instansi, termasuk syarat setelah SKD.',url:official.sscasn};
}


const docMapCache = new WeakMap();

export function selectionOf(record, docs) {
  let byAgency = docMapCache.get(docs);
  if (!byAgency) {
    byAgency = new Map();
    for (const item of docs) {
      if (item.instansi && /pengumuman/i.test(item.name) && !byAgency.has(item.instansi)) {
        byAgency.set(item.instansi, item);
      }
    }
    docMapCache.set(docs, byAgency);
  }
  const document = byAgency.get(record.instansi);
  // Rules from the 2026 announcements: every matching per-jabatan rule, then the instansi defaults.
  const own = SKB_RULES.filter(r => r.instansi === record.instansi);
  const specific = own.filter(r => r.pattern !== '.*' && new RegExp(r.pattern, 'i').test(record.nama_jabatan));
  // A fallback default describes "other jabatan" and applies only when no specific rule matched.
  const hits = [...specific, ...own.filter(r => r.pattern === '.*' && !(r.fallback && specific.length))];
  if (hits.length) {
    // Any non-CAT test named in the announcement makes this "CAT dan SKB tambahan".
    const NON_CAT = /wawancara|psiko|praktik|kesamaptaan|potensi akademik|portofolio|esai|microteaching|mengajar|kesegaran|kebugaran|tes kesehatan|sertifikat kompetensi|bahasa asing/i;
    const type = hits.some(r => r.type === 'extra' || NON_CAT.test(r.text)) ? 'extra' : 'cat';
    return {type, label: hits.find(r => r.label)?.label || (type === 'cat' ? 'SKB CAT saja' : 'CAT dan SKB tambahan'),
      text: [...new Set(hits.map(r => r.text))].join(' '), url: hits[0].url || document?.url || official.sscasn};
  }
  return {type:'unknown',label:'Tipe SKB perlu dicek',
    text:'Rincian SKB khusus untuk formasi ini belum diverifikasi. Periksa pengumuman terbaru untuk jenis, bobot, dan ketentuan tes tambahan.',url:document?.url || official.sscasn};
}
