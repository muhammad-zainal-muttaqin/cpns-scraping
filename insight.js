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
  const entry = grade(record);
  const implementer = career.type === 'implementer';
  const peak = implementer ? 'III/d' : career.type === 'middle' ? 'IV/c' : career.type === 'principal' ? 'IV/e' : 'IV/c';
  const order = Object.keys(GRADE_PAY);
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
  standard: {5: 3134250, 6: 3510000, 7: 3915950, 8: 4595150, 9: 5079200, 10: 5979200, 11: 8757600, 12: 9896000, 13: 10936000},
  kemenkeu: {7: 3320000, 8: 3980000, 9: 4179000, 10: 4690000, 11: 6050000, 12: 6790000, 13: 7610000},
  bpkp: {7: 5079000, 8: 6349000, 9: 7474000, 10: 8458000, 11: 10947000, 12: 12370000, 13: 13670000},
  ma: {7: 3050000, 8: 3420000, 9: 3840000, 10: 4300000, 11: 4820000, 12: 5400000, 13: 6050000},
};
const AGENCY_TUKIN = [
  [/Kementerian Keuangan/i, 'kemenkeu', 'Perpres 156/2014 jo. 111/2017 (non-DJP)', true],
  [/Badan Pengawasan Keuangan/i, 'bpkp', 'Perpres 34/2023', true],
  [/Badan Intelijen Negara/i, 'bpkp', 'Perpres 203/2024, tabel belum terbit publik; dipakai skala setara BPKP', false],
  [/Mahkamah Agung/i, 'ma', 'Perpres 8/2020 (skema maksimal)', true],
  [/Badan Pusat Statistik/i, 'standard', 'Perpres 99/2018', true],
  [/Badan Gizi Nasional/i, 'standard', 'Perpres 74/2025', true],
  [/Pertanian/i, 'standard', 'Perpres 121/2018', true],
  [/Pendidikan Dasar/i, 'standard', 'Perpres 18/2025', true],
  [/Pendidikan Tinggi/i, 'standard', 'Perpres 19/2025', true],
  [/Koperasi/i, 'standard', 'Perpres 50/2024', true],
  [/Luar Negeri/i, 'standard', 'Perpres 124/2018', true],
  [/Kejaksaan/i, 'standard', 'Perpres 29/2020', true],
  [/Kelautan/i, 'standard', 'Perpres 131/2017', true],
  [/Kependudukan/i, 'standard', 'Perpres 4/2024', true],
  [/Imigrasi/i, 'standard', 'Perpres 30/2025', true],
  [/Badan Pemeriksa Keuangan/i, 'bpkp', 'Tukin BPK (skala setara BPKP)', false],
  [/Kementerian Agama|Kementerian Kesehatan|Siber dan Sandi|Kepolisian/i, 'standard', 'Tabel standar 17 kelas (perkiraan)', false],
  [/Kehutanan|Kementerian Hukum|Hak Asasi/i, 'standard', 'Tabel standar 17 kelas (Rp2.531.250–Rp33.240.000)', true],
];
export const tukinAt = (table, cls) => table[cls] ?? table[Math.min(...Object.keys(table).map(Number))];
const JF_CLASS_STEP = [0, 1, 3, 5];   // Pertama 8, Muda 9, Madya 11, Utama 13
const LEVEL_NAMES = ['Ahli Pertama', 'Ahli Muda', 'Ahli Madya', 'Ahli Utama'];
const levelOf = grade => grade < 'III/c' ? 0 : grade < 'IV/a' ? 1 : grade < 'IV/d' ? 2 : 3;

export function tukinScheme(record, functional) {
  const rule = AGENCY_TUKIN.find(([pattern]) => pattern.test(record.instansi)) || [null, 'standard', 'Tabel standar, instansi belum terpetakan', false];
  const table = TUKIN_TABLES[rule[1]];
  // Kelas masuk: cocokkan angka SSCASN (gaji pokok + tukin) ke tabel; jika tidak cocok, JF = 8, pelaksana = 7.
  const base = GRADE_PAY[grade(record)];
  const implied = [record.penghasilan_min - base, record.penghasilan_max - base];
  const match = Object.entries(table).find(([, value]) => implied.some(v => Math.abs(v - value) < 1000));
  const entryClass = match ? +match[0] : functional ? 8 : isGradeII(grade(record)) ? 6 : 7;
  return {table, entryClass, basis: rule[2], verified: rule[3], matched: Boolean(match)};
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

// Full monthly projection per 4-year step: gaji pokok (with berkala), tunjangan jabatan per jenjang, tukin per kelas.
export function projection(record, path, allowance) {
  const scheme = tukinScheme(record, allowance.functional);
  return path.steps.map(step => {
    const probation = step.year === 0;
    const level = allowance.functional ? levelOf(step.grade) : 0;
    const cls = Math.min(13, scheme.entryClass + (allowance.functional ? JF_CLASS_STEP[level] : 0));
    const base = basePay(step.grade, step.year);
    const general = generalAllowance(step.grade);
    const allow = probation || !allowance.functional ? general : allowance.levels[Math.min(level, allowance.levels.length - 1)];
    const tukinFull = tukinAt(scheme.table, cls);
    const tukin = probation ? Math.round(tukinFull * PROBATION) : tukinFull;
    const mealNet = Math.round(mealPerDay(step.grade) * WORK_DAYS * (1 - mealTax(step.grade)));
    const t = takeHome({base, allowance: allow, tukin, mealNet, probation});
    const bonus = 2 * (t.gapok + allow + tukin);            // THR + gaji ke-13
    return {...step, base, level: allowance.functional ? LEVEL_NAMES[level] : 'Pelaksana', cls, allow, tukin, mealNet, ...t,
      yearly: t.net * 12 + bonus, averaged: Math.round((t.net * 12 + bonus) / 12)};
  });
}
