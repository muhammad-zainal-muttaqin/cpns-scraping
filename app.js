import { createAgencyNotes } from './agency-notes.js?v=search-agency-1';
import { createExplorerSearch, describeIntent } from './explorer-search.js?v=multi-region-1';
import { enhanceSearchableSelect, refreshSearchableSelect } from './searchable-select.js?v=multi-region-1';
import { icon } from './icons.js?v=stats-sort-1';
import { mapPoint } from './regions.js';
import { official, careerOf, languageOf, selectionOf, skdThreshold, allowanceOf } from './analysis.js';

const $ = (selector) => document.querySelector(selector);
const form = $('#filters');
const dialog = $('#detail');
const content = $('#detail-content');
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const rupiah = new Intl.NumberFormat('id-ID', { style:'currency', currency:'IDR', maximumFractionDigits:0 });
const officialLink = (url, name) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
const views = ['formasi', 'pelamar', 'dokumen', 'jadwal'];
const pageSize = 24;
let catalog, references, snapshots, records, byId, selected, search, agencyNotes;
let relaxations = [];
let visible = pageSize;
let agencyLogos = {};

document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });

function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const button = $('#theme-toggle');
  button.setAttribute('aria-pressed', String(dark));
  button.setAttribute('aria-label', dark ? 'Mode terang' : 'Mode malam');
  button.innerHTML = icon(dark ? 'sun' : 'moon');
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[character]);
}
const quantity = (value) => number.format(value);
const money = (value) => rupiah.format(value);
const normal = (value) => String(value ?? '').toLocaleLowerCase('id-ID');
const list = (items) => `<ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
const finance = (record) => {
  const {penghasilan_min:min,penghasilan_max:max} = record;
  if (min > 0 && max > 0) return min === max ? money(min) : `${money(min)} – ${money(max)}`;
  if (min > 0) return `Mulai ${money(min)}`;
  if (max > 0) return `Hingga ${money(max)}`;
  return 'Tidak tercantum';
};
const section = (title, body) => `<section class="detail-section"><h3>${title}</h3>${body}</section>`;
const saved = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private storage can be disabled */ }
}

applyTheme(saved('ilkom-theme', null) === 'dark');
$('#theme-toggle').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  applyTheme(dark);
  save('ilkom-theme', dark ? 'dark' : 'light');
});


async function load(name, version = '') {
  const response = await fetch(`data/${name}.json${version ? '?v=' + version : ''}`);
  if (!response.ok) throw new Error(`HTTP ${response.status} · ${name}`);
  return response.json();
}

function normalizeList(value) {
  if (Array.isArray(value)) return [...new Set(value.filter(Boolean))];
  return value ? [String(value)] : [];
}

function selectedProvinces() {
  return [...$('#provinsi').selectedOptions].map(option => option.value).filter(Boolean);
}

function setSelectedProvinces(values) {
  const chosen = new Set(normalizeList(values));
  const select = $('#provinsi');
  for (const option of select.options) {
    option.selected = option.value === '' ? chosen.size === 0 : chosen.has(option.value);
  }
  refreshSearchableSelect(select);
}

function options(element, values, any, preferred = '') {
  element.replaceChildren(new Option(any,''));
  for (const name of [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'id'))) {
    element.add(new Option(name, name));
  }
  if (element.multiple) {
    const chosen = new Set(normalizeList(preferred));
    for (const option of element.options) {
      option.selected = option.value === '' ? chosen.size === 0 : chosen.has(option.value);
    }
  } else {
    element.value = [...element.options].some(option => option.value === preferred) ? preferred : '';
  }
  refreshSearchableSelect(element);
}

function cityOptions(preferred = '') {
  const provinces = selectedProvinces();
  options($('#kota'), records.filter(r => !provinces.length || provinces.includes(r.region?.provinsi))
    .map(r => r.region?.kab_kota), 'Semua kabupaten / kota', preferred);
}

function formFilters() {
  return {...Object.fromEntries(new FormData(form)), provinsi: selectedProvinces()};
}

function currentFilters() {
  return {...formFilters(), search:$('#search').value, sort:$('#sort').value};
}

function applyFilters(profile) {
  for (const field of form.elements) {
    if (field.type === 'checkbox' || field.type === 'radio') field.checked = field.defaultChecked;
    if (field.type === 'number' || field.tagName === 'SELECT') field.value = '';
  }
  options($('#jalur'), records.map(r => r.jenis_formasi), 'Semua jalur', profile.jalur ?? 'UMUM');
  $('#jalur').querySelector('[value="UMUM"]')?.setAttribute('selected','');
  $('#jalur').value = profile.jalur ?? 'UMUM';
  options($('#instansi'), records.map(r => r.instansi), 'Semua instansi', profile.instansi);
  options($('#provinsi'), records.map(r => r.region?.provinsi), 'Semua provinsi', profile.provinsi);
  cityOptions(profile.kota);
  for (const field of form.elements) {
    if (!field.name || !(field.name in profile) || ['jalur','instansi','provinsi','kota'].includes(field.name)) continue;
    if (field.type === 'radio') field.checked = field.value === String(profile[field.name]);
    else if (field.type === 'checkbox') field.checked = Boolean(profile[field.name]);
    else field.value = profile[field.name];
  }
  $('#search').value = profile.search || '';
  $('#sort').value = Object.hasOwn(sorts, profile.sort) ? profile.sort : 'quota';
  refreshFormDropdowns();
}

function refreshFormDropdowns() {
  document.querySelectorAll('#filters select, #sort').forEach(refreshSearchableSelect);
}

function updateProfileButtons(status = '') {
  const profile = saved('ilkom-profile', null);
  $('#apply-profile').hidden = !profile;
  $('#clear-profile').hidden = !profile;
  $('#profile-status').textContent = status;
}

function renderRegions() {
  const regions = new Map();
  for (const record of records) {
    const {provinsi,provinsi_id} = record.region || {};
    if (!provinsi) continue;
    const region = regions.get(provinsi) || {id:provinsi_id,count:0};
    region.count++;
    regions.set(provinsi,region);
  }
  const ordered = [...regions].sort(([a],[b]) => a.localeCompare(b,'id'));
  $('#regions').innerHTML = ordered.map(([name,region]) => (
    `<button type="button" class="region-chip" data-region="${escapeHtml(name)}" aria-pressed="false"><span class="region-check">${icon('check')}</span>${escapeHtml(name)} <span class="region-count">${quantity(region.count)}</span></button>`
  )).join('');
  $('#region-map').innerHTML = `<img src="assets/indonesia.svg" alt="" width="576" height="224">` + ordered.map(([name,region]) => {
    const point = mapPoint(region.id);
    if (!point) return '';
    const [x,y] = point;
    return `<button type="button" class="map-point" style="--x:${x}%;--y:${y}%" data-region="${escapeHtml(name)}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}" aria-pressed="false"></button>`;
  }).join('');
  function toggleRegion(name) {
    const chosen = new Set(selectedProvinces());
    if (chosen.has(name)) chosen.delete(name);
    else chosen.add(name);
    setSelectedProvinces([...chosen]);
    cityOptions($('#kota').value);
    renderResults();
  }
  $('#region-panel').addEventListener('click', event => {
    const name = event.target.closest('[data-region]')?.dataset.region;
    if (name) toggleRegion(name);
  });
  $('#clear-region').addEventListener('click', () => {
    setSelectedProvinces([]);
    cityOptions($('#kota').value);
    renderResults();
  });
}

function updateRegionSelection() {
  const provinces = selectedProvinces();
  const chosen = new Set(provinces);
  $('#region-selected').textContent = !provinces.length
    ? 'Semua wilayah dipilih'
    : provinces.length <= 2
      ? provinces.join(', ')
      : `${quantity(provinces.length)} wilayah dipilih · ${provinces.slice(0, 2).join(', ')}, +${quantity(provinces.length - 2)}`;
  document.querySelectorAll('[data-region]').forEach(button => {
    button.setAttribute('aria-pressed', String(chosen.has(button.dataset.region)));
  });
}

function exportResults() {
  const headers = ['Jabatan','Instansi','Penempatan','Jalur','Kuota','Jumlah jurusan','Penghasilan minimum','Penghasilan maksimum'];
  const rows = filteredRecords().map(r => [r.nama_jabatan,r.instansi,r.lokasi_raw,r.jenis_formasi,r.jumlah,r.pendidikan_list.length,r.penghasilan_min,r.penghasilan_max]);
  const cell = value => {
    const string = String(value ?? '');
    const safe = /^[\s]*[=+@-]/.test(string) && typeof value === 'string' ? "'" + string : string;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  const csv = [headers,...rows].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF',csv], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'formasi-ilkom.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function matches(record, filters) {
  if (filters.jalur && record.jenis_formasi !== filters.jalur) return false;
  if (filters.instansi && record.instansi !== filters.instansi) return false;
  const provinces = normalizeList(filters.provinsi);
  if (provinces.length && !provinces.includes(record.region?.provinsi)) return false;
  if (filters.kota && record.region?.kab_kota !== filters.kota) return false;
  if (filters.kuota === 'one' && record.jumlah !== 1) return false;
  if (+filters.kuota && record.jumlah < +filters.kuota) return false;
  if (+filters.gaji && !(record.penghasilan_min >= +filters.gaji)) return false;
  if (+filters.gajiMaks && !(record.penghasilan_max > 0 && record.penghasilan_max <= +filters.gajiMaks)) return false;
  if (+filters.usia && !(record.usia_min <= +filters.usia && record.usia_max >= +filters.usia)) return false;
  if (filters.balance && filters.balance !== record.balance) return false;
  if (filters.underTenDegrees && record.pendidikan_list.length >= 10) return false;
  if (+filters.jurusan && record.pendidikan_list.length > +filters.jurusan) return false;
  if ((filters.bahasa && filters.bahasa !== record.language.type) || (filters.nonLang && record.language.type !== 'none')) return false;
  if ((filters.skb && filters.skb !== record.selection.type) || (filters.catOnly && record.selection.type !== 'cat')) return false;
  if (filters.long && !['principal','middle'].includes(record.career.type)) return false;
  if (filters.karier === 'functional') return record.career.type !== 'implementer';
  return !filters.karier || record.career.type === filters.karier;
}

const sorts = {
  quota:(a,b) => b.jumlah - a.jumlah,
  salary:(a,b) => (b.penghasilan_min || 0) - (a.penghasilan_min || 0),
  degrees:(a,b) => a.pendidikan_list.length - b.pendidikan_list.length,
  balance:(a,b) => (b.jumlah / b.pendidikan_list.length) - (a.jumlah / a.pendidikan_list.length),
  title:(a,b) => a.nama_jabatan.localeCompare(b.nama_jabatan,'id'),
};

function agencyMark(agency) {
  const asset = agencyLogos[agency];
  return `<span class="agency-mark">${asset ? `<img src="assets/logos/${escapeHtml(asset)}" alt="" width="36" height="36" loading="lazy">` : icon('building')}</span>`;
}

function card(record) {
  const id = escapeHtml(record.id);
  const title = escapeHtml(record.nama_jabatan);
  const picked = selected.has(record.id);
  const tags = [
    ['speech',record.language.label,record.language.type === 'post' || record.language.type === 'admin' ? 'amber' : ''],
    ['screen',record.selection.label,record.selection.type === 'cat' ? 'green' : ''],
    ['trend',record.career.label,['principal','middle'].includes(record.career.type) ? 'green' : ''],
  ];
  return `<article class="record"><div class="record-top">
    ${agencyMark(record.instansi)}<div class="record-heading"><p class="agency">${escapeHtml(record.instansi)}</p><h3>${title}</h3></div>
    <span class="spots">${icon('briefcase')} ${quantity(record.jumlah)} kursi</span></div>
    <p class="placement">${icon('pin')} <span>${escapeHtml(record.lokasi_raw)}</span></p>
    <div class="record-facts"><span class="pay">${icon('money')} ${escapeHtml(finance(record))}</span><span>${icon('cap')} ${quantity(record.pendidikan_list.length)} jurusan</span><span>${icon('list')} ${escapeHtml(record.jenis_formasi)}</span></div>
    <div class="tags">${tags.map(([symbol,label,tone]) => `<span class="tag ${tone}">${icon(symbol)} ${escapeHtml(label)}</span>`).join('')}</div>
    <div class="record-actions">
      <button class="outline" data-pick="${id}" aria-label="Bandingkan ${title}" aria-pressed="${picked}">${icon(picked ? 'check' : 'compare')} ${picked ? 'Dipilih' : 'Bandingkan'}</button>
      <button class="primary" data-id="${id}" aria-label="Detail ${title}">Lihat detail ${icon('arrow')}</button>
    </div></article>`;
}

function evaluation() {
  return search.evaluate($('#search').value,formFilters());
}

function filteredRecords() {
  return evaluation().rows.sort(sorts[$('#sort').value]);
}

function searchFeedback(parsed, intents) {
  const fixes = parsed.terms.filter(term => term.near.length)
    .map(term => `${term.term} → ${term.near.slice(0,2).join(', ')}`);
  const labels = [...new Set(intents.map(span => describeIntent(span.entity)))];
  $('#search-feedback').hidden = !labels.length && !fixes.length && !parsed.ignored.length;
  $('#search-intents').innerHTML = labels.map(label => `<span class="tag green">${icon('filter')} ${escapeHtml(label)}</span>`).join('');
  $('#search-notes').textContent = [
    fixes.length ? `Ejaan disesuaikan: ${fixes.join(' · ')}.` : '',
    parsed.ignored.length ? `Kata tanpa kecocokan: ${parsed.ignored.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}

function wireSearch() {
  const input = $('#search');
  const list = $('#search-suggestions');
  let candidates = [];
  let active = -1;
  function close() {
    list.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  }
  function show() {
    candidates = search.suggest(input.value,formFilters());
    if (!candidates.length) return close();
    active = -1;
    list.innerHTML = candidates.map((item,index) => `<li id="search-option-${index}" role="option" aria-selected="false" data-index="${index}"><span><small>${escapeHtml(item.type)}</small>${escapeHtml(item.value)}</span><small>${quantity(item.count)} formasi</small></li>`).join('');
    list.hidden = false;
    input.setAttribute('aria-expanded','true');
    input.removeAttribute('aria-activedescendant');
  }
  function choose(index) {
    const item = candidates[index];
    input.value = input.value.slice(0,item.start) + item.value + input.value.slice(item.end);
    close();
    renderResults();
    input.focus();
  }
  input.addEventListener('input',event => {
    if (event.isComposing) return;
    renderResults();
    show();
  });
  input.addEventListener('focus',show);
  input.addEventListener('blur',close);
  input.addEventListener('keydown',event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && !list.hidden) {
      event.preventDefault();
      if (active >= 0) choose(active);
      else close();
    } else if (['ArrowDown','ArrowUp'].includes(event.key)) {
      if (list.hidden) show();
      if (list.hidden) return;
      event.preventDefault();
      list.children[active]?.setAttribute('aria-selected','false');
      active = event.key === 'ArrowDown' ? (active + 1) % candidates.length
        : active <= 0 ? candidates.length - 1 : active - 1;
      const row = list.children[active];
      row.setAttribute('aria-selected','true');
      input.setAttribute('aria-activedescendant',row.id);
      row.scrollIntoView({block:'nearest'});
    }
  });
  list.addEventListener('mousedown',event => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click',event => {
    const row = event.target.closest('[data-index]');
    if (row) choose(Number(row.dataset.index));
  });
}

function updateCompare() {
  $('#compare-toggle').innerHTML = `${icon('compare')} Bandingkan (${selected.size})`;
  $('#compare-toggle').disabled = !selected.size;
  $('#compare-tray').hidden = !selected.size;
  $('#compare-status').textContent = `${selected.size} dari 4 formasi dipilih`;
}

function renderResults(reset = true) {
  if (reset) visible = pageSize;
  const {rows, parsed, intents} = evaluation();
  const result = rows.sort(sorts[$('#sort').value]);
  searchFeedback(parsed,intents);
  relaxations = result.length ? [] : search.relaxations($('#search').value,formFilters(),parsed);
  const seats = result.reduce((total, record) => total + record.jumlah, 0);
  $('#count').textContent = `${quantity(result.length)} formasi · ${quantity(seats)} kursi`;
  $('#results').innerHTML = result.length ? result.slice(0,visible).map(card).join('')
    : `<div class="empty"><p>${icon('search')} Belum ada formasi untuk kombinasi ini.</p>${relaxations.length ? `<div class="relax-options">${relaxations.map((item,index) => `<button class="outline" data-relax="${index}">${escapeHtml(item.label)} · ${quantity(item.count)} formasi</button>`).join('')}</div>` : ''}</div>`;
  $('#more').hidden = result.length <= visible;
  $('#export-results').disabled = !result.length;
  updateRegionSelection();
  updateCompare();
  save('ilkom-filters', currentFilters());
}

function editSelection(id, button) {
  if (selected.has(id)) selected.delete(id);
  else if (selected.size < 4) selected.add(id);
  else {
    $('#selection-status').textContent = 'Maksimal 4 formasi. Hapus satu pilihan untuk menambah.';
    $('#compare-status').textContent = 'Maksimal 4 formasi';
    $('#compare-open').focus();
    return;
  }
  save('ilkom-compare', [...selected]);
  if (button?.matches('[data-pick]')) {
    button.setAttribute('aria-pressed', selected.has(id));
    const picked = selected.has(id);
    button.innerHTML = `${icon(picked ? 'check' : 'compare')} ${picked ? 'Dipilih' : 'Bandingkan'}`;
  }
  updateCompare();
}

function showDetail(record) {
  const docs = references.docs.filter(item => item.instansi === record.instansi);
  const ls = record.language, sk = record.selection, c = record.career;
  const allowance = allowanceOf(record);
  const eligibility = [
    ['Jalur', record.jenis_formasi], ['Kuota', `${quantity(record.jumlah)} kursi`],
    ['Usia', record.usia_min && record.usia_max ? `${record.usia_min}–${record.usia_max} tahun` : 'Tidak tercantum'],
    ['STR', record.is_butuh_str ? 'Tercantum pada formasi' : 'Tidak ditandai pada data'],
  ];
  const requirements = (record.persyaratan || []).filter(item => item.nama)
    .map(item => `${item.mandatory === false ? 'Opsional · ' : ''}${item.nama}`);
  content.innerHTML = `<div class="detail-agency">${agencyMark(record.instansi)}<p class="agency">${escapeHtml(record.instansi)}</p></div><h2 id="detail-title">${escapeHtml(record.nama_jabatan)}</h2>
    <p class="placement">${icon('pin')} ${escapeHtml(record.lokasi_raw)}</p>
    <dl class="facts">${eligibility.map(([name,value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
    ${section('Tugas dan penempatan', `<p>${escapeHtml(record.jobdesc || 'Uraian tugas belum tercantum.')}</p><p class="muted">${escapeHtml([record.region?.provinsi,record.region?.kab_kota].filter(Boolean).join(' · '))}</p>`)}
    ${section('Penghasilan yang ditampilkan SSCASN', `<p class="pay">${escapeHtml(finance(record))}</p><p>Sebagai acuan, gaji pokok PNS III/a masa kerja golongan 0 tahun adalah ${money(2785700)}. Untuk CPNS dengan golongan dan masa kerja yang sama, 80% dari angka itu adalah ${money(2228560)}. ${officialLink(official.payTable,"Tabel gaji PNS")} · ${officialLink(official.probationPay,"Aturan gaji pokok CPNS")}</p>${allowance ? `<p>Tunjangan jabatan fungsional tercantum sebesar <strong>${money(allowance.amount)} per bulan</strong> bagi PNS yang telah diangkat dan ditugaskan penuh pada jenjang ini. ${officialLink(allowance.url,"Dasar tunjangan jabatan")}</p>` : ''}<p>Tukin dan tunjangan jabatan mengikuti kelas jabatan serta aturan instansi. Potongan dan rincian komponen penghasilan perlu dikonfirmasi pada instansi tujuan.</p>`)}
    ${section('Jenjang karier dan batas pangkat', `<p><strong>${escapeHtml(c.label)}</strong></p>${c.ladder.length ? list(c.ladder) : ''}<p>${escapeHtml(c.text)} ${officialLink(c.url,'Dasar aturan')}</p>`)}
    ${section('Sertifikat dan kemampuan bahasa', `<p><strong>${escapeHtml(ls.label)}</strong></p><p>${escapeHtml(ls.text)} ${officialLink(ls.url,'Sumber syarat')}</p>`)}
    ${section('Tahapan seleksi', `<ol><li><strong>Administrasi.</strong> Kelengkapan dokumen diperiksa sesuai jalur dan pengumuman instansi.</li><li><strong>SKD CAT.</strong> ${skdThreshold(record.jenis_formasi) ? `Ambang jalur ini adalah ${skdThreshold(record.jenis_formasi)}. ` : ""}Peserta yang memenuhi ketentuan ambang batas dan peringkat dapat lanjut ke SKB, pada umumnya sampai tiga kali kuota (ada ketentuan nilai seri). ${officialLink(official.selection,'Aturan seleksi 2026')}</li><li><strong>${escapeHtml(sk.label)}.</strong> ${escapeHtml(sk.text)} ${officialLink(sk.url,'Pengumuman atau sumber')}</li><li><strong>Hasil akhir.</strong> Pembobotan dasar adalah SKD 40% dan SKB 60%. Periksa aturan 2026 untuk ketentuan khusus pada formasi yang dilamar. Peserta yang lolos mengikuti proses DRH dan penetapan NIP.</li></ol>`)}
    ${section('Kualifikasi pendidikan', `<p>${quantity(record.pendidikan_list.length)} jurusan tercantum. ${quantity(record.jumlah)} kursi dibagi jumlah jurusan = ${quantity(record.jumlah / record.pendidikan_list.length)}. Angka ini hanya membandingkan struktur formasi dan tidak menunjukkan jumlah pesaing.</p>${list(record.pendidikan_list)}`)}
    ${section('Daftar dokumen SSCASN', requirements.length ? list(requirements) : '<p>Belum tercantum pada salinan ini.</p>')}
    ${agencyNotes.forRecord(record)}
    ${section('Statistik dan pengumuman', `<p>Jumlah pesaing per formasi belum tersedia. <a href="#pelamar" data-close>Periksa statistik instansi</a>.</p>
      ${docs.map(doc => `<p>${officialLink(doc.url,doc.name)}</p>`).join('')}
      <p>${officialLink(official.sscasn,'Daftar formasi resmi SSCASN')} · Kode ${escapeHtml(record.jabatan_kode || '—')}</p>`)}`;
  if (!dialog.open) dialog.showModal();
}

function openCompare() {
  const items = [...selected].map(id => byId.get(id));
  content.innerHTML = `<h2 id="detail-title">Bandingkan formasi</h2>${items.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Aspek</th>${items.map(item => `<th scope="col">${escapeHtml(item.nama_jabatan)}</th>`).join('')}</tr></thead><tbody>
    ${[['Instansi',r=>r.instansi],['Penempatan',r=>r.lokasi_raw],['Jalur',r=>r.jenis_formasi],['Kuota',r=>quantity(r.jumlah)],['Jurusan yang diterima',r=>quantity(r.pendidikan_list.length)],['Penghasilan SSCASN',finance],['Bahasa',r=>r.language.label],['SKB',r=>r.selection.label],['Jenjang',r=>r.career.label]]
      .map(([name,value]) => `<tr><th scope="row">${name}</th>${items.map(item => `<td>${escapeHtml(value(item))}</td>`).join('')}</tr>`).join('')}
    <tr><th scope="row">Tindakan</th>${items.map(item => `<td><button class="outline" data-id="${escapeHtml(item.id)}">Detail</button> <button class="text-button" data-remove="${escapeHtml(item.id)}">Hapus</button></td>`).join('')}</tr>
    </tbody></table></div>` : '<p>Belum ada formasi dipilih.</p>'}`;
  if (!dialog.open) dialog.showModal();
}

const statsColumns = [
  {key:'instansi', label:'Instansi', direction:'ascending'},
  {key:'pelamar', label:'Pelamar', direction:'descending'},
  {key:'submit', label:'Submit', direction:'descending'},
  {key:'ilkom', label:'Kursi Ilkom umum', direction:'descending'},
  {key:'proxy', label:'Submit/kursi Ilkom umum', option:'Submit per kursi Ilkom umum', direction:'ascending'},
  {key:'all', label:'Semua kursi', direction:'descending'},
  {key:'macro', label:'Submit/semua kursi', option:'Submit per seluruh kursi', direction:'ascending'},
  {key:'completion', label:'% submit', option:'Persentase submit', direction:'descending'},
];
const statsCollator = new Intl.Collator('id-ID', {sensitivity:'base'});
let statsDirection = 'ascending';

function compareStats(a,b,key) {
  const tie = statsCollator.compare(a.instansi,b.instansi);
  const direction = statsDirection === 'ascending' ? 1 : -1;
  if (key === 'instansi') return direction * tie;
  const left = a[key], right = b[key];
  if (!Number.isFinite(left)) return Number.isFinite(right) ? 1 : tie;
  if (!Number.isFinite(right)) return -1;
  return direction * (left - right) || tie;
}

function renderStats() {
  const view = $('#pelamar');
  if (!view.querySelector('select')) {
    view.innerHTML = `<div class="intro"><h1>Statistik <em>pelamar</em></h1><p>Perbandingan instansi yang membuka formasi S-1 Ilmu Komputer.</p></div>
      <div class="toolbar"><label class="field">Cari instansi<input id="stats-search" type="search" placeholder="Contoh Kejaksaan"></label><label class="field">Snapshot<select id="snapshot"></select></label>
      <label class="field">Urutkan<select id="stats-sort">${statsColumns.map(column => `<option value="${column.key}"${column.key === 'proxy' ? ' selected' : ''}>${column.option || column.label}</option>`).join('')}</select></label></div>
      <div id="stats-table"><p class="muted">Jumlah pelamar dan submit mencakup seluruh jabatan di instansi. Rasio Ilkom memakai penyebut kursi jalur umum yang menerima S-1 Ilmu Komputer. Data ini menunjukkan persaingan tingkat instansi.</p>
        <div class="table-wrap" tabindex="0" aria-label="Tabel pelamar per instansi"><table><thead><tr>
          ${statsColumns.map(column => `<th scope="col" class="${column.key === 'instansi' ? '' : 'num'}"><button type="button" class="stats-heading" data-sort="${column.key}">${column.label}<span class="stats-sort-indicator">${icon('sort')}</span></button></th>`).join('')}
        </tr></thead><tbody></tbody></table></div>
        <p class="source" id="stats-source"></p>
      </div>`;
    snapshots.forEach((snapshot,index) => $('#snapshot').add(new Option(snapshot.as_of_label, index)));
    $('#snapshot').addEventListener('change',renderStats);
    $('#stats-sort').addEventListener('change',event => {
      statsDirection = statsColumns.find(column => column.key === event.target.value).direction;
      renderStats();
    });
    $('#stats-search').addEventListener('input',renderStats);
    $('#stats-table thead').addEventListener('click',event => {
      const button = event.target.closest('[data-sort]');
      if (!button) return;
      const select = $('#stats-sort');
      const key = button.dataset.sort;
      statsDirection = select.value === key
        ? (statsDirection === 'ascending' ? 'descending' : 'ascending')
        : statsColumns.find(column => column.key === key).direction;
      select.value = key;
      refreshSearchableSelect(select);
      renderStats();
    });
    view.querySelectorAll('select').forEach(enhanceSearchableSelect);
  }
  const snapshot = snapshots[Number($('#snapshot').value)];
  const seats = new Map();
  for (const record of records) {
    if (record.jenis_formasi === 'UMUM') seats.set(record.instansi,(seats.get(record.instansi) || 0) + record.jumlah);
  }
  const sort = $('#stats-sort').value;
  const query = normal($('#stats-search').value).trim();
  const rows = snapshot.agencies.filter(agency => seats.has(agency.instansi) && normal(agency.instansi).includes(query)).map(agency => {
    const ilkom = seats.get(agency.instansi);
    const all = catalog.agency_capacity?.[agency.instansi];
    return {...agency, ilkom, all, proxy:agency.submit / ilkom, macro:all ? agency.submit / all : null,
      completion:agency.pelamar ? agency.submit / agency.pelamar * 100 : null};
  }).sort((a,b) => compareStats(a,b,sort));
  for (const button of view.querySelectorAll('[data-sort]')) {
    const head = button.closest('th');
    const indicator = button.querySelector('.stats-sort-indicator');
    const direction = button.dataset.sort === sort ? statsDirection : '';
    if (direction) head.setAttribute('aria-sort',direction);
    else head.removeAttribute('aria-sort');
    indicator.innerHTML = icon(direction ? 'chevron' : 'sort');
  }
  $('#stats-table tbody').innerHTML = rows.map(row => `<tr>${statsColumns.map(({key}) => {
    if (key === 'instansi') return `<td>${escapeHtml(row.instansi)}</td>`;
    const value = row[key];
    return `<td class="num">${Number.isFinite(value) ? quantity(value) + (key === 'completion' ? '%' : '') : '—'}</td>`;
  }).join('')}</tr>`).join('') || `<tr><td colspan="${statsColumns.length}">Instansi tidak ditemukan.</td></tr>`;
  $('#stats-source').innerHTML = `${officialLink(snapshot.source_url,snapshot.source)} · ${escapeHtml(snapshot.as_of_label)}`;
}

function renderDocuments() {
  const view = $('#dokumen');
  view.innerHTML = `<div class="intro"><h1>Dokumen <em>seleksi</em></h1><p>Pengumuman instansi, jadwal, dan dasar hukum CPNS 2026.</p></div>
    <label class="field">Cari instansi atau dokumen<input type="search" id="doc-search" placeholder="Contoh Kejaksaan"></label><div class="document-layout"><ul class="doclist" id="doc-list"></ul><section id="doc-preview" hidden aria-label="Pratinjau dokumen"></section></div>
    <section class="agency-directory"><h2>Ringkasan seleksi per instansi</h2><div id="agency-directory"></div></section>`;
  const activeAgencies = new Set(records.map(record => record.instansi));
  const names = new Set([...activeAgencies].map(normal));
  const docs = [
    {name:'KepmenPANRB No. 674 Tahun 2026 · mekanisme dan ambang batas SKD',url:official.selection},
    {name:'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026 · jadwal seleksi',url:references.schedule_url},
    {name:'Pengumuman resmi Kejaksaan RI · CPNS 2026',url:official.prosecutor},
    {name:'Portal rekrutmen Mahkamah Agung · CPNS 2026',url:official.court},
    ...references.docs.filter(item => names.has(normal(item.instansi))),
  ];
  function refresh() {
    const query = normal($('#doc-search').value);
    $('#agency-directory').innerHTML = agencyNotes.archive(query,activeAgencies);
    const items = docs.filter(item => normal(`${item.name} ${item.instansi || ''}`).includes(query));
    $('#doc-list').innerHTML = items.length ? items.map(item => {
      const previewable = /drive\.google\.com\/file\/d\//.test(item.url) || /\.pdf(?:$|#)/i.test(item.url);
      return `<li>${icon('file')} ${officialLink(item.url,item.name)} ${previewable ? `<button class="text-button" type="button" data-doc="${docs.indexOf(item)}">Pratinjau</button>` : ''}</li>`;
    }).join('') : '<li>Dokumen tidak ditemukan.</li>';
  }
  $('#doc-search').addEventListener('input',refresh);
  $('#doc-list').addEventListener('click', event => {
    const button = event.target.closest('[data-doc]');
    if (!button) return;
    const item = docs[Number(button.dataset.doc)];
    const url = item.url.replace(/(drive\.google\.com\/file\/d\/[^/]+)\/view$/, '$1/preview');
    const preview = $('#doc-preview');
    preview.hidden = false;
    preview.innerHTML = `<div class="document-head">${officialLink(item.url,item.name)} <button class="outline" type="button" data-clear-doc>Tutup</button></div><iframe title="${escapeHtml(item.name)}" src="${escapeHtml(url)}" referrerpolicy="no-referrer"></iframe>`;
    preview.querySelector('button').focus();
    preview.scrollIntoView({block:'nearest'});
  });
  $('#doc-preview').addEventListener('click', event => {
    if (!event.target.closest('[data-clear-doc]')) return;
    $('#doc-preview').hidden = true;
    $('#doc-preview').replaceChildren();
    $('#doc-search').focus();
  });
  refresh();
}

const scheduleMonths = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

function registrationStatus(stage) {
  const span = /^(\d{1,2}) (\w{3}) s\.d\. (\d{1,2}) (\w{3}) (\d{4})$/.exec(stage?.dates);
  if (!span) return '';
  const [,startDay,startMonth,endDay,endMonth,year] = span;
  const day = 86400000;
  const opening = Date.UTC(Number(year), scheduleMonths.indexOf(startMonth), Number(startDay));
  const closing = Date.UTC(Number(year), scheduleMonths.indexOf(endMonth), Number(endDay));
  const now = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format();
  const today = Date.parse(now + 'T00:00:00Z');
  const remaining = (closing - today) / day;
  const status = today < opening ? 'Pendaftaran belum dibuka'
    : remaining > 0 ? `${quantity(remaining)} hari menuju batas pendaftaran`
    : remaining === 0 ? 'Hari terakhir pendaftaran' : 'Masa pendaftaran telah berakhir';
  return `<div class="schedule-status">${icon('calendar')} <div><strong>${status}</strong><div class="muted">${escapeHtml(stage.dates)} · WIB</div></div></div>`;
}

function renderSchedule() {
  const schedule = references.schedule;
  $('#jadwal').innerHTML = `<div class="intro"><h1>Jadwal <em>seleksi</em></h1><p>Rencana nasional dari pengumuman sampai usul penetapan NIP. Cek pengumuman instansi untuk penyesuaian.</p></div>
    ${registrationStatus(schedule.find(entry => entry.no === 2))}
    <p>${officialLink(references.schedule_url,'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026')}</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Tahap</th><th scope="col">Jadwal</th></tr></thead><tbody>
    ${schedule.map(entry => `<tr><td>${escapeHtml(entry.name)}</td><td>${escapeHtml(entry.dates)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

function route() {
  const hash = location.hash.slice(1);
  const current = views.includes(hash) ? hash : 'formasi';
  document.querySelectorAll('[data-view]').forEach(view => {view.hidden = view.id !== current;});
  document.querySelectorAll('.header nav a').forEach(link => {
    if (link.hash === `#${current}`) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  $('#compare-tray').hidden = current !== 'formasi' || !selected.size;
  if (current !== 'formasi') window.scrollTo(0,0);
}

async function initialize() {
  const [data, sources, agencies, ...counts] = await Promise.all([
    load('formasi'), load('referensi'), load('instansi','search-agency-1'), load('pelamar-2026-12-04'), load('pelamar-langitcasn'),
  ]);
  catalog = data;
  references = sources;
  snapshots = counts;
  agencyNotes = createAgencyNotes(agencies,escapeHtml,officialLink,list);
  try {
    const logos = await fetch('assets/logos/index.json');
    if (logos.ok) agencyLogos = await logos.json();
  } catch { /* neutral agency icon remains available */ }
  records = catalog.records.map(record => ({
    ...record, balance:record.jumlah >= record.pendidikan_list.length ? 'wide' : record.jumlah >= record.pendidikan_list.length / 2 ? 'medium' : 'tight',
    career:careerOf(record), language:languageOf(record), selection:selectionOf(record,references.docs),
  }));
  byId = new Map(records.map(record => [record.id,record]));
  selected = new Set(saved('ilkom-compare',[]).filter(id => byId.has(id)).slice(0,4));
  search = createExplorerSearch(records,agencies,matches,record => selected.has(record.id));
  const profile = saved('ilkom-filters',{jalur:'UMUM'});
  applyFilters(profile);
  document.querySelectorAll('#filters select, #sort').forEach(enhanceSearchableSelect);
  renderRegions();
  updateProfileButtons();
  $('#save-profile').addEventListener('click', () => {
    save('ilkom-profile', currentFilters());
    updateProfileButtons('Profil disimpan.');
  });
  $('#apply-profile').addEventListener('click', () => {
    applyFilters(saved('ilkom-profile', {jalur:'UMUM'}));
    renderResults();
    updateProfileButtons('Profil diterapkan.');
  });
  $('#clear-profile').addEventListener('click', () => {
    save('ilkom-profile', null);
    updateProfileButtons('Profil dihapus.');
  });
  $('#export-results').addEventListener('click', exportResults);
  $('#compare-open').addEventListener('click', openCompare);
  $('#source').textContent = `${quantity(records.length)} formasi dari ${quantity(catalog.records_scanned)} entri sumber`;
  form.addEventListener('input',event => {
    if (event.target.id === 'provinsi') cityOptions($('#kota').value);
    renderResults();
  });
  form.addEventListener('reset',() => requestAnimationFrame(() => {
    $('#search').value = '';
    $('#sort').value = 'quota';
    setSelectedProvinces([]);
    cityOptions();
    refreshFormDropdowns();
    renderResults();
  }));
  wireSearch();
  $('#sort').addEventListener('change',() => renderResults());
  $('#more').addEventListener('click',() => {
    visible += pageSize;
    renderResults(false);
  });
  $('#results').addEventListener('click',event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.id) showDetail(byId.get(button.dataset.id));
    if (button.dataset.pick) editSelection(button.dataset.pick,button);
    if (button.dataset.relax !== undefined) {
      const item = relaxations[Number(button.dataset.relax)];
      const filters = currentFilters();
      if (item.key) filters[item.key] = Array.isArray(filters[item.key]) ? [] : '';
      applyFilters({...filters,search:item.query});
      renderResults();
      $('#count').focus();
    }
  });
  $('#filter-toggle').addEventListener('click',event => {
    const button = event.currentTarget;
    const expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', !expanded);
    button.innerHTML = `${icon('filter')} ${expanded ? 'Tampilkan filter' : 'Sembunyikan filter'}`;
  });
  $('#compare-toggle').addEventListener('click',openCompare);
  dialog.querySelector('.close').addEventListener('click',() => dialog.close());
  content.addEventListener('click',event => {
    if (event.target.closest('[data-close]')) dialog.close();
    const button = event.target.closest('button');
    if (button?.dataset.id) showDetail(byId.get(button.dataset.id));
    if (button?.dataset.remove) {
      editSelection(button.dataset.remove);
      renderResults(false);
      openCompare();
    }
  });
  renderResults();
  renderStats();
  renderDocuments();
  renderSchedule();
  window.addEventListener('hashchange',route);
  route();
}

initialize().catch(error => {
  $('#source').textContent = 'Katalog gagal dimuat. Buka situs melalui server lokal dan muat ulang halaman.';
  $('#count').textContent = 'Data belum tersedia';
  $('#results').textContent = error.message;
  console.error(error);
});
