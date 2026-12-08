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

export function careerOf(record) {
  const match = careerSources.find(([pattern]) => pattern.test(record.nama_jabatan));
  if (match) {
    const principal = match[1] === 'principal';
    return {
      type: match[1], label: principal ? 'Ahli Utama · hingga IV/e' : 'Ahli Madya · hingga IV/c',
      ladder: ['Ahli Pertama (III/a–III/b)', 'Ahli Muda (III/c–III/d)', 'Ahli Madya (IV/a–IV/c)',
        ...(principal ? ['Ahli Utama (IV/d–IV/e)'] : [])],
      text: 'Jenjang tersedia dalam aturan jabatan. Kenaikan bergantung pada kinerja, angka kredit, kompetensi, dan kebutuhan pada jenjang tujuan.',
      url: match[2],
    };
  }
  if (/ahli pertama|ahli muda|ahli madya|ahli utama/i.test(record.nama_jabatan)) {
    return {type:'functional', label:'Jabatan fungsional keahlian', ladder:[],
      text:'Jenjang masuk tercantum pada nama jabatan. Untuk menilai batas pangkat, lihat peraturan khusus jabatan dan kebutuhan instansi. Struktur umum JF mencakup Pertama, Muda, Madya, dan Utama, dengan cakupan yang dapat berbeda antarjabatan.', url:official.career};
  }
  return {type:'implementer', label:'Karier pelaksana · cek pemetaan', ladder:[],
    text:'Nama formasi tidak menunjukkan jenjang jabatan fungsional. Tanyakan peta jabatan dan mekanisme perpindahan atau promosi pada instansi tujuan. Data formasi ini belum menetapkan batas pangkat untuk pelamar tertentu.', url:official.implementer};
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

const allowances = [
  [/^sandiman ahli pertama$/i, 540000, 'https://peraturan.bpk.go.id/Download/170368/Perpres%20Nomor%2079%20Tahun%202021.pdf#page=6'],
  [/^pranata hubungan masyarakat ahli pertama$/i, 540000, 'https://peraturan.bpk.go.id/Download/195294/Perpres%20Nomor%2036%20Tahun%202022.pdf#page=5'],
];

export function allowanceOf(record) {
  const rule = allowances.find(([pattern]) => pattern.test(record.nama_jabatan));
  return rule ? {amount:rule[1], url:rule[2]} : null;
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

const selectionRules = new Map([
  ['Kejaksaan Republik Indonesia', ['extra', 'CAT 50%, praktik kerja 40%, dan wawancara 10% dari nilai SKB. Tes kesehatan bersifat menggugurkan. Untuk Sandiman, praktik mencakup simulasi penanganan insiden serta penyusunan analisis risiko dan rekomendasi.', official.prosecutor]],
  ['Mahkamah Agung RI', ['extra', 'Untuk jabatan teknis seperti Penata Kelola Sistem dan Teknologi Informasi, SKB terdiri dari CAT 50%, potensi akademik 40%, dan wawancara 10%.', official.court]],
  ['Kementerian Luar Negeri', ['extra', 'Untuk Pranata Informasi Diplomatik, ringkasan pengumuman mencantumkan CAT 50%, esai 40%, dan wawancara 10%. Lihat petunjuk format ujian pada pengumuman instansi.']],
  ['Badan Pengawasan Keuangan dan Pembangunan', ['extra', 'Pengumuman memuat SKB CAT, psikotes, dan wawancara.']],
  ['Kementerian Kehutanan', ['cat', 'Untuk jabatan teknis yang ditampilkan dalam katalog Ilkom ini, pengumuman mencantumkan SKB CAT BKN. Ketentuan tes lapangan dan sertifikat berlaku pada jabatan kehutanan tertentu.']],
  ['Badan Intelijen Negara', ['extra', 'Rangkaian SKB mencakup CAT dan tes lanjutan instansi. Periksa pengumuman BIN untuk urutan dan ketentuan kesehatan, psikologi, kesamaptaan, serta evaluasi akhir.']],
  ['Kementerian Imigrasi dan Pemasyarakatan', ['extra', 'SKB menggabungkan CAT dan tahapan instansi. Untuk Analis Keimigrasian, cek pengumuman penempatan mengenai tes kesehatan, kesamaptaan, serta wawancara.']],
  ['Kementerian Keuangan', ['extra', 'Selain CAT, periksa pengumuman Kemenkeu untuk psikotes dan tes kesehatan atau kebugaran yang berlaku pada jabatan yang dilamar.']],
  ['Kementerian Kelautan dan Perikanan', ['extra', 'Ringkasan pengumuman untuk kualifikasi sarjana memuat CAT dan tes tambahan yang menilai potensi, pertimbangan situasional, serta kemampuan umum. Cek rincian pada pengumuman.']],
  ['Kementerian Pendidikan Dasar dan Menengah', ['cat', 'Untuk jabatan nonguru dalam katalog Ilkom, pengumuman mencantumkan SKB CAT BKN.']],
  ['Kementerian Hak Asasi Manusia', ['extra', 'Pengumuman memuat SKB CAT, praktik kerja, dan wawancara.']],
  ['Kementerian Pendidikan Tinggi, Sains, dan Teknologi', ['extra', 'Untuk penempatan SMA Unggul Garuda Baru, SKB terdiri dari CAT 80%, psikotes 10% yang menggugurkan, dan wawancara 10%. Untuk unit utama, PTN, dan LLDIKTI, pengumuman hanya mencantumkan SKB CAT BKN bagi jabatan nondosen.']],
  ['Badan Gizi Nasional', ['cat', 'Pengumuman mencantumkan SKB CAT BKN.']],
  ['Badan Pusat Statistik', ['cat', 'Pengumuman mencantumkan SKB CAT BKN.']],
  ['Kementerian Hukum', ['cat', 'Pengumuman mencantumkan SKB CAT BKN.']],
  ['Kementerian Koperasi', ['cat', 'Pengumuman mencantumkan SKB CAT BKN.']],
  ['Kementerian Kependudukan Dan Pembangunan Keluarga/Badan Kependudukan Dan Keluarga Berencana Nasional', ['cat', 'Pengumuman mencantumkan SKB CAT BKN.']],
]);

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
  const rule = selectionRules.get(record.instansi);
  const document = byAgency.get(record.instansi);
  if (rule && (rule[2] || document)) {
    return {type:rule[0],label:rule[0] === 'cat' ? 'SKB CAT saja' : 'CAT dan SKB tambahan',text:rule[1],url:rule[2] || document.url};
  }
  return {type:'unknown',label:'Tipe SKB perlu dicek',
    text:'Rincian SKB khusus untuk formasi ini belum diverifikasi. Periksa pengumuman terbaru untuk jenis, bobot, dan ketentuan tes tambahan.',url:document?.url || official.sscasn};
}
