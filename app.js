import { createAgencyNotes } from './agency-notes.js?v=kemdiktisaintek-1';
import { createExplorerSearch, describeIntent } from './explorer-search.js?v=kemdiktisaintek-1';
import { enhanceSearchableSelect, refreshSearchableSelect } from './searchable-select.js?v=multi-region-1';
import { icon } from './icons.js?v=stats-sort-1';
import { mapPoint } from './regions.js';
import { law, chance, workload, pay, careerPath, exitRules } from './insight.js?v=analysis-1';
import { official, careerOf, languageOf, selectionOf, skdThreshold, allowanceOf } from './analysis.js?v=kemdiktisaintek-1';

const $ = (selector) => document.querySelector(selector);
const form = $('#filters');
const dialog = $('#detail');
const content = $('#detail-content');
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const rupiah = new Intl.NumberFormat('id-ID', { style:'currency', currency:'IDR', maximumFractionDigits:0 });
const officialLink = (url, name) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
const views = ['formasi', 'pelamar', 'dokumen', 'jadwal'];
const pageSize = 24;
let catalog, references, snapshots, records, byId, selected, search, agencyNotes, agencyInfo;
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
  detailOrder = result.map(record => record.id);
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

const detailTabs = [
  ['data','Data BKN'], ['roadmap','Roadmap tes'], ['peluang','Peluang'], ['karir','Karier dan gaji'],
  ['tunjangan','Tunjangan'], ['beban','Beban kerja'], ['exit','Exit dan ikatan'],
];
let detailOrder = [];

function agencyStats(record) {
  const snapshot = snapshots[0];
  const row = snapshot?.agencies.find(agency => agency.instansi === record.instansi);
  const seats = catalog.agency_capacity?.[record.instansi];
  if (!row || !seats) return null;
  return {...row, seats, ratio:row.submit / seats, label:snapshot.as_of_label, source:snapshot.source_url};
}

function stageDate(info, pattern) {
  const own = info?.jadwal?.find(row => pattern.test(row.kegiatan));
  if (own) return own.waktu;
  return references.schedule?.find(row => pattern.test(row.name))?.dates || '';
}

function scoreBadge(score, label, suffix = '') {
  return `<span class="score"><strong>${quantity(score)}${suffix}</strong> ${escapeHtml(label)}</span>`;
}

function factorTable(factors, total, totalLabel) {
  return `<div class="table-wrap"><table class="factors"><tbody>${factors.map(f => `<tr><td>${escapeHtml(f.label)}</td><td class="num ${f.points > 0 ? 'up' : f.points < 0 ? 'down' : ''}">${f.points > 0 ? '+' : ''}${quantity(f.points)}</td></tr>`).join('')}
    <tr class="total"><th scope="row">${totalLabel}</th><td class="num">${quantity(total)}</td></tr></tbody></table></div>`;
}

function roadmapSection(record, info) {
  const ls = record.language, sk = record.selection, odds = record.odds;
  const weights = info?.bobot;
  const parts = weights?.rincian_skb?.length ? weights.rincian_skb.map(part => `${part.komponen}${part.bobot != null ? ' ' + part.bobot + '%' : ''}`) : [];
  const steps = [
    ['Seleksi administrasi', stageDate(info,/^seleksi administrasi/i), `Verifikasi ${quantity((record.persyaratan || []).length)} dokumen yang tercantum di SSCASN. Pelamar yang tidak memenuhi syarat dapat menyanggah dalam masa sanggah.`],
    ['SKD CAT BKN, bobot 40%', stageDate(info,/pelaksanaan skd|^pelaksanaan seleksi kompetensi dasar/i), `TWK, TIU, dan TKP. Ambang jalur ${record.jenis_formasi.toLowerCase()}: ${skdThreshold(record.jenis_formasi) || 'lihat Kepmen PANRB 674/2026'}. Peserta yang lolos ambang dan masuk peringkat 3 kali kuota, yaitu ${quantity(odds.skbSeats)} orang untuk formasi ini, lanjut ke SKB.`],
  ];
  if (ls.type === 'post' || ls.type === 'admin') steps.push([ls.type === 'post' ? 'Unggah sertifikat bahasa setelah SKD' : 'Sertifikat bahasa saat mendaftar', '', ls.text]);
  steps.push([`SKB, bobot 60%. ${sk.label}`, stageDate(info,/pelaksanaan skb/i), sk.text + (parts.length ? ` Komponen menurut pengumuman: ${parts.join(', ')}.` : '')]);
  steps.push(['Integrasi nilai, sanggah, DRH, dan NIP', stageDate(info,/^pengumuman (kelulusan|hasil akhir|hasil integrasi)|pengumuman kelulusan/i), 'Nilai akhir = 40% SKD + 60% SKB. Peringkat terbaik sesuai kuota lanjut ke masa sanggah, pengisian DRH, dan usul penetapan NIP.']);
  return `<ol class="roadmap">${steps.map(([title,date,text]) => `<li><div class="roadmap-head"><strong>${escapeHtml(title)}</strong>${date ? `<span class="muted">${escapeHtml(date)}</span>` : ''}</div><p>${escapeHtml(text)}</p></li>`).join('')}</ol>
    <p class="muted">${officialLink(law.selection,'Kepmen PANRB 674/2026')} · ${officialLink(sk.url,'Pengumuman atau sumber SKB')}${info ? ' · Jadwal dari pengumuman instansi' : ' · Jadwal nasional BKN'}</p>`;
}

function chanceSection(record) {
  const odds = record.odds, stats = agencyStats(record);
  return `${scoreBadge(odds.score,odds.label,'%')}
    <p>Skor ini estimasi heuristik dari struktur formasi. BKN tidak memublikasikan jumlah pelamar per formasi, sehingga skor ini bukan peluang lolos.</p>
    ${factorTable(odds.factors.map(f => f),odds.score,'Skor (dasar 50, batas 5–95)')}
    <form class="simulate" data-simulate="${escapeHtml(record.id)}"><label class="field">Jumlah pelamar formasi ini, jika Anda mengetahuinya<input type="number" min="1" name="applicants" placeholder="Contoh 45" required></label><button class="outline" type="submit">Hitung</button><p class="muted" role="status" data-simulate-result></p></form>
    ${stats ? `<h4>Pelamar instansi per ${escapeHtml(stats.label)}</h4>
      <dl class="facts"><div><dt>Pelamar</dt><dd>${quantity(stats.pelamar)}</dd></div><div><dt>Sudah submit</dt><dd>${quantity(stats.submit)} (${quantity(stats.submit / stats.pelamar * 100)}%)</dd></div><div><dt>Submit per kursi instansi</dt><dd>${quantity(stats.ratio)} × (${quantity(stats.seats)} kursi)</dd></div></dl>
      <p class="muted">Angka tingkat instansi untuk semua jabatan, bukan pelamar jabatan ini. ${officialLink(stats.source,'Sumber infografik')} · <a href="#pelamar" data-close>Bandingkan instansi</a></p>` : '<p class="muted">Statistik pelamar untuk instansi ini belum tersedia.</p>'}`;
}

function careerSection(record) {
  const c = record.career, path = careerPath(record,c), money0 = pay(record);
  const rows = path.steps.map(step => `<tr><td>Tahun ${step.year}${step.year === 0 ? ' (CPNS 80%)' : ''}</td><td>${step.grade}</td><td class="num">${money(step.year === 0 ? Math.round(step.base * .8) : step.base)}</td></tr>`).join('');
  return `<p><strong>${escapeHtml(c.label)}</strong></p>${c.ladder.length ? list(c.ladder) : ''}<p>${escapeHtml(c.text)} ${officialLink(c.url,'Dasar aturan')}</p>
    ${path.implementer ? '<p>Jabatan pelaksana lulusan S-1 masuk pada III/a dan umumnya berhenti di III/d. Untuk naik ke golongan IV, pegawai perlu pindah ke jabatan fungsional melalui uji kompetensi atau promosi jabatan struktural, sesuai kebutuhan instansi.</p>' : ''}
    <h4>Proyeksi gaji pokok jika naik pangkat reguler tiap 4 tahun</h4>
    <div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Golongan</th><th class="num">Gaji pokok awal golongan</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted">Estimasi berdasarkan ${officialLink(law.salary,'PP 5/2024')}. Kenaikan berkala tiap 2 tahun menambah gaji pokok di dalam golongan yang sama. Puncak ${path.peak} memerlukan angka kredit, kinerja, dan formasi jenjang yang tersedia.</p>
    <p>Penghasilan SSCASN ${escapeHtml(finance(record))}. ${money0.extra ? `Selisih di atas gaji pokok, ${money(money0.extra[0])}–${money(money0.extra[1])}, umumnya berasal dari tukin atau tunjangan jabatan. Komponen ini mengikuti kelas jabatan, sehingga naik tajam hanya jika kelas jabatan naik.` : ''}</p>`;
}

function allowanceSection(record) {
  const p = pay(record), allowance = allowanceOf(record);
  const rows = [
    [`Gaji pokok ${p.entry} (PP 5/2024)`, `${money(p.base)} / bulan`, `Selama CPNS dibayar 80%: ${money(p.probationBase)}.`],
    ['Tukin dan tunjangan jabatan (estimasi)', p.extra ? `${money(p.extra[0])} – ${money(p.extra[1])}` : 'Tidak tercantum', 'Selisih rentang penghasilan SSCASN dengan gaji pokok. Rinciannya mengikuti aturan instansi.'],
    ...(allowance ? [['Tunjangan jabatan fungsional', `${money(allowance.amount)} / bulan`, 'Diterima setelah diangkat penuh dalam jabatan.']] : []),
    ['Uang makan golongan III', `${money(p.mealPerDay)} / hari`, `Sekitar ${money(p.meal)} per bulan untuk ${22} hari kerja, atau ${money(p.mealNet)} setelah PPh 5%. Tidak dibayar saat cuti atau dinas luar.`],
    ['Tunjangan suami atau istri', `${money(p.spouse)} / bulan`, '10% gaji pokok. Jika pasangan sama-sama ASN, hanya dibayar kepada salah satu.'],
    ['Tunjangan anak', `${money(p.child)} / anak`, '2% gaji pokok per anak, paling banyak 2 anak.'],
    ['Tunjangan beras', `${money(p.rice)} / jiwa`, '10 kg per jiwa dengan harga Rp7.242/kg, untuk pegawai, pasangan, dan paling banyak 2 anak.'],
    ['THR dan gaji ke-13', '2 kali setahun', 'Dibayar pada dua waktu terpisah. Komponennya gaji pokok, tunjangan melekat, dan tukin sesuai PP tahun berjalan, tanpa uang makan.'],
  ];
  return `<div class="table-wrap"><table class="allowances"><tbody>${rows.map(([name,value,note]) => `<tr><th scope="row">${escapeHtml(name)}<span class="muted">${escapeHtml(note)}</span></th><td class="num">${escapeHtml(value)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">${officialLink(law.salary,'PP 5/2024')} · ${officialLink(law.probation,'Gaji pokok CPNS 80%')} · ${officialLink(law.meal,'PMK 39/2024 standar biaya masukan')}. Tunjangan keluarga dan beras dihitung dari gaji pokok PNS penuh.</p>`;
}

function workloadSection(record) {
  const w = record.work;
  return `${scoreBadge(w.score,w.label,' / 100')}
    <p>Skor ini estimasi heuristik dari nama jabatan, instansi, dan lokasi penempatan. Beban nyata bergantung pada unit kerja dan pimpinan.</p>
    ${factorTable(w.factors,w.score,'Skor beban kerja')}
    <dl class="facts"><div><dt>Jam kerja</dt><dd>07.30–16.00 pada hari kerja, sesuai ketentuan instansi</dd></div><div><dt>Mobilitas</dt><dd>${w.field ? 'Ada kegiatan lapangan atau dinas luar' : 'Sebagian besar di kantor'}</dd></div><div><dt>Penempatan</dt><dd>${escapeHtml(record.region?.provinsi || 'Tidak tercantum')}</dd></div></dl>
    <p class="muted">Acuan jam kerja: Perpres 21/2023 tentang hari kerja dan jam kerja ASN, 37,5 jam per minggu.</p>`;
}

function exitSection(record, info) {
  const rules = exitRules(info);
  const docs = references.docs.filter(item => item.instansi === record.instansi);
  return `${rules.length ? `<h4>Ketentuan ${escapeHtml(record.instansi)}</h4>${list(rules)}` : '<p>Ringkasan pengumuman instansi ini belum memuat ketentuan khusus tentang pengunduran diri atau ikatan dinas. Periksa pengumuman resmi.</p>'}
    <h4>Aturan nasional</h4>
    <ul><li><strong>Larangan melamar 2 tahun.</strong> Peserta yang mengundurkan diri setelah lulus tahap akhir atau setelah mendapat NIP tidak boleh melamar CASN pada 2 tahun anggaran berikutnya (PermenPANRB 6/2024).</li>
    <li><strong>Masa pengabdian minimal 5 tahun.</strong> CPNS tidak boleh pindah instansi sebelum 5 tahun sejak diangkat. Pengajuan pindah sebelum waktunya dianggap mengundurkan diri.</li>
    <li><strong>Sanksi kecurangan.</strong> Pelamar yang memberi keterangan tidak benar dapat digugurkan, termasuk setelah pengumuman akhir.</li></ul>
    ${agencyNotes.forRecord(record)}
    ${docs.length ? `<p>${docs.map(doc => officialLink(doc.url,doc.name)).join(' · ')}</p>` : ''}
    <p class="muted">${officialLink(official.sscasn,'Daftar formasi resmi SSCASN')} · Kode ${escapeHtml(record.jabatan_kode || '—')}</p>`;
}

function showDetail(record) {
  const info = agencyInfo.get(record.instansi);
  const index = detailOrder.indexOf(record.id);
  const requirements = (record.persyaratan || []).filter(item => item.nama);
  const facts = [
    ['Jalur', record.jenis_formasi], ['Kuota', `${quantity(record.jumlah)} kursi`],
    ['Usia', record.usia_min && record.usia_max ? `${record.usia_min}–${record.usia_max} tahun` : 'Tidak tercantum'],
    ['Penghasilan', finance(record)], ['STR', record.is_butuh_str ? 'Tercantum pada formasi' : 'Tidak ditandai'],
  ];
  $('#detail-pager').innerHTML = index >= 0 ? `<button type="button" class="outline" data-step="-1" aria-label="Formasi sebelumnya" ${index === 0 ? 'disabled' : ''}>${icon('angle')}<span class="pager-label"> Sebelumnya</span></button><span class="muted">${quantity(index + 1)} / ${quantity(detailOrder.length)}</span><button type="button" class="outline" data-step="1" aria-label="Formasi berikutnya" ${index === detailOrder.length - 1 ? 'disabled' : ''}><span class="pager-label">Berikutnya </span>${icon('arrow')}</button>` : '';
  const block = (id, title, body) => `<section class="detail-section" id="detail-${id}" data-tab="${id}"><h3>${title}</h3>${body}</section>`;
  content.dataset.record = record.id;
  content.innerHTML = `<div class="detail-agency">${agencyMark(record.instansi)}<p class="agency">${escapeHtml(record.instansi)} · ${escapeHtml(record.jabatan_kode || '')}</p></div><h2 id="detail-title">${escapeHtml(record.nama_jabatan)}</h2>
    <p class="placement">${icon('pin')} ${escapeHtml(record.lokasi_raw)}</p>
    <div class="tags">${[['screen',record.selection.label],['speech',record.language.label],['trend',`Peluang ${record.odds.label.toLowerCase()} ${record.odds.score}%`],['briefcase',`Beban ${record.work.label.toLowerCase()} ${record.work.score}/100`]].map(([name,text]) => `<span class="tag">${icon(name)} ${escapeHtml(text)}</span>`).join('')}</div>
    <nav class="detail-tabs" aria-label="Bagian detail formasi">${detailTabs.map(([id,label],i) => `<button type="button" data-jump="${id}" ${i === 0 ? 'aria-current="true"' : ''}>${label}</button>`).join('')}</nav>
    ${block('data','Data resmi SSCASN', `<dl class="facts">${facts.map(([name,value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
      <h4>Kualifikasi pendidikan (${quantity(record.pendidikan_list.length)})</h4><ul class="degrees">${record.pendidikan_list.map(item => `<li${/^S-1 ILMU KOMPUTER$/i.test(item) ? ' class="match"' : ''}>${escapeHtml(item)}</li>`).join('')}</ul>
      <h4>Deskripsi pekerjaan</h4><p>${escapeHtml(record.jobdesc || 'Uraian tugas belum tercantum.')}</p>
      <h4>Persyaratan administrasi (${quantity(requirements.length)})</h4>${requirements.length ? `<ol>${requirements.map(item => `<li>${escapeHtml(item.nama)} <span class="tag ${item.mandatory === false ? '' : 'amber'}">${escapeHtml(item.mandatory === false ? 'Opsional' : item.wajib_label || 'Wajib')}</span></li>`).join('')}</ol>` : '<p>Belum tercantum.</p>'}`)}
    ${block('roadmap','Roadmap seleksi', roadmapSection(record,info))}
    ${block('peluang','Analisis peluang', chanceSection(record))}
    ${block('karir','Karier dan proyeksi gaji', careerSection(record))}
    ${block('tunjangan','Gaji pokok dan tunjangan', allowanceSection(record))}
    ${block('beban','Pola kerja dan beban', workloadSection(record))}
    ${block('exit','Exit, ikatan dinas, dan aturan instansi', exitSection(record,info))}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function setActiveTab(id) {
  content.querySelectorAll('[data-jump]').forEach(button => button.toggleAttribute('aria-current', button.dataset.jump === id));
}

function openCompare() {
  const items = [...selected].map(id => byId.get(id));
  $('#detail-pager').innerHTML = '';
  delete content.dataset.record;
  content.innerHTML = `<h2 id="detail-title">Bandingkan formasi</h2>${items.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Aspek</th>${items.map(item => `<th scope="col">${escapeHtml(item.nama_jabatan)}</th>`).join('')}</tr></thead><tbody>
    ${[['Instansi',r=>r.instansi],['Penempatan',r=>r.lokasi_raw],['Jalur',r=>r.jenis_formasi],['Kuota',r=>quantity(r.jumlah)],['Jurusan yang diterima',r=>quantity(r.pendidikan_list.length)],['Penghasilan SSCASN',finance],['Bahasa',r=>r.language.label],['SKB',r=>r.selection.label],['Jenjang',r=>r.career.label],['Skor peluang',r=>`${r.odds.score}% · ${r.odds.label}`],['Skor beban kerja',r=>`${r.work.score}/100 · ${r.work.label}`]]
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
    load('formasi'), load('referensi'), load('instansi','kemdiktisaintek-1'), load('pelamar-2026-12-08'), load('pelamar-2026-12-04'), load('pelamar-langitcasn'),
  ]);
  catalog = data;
  references = sources;
  snapshots = counts;
  agencyNotes = createAgencyNotes(agencies,escapeHtml,officialLink,list);
  agencyInfo = new Map(agencies.filter(item => item.instansi).map(item => [item.instansi,item]));
  try {
    const logos = await fetch('assets/logos/index.json');
    if (logos.ok) agencyLogos = await logos.json();
  } catch { /* neutral agency icon remains available */ }
  records = catalog.records.map(record => ({
    ...record, balance:record.jumlah >= record.pendidikan_list.length ? 'wide' : record.jumlah >= record.pendidikan_list.length / 2 ? 'medium' : 'tight',
    career:careerOf(record), language:languageOf(record), selection:selectionOf(record,references.docs),
  }));
  for (const record of records) {
    record.odds = chance(record,agencyStats(record));
    record.work = workload(record);
  }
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
  $('#detail-pager').addEventListener('click',event => {
    const step = Number(event.target.closest('[data-step]')?.dataset.step);
    const next = detailOrder[detailOrder.indexOf(content.dataset.record) + step];
    if (step && next) showDetail(byId.get(next));
  });
  dialog.addEventListener('scroll',() => {
    const top = dialog.querySelector('.detail-tabs')?.getBoundingClientRect().bottom ?? 0;
    const current = [...content.querySelectorAll('[data-tab]')].filter(part => part.getBoundingClientRect().top <= top + 24).pop();
    if (current) setActiveTab(current.dataset.tab);
  },{passive:true});
  content.addEventListener('submit',event => {
    const simulate = event.target.closest('[data-simulate]');
    if (!simulate) return;
    event.preventDefault();
    const record = byId.get(simulate.dataset.simulate);
    const applicants = Number(simulate.elements.applicants.value);
    if (!(applicants > 0)) return;
    const share = Math.min(100,record.jumlah / applicants * 100);
    simulate.querySelector('[data-simulate-result]').textContent = applicants <= record.jumlah
      ? `${quantity(applicants)} pelamar untuk ${quantity(record.jumlah)} kursi. Jumlah pelamar tidak melebihi kursi, sehingga kelulusan bergantung pada ambang batas SKD dan SKB, bukan persaingan peringkat.`
      : `${quantity(applicants)} pelamar untuk ${quantity(record.jumlah)} kursi: 1 kursi diperebutkan ${quantity(applicants / record.jumlah)} orang. Jika semua pelamar setara, peluang kasar ${quantity(share)}%. ${applicants > record.jumlah * 3 ? `Hanya ${quantity(record.jumlah * 3)} peserta terbaik yang lanjut ke SKB.` : 'Semua pelamar yang lolos ambang SKD dapat lanjut ke SKB.'}`;
  });
  content.addEventListener('click',event => {
    if (event.target.closest('[data-close]')) dialog.close();
    const jump = event.target.closest('[data-jump]');
    if (jump) {
      content.querySelector(`#detail-${jump.dataset.jump}`)?.scrollIntoView({block:'start'});
      setActiveTab(jump.dataset.jump);
    }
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
