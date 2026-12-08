// Per-formation analysis. Scores here are heuristics built from the formation's own fields;
// every factor is returned so the page can show how a score was reached.

export const law = {
  salary: 'https://peraturan.bpk.go.id/Details/276755/pp-no-5-tahun-2024',
  probation: 'https://peraturan.bpk.go.id/Home/Download/57655/PP%20NO%207%20TH%201977.pdf#page=3',
  meal: 'https://jdih.kemenkeu.go.id/dok/pmk-39-tahun-2024',
  selection: 'https://data-jdih.menpan.go.id/dokumen/2026kepmenpanrb674.pdf',
  implementer: 'https://jdih.menpan.go.id/dokumen-hukum/peraturan-menteri-pendayagunaan-aparatur-negara-dan-reformasi-birokrasi-republik-indonesia-nomor-45-tahun-2022-tentang-1522',
  functional: 'https://jdih.menpan.go.id/common/dokumen/2023permenpanrb001.pdf',
};

// Lowest base salary per grade, PP 5/2024 (masa kerja golongan 0 tahun).
export const GRADE_PAY = {
  'III/a': 2785700, 'III/b': 2903600, 'III/c': 3026400, 'III/d': 3154400,
  'IV/a': 3287800, 'IV/b': 3426900, 'IV/c': 3571900, 'IV/d': 3722900, 'IV/e': 3880400,
};
const MEAL_PER_DAY = 37000;   // golongan III, PMK standar biaya masukan
const MEAL_TAX = 0.05;        // PPh 21 final golongan III atas uang makan
const WORK_DAYS = 22;
const RICE_PER_PERSON = 72420; // Rp7.242/kg x 10 kg
const PROBATION = 0.8;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ratioFmt = new Intl.NumberFormat('id-ID', {maximumFractionDigits: 1});
const CENTRAL = new Set(['pusat', 'jakarta']);
const JAVA_BALI = new Set(['jabar', 'jateng', 'jatim', 'diy', 'banten', 'bali']);
const REMOTE = new Set(['papua', 'papbar', 'papbar_daya', 'pap_sel', 'pap_tengah', 'pap_peg', 'maluku', 'malut', 'ntt']);

export function grade(record) {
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
  const meal = MEAL_PER_DAY * WORK_DAYS;
  return {
    entry, base, probationBase: Math.round(base * PROBATION), low, high, extra,
    probationRange: low ? [Math.round(low * PROBATION), Math.round(high * PROBATION)] : null,
    meal, mealNet: Math.round(meal * (1 - MEAL_TAX)), mealPerDay: MEAL_PER_DAY,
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
