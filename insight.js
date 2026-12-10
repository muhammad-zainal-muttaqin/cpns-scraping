import { IMPLEMENTER_PEAK } from './jabatan.js';
// Per-formation analysis. Scores here are heuristics built from the formation's own fields;
// every factor is returned so the page can show how a score was reached.

export const law = {
  salary: 'https://peraturan.bpk.go.id/Details/276755/pp-no-5-tahun-2024',
  probation: 'https://peraturan.bpk.go.id/Home/Download/57655/PP%20NO%207%20TH%201977.pdf#page=3',
  meal: 'https://jdih.kemenkeu.go.id/dok/pmk-32-tahun-2025',
  selection: 'https://data-jdih.menpan.go.id/dokumen/2026kepmenpanrb674.pdf',
  implementer: 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-republik-indonesia-nomor-45-tahun-2022-tentang-1522',
  functional: 'https://jdih.menpan.go.id/common/dokumen/2023permenpanrb001.pdf',
};

// Lowest base salary per grade, PP 5/2024 (masa kerja golongan 0 tahun).
export const GRADE_PAY = {
  'II/a': 2184000, 'II/b': 2276400, 'II/c': 2372700, 'II/d': 2473100,
  'III/a': 2785700, 'III/b': 2903600, 'III/c': 3026400, 'III/d': 3154400,
  'IV/a': 3287800, 'IV/b': 3426900, 'IV/c': 3571900, 'IV/d': 3722900, 'IV/e': 3880400,
};
const MEAL_PER_DAY = 37000;   // golongan III, PMK 32/2025 SBM 2026
const MEAL_TAX = 0.05;        // PPh 21 final golongan III atas uang makan
const WORK_DAYS = 22;
const RICE_PER_PERSON = 72420; // Rp7.242/kg x 10 kg
const PROBATION = 0.8;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ratioFmt = new Intl.NumberFormat('id-ID', {maximumFractionDigits: 1});
const CENTRAL = new Set(['pusat', 'jakarta']);
const JAVA_BALI = new Set(['jabar', 'jateng', 'jatim', 'diy', 'banten', 'bali']);
const REMOTE = new Set(['papua', 'papbar', 'papbar_daya', 'pap_sel', 'pap_tengah', 'pap_peg', 'maluku', 'malut', 'ntt']);

// Golongan II (SMA, D-3) and III differ in meal allowance, its tax, and the tunjangan umum.
export const isGradeII = g => g.startsWith('II/');
export const mealPerDay = g => isGradeII(g) ? 35000 : MEAL_PER_DAY;
export const mealTax = g => isGradeII(g) ? 0 : MEAL_TAX;
export const generalAllowance = g => isGradeII(g) ? 180000 : 185000;

const LEVEL_TESTS = [
  [/^S-?3\b|DOKTOR/i, 'III/c'], [/^S-?2\b|MAGISTER|SPESIALIS/i, 'III/b'],
  [/^(S-?1|D-?IV|D-?4|SARJANA|PROFESI|DOKTER)/i, 'III/a'],
  [/^(D-?III|D-?3|DIPLOMA III)/i, 'II/c'], [/^(D-?II|D-?2)\b/i, 'II/b'], [/^(D-?I|D-?1)\b/i, 'II/a'],
  [/^(SMA|SMK|SLTA|MA\b|SMU|PAKET C|SEDERAJAT)/i, 'II/a'],
];
function educationGrade(record) {
  // Lowest qualifying degree sets the entry grade.
  const grades = (record.pendidikan_list || []).map(p => LEVEL_TESTS.find(([re]) => re.test(p.trim()))?.[1]).filter(Boolean);
  if (!grades.length) return null;
  const order = Object.keys(GRADE_PAY);
  return grades.sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
}

export function grade(record) {
  const byEducation = educationGrade(record);
  if (byEducation && byEducation !== 'III/a') return byEducation;
  // CPNS S-1 enters at III/a; Dosen and some specialists at III/b, which SSCASN shows as a higher minimum.
  return record.penghasilan_min >= GRADE_PAY['III/b'] && record.penghasilan_min < GRADE_PAY['III/c'] ? 'III/b' : 'III/a';
}

export function chance(record, agencyStats) {
  const factors = [];
  const add = (label, points) => factors.push({label, points});
  const seats = record.jumlah;
  add(`${seats} kursi pada formasi ini`, seats >= 25 ? 15 : seats >= 10 ? 10 : seats >= 5 ? 6 : seats >= 2 ? 0 : -8);
  const degrees = record.pendidikan_list.length;
  add(`${degrees} jurusan memenuhi syarat`, degrees <= 3 ? 6 : degrees <= 9 ? 2 : degrees <= 19 ? -2 : -6);
  add(record.jenis_formasi === 'UMUM' ? 'Jalur umum, terbuka untuk semua pelamar' : `Jalur ${record.jenis_formasi.toLowerCase()}, kelompok pelamar terbatas`,
    record.jenis_formasi === 'UMUM' ? -4 : 8);
  const province = record.region?.provinsi_id;
  if (CENTRAL.has(province)) add('Penempatan pusat atau DKI Jakarta, banyak diminati pelamar nasional', -7);
  else if (JAVA_BALI.has(province)) add('Penempatan Jawa atau Bali', -4);
  else if (REMOTE.has(province)) add('Penempatan Papua, Maluku, atau NTT, peminat cenderung lebih sedikit', 7);
  else if (province) add('Penempatan luar Jawa', 4);
  const top = record.penghasilan_max || record.penghasilan_min || 0;
  if (top >= 10000000) add('Penghasilan tinggi menarik lebih banyak pelamar', -4);
  else if (top && top < 7000000) add('Penghasilan di bawah rata-rata katalog', 2);
  if (agencyStats?.ratio) {
    const r = agencyStats.ratio;
    add(`Pelamar submit di instansi ${ratioFmt.format(r)} kali jumlah kursinya`,
      r > 20 ? -8 : r > 10 ? -4 : r > 5 ? 0 : 4);
  }
  const score = clamp(50 + factors.reduce((sum, f) => sum + f.points, 0), 5, 95);
  const label = score >= 70 ? 'Longgar' : score >= 50 ? 'Sedang' : score >= 35 ? 'Ketat' : 'Sangat ketat';
  return {score, label, factors, skbSeats: seats * 3};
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
  const factors = [{label: 'Standar jam kerja ASN 37,5 jam per minggu', points: 48}];
  const role = WORK_RULES.find(([pattern]) => pattern.test(record.nama_jabatan));
  if (role) factors.push({label: role[2], points: role[1]});
  const agency = AGENCY_WORK.find(([pattern]) => pattern.test(record.instansi));
  if (agency) factors.push({label: agency[2], points: agency[1]});
  if (/SMA Unggul Garuda/i.test(record.lokasi_raw)) factors.push({label: 'Sekolah berasrama, wajib tinggal di lingkungan sekolah', points: 12});
  else if (record.region?.provinsi_id && record.region.provinsi_id !== 'pusat') factors.push({label: 'Unit daerah atau UPT dengan jumlah pegawai lebih sedikit', points: 4});
  const score = clamp(factors.reduce((sum, f) => sum + f.points, 0), 0, 100);
  const label = score >= 70 ? 'Padat' : score >= 58 ? 'Sedang' : 'Normal';
  const field = factors.length > 1 && factors.slice(1).some(f => f.points >= 8);
  return {score, label, factors, field};
}

export function pay(record) {
  const entry = grade(record);
  const base = GRADE_PAY[entry];
  const low = record.penghasilan_min || 0, high = record.penghasilan_max || low;
  const extra = low ? [Math.max(0, low - base), Math.max(0, high - base)] : null;
  const meal = mealPerDay(entry) * WORK_DAYS;
  return {
    entry, base, probationBase: Math.round(base * PROBATION), low, high, extra,
    probationRange: low ? [Math.round(low * PROBATION), Math.round(high * PROBATION)] : null,
    meal, mealNet: Math.round(meal * (1 - mealTax(entry))), mealPerDay: mealPerDay(entry),
    spouse: Math.round(base * 0.1), child: Math.round(base * 0.02), rice: RICE_PER_PERSON,
  };
}

export function careerPath(record, career) {
  const order = Object.keys(GRADE_PAY);
  const lad = career.ladderData;
  const byEducation = grade(record);
  const implementer = !lad || lad.kind === 'pelaksana';
  let entry = byEducation, peak;
  if (implementer) {
    peak = IMPLEMENTER_PEAK[byEducation] || 'III/d';
  } else {
    const ladderEntry = (lad.levels[lad.job.entry] || lad.levels[0]).grades[0];
    if (order.indexOf(ladderEntry) > order.indexOf(entry)) entry = ladderEntry;
    peak = lad.levels.at(-1).grades.at(-1);
  }
  const steps = [];
  let year = 0;
  for (let i = order.indexOf(entry); i <= order.indexOf(peak); i++) {
    steps.push({year, grade: order[i], base: GRADE_PAY[order[i]]});
    year += 4;
  }
  return {entry, peak, implementer, steps};
}

const EXIT_WORDS = /mengundurkan|pindah|mutasi|ikatan|denda|ganti rugi|sanksi|ijazah asli|tidak boleh mendaftar|tidak boleh melamar/i;
export function exitRules(info) {
  if (!info) return [];
  const pool = [...(info.ketentuan_penting || []), ...(info.syarat_umum?.daftar || [])];
  const seen = new Map();
  for (const text of pool.filter(item => EXIT_WORDS.test(item))) {
    const key = text.replace(/[.;\s]+$/, '').toLowerCase();
    if (!seen.has(key)) seen.set(key, text);
  }
  return [...seen.values()];
}

// Gaji pokok tertinggi per golongan (MKG 32 tahun), PP 5/2024. Nilai antara diinterpolasi geometris per 2 tahun.
const GRADE_PAY_MAX = {
  'II/a': 3643400, 'II/b': 3797500, 'II/c': 3958200, 'II/d': 4125600,
  'III/a': 4575200, 'III/b': 4768800, 'III/c': 4970500, 'III/d': 5180700,
  'IV/a': 5399900, 'IV/b': 5628300, 'IV/c': 5866400, 'IV/d': 6114500, 'IV/e': 6373200,
};
export function basePay(grade, years) {
  const min = GRADE_PAY[grade], max = GRADE_PAY_MAX[grade];
  const steps = Math.min(16, Math.floor(years / 2));
  return Math.round(min * Math.pow(max / min, steps / 16) / 100) * 100;
}

// Tukin per kelas jabatan 7–13.
const TUKIN_TABLES = {
  // Tabel umum 17 kelas (kelas 17 Rp33.240.000).
  standard: {5: 3134250, 6: 3510400, 7: 3915950, 8: 4595150, 9: 5079200, 10: 5979200, 11: 8757600, 12: 9896000, 13: 10936000, 14: 17064000, 15: 19280000},
  // Kemenag dan PNS Polri (kelas 17 Rp29.085.000).
  lower: {5: 2493000, 6: 2702000, 7: 2928000, 8: 3319000, 9: 3781000, 10: 4551000, 11: 5183000, 12: 7271000, 13: 8562000},
  kemenkeu: {7: 3320000, 8: 3980000, 9: 4179000, 10: 4690000, 11: 6050000, 12: 6790000, 13: 7610000},
  // BPKP dan BIN (kelas 17 Rp41.550.000).
  bpkp: {5: 4607000, 6: 4837000, 7: 5079000, 8: 6349000, 9: 7474000, 10: 8458000, 11: 10947000, 12: 12370000, 13: 13670000},
  bpk: {5: 4807000, 6: 5764000, 7: 6633000, 8: 7523000, 9: 9360000, 10: 10760000, 11: 12370000, 12: 16000000, 13: 20010000},
  ma: {7: 3050000, 8: 3420000, 9: 3840000, 10: 4300000, 11: 4820000, 12: 5400000, 13: 6050000},
};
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
// Nearest listed class at or below the one asked for (tables here list kelas 5–13, standard up to 15).
export const tukinAt = (table, cls) => {
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  return table[cls] ?? table[keys.filter(k => k <= cls).at(-1) ?? keys[0]];
};

export function tukinScheme(record, career) {
  const lad = career?.ladderData;
  const functional = lad && lad.kind !== 'pelaksana';
  const rule = AGENCY_TUKIN.find(([pattern]) => pattern.test(record.instansi));
  if (!rule) throw new Error(`Tabel tukin belum terpetakan: ${record.instansi}`);
  const table = TUKIN_TABLES[rule[1]];
  // Kelas masuk: cocokkan angka SSCASN (gaji pokok + tukin) ke tabel; jika tidak cocok, JF = 8, pelaksana = 7.
  const base = GRADE_PAY[grade(record)];
  const implied = [record.penghasilan_min - base, record.penghasilan_max - base];
  const match = Object.entries(table).find(([, value]) => implied.some(v => Math.abs(v - value) < 1000));
  const ladderClass = functional ? (lad.levels[lad.job.entry] || lad.levels[0]).cls : null;
  const pelaksanaClass = {'II/a': 5, 'II/b': 5, 'II/c': 6, 'II/d': 6}[grade(record)] || 7;
  const entryClass = match ? +match[0] : functional ? ladderClass : pelaksanaClass;
  // Shift every jenjang by how far SSCASN's entry class sits from the ladder's default.
  const shift = functional ? entryClass - ladderClass : 0;
  return {table, entryClass, shift, basis: rule[2], url: rule[3], verified: true, matched: Boolean(match)};
}

const IWP = 0.08;            // iuran pensiun 4,75% + THT 3,25% dari gaji pokok
const BPJS = 0.01;           // iuran peserta BPJS Kesehatan, dasar maksimal Rp12 juta
const BPJS_CAP = 12000000;

// Estimated monthly take-home for a single employee. PPh 21 atas gaji, tunjangan, dan tukin ditanggung pemerintah.
export function takeHome({base, allowance, tukin, mealNet, probation}) {
  const gapok = probation ? Math.round(base * PROBATION) : base;
  const gross = gapok + allowance + tukin + mealNet;
  const cut = Math.round(gapok * IWP + Math.min(gapok + allowance + tukin, BPJS_CAP) * BPJS);
  return {gapok, gross, cut, net: gross - cut};
}

// Dosen and guru receive tunjangan profesi (1x gaji pokok) after certification; assumed from year 4.
// Where tukin applies it is reduced by the tunjangan profesi (Perpres 19/2025 Pasal 7 for dosen).
const PROFESSION_FROM_YEAR = 4;
const isProfession = career => career?.kind === 'dosen' || career?.ladderData?.job.base === 'GURU';

// Full monthly projection per 4-year step: gaji pokok (with berkala), tunjangan per jenjang, tukin per kelas.
export function projection(record, path, allowance, career = record.career) {
  const scheme = tukinScheme(record, career);
  const lad = career?.ladderData;
  const functional = allowance.functional;
  return path.steps.map(step => {
    const probation = step.year === 0;
    const levelIdx = functional ? Math.max(0, lad.levels.findIndex(l => l.grades.includes(step.grade))) : 0;
    const level = functional ? lad.levels[levelIdx] : null;
    const cls = functional ? level.cls + scheme.shift : scheme.entryClass;
    const base = basePay(step.grade, step.year);
    const general = generalAllowance(step.grade);
    const allow = probation || !functional ? general : (level.allowance ?? general);
    const gapokFull = base;
    const profession = isProfession(career) && step.year >= PROFESSION_FROM_YEAR ? gapokFull : 0;
    const honor = career?.kind === 'dosen' && level?.name === 'Profesor' ? 2 * gapokFull : 0;
    const tukinFull = Math.max(0, tukinAt(scheme.table, cls) - profession);
    const tukin = probation ? Math.round(tukinFull * PROBATION) : tukinFull;
    const mealNet = Math.round(mealPerDay(step.grade) * WORK_DAYS * (1 - mealTax(step.grade)));
    const t = takeHome({base, allowance: allow + profession + honor, tukin, mealNet, probation});
    const bonus = 2 * (t.gapok + allow + tukin);            // THR + gaji ke-13
    return {...step, base, level: functional ? level.name : 'Pelaksana', cls, allow, profession: profession + honor, tukin, mealNet, ...t,
      yearly: t.net * 12 + bonus, averaged: Math.round((t.net * 12 + bonus) / 12)};
  });
}
