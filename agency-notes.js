import Search from './search-engine.js';

const archive = 'https://github.com/muhammad-zainal-muttaqin/cpns-scraping/blob/25eb506a0359007ba1a8858dd3b9bf9a7adfd09c/CASN/';
const jobKey = (name) => Search.norm(name?.split('(')[0]);
const present = (value) => value !== null && value !== undefined && value !== '';

export function createAgencyNotes(agencies, escapeHtml, link, list) {
  const byAgency = new Map(agencies.map(item => [item.instansi,item]));

  function details(title, html) {
    return html ? `<details class="agency-section"><summary>${title}</summary>${html}</details>` : '';
  }
  function paragraphs(values) {
    return values.filter(present).map(value => `<p>${escapeHtml(value)}</p>`).join('');
  }
  function entries(values) {
    const filled = values.filter(([,value]) => present(value));
    return filled.length ? `<dl class="agency-facts">${filled.map(([name,value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>` : '';
  }
  function optionalList(items) {
    return items?.length ? list(items) : '';
  }
  function jobsHtml(info, jobName) {
    const key = jobKey(jobName);
    const jobs = key ? info.jabatan_relevan.filter(job => {
      const name = jobKey(job.nama);
      return name.startsWith(key) || key.startsWith(name);
    }) : info.jabatan_relevan;
    return jobs.map(job => `<div class="agency-job">
      <h4>${escapeHtml(job.nama)}</h4>
      ${entries([['Kuota umum',job.alokasi_umum],['Kuota seluruh jalur',job.alokasi_total],['Penghasilan',job.penghasilan]])}
      ${paragraphs([job.tugas])}
      ${optionalList(job.syarat_khusus)}
      ${job.tes_praktik_kerja ? `<p><strong>Tes praktik.</strong> ${escapeHtml(job.tes_praktik_kerja)}</p>` : ''}
      ${optionalList(job.materi_skb)}
      ${job.halaman?.length ? `<p class="muted">Halaman sumber ${escapeHtml(job.halaman.join(', '))}</p>` : ''}
    </div>`).join('');
  }
  function summary(info, jobName) {
    const weights = info.bobot || {};
    const general = info.syarat_umum || {};
    const weightRows = weights.rincian_skb?.map(part => `<tr><td>${escapeHtml(part.komponen)}</td><td class="num">${present(part.bobot) ? escapeHtml(part.bobot) + '%' : '—'}</td></tr>`).join('');
    const scheduleRows = info.jadwal?.map(row => `<tr><td>${escapeHtml(row.kegiatan)}</td><td>${escapeHtml(row.waktu)}</td></tr>`).join('');
    const stages = info.tahapan?.map(stage => `<li><strong>${escapeHtml(stage.nama)}.</strong> ${escapeHtml([stage.metode,stage.keterangan].filter(Boolean).join(' · '))}</li>`).join('');
    const documents = info.dokumen?.map(doc => `<li><strong>${escapeHtml(doc.nama)}.</strong> ${escapeHtml(doc.ketentuan)}</li>`).join('');
    return `
      <p class="muted">${escapeHtml([info.nomor_pengumuman,info.tanggal_pengumuman].filter(Boolean).join(' · '))} ${info.sumber_url ? link(info.sumber_url,'PDF sumber resmi') : link(archive + encodeURIComponent(info.sumber_pdf),'PDF sumber dari arsip')}</p>
      ${paragraphs([info.peringatan])}
      ${jobsHtml(info,jobName)}
      ${details('Tahapan dan bobot seleksi',
        entries([['SKD',present(weights.skd) ? weights.skd + '%' : null],['SKB',present(weights.skb) ? weights.skb + '%' : null]]) +
        (stages ? `<ol>${stages}</ol>` : '') +
        (weightRows ? `<div class="table-wrap"><table><thead><tr><th>Komponen SKB</th><th class="num">Bobot</th></tr></thead><tbody>${weightRows}</tbody></table></div>` : '') +
        paragraphs([weights.catatan]) + optionalList(info.kelulusan))}
      ${details('Jadwal instansi', (scheduleRows ? `<div class="table-wrap"><table><thead><tr><th>Tahap</th><th>Jadwal</th></tr></thead><tbody>${scheduleRows}</tbody></table></div>` : '') + paragraphs([info.jadwal_catatan]))}
      ${details('Syarat umum dan dokumen', entries([['Usia',general.usia],['IPK minimal',general.ipk_min],['Akreditasi',general.akreditasi]]) +
        optionalList(general.daftar) + (documents ? `<ul>${documents}</ul>` : '') + paragraphs([info.ketentuan_unggah]) + optionalList(info.ketentuan_penting))}
      ${details('Catatan ekstraksi',optionalList(info.catatan_ekstraksi))}
    `;
  }

  const indexed = agencies.map((info, index) => ({
    index,
    info,
    name: info.instansi || info.instansi_pdf,
    haystack: Search.norm(`${info.instansi_pdf} ${info.sumber_pdf}`),
  }));

  return {
    forRecord(record) {
      const info = byAgency.get(record.instansi);
      return info ? details('Ringkasan pengumuman instansi',summary(info,record.nama_jabatan)) : '';
    },
    forRecordLazy(record) {
      const info = byAgency.get(record.instansi);
      return info ? `<details class="agency-section" data-agency-lazy="${escapeHtml(record.instansi)}" data-job="${escapeHtml(record.nama_jabatan)}"><summary>Ringkasan pengumuman instansi</summary></details>` : '';
    },
    renderAgency(instansi, jobName) {
      const info = byAgency.get(instansi);
      return info ? summary(info, jobName) : '';
    },
    archiveEntries() {
      return indexed;
    },
    renderArchiveBody(index) {
      const item = indexed[index];
      return item ? summary(item.info) : '';
    },
    archive(query, activeAgencies) {
      const words = Search.norm(query).split(' ');
      const filtered = indexed.filter(item => words.every(word => item.haystack.includes(word)));
      return filtered.length ? filtered.map(({info, name}) =>
        `<details class="agency-archive"><summary><span>${escapeHtml(name)}</span>${activeAgencies.has(name) ? '' : '<small>Di luar katalog Ilkom</small>'}</summary><div>${summary(info)}</div></details>`
      ).join('') : '<p class="muted">Ringkasan instansi tidak ditemukan.</p>';
    },
  };
}
