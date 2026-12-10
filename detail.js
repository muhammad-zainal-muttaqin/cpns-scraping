import { icon } from './icons.js';
import { law, pay, careerPath, exitRules, projection, tukinScheme, tukinAt, generalAllowance } from './insight.js';
import { official, skdThreshold, allowanceOf } from './analysis.js';
// Career projection shared by the compare table; cached per record.
const careerCache = new WeakMap();
function careerOf(record) {
  let c = careerCache.get(record);
  if (!c) {
    const path = careerPath(record, record.career), allowance = allowanceOf(record);
    c = {path, allowance, scheme: tukinScheme(record, record.career), rows: projection(record, path, allowance)};
    careerCache.set(record, c);
  }
  return c;
}
const BKN_BOOK = 'https://www.bkn.go.id/wp-content/uploads/2024/12/Buku-Profil-JF-18122024.pdf';

export const detailTabs = [
  ['data','Data BKN'], ['roadmap','Roadmap tes'], ['peluang','Peluang'], ['karir','Karier dan gaji'],
  ['tunjangan','Tunjangan'], ['beban','Beban kerja'], ['exit','Exit dan ikatan'],
];

export function renderDetailView(record, ctx) {
  const {escapeHtml, quantity, money, finance, officialLink, list, agencyMark, agencyInfo, agencyNotes, agencyStats, references, detailOrder} = ctx;
  const info = agencyInfo?.get(record.instansi);
  const index = detailOrder.indexOf(record.id);
  const requirements = (record.persyaratan || []).filter(item => item.nama);

  const stageDate = pattern =>
    info?.jadwal?.find(row => pattern.test(row.kegiatan))?.waktu
    || references.schedule?.find(row => pattern.test(row.name))?.dates || '';
  const scoreBadge = (score, label, suffix = '') =>
    `<span class="score"><strong>${quantity(score)}${suffix}</strong> ${escapeHtml(label)}</span>`;
  const factorTable = (factors, total, totalLabel) =>
    `<div class="table-wrap"><table class="factors"><tbody>${factors.map(f => `<tr><td>${escapeHtml(f.label)}</td><td class="num ${f.points > 0 ? 'up' : f.points < 0 ? 'down' : ''}">${f.points > 0 ? '+' : ''}${quantity(f.points)}</td></tr>`).join('')}
      <tr class="total"><th scope="row">${totalLabel}</th><td class="num">${quantity(total)}</td></tr></tbody></table></div>`;

  // Roadmap
  const ls = record.language, sk = record.selection, odds = record.odds;
  const steps = [
    ['Seleksi administrasi', stageDate(/^seleksi administrasi/i), `Verifikasi ${quantity((record.persyaratan || []).length)} dokumen yang tercantum di SSCASN. Pelamar yang tidak memenuhi syarat dapat menyanggah dalam masa sanggah.`],
    ['SKD CAT BKN, bobot 40%', stageDate(/pelaksanaan skd|^pelaksanaan seleksi kompetensi dasar/i), `TWK, TIU, dan TKP. Ambang jalur ${record.jenis_formasi.toLowerCase()}: ${skdThreshold(record.jenis_formasi) || 'lihat Kepmen PANRB 674/2026'}. Peserta yang lolos ambang dan masuk peringkat 3 kali kuota, yaitu ${quantity(odds.skbSeats)} orang untuk formasi ini, lanjut ke SKB.`],
  ];
  if (ls.type === 'post' || ls.type === 'admin') steps.push([ls.type === 'post' ? 'Unggah sertifikat bahasa setelah SKD' : 'Sertifikat bahasa saat mendaftar', '', ls.text]);
  steps.push([`SKB, bobot 60%. ${sk.label}`, stageDate(/pelaksanaan skb/i), sk.text]);
  steps.push(['Integrasi nilai, sanggah, DRH, dan NIP', stageDate(/^pengumuman (kelulusan|hasil akhir|hasil integrasi)|pengumuman kelulusan/i), 'Nilai akhir = 40% SKD + 60% SKB. Peringkat terbaik sesuai kuota lanjut ke masa sanggah, pengisian DRH, dan usul penetapan NIP.']);
  const roadmapHtml = `<ol class="roadmap">${steps.map(([title, date, text]) => `<li><div class="roadmap-head"><strong>${escapeHtml(title)}</strong>${date ? `<span class="muted">${escapeHtml(date)}</span>` : ''}</div><p>${escapeHtml(text)}</p></li>`).join('')}</ol>
    <p class="muted">${officialLink(law.selection, 'Kepmen PANRB 674/2026')} · ${officialLink(sk.url, 'Pengumuman atau sumber SKB')}${info ? ' · Jadwal dari pengumuman instansi' : ' · Jadwal nasional BKN'}</p>`;

  // Chance
  const stats = agencyStats(record);
  const chanceHtml = `${scoreBadge(odds.score, odds.label, '%')}
    <p>Skor ini estimasi heuristik dari struktur formasi. BKN tidak memublikasikan jumlah pelamar per formasi, sehingga skor ini bukan peluang lolos.</p>
    ${factorTable(odds.factors, odds.score, 'Skor (dasar 50, batas 5–95)')}
    <form class="simulate" data-simulate="${escapeHtml(record.id)}"><label class="field">Jumlah pelamar formasi ini, jika Anda mengetahuinya<input type="number" min="1" name="applicants" placeholder="Contoh 45" required></label><button class="outline" type="submit">Hitung</button><p class="muted" role="status" data-simulate-result></p></form>
    ${stats ? `<h4>Pelamar instansi per ${escapeHtml(stats.label)}</h4>
      <dl class="facts"><div><dt>Pelamar</dt><dd>${quantity(stats.pelamar)}</dd></div><div><dt>Sudah submit</dt><dd>${quantity(stats.submit)} (${quantity(stats.submit / stats.pelamar * 100)}%)</dd></div><div><dt>Submit per kursi instansi</dt><dd>${quantity(stats.ratio)} × (${quantity(stats.seats)} kursi)</dd></div></dl>
      <p class="muted">Angka tingkat instansi untuk semua jabatan, bukan pelamar jabatan ini. ${officialLink(stats.source, 'Sumber infografik')} · <a href="#pelamar" data-close>Bandingkan instansi</a></p>` : '<p class="muted">Statistik pelamar untuk instansi ini belum tersedia.</p>'}`;

  // Career & Allowances
  const c = record.career, path = careerPath(record, c), p = pay(record), allowance = allowanceOf(record);
  const rows = projection(record, path, allowance), scheme = tukinScheme(record, record.career);
  const fmtLevels = allowance.functional ? allowance.names.map((n, i) => `${n} ${allowance.levels[i] != null ? money(allowance.levels[i]) : 'tunjangan umum'}`).join(' → ') : '';
  const allowanceText = allowance.functional
    ? `${allowance.basis && allowance.levels.some(v => v != null) ? officialLink(allowance.url, allowance.basis) : 'Perpres tunjangan jabatan fungsional ini belum terbit'}: ${fmtLevels}. ${allowance.general ? `Jenjang yang belum punya Perpres tunjangan menerima ${officialLink(allowance.generalUrl, 'tunjangan umum Perpres 12/2006 Pasal 2')} ${money(generalAllowance(p.entry))}. ` : ''}${allowance.bkn === 'match' ? `Besaran cocok dengan ${officialLink(BKN_BOOK, 'Buku Profil JF BKN 2024')}. ` : allowance.bkn === 'none' ? `${officialLink(BKN_BOOK, 'Buku Profil JF BKN 2024')} mencatat jabatan ini belum memiliki Perpres tunjangan. ` : ''}${allowance.note ? escapeHtml(allowance.note) + ' ' : ''}Selama CPNS: tunjangan umum ${money(generalAllowance(p.entry))}.`
    : `${officialLink(allowance.url, allowance.basis)}, ${money(generalAllowance(p.entry))} (golongan ${p.entry.split('/')[0]}).`;
  const careerRows = rows.map(r => `<tr><td>Tahun ${r.year}${r.year === 0 ? ' (CPNS)' : ''}</td><td>${r.grade}</td><td>${r.level}</td><td class="num">${r.cls}</td><td class="num">${money(r.gapok)}</td><td class="num">${money(r.allow)}${r.profession ? `<div class="muted">+ profesi ${money(r.profession)}</div>` : ''}</td><td class="num">${money(r.tukin)}</td><td class="num">${money(r.mealNet)}</td><td class="num">−${money(r.cut)}</td><td class="num"><strong>${money(r.net)}</strong></td><td class="num">${money(r.averaged)}</td></tr>`).join('');
  const careerHtml = `<p><strong>${escapeHtml(c.label)}</strong></p>${c.ladder.length ? list(c.ladder) : ''}<p>${escapeHtml(c.text)} ${officialLink(c.url, 'Dasar aturan')}</p>
    <h4>Proyeksi THP per bulan, naik pangkat reguler tiap 4 tahun</h4>
    <div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Gol.</th><th>Jenjang</th><th class="num">Kelas</th><th class="num">Gaji pokok</th><th class="num">${allowance.functional ? 'Tunj. fungsional' : 'Tunj. umum'}</th><th class="num">Tukin</th><th class="num">Uang makan</th><th class="num">Potongan</th><th class="num">THP / bulan</th><th class="num">Rata-rata + THR & gaji-13</th></tr></thead><tbody>${careerRows}</tbody></table></div>
    <p class="muted">Estimasi pegawai lajang dengan kinerja dan kehadiran penuh. Gaji pokok naik berkala tiap 2 tahun (${officialLink(law.salary, 'PP 5/2024')}); selama CPNS gaji pokok dan tukin dibayar 80%. Komponen dan dasar hukumnya ada di bagian Tunjangan.${rows.some(r => r.profession) ? ' Tunjangan profesi 1× gaji pokok setelah sertifikasi (diasumsikan mulai tahun ke-4), tukin dikurangi tunjangan profesi; profesor ditambah tunjangan kehormatan 2× gaji pokok (UU 14/2005, Perpres 19/2025 Pasal 7).' : ''} Potongan: iuran pensiun dan THT 8% gaji pokok, BPJS Kesehatan 1%; PPh 21 ditanggung pemerintah. Kolom terakhir: THP setahun ditambah THR dan gaji ke-13, dibagi 12, belum termasuk tunjangan keluarga dan beras. Puncak ${path.peak} memerlukan angka kredit, kinerja, dan formasi jenjang.</p>`;

  const allowanceRows = [
    [`Gaji pokok ${p.entry} (PP 5/2024)`, `${money(p.base)} / bulan`, `Selama CPNS dibayar 80%: ${money(p.probationBase)}.`],
    [`Tukin kelas ${scheme.entryClass}`, `${money(tukinAt(scheme.table, scheme.entryClass))} / bulan`, `${scheme.url ? officialLink(scheme.url, scheme.basis) : escapeHtml(scheme.basis)}${scheme.matched ? ', kelas cocok dengan angka SSCASN' : ''}. ${allowance.functional ? `Kelas per jenjang: ${escapeHtml(record.career.ladderData.levels.map(l => `${l.name} ${l.cls + scheme.shift}`).join(', '))}.` : 'Pelaksana tetap di kelas yang sama.'} Selama CPNS 80%. Dibayar sesuai capaian kinerja dan kehadiran.`, true],
    [allowance.functional ? `Tunjangan jabatan fungsional ${allowance.names[allowance.entry] || ''}` : 'Tunjangan umum', `${money(allowance.functional ? (allowance.amount ?? generalAllowance(p.entry)) : generalAllowance(p.entry))} / bulan`, allowanceText, true],
    [`Uang makan golongan ${p.entry.split('/')[0]}`, `${money(p.mealPerDay)} / hari`, `Sekitar ${money(p.meal)} per bulan untuk 22 hari kerja, bersih ${money(p.mealNet)}. Tidak dibayar saat cuti atau dinas luar.`],
    ['Tunjangan suami atau istri', `${money(p.spouse)} / bulan`, '10% gaji pokok. Jika pasangan sama-sama ASN, hanya dibayar kepada salah satu.'],
    ['Tunjangan anak', `${money(p.child)} / anak`, '2% gaji pokok per anak, paling banyak 2 anak.'],
    ['Tunjangan beras', `${money(p.rice)} / jiwa`, '10 kg per jiwa dengan harga Rp7.242/kg, untuk pegawai, pasangan, dan paling banyak 2 anak.'],
    ['THR dan gaji ke-13', '2 kali setahun', 'Dibayar pada dua waktu terpisah. Komponennya gaji pokok, tunjangan melekat, dan tukin sesuai PP tahun berjalan, tanpa uang makan.'],
  ];
  const allowanceHtml = `<div class="table-wrap"><table class="allowances"><tbody>${allowanceRows.map(([name, value, note, html]) => `<tr><th scope="row">${escapeHtml(name)}<span class="muted">${html ? note : escapeHtml(note)}</span></th><td class="num">${escapeHtml(value)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">${officialLink(law.salary, 'PP 5/2024')} · ${officialLink(law.probation, 'Gaji pokok CPNS 80%')} · ${officialLink(law.meal, 'PMK 32/2025 standar biaya masukan 2026')}. Tunjangan keluarga dan beras dihitung dari gaji pokok PNS penuh.</p>`;

  // Workload & Exit
  const w = record.work;
  const workloadHtml = `${scoreBadge(w.score, w.label, ' / 100')}
    <p>Skor ini estimasi heuristik dari nama jabatan, instansi, dan lokasi penempatan. Beban nyata bergantung pada unit kerja dan pimpinan.</p>
    ${factorTable(w.factors, w.score, 'Skor beban kerja')}
    <dl class="facts"><div><dt>Jam kerja</dt><dd>07.30–16.00 pada hari kerja, sesuai ketentuan instansi</dd></div><div><dt>Mobilitas</dt><dd>${w.field ? 'Ada kegiatan lapangan atau dinas luar' : 'Sebagian besar di kantor'}</dd></div></dl>
    <p class="muted">Acuan jam kerja: Perpres 21/2023 tentang hari kerja dan jam kerja ASN, 37,5 jam per minggu.</p>`;

  const rules = exitRules(info);
  const docs = references.docs.filter(item => item.instansi === record.instansi);
  const exitHtml = `${rules.length ? `<h4>Ketentuan ${escapeHtml(record.instansi)}</h4>${list(rules)}` : '<p>Ringkasan pengumuman instansi ini belum memuat ketentuan khusus tentang pengunduran diri atau ikatan dinas. Periksa pengumuman resmi.</p>'}
    <h4>Aturan nasional</h4>
    <ul><li><strong>Larangan melamar 2 tahun.</strong> Peserta yang mengundurkan diri setelah lulus tahap akhir atau setelah mendapat NIP tidak boleh melamar CASN pada 2 tahun anggaran berikutnya (PermenPANRB 6/2024).</li>
    <li><strong>Masa pengabdian minimal 5 tahun.</strong> CPNS tidak boleh pindah instansi sebelum 5 tahun sejak diangkat. Pengajuan pindah sebelum waktunya dianggap mengundurkan diri.</li>
    <li><strong>Sanksi kecurangan.</strong> Pelamar yang memberi keterangan tidak benar dapat digugurkan, termasuk setelah pengumuman akhir.</li></ul>
    ${agencyNotes ? agencyNotes.forRecordLazy(record) : ''}
    ${docs.length ? `<p>${docs.map(doc => officialLink(doc.url, doc.name)).join(' · ')}</p>` : ''}
    <p class="muted">${officialLink(official.sscasn, 'Daftar formasi resmi SSCASN')} · Kode ${escapeHtml(record.jabatan_kode || '—')}</p>`;

  const facts = [
    ['Jalur', record.jenis_formasi], ['Kuota', `${quantity(record.jumlah)} kursi`],
    ['Usia', record.usia_min && record.usia_max ? `${record.usia_min}–${record.usia_max} tahun` : 'Tidak tercantum'],
    ['Penghasilan', `${finance(record)} (gaji pokok + tukin menurut SSCASN, belum termasuk tunjangan dan uang makan)`], ['STR', record.is_butuh_str ? 'Tercantum pada formasi' : 'Tidak ditandai'],
    ['Penempatan', [record.region?.provinsi, record.region?.kab_kota].filter(Boolean).join(' · ') || 'Tidak tercantum'],
    ...(record.region?.cakupan ? [['Wilayah kerja', record.region.cakupan.join(', ')]] : []),
  ];
  const pagerHtml = index >= 0 ? `<button type="button" class="outline" data-step="-1" aria-label="Formasi sebelumnya" ${index === 0 ? 'disabled' : ''}>${icon('angle')}<span class="pager-label"> Sebelumnya</span></button><span class="muted">${quantity(index + 1)} / ${quantity(detailOrder.length)}</span><button type="button" class="outline" data-step="1" aria-label="Formasi berikutnya" ${index === detailOrder.length - 1 ? 'disabled' : ''}><span class="pager-label">Berikutnya </span>${icon('arrow')}</button>` : '';
  const block = (id, title, body) => `<section class="detail-section" id="detail-${id}" data-tab="${id}"><h3>${title}</h3>${body}</section>`;
  const bodyHtml = `<div class="detail-agency">${agencyMark(record.instansi)}<p class="agency">${escapeHtml(record.instansi)} · ${escapeHtml(record.jabatan_kode || '')}</p></div><h2 id="detail-title">${escapeHtml(record.nama_jabatan)}</h2>
    <p class="placement">${icon('pin')} ${escapeHtml(record.lokasi_raw)}</p>
    <div class="tags">${[['screen', record.selection.label], ['speech', record.language.label], ['trend', `Peluang ${record.odds.label.toLowerCase()} ${record.odds.score}%`], ['briefcase', `Beban ${record.work.label.toLowerCase()} ${record.work.score}/100`]].map(([name, text]) => `<span class="tag">${icon(name)} ${escapeHtml(text)}</span>`).join('')}</div>
    <nav class="detail-tabs" aria-label="Bagian detail formasi">${detailTabs.map(([id, label], i) => `<button type="button" data-jump="${id}" ${i === 0 ? 'aria-current="true"' : ''}>${label}</button>`).join('')}</nav>
    ${block('data', 'Data resmi SSCASN', `<dl class="facts">${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
      <h4>Kualifikasi pendidikan (${quantity(record.pendidikan_list.length)})</h4><ul class="degrees">${record.pendidikan_list.map(item => `<li${/^S-1 ILMU KOMPUTER$/i.test(item) ? ' class="match"' : ''}>${escapeHtml(item)}</li>`).join('')}</ul>
      <h4>Deskripsi pekerjaan</h4><p>${escapeHtml(record.jobdesc || 'SSCASN tidak mencantumkan uraian tugas untuk formasi ini. Uraian umum jabatan ada di tab Karier dan gaji (dasar aturan).')}</p>
      <h4>Persyaratan administrasi (${quantity(requirements.length)})</h4>${requirements.length ? `<ol>${requirements.map(item => `<li>${escapeHtml(item.nama)} <span class="tag ${item.mandatory === false ? '' : 'amber'}">${escapeHtml(item.mandatory === false ? 'Opsional' : item.wajib_label || 'Wajib')}</span></li>`).join('')}</ol>` : '<p>Belum tercantum.</p>'}`)}
    ${block('roadmap', 'Roadmap seleksi', roadmapHtml)}
    ${block('peluang', 'Analisis peluang', chanceHtml)}
    ${block('karir', 'Karier dan proyeksi gaji', careerHtml)}
    ${block('tunjangan', 'Gaji pokok dan tunjangan', allowanceHtml)}
    ${block('beban', 'Pola kerja dan beban', workloadHtml)}
    ${block('exit', 'Exit, ikatan dinas, dan aturan instansi', exitHtml)}`;

  return {pagerHtml, bodyHtml};
}

export function renderCompareHtml(items, {escapeHtml, quantity, money, finance}) {
  return `<h2 id="detail-title">Bandingkan formasi</h2>${items.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Aspek</th>${items.map(item => `<th scope="col">${escapeHtml(item.nama_jabatan)}</th>`).join('')}</tr></thead><tbody>
    ${[['Instansi', r => r.instansi], ['Penempatan', r => [r.region?.provinsi, r.region?.kab_kota].filter(Boolean).join(' · ') || r.lokasi_raw], ['Jalur', r => r.jenis_formasi], ['Kuota', r => quantity(r.jumlah)], ['Jurusan yang diterima', r => quantity(r.pendidikan_list.length)], ['Penghasilan SSCASN', finance], ['Bahasa', r => r.language.label], ['SKB', r => r.selection.label], ['Jenjang', r => r.career.label], ['Golongan masuk → puncak', r => { const c = careerOf(r); return `${c.path.entry} → ${c.path.peak}`; }],
      ['THP CPNS / bulan', r => money(careerOf(r).rows[0].net)], ['THP tahun ke-4', r => { const x = careerOf(r).rows[1]; return x ? money(x.net) : '—'; }],
      ['THP di puncak', r => money(careerOf(r).rows.at(-1).net)], ['Tukin kelas masuk', r => { const c = careerOf(r); return `${money(tukinAt(c.scheme.table, c.scheme.entryClass))} · kelas ${c.scheme.entryClass}`; }],
      ['Tunjangan jabatan', r => { const a = careerOf(r).allowance; return a.functional ? (a.amount != null ? `${money(a.amount)} (${a.names[a.entry]})` : 'Tunjangan umum, Perpres belum terbit') : 'Tunjangan umum'; }], ['Skor peluang', r => `${r.odds.score}% · ${r.odds.label}`], ['Skor beban kerja', r => `${r.work.score}/100 · ${r.work.label}`]]
      .map(([name, value]) => `<tr><th scope="row">${name}</th>${items.map(item => `<td>${escapeHtml(value(item))}</td>`).join('')}</tr>`).join('')}
    <tr><th scope="row">Tindakan</th>${items.map(item => `<td><button class="outline" data-id="${escapeHtml(item.id)}">Detail</button> <button class="text-button" data-remove="${escapeHtml(item.id)}">Hapus</button></td>`).join('')}</tr>
    </tbody></table></div>` : '<p>Belum ada formasi dipilih.</p>'}`;
}
