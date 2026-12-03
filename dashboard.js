'use strict';
const $ = id => document.getElementById(id);
const num = new Intl.NumberFormat('id-ID');
const dec = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const collator = new Intl.Collator('id');
const n = value => num.format(value);
const rp = value => `Rp${n(value)}`;
const present = value => value !== null && value !== undefined && value !== '';
const clean = value => String(value ?? '').trim();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pieces = value => [...new Set(clean(value).split('|').map(clean).filter(Boolean))];
const total = rows => rows.reduce((sum, row) => sum + row.jumlah, 0);
const pct = (part, whole) => whole ? `${dec.format(part / whole * 100)}%` : '-';
const {marker, code} = Search;
const bands = value => !present(value) ? 'Tidak dicantumkan' : value < 4e6 ? '< Rp4 juta' : value < 6e6 ? 'Rp4 juta–< Rp6 juta' : value < 8e6 ? 'Rp6 juta–< Rp8 juta' : '≥ Rp8 juta';
const quota = value => value === 1 ? '1 orang' : value < 5 ? '2–4 orang' : value < 20 ? '5–19 orang' : value < 100 ? '20–99 orang' : '≥ 100 orang';
const EMPTY = 'Tidak dicantumkan';
const PAGE_SIZE = 12;
const focusProgram = 'S-1 ILMU KOMPUTER';
const labelMarker = value => ({'1':'Terbuka untuk disabilitas','0':'Tidak ditandai terbuka',missing:EMPTY})[value] ?? EMPTY;
const strText = value => !present(value) ? EMPTY : Number(value) === 1 ? 'Wajib STR' : 'Tidak wajib STR';
const shortReq = value => {
  if (/^transkrip nilai asli/i.test(value)) return 'Transkrip nilai dan bukti akreditasi';
  if (/^scan berwarna surat lamaran/i.test(value)) return 'Surat lamaran dan pernyataan bermeterai';
  if (/^sertifikat toefl .*paling rendah 450/i.test(value)) return 'Sertifikat TOEFL 450 / IELTS 5,0 (dengan pengecualian)';
  if (/^sertifikat asli toefl/i.test(value)) return 'Sertifikat TOEFL, IELTS, atau TOEIC';
  if (/^hasil pindai dokumen asli sertifikat toefl/i.test(value)) return 'Sertifikat TOEFL, EPT, atau tes setara (lihat detail)';
  if (/^surat persetujuan secara tertulis/i.test(value)) return 'Surat persetujuan yayasan (untuk guru non-ASN)';
  if (/^surat keterangan dokter/i.test(value)) return 'Surat dokter: tinggi, berat, dan BMI';
  if (/^surat keterangan sehat/i.test(value)) return 'Surat keterangan sehat dari dokter pemerintah';
  if (/^hasil pindai daftar riwayat/i.test(value)) return 'Daftar Riwayat Hidup (DRH)';
  return value;
};
const dimensions = {
  agency: ['Instansi', r => [r.instansi]],
  role: ['Jabatan', r => [r.nama_jabatan]],
  island: ['Pulau', r => r.islands.size ? [...r.islands] : ['Tidak menyebut wilayah']],
  region: ['Wilayah', r => r.regions.size ? [...r.regions] : ['Tidak menyebut wilayah']],
  location: ['Nama penempatan', r => [r.lokasi_formasi]],
  salary: ['Penghasilan minimum', r => [bands(r.penghasilan_min)]],
  quota: ['Kebutuhan per formasi', r => [quota(r.jumlah)]],
  program: ['Pilihan pendidikan lain', r => r.programs.filter(p => p !== focusProgram)],
  education: ['Jumlah pilihan pendidikan', r => [`${r.programs.length} pilihan`]],
  level: ['Kelompok jenjang pendidikan', r => [r.group_pendidikan]],
  age: ['Batas usia', r => [`${r.usia_min}–${r.usia_max} tahun`]],
  disability: ['Penanda disabilitas', r => [marker(r)], labelMarker],
  requirement: ['Dokumen persyaratan', r => r.requirements.map(s => s.nama), shortReq],
  mandatory: ['Dokumen berpenanda wajib', r => r.requirements.filter(s => Number(s.mandatory) === 1).map(s => s.nama), shortReq],
  documents: ['Jumlah dokumen', r => [`${r.requirements.length} dokumen`]],
  task: ['Ketersediaan uraian tugas', r => [clean(r.jobdesc) ? 'Tersedia' : EMPTY]],
};
const label = (key, value) => dimensions[key][2]?.(value) ?? value;
function groups(rows, key, measure) {
  const counts = new Map();
  for (const row of rows) {
    for (const value of new Set(dimensions[key][1](row).map(v => clean(v) || EMPTY))) {
      counts.set(value, (counts.get(value) ?? 0) + (measure === 'slots' ? row.jumlah : 1));
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || collator.compare(label(key, a[0]), label(key, b[0])));
}
const median = values => {
  const sorted = [...values].sort((a,b) => a-b), i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i-1] + sorted[i]) / 2;
};
const ACRO = new Set(['PSTI','SPBE','KPPG','BPKP','BPOM','KPKNL','SDMA']);
const SMALL = new Set(['dan','di','ke','dari','untuk','yang','atau','pada']);
// Data sumber mencampur huruf kapital penuh dan huruf judul; tampilan diseragamkan, data asli tidak diubah.
const tidy = value => {
  const text = clean(value);
  if (!/[A-Z]{3}/.test(text) || text !== text.toUpperCase()) return text;
  return text.split(/(\s+)/).map((w, i) => {
    const lower = w.toLocaleLowerCase('id');
    if (SMALL.has(lower) && i) return lower;
    if (ACRO.has(w) || /^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/.test(w)) return w;
    return lower.replace(/(^|[-(/])(\p{L})/gu, (m, p, c) => p + c.toLocaleUpperCase('id'));
  }).join('');
};
// Lokasi sumber sering diawali nama instansi dan dipisah "|"; segmen yang mengulang instansi dibuang.
const placeText = r => {
  const same = s => s.toLocaleLowerCase('id') === clean(r.instansi).toLocaleLowerCase('id');
  const segs = pieces(r.lokasi_formasi).map(tidy).filter(s => !same(s));
  return segs.length ? segs.join(' · ') : 'Kantor pusat instansi';
};
const STORE = 'peta-formasi:saved';
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
function highlight(text, marks, wordStart = false) {
  const safe = esc(text);
  const list = [...new Set(marks.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!list.length) return safe;
  const pattern = new RegExp(`${wordStart ? '(?<![\\p{L}\\p{N}])' : ''}(${list.map(t => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  return safe.replace(pattern, '<mark>$1</mark>');
}
const normJob = s => clean(s).toLocaleLowerCase('id').replace(/^jf\s+/,'').replace(/\(.*?\)/g,'').replace(/\s+/g,' ').trim();
const KEY_DATES = [['Pendaftaran',/^pendaftaran/i],['Pelaksanaan SKD',/pelaksanaan skd/i],['Pelaksanaan SKB',/pelaksanaan skb(?!.*non)/i],['Pengumuman akhir',/pengumuman hasil (akhir|cpns|seleksi akhir)|pengumuman hasil integrasi/i]];
const list = (items, tag = 'ul') => items?.length ? `<${tag}>${items.map(x => `<li>${esc(x)}</li>`).join('')}</${tag}>` : `<p class="muted">${EMPTY}</p>`;
const pctText = v => v === null || v === undefined ? '-' : `${dec.format(v)}%`;

function agencyHtml(info, jobName) {
  if (!info) return `<p class="muted">Pengumuman instansi belum tersedia.</p>`;
  const b = info.bobot || {}, s = info.syarat_umum || {};
  const jobs = jobName ? info.jabatan_relevan.filter(j => { const a = normJob(j.nama), c = normJob(jobName); return a.startsWith(c) || c.startsWith(a); }) : info.jabatan_relevan;
  const out = [];
  if (info.peringatan) out.push(`<p class="warn">${esc(info.peringatan)}</p>`);
  if (jobs.length) out.push(`<h4>${jobName ? 'Ketentuan jabatan ini' : 'Jabatan untuk S-1 Ilmu Komputer'}</h4>${jobs.map(j => `<div class="job"><strong>${esc(j.nama)}</strong><dl>${[['Alokasi umum', present(j.alokasi_umum) ? `${n(j.alokasi_umum)} orang` : null],['Penghasilan', j.penghasilan],['Syarat khusus', (j.syarat_khusus || []).join('; ')],['Materi SKB', (j.materi_skb || []).join('; ')]].filter(([,v]) => present(v)).map(([k,v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`).join('')}`);
  else if (!jobName) out.push(`<p class="muted">Tidak ada jabatan yang menerima S-1 Ilmu Komputer.</p>`);
  const parts = (b.rincian_skb || []);
  out.push(`<h4>Bobot nilai akhir</h4>${present(b.skd) && present(b.skb) ? `<div class="weight" role="img" aria-label="SKD ${b.skd}%, SKB ${b.skb}%"><span style="flex:${b.skd}">SKD ${b.skd}%</span><span style="flex:${b.skb}">SKB ${b.skb}%</span></div>` : `<p class="muted">Bobot SKD/SKB tidak dicantumkan.</p>`}${parts.length ? `<table class="mini"><thead><tr><th scope="col">Komponen SKB</th><th scope="col" class="num">Dari SKB</th><th scope="col" class="num">Dari nilai akhir</th></tr></thead><tbody>${parts.map(p => `<tr><td>${esc(p.komponen)}</td><td class="num">${present(p.bobot) ? pctText(p.bobot) : 'Tanpa bobot'}</td><td class="num">${present(p.bobot) && present(b.skb) ? pctText(p.bobot * b.skb / 100) : '-'}</td></tr>`).join('')}</tbody></table>` : ''}${b.catatan ? `<p class="muted small">${esc(b.catatan)}</p>` : ''}`);
  if (info.tahapan?.length) out.push(`<h4>Tahapan</h4><ol class="steps">${info.tahapan.map(t => `<li><strong>${esc(t.nama)}</strong>${present(t.bobot) ? ` <span class="tag">${t.bobot}%</span>` : ''}${t.metode ? `<small>${esc(t.metode)}</small>` : ''}${t.keterangan ? `<small>${esc(t.keterangan)}</small>` : ''}</li>`).join('')}</ol>`);
  if (info.jadwal?.length) {
    const keys = KEY_DATES.map(([label, re]) => [label, info.jadwal.find(j => re.test(j.kegiatan))?.waktu]).filter(([,v]) => v);
    out.push(`<h4>Jadwal</h4>${keys.length ? `<dl class="dates">${keys.map(([k,v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}<details><summary>Semua jadwal (${n(info.jadwal.length)})</summary><table class="mini"><tbody>${info.jadwal.map(j => `<tr><td>${esc(j.kegiatan)}</td><td>${esc(j.waktu)}</td></tr>`).join('')}</tbody></table>${info.jadwal_catatan ? `<p class="muted small">${esc(info.jadwal_catatan)}</p>` : ''}</details>`);
  } else out.push(`<h4>Jadwal</h4><p class="muted">Jadwal tidak dicantumkan.</p>`);
  out.push(`<h4>Syarat pelamar umum</h4><dl>${[['Usia',s.usia],['IPK minimal',s.ipk_min],['Akreditasi',s.akreditasi]].map(([k,v]) => `<dt>${k}</dt><dd>${esc(v || EMPTY)}</dd>`).join('')}</dl>${s.daftar?.length ? `<details><summary>Syarat lengkap (${n(s.daftar.length)})</summary>${list(s.daftar,'ol')}</details>` : ''}`);
  if (info.dokumen?.length) out.push(`<details><summary>Dokumen unggah (${n(info.dokumen.length)})</summary><ol>${info.dokumen.map(d => `<li><strong>${esc(d.nama)}</strong>${d.ketentuan ? `: ${esc(d.ketentuan)}` : ''}</li>`).join('')}</ol>${info.ketentuan_unggah ? `<p class="muted small">${esc(info.ketentuan_unggah)}</p>` : ''}</details>`);
  if (info.ketentuan_penting?.length) out.push(`<details><summary>Ketentuan penting (${n(info.ketentuan_penting.length)})</summary>${list(info.ketentuan_penting)}</details>`);
  if (info.kelulusan?.length) out.push(`<details><summary>Sistem kelulusan (${n(info.kelulusan.length)})</summary>${list(info.kelulusan)}</details>`);
  if (info.catatan_ekstraksi?.length) out.push(`<details><summary>Catatan ekstraksi (${n(info.catatan_ekstraksi.length)})</summary>${list(info.catatan_ekstraksi)}</details>`);
  const k = info.kontak || {};
  out.push(`<p class="src">${[info.nomor_pengumuman && `Pengumuman ${esc(info.nomor_pengumuman)}`, info.tanggal_pengumuman && esc(info.tanggal_pengumuman), `<a href="CASN/${encodeURIComponent(info.sumber_pdf)}">PDF sumber</a>`, k.laman && `<a href="${esc(k.laman)}" rel="noopener">${esc(k.laman.replace(/^https?:\/\//,''))}</a>`, k.email && esc(k.email), k.telepon && esc(k.telepon)].filter(Boolean).join(' · ')}</p>`);
  return out.join('');
}

function init() {
  const snapshot = JSON.parse($('formasi-data').textContent);
  const agencies = JSON.parse($('instansi-data')?.textContent || '[]');
  let saved = new Set();
  const finder = Search.createFinder(snapshot.data, agencies, {isSaved: r => saved.has(r.id)});
  const data = finder.rows;
  if (!data.length) throw new Error('Snapshot kosong');
  const agencyOf = new Map(agencies.filter(a => a.instansi).map(a => [a.instansi, a]));
  const deadline = a => a.jadwal?.find(j => KEY_DATES[0][1].test(j.kegiatan))?.waktu?.split(/[–-]/).pop().trim() || '-';
  const comps = a => (a.bobot?.rincian_skb || []).filter(p => present(p.bobot)).map(p => `${p.komponen.replace(/\s*\(.*?\)/g,'')} ${p.bobot}%`).join(', ') || '-';
  $('agencyRows').innerHTML = [...agencies].sort((a,b) => (b.jabatan_relevan.length > 0) - (a.jabatan_relevan.length > 0) || collator.compare(a.instansi || a.instansi_pdf, b.instansi || b.instansi_pdf)).map(a => `<details class="agency" id="ins-${a.kode}"><summary><span class="a-name"><strong>${esc(a.instansi || a.instansi_pdf)}</strong><small>${a.jabatan_relevan.length ? esc([...new Set(a.jabatan_relevan.map(j => tidy(j.nama.replace(/\s*\(.*?\)/g,''))))].join(', ')) : 'Tidak ada formasi S-1 Ilmu Komputer'}</small></span><span class="a-cell"><small>Pendaftaran ditutup</small>${esc(deadline(a))}</span><span class="a-cell"><small>SKD / SKB</small>${present(a.bobot?.skd) ? `${a.bobot.skd} / ${a.bobot.skb}` : '-'}</span><span class="a-cell a-wide"><small>Komponen SKB</small>${esc(comps(a))}</span></summary><div class="agency-body">${agencyHtml(a)}</div></details>`).join('');
  const byId = new Map(data.map(r => [r.id,r]));
  const byNo = new Map(data.map(r => [String(r.no),r]));
  try { saved = new Set(JSON.parse(localStorage.getItem(STORE) || '[]').filter(id => byId.has(id))); } catch {}
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify([...saved])); } catch {} };

  $('snapshot').dateTime = snapshot.scraped_at;
  $('snapshot').textContent = new Intl.DateTimeFormat('id-ID', {dateStyle:'long',timeStyle:'short', timeZone:'Asia/Jakarta'}).format(new Date(snapshot.scraped_at)) + ' WIB';
  $('dimension').replaceChildren(...Object.entries(dimensions).map(([key,[title]]) => new Option(title,key)));

  const facetText = {agency: tidy, role: tidy, island: v => v, region: v => v, disability: labelMarker};
  const facetChip = {agency: 'Instansi', role: 'Jabatan', island: 'Pulau', region: 'Wilayah', disability: 'Penanda'};
  const flagText = {multi: 'Butuh lebih dari 1 orang', nolang: 'Tanpa tes bahasa wajib', task: 'Ada uraian tugas', saved: 'Tersimpan'};
  const KIND = {agency: 'Instansi', role: 'Jabatan', island: 'Pulau', region: 'Wilayah'};
  const box = (attr, value, text, i) => `<label data-order="${i}"><input type="checkbox" ${attr} value="${esc(value)}"><span>${esc(text)}</span><span class="c"></span></label>`;
  for (const [key, facet] of Object.entries(finder.facets)) {
    const values = ['agency', 'role'].includes(key) ? [...facet.values].sort((a, b) => collator.compare(tidy(a), tidy(b))) : facet.values;
    $(`f-${key}`).innerHTML = values.map((v, i) => box(`data-facet="${key}"`, v, facetText[key](v), i)).join('');
  }
  $('f-flags').innerHTML = Object.keys(finder.flags).map((k, i) => box('data-flag', k, flagText[k], i)).join('');
  const entityText = e => finder.facets[e.key] ? facetText[e.key](e.value) : '';
  const entityLabel = e => finder.facets[e.key] ? `${facetChip[e.key]}: ${e.label ?? entityText(e)}` : finder.flags[e.key] ? flagText[e.key] : e.key === 'age' ? `Usia ${e.value} tahun` : `Penghasilan min. ≥ ${rp(e.value)}`;

  const q = $('q');
  let state = finder.blank(), F = finder.read('', state);
  let pick = null, expanded = false, page = 0, results = [], buttons = [], current = null, chipActions = [];
  const pageSize = () => Number($('pageSize').value) || PAGE_SIZE;
  const match = (row, selection) => dimensions[selection.key][1](row).some(v => (clean(v) || EMPTY) === selection.value);
  const base = () => data.filter(r => finder.pass(r, F));
  const setNum = (id, value) => { const want = Number.isNaN(value) ? '' : String(value); if ($(id).valueAsNumber !== value && $(id).value !== want) $(id).value = want; };
  function sync() {
    $('advanced').querySelectorAll('input[data-facet]').forEach(b => { b.checked = state.facets[b.dataset.facet].has(b.value); });
    $('advanced').querySelectorAll('input[data-flag]').forEach(b => { b.checked = state.flags.has(b.value); });
    setNum('age', state.age);
    setNum('salary', state.salary);
  }
  function lock(forced) {
    const out = finder.commit(q.value, state, {forced, caret: q.selectionStart ?? q.value.length});
    if (!out.entities.length) return;
    q.value = out.query;
    if (document.activeElement === q) q.setSelectionRange(out.caret, out.caret);
    sync();
  }
  const sorters = {
    spots:(a,b) => b.jumlah-a.jumlah,
    floor:(a,b) => (b.penghasilan_min ?? -1)-(a.penghasilan_min ?? -1),
    floorAsc:(a,b) => (a.penghasilan_min ?? Infinity)-(b.penghasilan_min ?? Infinity),
    ceiling:(a,b) => (b.penghasilan_max ?? -1)-(a.penghasilan_max ?? -1),
    education:(a,b) => a.programs.length-b.programs.length,
    agency:(a,b) => collator.compare(a.instansi,b.instansi),
    role:(a,b) => collator.compare(a.nama_jabatan,b.nama_jabatan),
  };

  // Status filter disimpan di hash URL agar tautan dapat dibagikan.
  function writeHash() {
    const p = new URLSearchParams();
    if (clean(q.value)) p.set('q', clean(q.value));
    for (const key in state.facets) state.facets[key].forEach(v => p.append(key, v));
    state.flags.forEach(key => p.set(key, '1'));
    if (!Number.isNaN(state.age)) p.set('age', state.age);
    if (!Number.isNaN(state.salary)) p.set('salary', state.salary);
    if (pick) p.set('pick', `${pick.key}:${pick.value}`);
    if ($('sort').value !== 'spots') p.set('sort', $('sort').value);
    if ($('pageSize').value !== String(PAGE_SIZE)) p.set('ps', $('pageSize').value);
    if (current) p.set('f', current.no);
    const hash = p.toString();
    history.replaceState(null, '', hash ? `#${hash}` : location.pathname + location.search);
  }
  function readHash() {
    const raw = location.hash.slice(1);
    if (!raw || ['analisis','formasi','instansi','sumber'].includes(raw) || raw.startsWith('ins-')) return null;
    const p = new URLSearchParams(raw);
    // "query" dan "location" adalah nama parameter versi lama; keduanya digabung ke pencarian terpadu.
    q.value = ['q', 'query', 'location'].map(k => p.get(k)).filter(Boolean).join(' ');
    state = finder.blank();
    for (const key in state.facets) p.getAll(key).forEach(v => state.facets[key].add(v));
    for (const key of Object.keys(finder.flags)) if (p.get(key) === '1') state.flags.add(key);
    const number = key => p.get(key) && Number.isFinite(Number(p.get(key))) ? Number(p.get(key)) : NaN;
    state.age = number('age');
    state.salary = number('salary');
    const pk = p.get('pick'), at = pk ? pk.indexOf(':') : -1;
    pick = at > 0 && dimensions[pk.slice(0,at)] ? {key: pk.slice(0,at), value: pk.slice(at+1)} : null;
    if (p.get('sort') && sorters[p.get('sort')]) $('sort').value = p.get('sort');
    if (p.get('ps')) $('pageSize').value = p.get('ps');
    lock(true);
    sync();
    return p.get('f');
  }

  function chips() {
    const list = [];
    const add = (text, clear) => list.push([text, clear]);
    const islands = state.facets.island, outside = finder.facets.island.values.filter(v => v !== 'Jawa');
    const outsideJava = islands.size === outside.length && outside.every(v => islands.has(v));
    if (outsideJava) add('Pulau: Luar Jawa', () => islands.clear());
    for (const key in state.facets) if (!(key === 'island' && outsideJava)) for (const v of state.facets[key]) add(`${facetChip[key]}: ${facetText[key](v)}`, () => state.facets[key].delete(v));
    for (const key of state.flags) add(flagText[key], () => state.flags.delete(key));
    if (!Number.isNaN(state.age)) add(`Usia ${state.age} tahun`, () => { state.age = NaN; });
    if (!Number.isNaN(state.salary)) add(`Penghasilan min. ≥ ${rp(state.salary)}`, () => { state.salary = NaN; });
    for (const s of F.previews) add(entityLabel(s.entity), () => { q.value = Search.cut(q.value, s.start, s.end).text; });
    if (pick) add(`${dimensions[pick.key][0]}: ${label(pick.key,pick.value)}`, () => { pick = null; });
    chipActions = list.map(([,clear]) => clear);
    $('chips').innerHTML = list.map(([text],i) => `<li><button type="button" data-chip="${i}" aria-label="Hapus filter ${esc(text)}">${esc(text)} ×</button></li>`).join('');
    $('reset').disabled = !list.length && !clean(q.value);
    const active = Object.values(state.facets).reduce((sum, set) => sum + set.size, 0) + state.flags.size + !Number.isNaN(state.age) + !Number.isNaN(state.salary);
    $('advCount').textContent = active ? `(${n(active)})` : '';
  }

  function counts() {
    for (const [key, facet] of Object.entries(finder.facets)) {
      const scoped = data.filter(r => finder.pass(r, F, key));
      $(`f-${key}`).querySelectorAll('label').forEach(l => {
        const c = scoped.filter(r => facet.test(r, l.querySelector('input').value)).length;
        l.querySelector('.c').textContent = n(c);
        l.classList.toggle('zero', c === 0);
      });
    }
    $('f-flags').querySelectorAll('label').forEach(l => {
      const key = l.querySelector('input').value;
      const c = data.filter(r => finder.pass(r, F, key) && finder.flags[key](r)).length;
      l.querySelector('.c').textContent = n(c);
      l.classList.toggle('zero', c === 0);
    });
  }

  // Hasil kosong: tawarkan maksimal 4 pelonggaran dengan jumlah hasil masing-masing.
  let relaxing = [];
  const relaxText = o => o.key === 'term' ? `Hapus kata “${o.value}”`
    : o.key === 'salary' ? (Number.isNaN(o.to) ? 'Hapus batas penghasilan' : `Turunkan penghasilan min. ke ${rp(o.to)}`)
    : o.key === 'age' ? `Hapus usia ${o.value} tahun`
    : finder.flags[o.key] ? `Hapus “${flagText[o.key]}”`
    : `Hapus ${facetChip[o.key]}: ${o.values.map(v => facetText[o.key](v)).join(', ')}`;
  function reason() {
    const why = finder.why(F);
    relaxing = why.kind === 'relax' ? why.options.slice(0, 4) : [];
    if (why.kind === 'agency') return `${why.values.join(', ')} tidak membuka formasi untuk S-1 Ilmu Komputer.`;
    return relaxing.length ? 'Tidak ada formasi yang memenuhi semua filter sekaligus. Pilihan terdekat:' : 'Tidak ada formasi yang memenuhi semua filter sekaligus.';
  }
  function relax(o) {
    const drop = test => { for (const p of [...F.previews].reverse()) if (test(p.entity.key)) q.value = Search.cut(q.value, p.start, p.end).text; };
    if (o.key === 'term') for (const t of Search.tokenize(q.value).reverse()) { if (t.n === o.value) q.value = Search.cut(q.value, t.start, t.end).text; }
    else if (o.key === 'salary') { drop(k => k === 'salary'); state.salary = o.to; }
    else if (o.key === 'age') { drop(k => k === 'age'); state.age = NaN; }
    else if (finder.flags[o.key]) { drop(k => k === o.key); state.flags.delete(o.key); }
    else { drop(k => k === o.key); state.facets[o.key].clear(); }
    sync();
    refilter();
  }
  function summary() {
    const whole = results.length === data.length;
    $('scope').innerHTML = `<strong>${n(results.length)}</strong> ${whole ? 'formasi' : `dari ${n(data.length)} formasi`} · <strong>${n(total(results))}</strong> orang · ${n(new Set(results.map(r => r.instansi)).size)} instansi · ${n(new Set(results.map(r => r.nama_jabatan)).size)} jabatan`;
    $('jump').textContent = results.length ? `Lihat ${n(results.length)} formasi` : 'Lihat daftar formasi';
    const fixes = F.terms.filter(t => t.near.length).map(t => `${t.term} → ${t.near.slice(0, 3).join(', ')}`);
    const notes = [fixes.length && `Ejaan disesuaikan: ${fixes.join('; ')}.`, F.ignored.length && `${F.ignored.map(w => `“${w}”`).join(', ')} tidak ada di data sehingga diabaikan.`];
    $('note').textContent = !results.length ? reason() : notes.filter(Boolean).join(' ');
    if (results.length) relaxing = [];
    const buttons = relaxing.map((o, i) => `<li><button type="button" data-relax="${i}">${esc(relaxText(o))} · ${n(o.count)} formasi</button></li>`).join('');
    $('relax').innerHTML = buttons;
    $('emptyRelax').innerHTML = buttons;
  }

  function render({restoreBar} = {}) {
    F = finder.read(q.value, state);
    const rows = base();
    results = (pick ? rows.filter(row => match(row,pick)) : rows.slice()).sort(sorters[$('sort').value]);
    const max = Math.max(0, Math.ceil(results.length / pageSize()) - 1);
    if (page > max) page = max;
    summary();
    chips();
    counts();
    renderChart(rows);
    renderInsights();
    renderTable();
    writeHash();
    if (restoreBar !== undefined) [...$('chart').querySelectorAll('button')].find(b => buttons[Number(b.dataset.bar)] === restoreBar)?.focus();
  }
  function renderChart(rows) {
    const key = $('dimension').value, measure = $('measure').value;
    const ranked = groups(rows,key,measure);
    const term = clean($('category').value).toLocaleLowerCase('id');
    const categories = ranked.filter(([value]) => `${label(key,value)} ${value}`.toLocaleLowerCase('id').includes(term));
    const denom = measure === 'slots' ? total(rows) : rows.length;
    const shown = expanded ? categories : categories.slice(0,8);
    const unit = measure === 'slots' ? 'orang' : 'formasi';
    $('chartHelp').textContent = `${n(ranked.length)} kategori · basis: ${n(denom)} ${unit}.` + (pick ? ' Pilihan baru mengganti kategori aktif; filter lain tetap berlaku.' : '') + (['program','requirement','mandatory','region'].includes(key) ? ' Kategori dapat bertumpang tindih.' : '');
    buttons = shown.map(([value]) => value);
    $('chart').innerHTML = shown.length ? shown.map(([value,count],i) => `<button type="button" class="bar-row" data-bar="${i}" aria-pressed="${pick?.key === key && pick.value === value}"><span class="bar-label"><span>${esc(tidy(label(key,value)))}</span><span class="bar-num"><strong>${n(count)}</strong> <small>${pct(count,denom)}</small></span></span><span class="track" aria-hidden="true"><span class="fill" style="width:${ranked[0][1] ? count/ranked[0][1]*100 : 0}%"></span></span></button>`).join('') : '<p class="muted">Tidak ada kategori yang cocok.</p>';
    $('more').hidden = categories.length <= 8;
    $('more').textContent = expanded ? 'Tampilkan 8 teratas' : `Tampilkan semua ${n(categories.length)} kategori`;
    $('more').setAttribute('aria-expanded',String(expanded));
  }
  function renderInsights() {
    if (!results.length) { $('insights').innerHTML = '<li>Tidak ada temuan untuk filter ini.</li>'; return; }
    const slots = total(results), [agency, agencySlots] = groups(results,'agency','slots')[0];
    const [broadAgency,broadCount] = groups(results,'agency','count')[0];
    const [job,jobSlots] = groups(results,'role','slots')[0];
    const lows = results.map(r => r.penghasilan_min).filter(present);
    const highs = results.map(r => r.penghasilan_max).filter(present);
    const one = results.filter(r => r.jumlah === 1).length;
    const only = results.filter(r => r.programs.length === 1 && r.programs.includes(focusProgram)).length;
    const docs = results.map(r => r.requirements.length);
    const universal = groups(results,'mandatory','count').filter(([,count]) => count === results.length).length;
    const language = results.filter(r => r.lang).length;
    const blankTasks = results.filter(r => !clean(r.jobdesc)).length;
    const placements = groups(results,'location','count').length;
    const missingMarker = results.filter(r => marker(r) === 'missing').length;
    const money = lows.length && highs.length ? `Median batas minimum ${rp(median(lows))}; median batas maksimum ${rp(median(highs))}. Rentang keseluruhan ${rp(Math.min(...lows))}–${rp(Math.max(...highs))}.` : 'Estimasi penghasilan tidak lengkap.';
    const onlyAction = '<button data-group="program" data-metric="count">Bandingkan pendidikan lain →</button>';
    const langAction = language && language < results.length && !F.flags.has('nolang') ? '<button data-flag="nolang">Sembunyikan yang wajib tes bahasa →</button>' : '<button data-group="mandatory" data-metric="count">Lihat dokumen berpenanda wajib →</button>';
    $('insights').innerHTML = `<li><p><strong>${esc(tidy(agency))}</strong> membutuhkan ${n(agencySlots)} orang (${pct(agencySlots,slots)}), terbanyak dalam hasil ini. Instansi dengan formasi terbanyak: ${esc(broadAgency)} (${n(broadCount)}).</p><button data-group="agency" data-metric="slots">Bandingkan instansi →</button></li>
    <li><p><strong>${esc(tidy(job))}</strong> membutuhkan paling banyak orang menurut jabatan (${n(jobSlots)}). ${n(one)} formasi (${pct(one,results.length)}) hanya membutuhkan satu orang.</p><button data-group="quota" data-metric="count">Lihat ukuran kebutuhan →</button></li>
    <li><p><strong>Estimasi penghasilan.</strong> ${money}</p><button data-group="salary" data-metric="count">Lihat sebaran penghasilan →</button></li>
    <li><p><strong>${only ? n(only)+' formasi' : 'Semua formasi'}</strong> ${only ? 'hanya mencantumkan S-1 Ilmu Komputer' : 'juga menerima jurusan lain'}. Median jumlah pilihan pendidikan: ${dec.format(median(results.map(r => r.programs.length)))}.</p>${onlyAction}</li>
    <li><p><strong>${n(Math.min(...docs))}–${n(Math.max(...docs))} dokumen</strong> per formasi; ${n(universal)} jenis dokumen berpenanda wajib tercatat di semua hasil. ${n(language)} formasi memuat tes bahasa pada syarat berpenanda wajib (periksa pengecualian). ${n(blankTasks)} formasi tanpa uraian tugas.</p>${langAction}</li>
    <li><p><strong>${n(placements)} nama penempatan</strong> tercatat. Penanda disabilitas tidak dicantumkan pada ${n(missingMarker)} formasi (${pct(missingMarker,results.length)}).</p><button data-group="region" data-metric="slots">Bandingkan wilayah →</button></li>`;
  }
  const salaryText = r => present(r.penghasilan_min) || present(r.penghasilan_max) ? `${present(r.penghasilan_min) ? rp(r.penghasilan_min) : '-'} – ${present(r.penghasilan_max) ? rp(r.penghasilan_max) : '-'}` : EMPTY;
  const ageText = r => `${r.usia_min}–${r.usia_max} tahun`;
  const starLabel = id => saved.has(id) ? 'Tersimpan' : 'Simpan';
  function renderTable() {
    const size = pageSize(), start = page * size, end = Math.min(start + size,results.length);
    const marks = F.terms.flatMap(t => t.marks), places = [...marks, ...F.facets.region];
    $('tableWrap').hidden = !results.length;
    $('empty').hidden = !!results.length;
    if (!results.length) $('emptyText').textContent = $('note').textContent;
    $('rows').innerHTML = results.slice(start,end).map(r => `<tr class="${saved.has(r.id) ? 'is-saved' : ''}"><td><strong>${highlight(tidy(r.nama_jabatan),marks)}</strong><small>${highlight(r.instansi,marks)}</small><small>${highlight(placeText(r),places)}</small><small class="code">${code(r.no)}</small></td><td data-label="Kebutuhan">${n(r.jumlah)} orang</td><td data-label="Estimasi penghasilan">${esc(salaryText(r))}</td><td data-label="Usia">${esc(ageText(r))}</td><td><div class="row-tools"><button class="star" data-save="${esc(r.id)}" aria-pressed="${saved.has(r.id)}" aria-label="${starLabel(r.id)}: ${esc(r.nama_jabatan)} · ${esc(r.lokasi_formasi)}">${starLabel(r.id)}</button><button data-id="${esc(r.id)}" aria-label="Detail ${esc(r.nama_jabatan)} · ${esc(r.lokasi_formasi)}">Detail</button></div></td></tr>`).join('');
    $('pageStatus').textContent = results.length ? `${n(start+1)}–${n(end)} dari ${n(results.length)} formasi · halaman ${n(page+1)} dari ${n(Math.ceil(results.length/size))}` : '0 formasi';
    $('prev').disabled = page === 0;
    $('next').disabled = end >= results.length;
    $('export').disabled = !results.length;
    $('export').textContent = `Unduh CSV (${n(results.length)})`;
  }
  function toggleSave(id) {
    saved.has(id) ? saved.delete(id) : saved.add(id);
    persist();
    if (F.flags.has('saved')) render(); else { renderTable(); counts(); }
    if (current?.id === id) syncDialog();
  }
  function syncDialog() {
    const i = results.indexOf(current);
    $('detailPos').textContent = i >= 0 ? `${code(current.no)} · ${n(i+1)} dari ${n(results.length)} hasil` : `${code(current.no)} · di luar hasil filter`;
    $('dPrev').disabled = i <= 0;
    $('dNext').disabled = i < 0 || i >= results.length - 1;
    $('dSave').textContent = starLabel(current.id);
    $('dSave').setAttribute('aria-pressed', String(saved.has(current.id)));
  }
  function detail(r) {
    current = r;
    $('detailTitle').textContent = tidy(r.nama_jabatan);
    const attrs = [['Instansi',r.instansi],['Penempatan',placeText(r)],['Wilayah',[...r.regions].join(', ') || 'Tidak menyebut wilayah'],['Kebutuhan',`${n(r.jumlah)} orang`],['Estimasi penghasilan',salaryText(r)],['Usia',ageText(r)],['Kelompok pendidikan',pieces(r.group_pendidikan).join(', ')],['Disabilitas',labelMarker(marker(r))],['STR',strText(r.is_butuh_str)],['Jenis',`${r.jenis_pengadaan} ${tidy(r.jenis_formasi).replace(/^UMUM$/,'Umum')} · Periode ${r.periode}`],['Kode jabatan',r.jabatan_kode],['Nomor formasi',code(r.no)]];
    $('detailBody').innerHTML = `<dl>${attrs.map(([k,v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><h3>Uraian tugas</h3><p>${esc(clean(r.jobdesc) || EMPTY)}</p><h3>Pendidikan yang diterima (${n(r.programs.length)})</h3><ul class="tokens">${r.programs.map(p => `<li>${esc(tidy(p))}</li>`).join('')}</ul><h3>Persyaratan (${n(r.requirements.length)})</h3>${r.requirements.length ? `<ol>${r.requirements.map(s => `<li><strong>${Number(s.mandatory) === 1 ? 'Wajib' : 'Tidak berpenanda wajib'}</strong>: ${esc(s.nama)}</li>`).join('')}</ol>` : `<p>${EMPTY}</p>`}<section class="agency-info"><h3>Seleksi di ${esc(r.instansi)}</h3>${agencyHtml(agencyOf.get(r.instansi), r.nama_jabatan)}</section>`;
    syncDialog();
    if (!$('detail').open) { $('detail').showModal(); $('detailTitle').focus(); }
    $('detail').style.setProperty('--head', `${$('detail').querySelector('.dialog-head').offsetHeight}px`);
    $('detail').scrollTop = 0;
    writeHash();
  }
  const step = d => { const i = results.indexOf(current); if (i >= 0 && results[i+d]) detail(results[i+d]); };
  $('dPrev').onclick = () => step(-1);
  $('dNext').onclick = () => step(1);
  $('dSave').onclick = () => toggleSave(current.id);
  $('dLink').onclick = () => copy('Tautan formasi disalin.');
  $('detail').addEventListener('keydown', e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  $('detail').addEventListener('close', () => { const id = current?.id ?? ''; current = null; writeHash(); $('rows').querySelector(`button[data-id="${CSS.escape(id)}"]`)?.focus(); });

  let toastTimer;
  function toast(text) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3000); }
  async function copy(message) {
    try { await navigator.clipboard.writeText(location.href); toast(message); }
    catch { toast('Tautan tidak dapat disalin. Salin dari bilah alamat.'); }
  }

  function refilter() { page = 0; render(); }
  const typed = debounce(refilter, 120);
  const toList = () => $('formasi').scrollIntoView({block:'start'});
  // Saat panel dibuka, pilihan yang sudah dicentang dinaikkan ke atas daftar; urutan tidak berubah selama panel terbuka.
  function setAdvanced(open) {
    if (open) for (const key in finder.facets) {
      const box = $(`f-${key}`), labels = [...box.children];
      box.append(...labels.filter(l => l.querySelector('input').checked), ...labels.filter(l => !l.querySelector('input').checked).sort((a, b) => a.dataset.order - b.dataset.order));
      box.scrollTop = 0;
    }
    $('advanced').hidden = !open;
    $('advToggle').setAttribute('aria-expanded', String(open));
  }

  let active = -1, shown = [];
  const list$ = $('qSuggest');
  function closeSuggest() { list$.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); active = -1; }
  function openSuggest() {
    shown = finder.suggest(q.value, state);
    active = -1;
    if (!shown.length) { closeSuggest(); return; }
    list$.innerHTML = shown.map((s, i) => `<li role="option" id="sg-${i}" aria-selected="false" data-i="${i}" aria-label="${esc(`${KIND[s.key]} ${entityText(s)}, ${n(s.count)} formasi`)}"><span class="k" aria-hidden="true">${KIND[s.key]}</span><span class="t" aria-hidden="true">${highlight(entityText(s), Search.norm(q.value.slice(s.start, s.end)).split(' '), true)}</span><span class="c" aria-hidden="true">${n(s.count)}</span></li>`).join('');
    list$.hidden = false;
    q.setAttribute('aria-expanded', 'true');
  }
  function mark(i) {
    active = i;
    list$.querySelectorAll('li[data-i]').forEach(li => li.setAttribute('aria-selected', String(Number(li.dataset.i) === i)));
    const li = $(`sg-${i}`);
    if (li) { q.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({block: 'nearest'}); }
  }
  function choose(i) {
    const s = shown[i], c = Search.cut(q.value, s.start, s.end);
    q.value = c.text;
    q.setSelectionRange(c.start, c.start);
    finder.apply(state, s);
    sync();
    closeSuggest();
    refilter();
  }
  q.addEventListener('input', e => {
    if (e.isComposing) return;
    lock(false);
    openSuggest();
    typed();
  });
  q.addEventListener('focus', openSuggest);
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list$.hidden) openSuggest(); if (shown.length) mark((active + 1) % shown.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) mark(active <= 0 ? shown.length - 1 : active - 1); }
    else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (!list$.hidden && active >= 0) { choose(active); return; }
      lock(true);
      closeSuggest();
      refilter();
      toList();
    }
    else if (e.key === 'Escape' && !list$.hidden) { e.preventDefault(); e.stopPropagation(); closeSuggest(); }
    else if (e.key === 'Tab') closeSuggest();
  });
  list$.addEventListener('mousedown', e => e.preventDefault());
  list$.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) choose(Number(li.dataset.i)); });
  document.addEventListener('click', e => { if (!e.target.closest('.combo')) closeSuggest(); });

  $('advToggle').onclick = () => setAdvanced($('advanced').hidden);
  $('advanced').addEventListener('keydown', e => { if (e.key === 'Escape') { setAdvanced(false); $('advToggle').focus(); } });
  $('advanced').addEventListener('change', e => {
    const b = e.target, set = b.dataset.facet ? state.facets[b.dataset.facet] : b.hasAttribute('data-flag') ? state.flags : null;
    if (!set) return;
    b.checked ? set.add(b.value) : set.delete(b.value);
    refilter();
  });
  ['age','salary'].forEach(id => $(id).addEventListener('input', () => { state[id] = $(id).valueAsNumber; typed(); }));
  $('sort').addEventListener('change', refilter);
  $('pageSize').addEventListener('change', refilter);
  $('chips').onclick = e => {
    const b = e.target.closest('button[data-chip]');
    if (!b) return;
    chipActions[Number(b.dataset.chip)]();
    sync();
    refilter();
    ($('chips').querySelector('button') ?? q).focus();
  };
  function reset() {
    q.value = '';
    state = finder.blank();
    pick = null;
    sync();
    refilter();
    q.focus();
  }
  $('reset').onclick = reset;
  $('emptyReset').onclick = reset;
  document.addEventListener('click', e => { const b = e.target.closest('button[data-relax]'); if (b) relax(relaxing[Number(b.dataset.relax)]); });
  $('share').onclick = () => copy('Tautan filter disalin.');
  $('jump').onclick = () => { setAdvanced(false); toList(); };
  $('dimension').onchange = () => { $('category').value = ''; expanded = false; renderChart(base()); };
  $('category').oninput = () => { expanded = false; renderChart(base()); };
  $('measure').onchange = () => renderChart(base());
  $('more').onclick = () => { expanded = !expanded; renderChart(base()); };
  $('chart').onclick = e => {
    const trigger = e.target.closest('button[data-bar]');
    if (!trigger) return;
    const key = $('dimension').value, value = buttons[Number(trigger.dataset.bar)];
    pick = pick?.key === key && pick.value === value ? null : {key,value};
    page = 0;
    render({restoreBar:value});
  };
  $('insights').onclick = e => {
    const trigger = e.target.closest('button');
    if (!trigger) return;
    if (trigger.dataset.flag) { state.flags.add(trigger.dataset.flag); sync(); refilter(); $('insights').querySelector('button')?.focus(); return; }
    $('dimension').value = trigger.dataset.group;
    $('measure').value = trigger.dataset.metric;
    $('dimension').onchange();
    $('dimension').focus();
  };
  $('rows').onclick = e => {
    const save = e.target.closest('button[data-save]');
    if (save) { const id = save.dataset.save; toggleSave(id); $('rows').querySelector(`button[data-save="${CSS.escape(id)}"]`)?.focus(); return; }
    const button = e.target.closest('button[data-id]');
    if (button) detail(byId.get(button.dataset.id));
  };
  $('next').onclick = () => { page++; renderTable(); toList(); ($('next').disabled ? $('prev') : $('next')).focus({preventScroll:true}); };
  $('prev').onclick = () => { page--; renderTable(); toList(); ($('prev').disabled ? $('next') : $('prev')).focus({preventScroll:true}); };
  $('top').onclick = () => { toList(); $('sort').focus({preventScroll:true}); };
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || $('detail').open) return;
    if (e.target.closest('input,select,textarea,[contenteditable]')) return;
    e.preventDefault();
    q.focus();
    q.select();
  });
  $('export').onclick = () => {
    const cols = Object.keys(snapshot.data[0]);
    const cell = value => {
      const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
      const safe = typeof value !== 'number' && /^[\s﻿]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
      return `"${safe.replaceAll('"','""')}"`;
    };
    const csv = [cols.map(cell).join(','),...results.map(r => cols.map(k => cell(r[k])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿',csv],{type:'text/csv;charset=utf-8'}));
    const link = Object.assign(document.createElement('a'),{href:url,download:'formasi-hasil-filter.csv'});
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  const openId = readHash();
  render();
  if (openId && byNo.has(openId)) detail(byNo.get(openId));
}
try { init(); } catch (error) { $('error').hidden = false; console.error(error); }
