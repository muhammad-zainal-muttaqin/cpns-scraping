// Reads a formation's job title into a career ladder: which jenjang it enters, the grades each
// jenjang spans, the functional allowance per jenjang (Perpres), and the kelas jabatan used for tukin.
import { JF_DATA } from './jf-data.js';

const LADDERS = {
  // Jabatan fungsional keahlian (PermenPANRB 1/2023).
  keahlian: [
    ['Ahli Pertama', ['III/a', 'III/b'], 8], ['Ahli Muda', ['III/c', 'III/d'], 9],
    ['Ahli Madya', ['IV/a', 'IV/b', 'IV/c'], 11], ['Ahli Utama', ['IV/d', 'IV/e'], 13],
  ],
  // Jabatan fungsional keterampilan.
  keterampilan: [
    ['Pemula', ['II/a'], 5], ['Terampil', ['II/b', 'II/c', 'II/d'], 6],
    ['Mahir', ['III/a', 'III/b'], 7], ['Penyelia', ['III/c', 'III/d'], 8],
  ],
  // Jabatan akademik dosen (Permendikbudristek 44/2024).
  dosen: [
    ['Asisten Ahli', ['III/b'], 9], ['Lektor', ['III/c', 'III/d'], 11],
    ['Lektor Kepala', ['IV/a', 'IV/b', 'IV/c'], 13], ['Profesor', ['IV/d', 'IV/e'], 15],
  ],
};
const LEVEL_WORDS = [
  ['AHLI PERTAMA', 'keahlian', 0], ['AHLI MUDA', 'keahlian', 1], ['AHLI MADYA', 'keahlian', 2], ['AHLI UTAMA', 'keahlian', 3],
  ['PEMULA', 'keterampilan', 0], ['TERAMPIL', 'keterampilan', 1], ['MAHIR', 'keterampilan', 2], ['PENYELIA', 'keterampilan', 3],
  ['ASISTEN AHLI', 'dosen', 0], ['LEKTOR KEPALA', 'dosen', 2], ['LEKTOR', 'dosen', 1], ['PROFESOR', 'dosen', 3],
];
// Pelaksana (non-JF) pangkat ceiling by education, PermenPANRB 45/2022 and BKN.
const IMPLEMENTER_PEAK = {'II/a': 'III/b', 'II/b': 'III/b', 'II/c': 'III/c', 'II/d': 'III/c'};

export function parseJabatan(name) {
  const clean = name.toUpperCase().replace(/\s+/g, ' ').trim();
  const [head, ...rest] = clean.split(' - ');
  const spec = rest.join(' - ');
  for (const [word, kind, index] of LEVEL_WORDS) {
    const re = new RegExp(`\\b${word}\\b`);
    if (re.test(head)) {
      const base = head.replace(re, '').replace(/\s+/g, ' ').trim() || head;
      return {base, kind, entry: index, spec};
    }
  }
  return {base: head, kind: 'pelaksana', entry: 0, spec};
}

// Allowance data per base job: JF_DATA[base] = {perpres, url, levels: {'Ahli Pertama': 540000, ...}}.
function dataFor(base) {
  return JF_DATA[base] || null;
}

export function ladderOf(record) {
  const job = parseJabatan(record.nama_jabatan);
  if (job.kind === 'pelaksana') return {job, kind: 'pelaksana', levels: [], data: null};
  const data = dataFor(job.base);
  const full = LADDERS[job.kind];
  // A ladder ends at the highest jenjang the regulation pays; without data it keeps the full structure.
  let last = full.length - 1;
  if (data) {
    const paid = full.map(([name]) => data.levels?.[name]);
    while (last > job.entry && paid[last] == null) last--;
  }
  // Jenjang below the formasi's entry are never held, so the ladder starts at the entry jenjang.
  const levels = full.slice(job.entry, last + 1).map(([name, grades, cls]) => ({
    name, grades, cls, allowance: data?.levels?.[name] ?? null,
  }));
  return {job: {...job, entry: 0}, kind: job.kind, levels, data};
}

export { IMPLEMENTER_PEAK };
