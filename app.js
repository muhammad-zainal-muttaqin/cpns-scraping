import { icon } from './icons.js';

const mods = {};
const loadAnalysis = () => mods.analysis ??= import('./analysis.js');
const loadInsight = () => mods.insight ??= import('./insight.js');
const loadRegionsMod = () => mods.regions ??= import('./regions.js');
const loadSelectMod = () => mods.select ??= import('./searchable-select.js');
const loadSearchMod = () => mods.search ??= import('./explorer-search.js');
const loadNotesMod = () => mods.notes ??= import('./agency-notes.js');
const loadDetailMod = () => mods.detail ??= import('./detail.js');

let analysisMod, insightMod, selectMod, searchMod, detailMod;

const $ = (selector) => document.querySelector(selector);
const form = $('#filters');
const dialog = $('#detail');
const content = $('#detail-content');
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const rupiah = new Intl.NumberFormat('id-ID', { style:'currency', currency:'IDR', maximumFractionDigits:0 });
const officialLink = (url, name) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
const views = ['formasi', 'semua', 'pelamar', 'dokumen', 'jadwal'];
// #formasi and #semua are the same Jelajah page; the hash only picks the dataset.
const sectionOf = view => (view === 'semua' ? 'formasi' : view);
const pageSize = 24;

let catalog, references, snapshots, records, ilkomRecords, allRecords, scope = 'ilkom', byId, selected = new Set(), search, agencyNotes, agencyInfo, agenciesData;
let relaxations = [];
let visible = pageSize;
let agencyLogos = {};
let lastResult = [];
let renderedCount = 0;
let lastRegionKey = null;
let regionButtons = [];
let umumSeats = null;
let snapshotMaps = null;
let detailOrder = [];
let detailSections = [];
let detailTabButtons = [];
let activeDetailTab = '';
let detailScrollRaf = 0;
let saveFiltersTimer = 0;
let pendingFiltersToSave = null;
const initializedViews = new Set();
const loaders = {};

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });

const ESC_MAP = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ESC_MAP[ch]);
}
const quantity = (value) => number.format(value);
const money = (value) => rupiah.format(value);
const normal = (value) => String(value ?? '').toLocaleLowerCase('id-ID');
const list = (items) => `<ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
const finance = (record) => {
  const {penghasilan_min:min, penghasilan_max:max} = record;
  if (min > 0 && max > 0) return min === max ? money(min) : `${money(min)} – ${money(max)}`;
  if (min > 0) return `Mulai ${money(min)}`;
  if (max > 0) return `Hingga ${money(max)}`;
  return 'Tidak dicantumkan SSCASN (lihat proyeksi THP)';
};
const saved = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private storage can be disabled */ }
}
function scheduleSaveFilters(filters) {
  pendingFiltersToSave = filters;
  clearTimeout(saveFiltersTimer);
  saveFiltersTimer = setTimeout(() => {
    if (pendingFiltersToSave) { save('ilkom-filters', pendingFiltersToSave); pendingFiltersToSave = null; }
  }, 250);
}
window.addEventListener('pagehide', () => {
  if (pendingFiltersToSave) { save('ilkom-filters', pendingFiltersToSave); pendingFiltersToSave = null; }
});

function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const button = $('#theme-toggle');
  button.setAttribute('aria-pressed', String(dark));
  button.setAttribute('aria-label', dark ? 'Mode terang' : 'Mode malam');
  button.innerHTML = icon(dark ? 'sun' : 'moon');
}
applyTheme(saved('ilkom-theme', null) === 'dark');
$('#theme-toggle').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  applyTheme(dark);
  save('ilkom-theme', dark ? 'dark' : 'light');
});

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status} · ${path}`);
  return response.json();
}

function hydrateCatalog(data) {
  if (data.v === 1 && data.tables) {
    const t = data.tables;
    const pendLists = t.pendidikan_lists.map(ids => ids.map(i => t.pendidikan[i]));
    return {
      ...data,
      records: data.records.map(r => ({
        id: r[0], jabatan_kode: r[1], nama_jabatan: t.jabatan[r[2]], instansi: t.instansi[r[3]],
        jenis_formasi: t.jenis[r[4]], jumlah: r[5], pendidikan_list: pendLists[r[6]],
        lokasi_raw: r[7], region: r[8] < 0 ? null : t.regions[r[8]],
        penghasilan_min: r[9], penghasilan_max: r[10], usia_min: r[11], usia_max: r[12],
        is_butuh_str: Boolean(r[13] & 1), is_disabilitas: Boolean(r[13] & 2),
        jobdesc: r[14] < 0 ? null : t.jobdescs[r[14]], persyaratan: t.persyaratan_lists[r[15]],
      })),
    };
  }
  return data;
}

const loadReferences = () => loaders.references ??= loadJson('data/referensi.json').then(d => (references = d));
const loadLogos = () => loaders.logos ??= fetch('assets/logos/index.json')
  .then(r => (r.ok ? r.json() : {})).catch(() => ({})).then(d => (agencyLogos = d));
const loadAgencies = () => loaders.agencies ??= Promise.all([loadJson('data/instansi.json'), loadNotesMod()]).then(([d, {createAgencyNotes}]) => {
  agenciesData = d;
  agencyNotes = createAgencyNotes(d, escapeHtml, officialLink, list);
  agencyInfo = new Map(d.filter(item => item.instansi).map(item => [item.instansi, item]));
  return d;
});
const loadSnapshots = () => loaders.snapshots ??= Promise.all([
  loadJson('data/pelamar-2026-12-08.json'),
  loadJson('data/pelamar-2026-12-04.json'),
  loadJson('data/pelamar-langitcasn.json'),
]).then(counts => {
  snapshots = counts;
  snapshotMaps = counts.map(s => new Map(s.agencies.map(a => [a.instansi, a])));
  return counts;
});
const loadCatalog = () => loaders.catalog ??= Promise.all([
  loadJson('data/formasi-compact.json').catch(() => loadJson('data/formasi.json')),
  loadReferences(),
  loadAnalysis(),
]).then(([raw, sources, analysis]) => {
  analysisMod = analysis;
  catalog = hydrateCatalog(raw);
  records = ilkomRecords = catalog.records.map(record => enrichRecord(record, analysis, sources));
  byId = new Map(records.map(record => [record.id, record]));
  selected = new Set(saved('ilkom-compare', []).filter(id => byId.has(id)).slice(0, 4));
  return catalog;
});

// Every CPNS 2026 formasi, all jurusan. Loaded right after the Ilkom catalog, not on demand.
// Ilkom formasi keep their existing objects so selections and computed analysis are shared.
const loadAll = () => loaders.all ??= Promise.all([loadCatalog(), loadJson('data/semua/index.json')]).then(async ([, index]) => {
  const files = await Promise.all(index.agencies.map((_, i) => loadJson(`data/semua/${i}.json`)));
  allRecords = [];
  for (const raw of files) {
    for (const record of hydrateCatalog(raw).records) {
      const known = byId.get(record.id);
      allRecords.push(known || enrichRecord(record, analysisMod, references));
    }
  }
  for (const record of allRecords) byId.set(record.id, record);
  for (const id of saved('ilkom-compare', [])) if (byId.has(id) && selected.size < 4) selected.add(id);
  allJurusan = [...new Set(allRecords.flatMap(r => r.pendidikan_list))];
  return allRecords;
});
let allJurusan = [];

function enrichRecord(record, analysis, sources) {
  return {
    ...record,
    balance: record.jumlah >= record.pendidikan_list.length ? 'wide'
      : record.jumlah >= record.pendidikan_list.length / 2 ? 'medium' : 'tight',
    career: analysis.careerOf(record),
    language: analysis.languageOf(record),
    selection: analysis.selectionOf(record, sources.docs),
  };
}

function getUmumSeats() {
  if (umumSeats) return umumSeats;
  umumSeats = new Map();
  for (const r of ilkomRecords) {
    if (r.jenis_formasi === 'UMUM') umumSeats.set(r.instansi, (umumSeats.get(r.instansi) || 0) + r.jumlah);
  }
  return umumSeats;
}

function agencyStats(record) {
  const snapshot = snapshots?.[0];
  const row = snapshotMaps?.[0]?.get(record.instansi);
  const seats = catalog.agency_capacity?.[record.instansi];
  if (!row || !seats) return null;
  return {...row, seats, ratio: row.submit / seats, label: snapshot.as_of_label, source: snapshot.source_url};
}

function ensureInsight(record) {
  if (!record.odds) record.odds = insightMod.chance(record, agencyStats(record));
  if (!record.work) record.work = insightMod.workload(record);
  return record;
}

async function ensureSearchReady() {
  if (!searchMod || !agenciesData) {
    const [srch] = await Promise.all([loadSearchMod(), loadAgencies()]);
    searchMod = srch;
  }
  return getSearch();
}

async function ensureDetailReady() {
  if (!insightMod || !snapshots || !agencyInfo || !detailMod) {
    const [ins, , , det] = await Promise.all([loadInsight(), loadSnapshots(), loadAgencies(), loadDetailMod()]);
    insightMod = ins;
    detailMod = det;
  }
}

function getSearch() {
  return search ??= searchMod.createExplorerSearch(records, agenciesData || [], matches, record => selected.has(record.id));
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
  selectMod?.refreshSearchableSelect(select);
}

function options(element, values, any, preferred = '') {
  element.replaceChildren(new Option(any, ''));
  for (const name of [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'))) {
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
  selectMod?.refreshSearchableSelect(element);
}

function cityOptions(preferred = '') {
  const provinces = selectedProvinces();
  const provinceSet = provinces.length ? new Set(provinces) : null;
  options($('#kota'), records.filter(r => !provinceSet || provinceSet.has(r.region?.provinsi))
    .map(r => r.region?.kab_kota), 'Semua kabupaten / kota', preferred);
}

function formFilters() {
  return {...Object.fromEntries(new FormData(form)), provinsi: selectedProvinces()};
}

function currentFilters(base = formFilters()) {
  return {...base, search: $('#search').value, sort: $('#sort').value};
}

function compileFilters(filters) {
  if (filters._compiled) return filters;
  const provinces = normalizeList(filters.provinsi);
  return {
    ...filters,
    _compiled: true,
    _provinces: provinces.length ? new Set(provinces) : null,
    _kuotaOne: filters.kuota === 'one',
    _kuotaMin: filters.kuota === 'one' ? 0 : +filters.kuota || 0,
    _gajiMin: +filters.gaji || 0,
    _gajiMax: +filters.gajiMaks || 0,
    _usia: +filters.usia || 0,
    _jurusanMax: +filters.jurusan || 0,
  };
}

function matches(record, rawFilters) {
  const f = rawFilters._compiled ? rawFilters : compileFilters(rawFilters);
  if (f.prodi && scope === 'semua' && !record.pendidikan_list.includes(f.prodi)) return false;
  if (f.jalur && record.jenis_formasi !== f.jalur) return false;
  if (f.instansi && record.instansi !== f.instansi) return false;
  if (f._provinces && !f._provinces.has(record.region?.provinsi)) return false;
  if (f.kota && record.region?.kab_kota !== f.kota) return false;
  if (f._kuotaOne && record.jumlah !== 1) return false;
  if (f._kuotaMin && record.jumlah < f._kuotaMin) return false;
  if (f._gajiMin && !(record.penghasilan_min >= f._gajiMin)) return false;
  if (f._gajiMax && !(record.penghasilan_max > 0 && record.penghasilan_max <= f._gajiMax)) return false;
  if (f._usia && !(record.usia_min <= f._usia && record.usia_max >= f._usia)) return false;
  if (f.balance && f.balance !== record.balance) return false;
  if (f.underTenDegrees && record.pendidikan_list.length >= 10) return false;
  if (f._jurusanMax && record.pendidikan_list.length > f._jurusanMax) return false;
  if ((f.bahasa && f.bahasa !== record.language.type) || (f.nonLang && record.language.type !== 'none')) return false;
  if ((f.skb && f.skb !== record.selection.type) || (f.catOnly && record.selection.type !== 'cat')) return false;
  if (f.long && record.career.type !== 'principal' && record.career.type !== 'middle') return false;
  if (f.karier === 'functional') return record.career.type !== 'implementer';
  return !f.karier || record.career.type === f.karier;
}

const sorts = {
  quota: (a, b) => b.jumlah - a.jumlah,
  salary: (a, b) => (b.penghasilan_min || 0) - (a.penghasilan_min || 0),
  degrees: (a, b) => a.pendidikan_list.length - b.pendidikan_list.length,
  balance: (a, b) => (b.jumlah / b.pendidikan_list.length) - (a.jumlah / a.pendidikan_list.length),
  title: (a, b) => a.nama_jabatan.localeCompare(b.nama_jabatan, 'id'),
};

function applyFilters(profile) {
  for (const field of form.elements) {
    if (field.type === 'checkbox' || field.type === 'radio') field.checked = field.defaultChecked;
    if (field.type === 'number' || field.tagName === 'SELECT') field.value = '';
  }
  options($('#jalur'), records.map(r => r.jenis_formasi), 'Semua jalur', profile.jalur ?? 'UMUM');
  $('#jalur').querySelector('[value="UMUM"]')?.setAttribute('selected', '');
  $('#jalur').value = profile.jalur ?? 'UMUM';
  options($('#instansi'), records.map(r => r.instansi), 'Semua instansi', profile.instansi);
  options($('#provinsi'), records.map(r => r.region?.provinsi), 'Semua provinsi', profile.provinsi);
  if (scope === 'semua') options($('#prodi'), allJurusan, 'Semua jurusan', profile.prodi);
  cityOptions(profile.kota);
  for (const field of form.elements) {
    if (!field.name || !(field.name in profile) || ['jalur','instansi','provinsi','kota','prodi'].includes(field.name)) continue;
    if (field.type === 'radio') field.checked = field.value === String(profile[field.name]);
    else if (field.type === 'checkbox') field.checked = Boolean(profile[field.name]);
    else field.value = profile[field.name];
  }
  $('#search').value = profile.search || '';
  $('#sort').value = Object.hasOwn(sorts, profile.sort) ? profile.sort : 'quota';
  refreshFormDropdowns();
}

function refreshFormDropdowns() {
  if (!selectMod) return;
  document.querySelectorAll('#filters select, #sort').forEach(selectMod.refreshSearchableSelect);
}

function updateProfileButtons(status = '') {
  const profile = saved('ilkom-profile', null);
  $('#apply-profile').hidden = !profile;
  $('#clear-profile').hidden = !profile;
  $('#profile-status').textContent = status;
}

let regionsRendered = false;
async function ensureRegionsRendered() {
  if (regionsRendered) return;
  regionsRendered = true;
  const {mapPoint} = await loadRegionsMod();
  const regions = new Map();
  for (const record of records) {
    const {provinsi, provinsi_id} = record.region || {};
    if (!provinsi) continue;
    const region = regions.get(provinsi) || {id: provinsi_id, count: 0};
    region.count++;
    regions.set(provinsi, region);
  }
  const ordered = [...regions].sort(([a], [b]) => a.localeCompare(b, 'id'));
  $('#regions').innerHTML = ordered.map(([name, region]) =>
    `<button type="button" class="region-chip" data-region="${escapeHtml(name)}" aria-pressed="false"><span class="region-check">${icon('check')}</span>${escapeHtml(name)} <span class="region-count">${quantity(region.count)}</span></button>`
  ).join('');
  $('#region-map').innerHTML = `<img src="assets/indonesia.svg" alt="" width="576" height="224" loading="lazy">` + ordered.map(([name, region]) => {
    const point = mapPoint(region.id);
    if (!point) return '';
    return `<button type="button" class="map-point" style="--x:${point[0]}%;--y:${point[1]}%" data-region="${escapeHtml(name)}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}" aria-pressed="false"></button>`;
  }).join('');
  regionButtons = [...document.querySelectorAll('[data-region]')];
  lastRegionKey = null;
  updateRegionSelection(selectedProvinces());
}

function wireRegionPanel() {
  const panel = $('#region-panel');
  panel.addEventListener('toggle', () => { if (panel.open) ensureRegionsRendered(); });
  panel.addEventListener('click', event => {
    const name = event.target.closest('[data-region]')?.dataset.region;
    if (!name) return;
    const chosen = new Set(selectedProvinces());
    if (chosen.has(name)) chosen.delete(name);
    else chosen.add(name);
    setSelectedProvinces([...chosen]);
    cityOptions($('#kota').value);
    renderResults();
  });
  $('#clear-region').addEventListener('click', () => {
    setSelectedProvinces([]);
    cityOptions($('#kota').value);
    renderResults();
  });
}

function updateRegionSelection(provinces) {
  const key = provinces.join('\0');
  if (key === lastRegionKey) return;
  lastRegionKey = key;
  const chosen = new Set(provinces);
  $('#region-selected').textContent = !provinces.length
    ? 'Semua wilayah dipilih'
    : provinces.length <= 2
      ? provinces.join(', ')
      : `${quantity(provinces.length)} wilayah dipilih · ${provinces.slice(0, 2).join(', ')}, +${quantity(provinces.length - 2)}`;
  for (let i = 0; i < regionButtons.length; i++) {
    const btn = regionButtons[i];
    btn.setAttribute('aria-pressed', String(chosen.has(btn.dataset.region)));
  }
}

function exportResults() {
  const headers = ['Jabatan','Instansi','Penempatan','Jalur','Kuota','Jumlah jurusan','Penghasilan minimum','Penghasilan maksimum'];
  const rows = lastResult.map(r => [r.nama_jabatan, r.instansi, r.lokasi_raw, r.jenis_formasi, r.jumlah, r.pendidikan_list.length, r.penghasilan_min, r.penghasilan_max]);
  const cell = value => {
    const string = String(value ?? '');
    const safe = /^[\s]*[=+@-]/.test(string) && typeof value === 'string' ? "'" + string : string;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'formasi-ilkom.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function agencyMark(agency) {
  const asset = agencyLogos[agency];
  return `<span class="agency-mark">${asset ? `<img src="assets/logos/${escapeHtml(asset)}" alt="" width="36" height="36" loading="lazy" decoding="async">` : icon('building')}</span>`;
}

function card(record) {
  const id = escapeHtml(record.id);
  const title = escapeHtml(record.nama_jabatan);
  const picked = selected.has(record.id);
  const tags = [
    ['speech', record.language.label, record.language.type === 'post' || record.language.type === 'admin' ? 'amber' : ''],
    ['screen', record.selection.label, record.selection.type === 'cat' ? 'green' : ''],
    ['trend', record.career.label, record.career.type === 'principal' || record.career.type === 'middle' ? 'green' : ''],
  ];
  return `<article class="record"><div class="record-top">
    ${agencyMark(record.instansi)}<div class="record-heading"><p class="agency">${escapeHtml(record.instansi)}</p><h3>${title}</h3></div>
    <span class="spots">${icon('briefcase')} ${quantity(record.jumlah)} kursi</span></div>
    <p class="placement">${icon('pin')} <span>${escapeHtml(record.lokasi_raw)}</span></p>
    <div class="record-facts"><span class="pay">${icon('money')} ${escapeHtml(finance(record))}</span><span>${icon('cap')} ${quantity(record.pendidikan_list.length)} jurusan</span><span>${icon('list')} ${escapeHtml(record.jenis_formasi)}</span></div>
    <div class="tags">${tags.map(([symbol, label, tone]) => `<span class="tag ${tone}">${icon(symbol)} ${escapeHtml(label)}</span>`).join('')}</div>
    <div class="record-actions">
      <button class="outline" data-pick="${id}" aria-label="Bandingkan ${title}" aria-pressed="${picked}">${icon(picked ? 'check' : 'compare')} ${picked ? 'Dipilih' : 'Bandingkan'}</button>
      <button class="primary" data-id="${id}" aria-label="Detail ${title}">Lihat detail ${icon('arrow')}</button>
    </div></article>`;
}

function evaluation(query, compiled) {
  if (!query.trim()) {
    return {
      rows: records.filter(record => matches(record, compiled)),
      parsed: {terms: [], ignored: [], previews: []},
      intents: [],
    };
  }
  return getSearch().evaluate(query, compiled);
}

function searchFeedback(parsed, intents) {
  const fixes = parsed.terms.filter(term => term.near.length)
    .map(term => `${term.term} → ${term.near.slice(0, 2).join(', ')}`);
  const labels = [...new Set(intents.map(span => searchMod.describeIntent(span.entity)))];
  const hidden = !labels.length && !fixes.length && !parsed.ignored.length;
  $('#search-feedback').hidden = hidden;
  if (hidden) return;
  $('#search-intents').innerHTML = labels.map(label => `<span class="tag green">${icon('filter')} ${escapeHtml(label)}</span>`).join('');
  $('#search-notes').textContent = [
    fixes.length ? `Ejaan disesuaikan: ${fixes.join(' · ')}.` : '',
    parsed.ignored.length ? `Kata tanpa kecocokan: ${parsed.ignored.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}

function wireSearch() {
  const input = $('#search');
  const listEl = $('#search-suggestions');
  let candidates = [];
  let active = -1;
  function close() {
    listEl.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function show(compiled) {
    if (!input.value.trim()) return close();
    if (!searchMod || !agenciesData) {
      ensureSearchReady().then(() => { if (document.activeElement === input && input.value.trim()) show(); });
      return;
    }
    candidates = getSearch().suggest(input.value, compiled || compileFilters(formFilters()));
    if (!candidates.length) return close();
    active = -1;
    listEl.innerHTML = candidates.map((item, index) =>
      `<li id="search-option-${index}" role="option" aria-selected="false" data-index="${index}"><span><small>${escapeHtml(item.type)}</small>${escapeHtml(item.value)}</span><small>${quantity(item.count)} formasi</small></li>`
    ).join('');
    listEl.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
  }
  function choose(index) {
    const item = candidates[index];
    input.value = input.value.slice(0, item.start) + item.value + input.value.slice(item.end);
    close();
    renderResults();
    input.focus();
  }
  input.addEventListener('input', event => {
    if (event.isComposing) return;
    const compiled = renderResults();
    show(compiled);
  });
  input.addEventListener('focus', () => show());
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !listEl.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && !listEl.hidden) {
      event.preventDefault();
      if (active >= 0) choose(active);
      else close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (listEl.hidden) show();
      if (listEl.hidden) return;
      event.preventDefault();
      listEl.children[active]?.setAttribute('aria-selected', 'false');
      active = event.key === 'ArrowDown' ? (active + 1) % candidates.length
        : active <= 0 ? candidates.length - 1 : active - 1;
      const row = listEl.children[active];
      row.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({block: 'nearest'});
    }
  });
  listEl.addEventListener('mousedown', event => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  listEl.addEventListener('click', event => {
    const row = event.target.closest('[data-index]');
    if (row) choose(Number(row.dataset.index));
  });
}

function updateCompare() {
  const toggle = $('#compare-toggle');
  toggle.innerHTML = `${icon('compare')} Bandingkan (${selected.size})`;
  toggle.disabled = !selected.size;
  $('#compare-tray').hidden = sectionOf(currentView()) !== 'formasi' || !selected.size;
  $('#compare-status').textContent = `${selected.size} dari 4 formasi dipilih`;
}

function renderResults(reset = true) {
  if (reset) visible = pageSize;
  const rawFilters = formFilters();
  const compiled = compileFilters(rawFilters);
  const query = $('#search').value;
  if (query.trim() && (!searchMod || !agenciesData)) {
    ensureSearchReady().then(() => { if ($('#search').value === query) renderResults(reset); });
    return compiled;
  }
  const {rows, parsed, intents} = evaluation(query, compiled);
  const result = rows.sort(sorts[$('#sort').value]);
  lastResult = result;
  detailOrder = result.map(record => record.id);
  searchFeedback(parsed, intents);
  if (!result.length && (!searchMod || !agenciesData)) {
    ensureSearchReady().then(() => { if ($('#search').value === query) renderResults(reset); });
    relaxations = [];
  } else {
    relaxations = result.length ? [] : getSearch().relaxations(query, rawFilters, parsed);
  }
  let seats = 0;
  for (let i = 0; i < result.length; i++) seats += result[i].jumlah;
  $('#count').textContent = `${quantity(result.length)} formasi · ${quantity(seats)} kursi`;
  const slice = result.slice(0, visible);
  renderedCount = slice.length;
  $('#results').innerHTML = result.length
    ? slice.map(card).join('')
    : `<div class="empty"><p>${icon('search')} Belum ada formasi untuk kombinasi ini.</p>${relaxations.length ? `<div class="relax-options">${relaxations.map((item, index) => `<button class="outline" data-relax="${index}">${escapeHtml(item.label)} · ${quantity(item.count)} formasi</button>`).join('')}</div>` : ''}</div>`;
  $('#more').hidden = result.length <= renderedCount;
  $('#export-results').disabled = !result.length;
  updateRegionSelection(rawFilters.provinsi);
  updateCompare();
  scheduleSaveFilters(currentFilters(rawFilters));
  return compiled;
}

function appendMoreResults() {
  visible += pageSize;
  const next = lastResult.slice(renderedCount, visible);
  if (next.length) {
    $('#results').insertAdjacentHTML('beforeend', next.map(card).join(''));
    renderedCount += next.length;
  }
  $('#more').hidden = lastResult.length <= renderedCount;
}

function syncCardPickState(id) {
  const button = $('#results').querySelector(`[data-pick="${CSS.escape(id)}"]`);
  if (!button) return;
  const picked = selected.has(id);
  button.setAttribute('aria-pressed', String(picked));
  button.innerHTML = `${icon(picked ? 'check' : 'compare')} ${picked ? 'Dipilih' : 'Bandingkan'}`;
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
    const picked = selected.has(id);
    button.setAttribute('aria-pressed', String(picked));
    button.innerHTML = `${icon(picked ? 'check' : 'compare')} ${picked ? 'Dipilih' : 'Bandingkan'}`;
  } else {
    syncCardPickState(id);
  }
  updateCompare();
}

let detailRecord;
async function showDetail(record) {
  await ensureDetailReady();
  detailRecord = record;
  ensureInsight(record);
  const {pagerHtml, bodyHtml} = detailMod.renderDetailView(record, {
    escapeHtml, quantity, money, finance, officialLink, list, agencyMark,
    agencyInfo, agencyNotes, agencyStats, references, detailOrder,
  });
  $('#detail-pager').innerHTML = pagerHtml;
  content.dataset.record = record.id;
  content.innerHTML = bodyHtml;
  detailSections = [...content.querySelectorAll('[data-tab]')];
  detailTabButtons = [...content.querySelectorAll('[data-jump]')];
  activeDetailTab = 'data';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function setActiveTab(id) {
  if (id === activeDetailTab) return;
  activeDetailTab = id;
  for (let i = 0; i < detailTabButtons.length; i++) {
    const btn = detailTabButtons[i];
    btn.toggleAttribute('aria-current', btn.dataset.jump === id);
  }
}

async function openCompare() {
  await ensureDetailReady();
  const items = [...selected].map(id => ensureInsight(byId.get(id)));
  $('#detail-pager').innerHTML = '';
  delete content.dataset.record;
  detailSections = [];
  detailTabButtons = [];
  content.innerHTML = detailMod.renderCompareHtml(items, {escapeHtml, quantity, money, finance});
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

function compareStats(a, b, key) {
  const tie = statsCollator.compare(a.instansi, b.instansi);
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
      <label class="field">Urutkan<select id="stats-sort">${statsColumns.map(c => `<option value="${c.key}"${c.key === 'proxy' ? ' selected' : ''}>${c.option || c.label}</option>`).join('')}</select></label></div>
      <div id="stats-table"><p class="muted">Jumlah pelamar dan submit mencakup seluruh jabatan di instansi. Rasio Ilkom memakai penyebut kursi jalur umum yang menerima S-1 Ilmu Komputer. Data ini menunjukkan persaingan tingkat instansi.</p>
        <div class="table-wrap" tabindex="0" aria-label="Tabel pelamar per instansi"><table><thead><tr>
          ${statsColumns.map(c => `<th scope="col" class="${c.key === 'instansi' ? '' : 'num'}"><button type="button" class="stats-heading" data-sort="${c.key}">${c.label}<span class="stats-sort-indicator">${icon('sort')}</span></button></th>`).join('')}
        </tr></thead><tbody></tbody></table></div>
        <p class="source" id="stats-source"></p>
      </div>`;
    snapshots.forEach((snapshot, index) => $('#snapshot').add(new Option(snapshot.as_of_label, index)));
    $('#snapshot').addEventListener('change', renderStats);
    $('#stats-sort').addEventListener('change', event => {
      statsDirection = statsColumns.find(c => c.key === event.target.value).direction;
      renderStats();
    });
    $('#stats-search').addEventListener('input', renderStats);
    $('#stats-table thead').addEventListener('click', event => {
      const button = event.target.closest('[data-sort]');
      if (!button) return;
      const select = $('#stats-sort');
      const key = button.dataset.sort;
      statsDirection = select.value === key
        ? (statsDirection === 'ascending' ? 'descending' : 'ascending')
        : statsColumns.find(c => c.key === key).direction;
      select.value = key;
      selectMod.refreshSearchableSelect(select);
      renderStats();
    });
    view.querySelectorAll('select').forEach(selectMod.enhanceSearchableSelect);
  }
  const snapshot = snapshots[Number($('#snapshot').value)];
  const seats = getUmumSeats();
  const sort = $('#stats-sort').value;
  const query = normal($('#stats-search').value).trim();
  const rows = snapshot.agencies
    .filter(agency => seats.has(agency.instansi) && (!query || normal(agency.instansi).includes(query)))
    .map(agency => {
      const ilkom = seats.get(agency.instansi);
      const all = catalog.agency_capacity?.[agency.instansi];
      return {...agency, ilkom, all, proxy: agency.submit / ilkom, macro: all ? agency.submit / all : null,
        completion: agency.pelamar ? agency.submit / agency.pelamar * 100 : null};
    })
    .sort((a, b) => compareStats(a, b, sort));
  for (const button of view.querySelectorAll('[data-sort]')) {
    const head = button.closest('th');
    const indicator = button.querySelector('.stats-sort-indicator');
    const direction = button.dataset.sort === sort ? statsDirection : '';
    if (direction) head.setAttribute('aria-sort', direction);
    else head.removeAttribute('aria-sort');
    indicator.innerHTML = icon(direction ? 'chevron' : 'sort');
  }
  $('#stats-table tbody').innerHTML = rows.map(row => `<tr>${statsColumns.map(({key}) => {
    if (key === 'instansi') return `<td>${escapeHtml(row.instansi)}</td>`;
    const value = row[key];
    return `<td class="num">${Number.isFinite(value) ? quantity(value) + (key === 'completion' ? '%' : '') : '—'}</td>`;
  }).join('')}</tr>`).join('') || `<tr><td colspan="${statsColumns.length}">Instansi tidak ditemukan.</td></tr>`;
  $('#stats-source').innerHTML = `${officialLink(snapshot.source_url, snapshot.source)} · ${escapeHtml(snapshot.as_of_label)}`;
}

function renderDocuments() {
  const view = $('#dokumen');
  view.innerHTML = `<div class="intro"><h1>Dokumen <em>seleksi</em></h1><p>Pengumuman instansi, jadwal, dan dasar hukum CPNS 2026.</p></div>
    <label class="field">Cari instansi atau dokumen<input type="search" id="doc-search" placeholder="Contoh Kejaksaan"></label><div class="document-layout"><ul class="doclist" id="doc-list"></ul><section id="doc-preview" hidden aria-label="Pratinjau dokumen"></section></div>
    <section class="agency-directory"><h2>Ringkasan seleksi per instansi</h2><div id="agency-directory"></div></section>`;
  const activeAgencies = new Set(ilkomRecords.map(record => record.instansi));
  const names = new Set([...activeAgencies].map(normal));
  const docs = [
    {name:'KepmenPANRB No. 674 Tahun 2026 · mekanisme dan ambang batas SKD', url:analysisMod.official.selection},
    {name:'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026 · jadwal seleksi', url:references.schedule_url},
    {name:'Pengumuman resmi Kejaksaan RI · CPNS 2026', url:analysisMod.official.prosecutor},
    {name:'Portal rekrutmen Mahkamah Agung · CPNS 2026', url:analysisMod.official.court},
    ...references.docs.filter(item => names.has(normal(item.instansi))),
  ].map((item, idx) => ({
    ...item, idx,
    haystack: normal(`${item.name} ${item.instansi || ''}`),
    previewable: /drive\.google\.com\/file\/d\//.test(item.url) || /\.pdf(?:$|#)/i.test(item.url),
  }));

  const directory = $('#agency-directory');
  const entries = agencyNotes.archiveEntries();
  directory.innerHTML = entries.map(entry =>
    `<details class="agency-archive" data-agency-idx="${entry.index}"><summary><span>${escapeHtml(entry.name)}</span>${activeAgencies.has(entry.name) ? '' : '<small>Di luar katalog Ilkom</small>'}</summary></details>`
  ).join('') + '<p class="muted" id="agency-empty" hidden>Ringkasan instansi tidak ditemukan.</p>';
  const archiveNodes = [...directory.querySelectorAll('.agency-archive')];
  const emptyNote = $('#agency-empty');

  const hydrateArchive = el => {
    if (!el || !el.matches('.agency-archive') || el.dataset.loaded) return;
    el.dataset.loaded = '1';
    el.insertAdjacentHTML('beforeend', `<div>${agencyNotes.renderArchiveBody(Number(el.dataset.agencyIdx))}</div>`);
  };
  directory.addEventListener('click', event => {
    const summaryEl = event.target.closest('.agency-archive > summary');
    if (summaryEl) hydrateArchive(summaryEl.parentElement);
  });
  directory.addEventListener('toggle', event => {
    if (event.target.open) hydrateArchive(event.target);
  }, true);

  function refresh() {
    const query = normal($('#doc-search').value);
    const words = query.trim() ? query.trim().split(/\s+/) : [];
    let visibleAgencies = 0;
    for (let i = 0; i < entries.length; i++) {
      const show = !words.length || words.every(w => entries[i].haystack.includes(w));
      archiveNodes[i].hidden = !show;
      if (show) visibleAgencies++;
    }
    emptyNote.hidden = visibleAgencies > 0;
    const items = query ? docs.filter(item => item.haystack.includes(query)) : docs;
    $('#doc-list').innerHTML = items.length ? items.map(item =>
      `<li>${icon('file')} ${officialLink(item.url, item.name)} ${item.previewable ? `<button class="text-button" type="button" data-doc="${item.idx}">Pratinjau</button>` : ''}</li>`
    ).join('') : '<li>Dokumen tidak ditemukan.</li>';
  }
  $('#doc-search').addEventListener('input', refresh);
  $('#doc-list').addEventListener('click', event => {
    const button = event.target.closest('[data-doc]');
    if (!button) return;
    const item = docs[Number(button.dataset.doc)];
    const url = item.url.replace(/(drive\.google\.com\/file\/d\/[^/]+)\/view$/, '$1/preview');
    const preview = $('#doc-preview');
    preview.hidden = false;
    preview.innerHTML = `<div class="document-head">${officialLink(item.url, item.name)} <button class="outline" type="button" data-clear-doc>Tutup</button></div><iframe title="${escapeHtml(item.name)}" src="${escapeHtml(url)}" referrerpolicy="no-referrer"></iframe>`;
    preview.querySelector('button').focus();
    preview.scrollIntoView({block: 'nearest'});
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
  const [, startDay, startMonth, endDay, endMonth, year] = span;
  const day = 86400000;
  const opening = Date.UTC(Number(year), scheduleMonths.indexOf(startMonth), Number(startDay));
  const closing = Date.UTC(Number(year), scheduleMonths.indexOf(endMonth), Number(endDay));
  const now = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Jakarta', year:'numeric', month:'2-digit', day:'2-digit'}).format();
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
    <p>${officialLink(references.schedule_url, 'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026')}</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Tahap</th><th scope="col">Jadwal</th></tr></thead><tbody>
    ${schedule.map(entry => `<tr><td>${escapeHtml(entry.name)}</td><td>${escapeHtml(entry.dates)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

let filterSelectsEnhanced = false;
function ensureFilterSelectsEnhanced() {
  if (filterSelectsEnhanced || !selectMod) return;
  filterSelectsEnhanced = true;
  form.querySelectorAll('select').forEach(selectMod.enhanceSearchableSelect);
}

function wireFormasiEvents() {
  const profile = saved('ilkom-filters', {jalur:'UMUM'});
  applyFilters(profile);
  selectMod.enhanceSearchableSelect($('#sort'));
  if (window.innerWidth > 800) ensureFilterSelectsEnhanced();
  wireRegionPanel();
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
  form.addEventListener('input', event => {
    if (event.target.id === 'provinsi') cityOptions($('#kota').value);
    renderResults();
  });
  form.addEventListener('reset', () => requestAnimationFrame(() => {
    $('#search').value = '';
    $('#sort').value = 'quota';
    setSelectedProvinces([]);
    cityOptions();
    refreshFormDropdowns();
    renderResults();
  }));
  wireSearch();
  $('#sort').addEventListener('change', () => renderResults());
  $('#more').addEventListener('click', appendMoreResults);
  $('#results').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.id) showDetail(byId.get(button.dataset.id));
    if (button.dataset.pick) editSelection(button.dataset.pick, button);
    if (button.dataset.relax !== undefined) {
      const item = relaxations[Number(button.dataset.relax)];
      const filters = currentFilters();
      if (item.key) filters[item.key] = Array.isArray(filters[item.key]) ? [] : '';
      applyFilters({...filters, search: item.query});
      renderResults();
      $('#count').focus();
    }
  });
  $('#filter-toggle').addEventListener('click', event => {
    const button = event.currentTarget;
    const expanded = button.getAttribute('aria-expanded') === 'true';
    if (!expanded) ensureFilterSelectsEnhanced();
    button.setAttribute('aria-expanded', String(!expanded));
    button.innerHTML = `${icon('filter')} ${expanded ? 'Tampilkan filter' : 'Sembunyikan filter'}`;
  });
  window.matchMedia('(min-width: 801px)').addEventListener('change', event => {
    if (event.matches) ensureFilterSelectsEnhanced();
  });
  $('#compare-toggle').addEventListener('click', openCompare);
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  $('#detail-pager').addEventListener('click', event => {
    const step = Number(event.target.closest('[data-step]')?.dataset.step);
    const next = detailOrder[detailOrder.indexOf(content.dataset.record) + step];
    if (step && next) showDetail(byId.get(next));
  });
  dialog.addEventListener('scroll', () => {
    if (detailScrollRaf || !detailSections.length) return;
    detailScrollRaf = requestAnimationFrame(() => {
      detailScrollRaf = 0;
      const top = dialog.querySelector('.detail-tabs')?.getBoundingClientRect().bottom ?? 0;
      let current = null;
      for (let i = 0; i < detailSections.length; i++) {
        if (detailSections[i].getBoundingClientRect().top <= top + 24) current = detailSections[i];
        else break;
      }
      if (current) setActiveTab(current.dataset.tab);
    });
  }, {passive: true});
  const hydrateAgencyDetail = el => {
    if (!el || !el.matches('[data-agency-lazy]') || el.dataset.loaded) return;
    el.dataset.loaded = '1';
    el.insertAdjacentHTML('beforeend', agencyNotes.renderAgency(el.dataset.agencyLazy, el.dataset.job));
  };
  content.addEventListener('toggle', event => {
    if (event.target.open) hydrateAgencyDetail(event.target);
  }, true);
  content.addEventListener('submit', event => {
    const simulate = event.target.closest('[data-simulate]');
    if (!simulate) return;
    event.preventDefault();
    const record = byId.get(simulate.dataset.simulate) || detailRecord;
    const applicants = Number(simulate.elements.applicants.value);
    if (!(applicants > 0)) return;
    const share = Math.min(100, record.jumlah / applicants * 100);
    simulate.querySelector('[data-simulate-result]').textContent = applicants <= record.jumlah
      ? `${quantity(applicants)} pelamar untuk ${quantity(record.jumlah)} kursi. Jumlah pelamar tidak melebihi kursi, sehingga kelulusan bergantung pada ambang batas SKD dan SKB, bukan persaingan peringkat.`
      : `${quantity(applicants)} pelamar untuk ${quantity(record.jumlah)} kursi: 1 kursi diperebutkan ${quantity(applicants / record.jumlah)} orang. Jika semua pelamar setara, peluang kasar ${quantity(share)}%. ${applicants > record.jumlah * 3 ? `Hanya ${quantity(record.jumlah * 3)} peserta terbaik yang lanjut ke SKB.` : 'Semua pelamar yang lolos ambang SKD dapat lanjut ke SKB.'}`;
  });
  content.addEventListener('click', event => {
    const lazySummary = event.target.closest('[data-agency-lazy] > summary');
    if (lazySummary) hydrateAgencyDetail(lazySummary.parentElement);
    if (event.target.closest('[data-close]')) dialog.close();
    const jump = event.target.closest('[data-jump]');
    if (jump) {
      content.querySelector(`#detail-${jump.dataset.jump}`)?.scrollIntoView({block: 'start'});
      setActiveTab(jump.dataset.jump);
    }
    const button = event.target.closest('button');
    if (button?.dataset.id) showDetail(byId.get(button.dataset.id));
    if (button?.dataset.remove) {
      editSelection(button.dataset.remove);
      openCompare();
    }
  });
  renderResults();
}

function currentView() {
  const hash = location.hash.slice(1);
  return views.includes(hash) ? hash : 'formasi';
}

const SCOPE_TEXT = {
  ilkom: ['Khusus <strong>S-1 Ilmu Komputer</strong>. Bandingkan penempatan, penghasilan, dan syarat seleksi.', 'Filter formasi'],
  semua: ['<strong>Semua jurusan</strong>, seluruh formasi CPNS 2026 dari SSCASN. Bandingkan penempatan, penghasilan, jenjang karier, dan syarat seleksi.', 'Semua jurusan'],
};

// Switch the Jelajah page between the Ilkom catalog and every formasi, keeping the filters in place.
async function setScope(next) {
  if (next === 'semua' && !allRecords) {
    $('#source').textContent = 'Memuat seluruh formasi semua jurusan…';
    await loadAll();
  }
  const changed = next !== scope;
  scope = next;
  records = next === 'semua' ? allRecords : ilkomRecords;
  document.documentElement.dataset.scope = next;
  const [lead, heading] = SCOPE_TEXT[next];
  $('#scope-lead').innerHTML = lead;
  $('#filter-title').textContent = heading;
  $('#degree-lock').hidden = next === 'semua';
  $('#prodi-field').hidden = next !== 'semua';
  $('#source').textContent = next === 'semua'
    ? `${quantity(records.length)} formasi · ${quantity(allJurusan.length)} jurusan · ${quantity(new Set(records.map(r => r.instansi)).size)} instansi`
    : `${quantity(records.length)} formasi dari ${quantity(catalog.records_scanned)} entri sumber`;
  if (!changed) return;
  search = null;
  regionsRendered = false;
  if ($('#region-panel').open) ensureRegionsRendered();
  const keep = currentFilters();
  applyFilters({...keep, prodi: next === 'semua' ? keep.prodi : ''});
  renderResults();
}

async function ensureView(view) {
  if (initializedViews.has(view)) return;
  initializedViews.add(view);
  try {
    if (view === 'jadwal') {
      await loadReferences();
      renderSchedule();
    } else if (view === 'pelamar') {
      const [,, sel] = await Promise.all([loadCatalog(), loadSnapshots(), loadSelectMod()]);
      selectMod = sel;
      renderStats();
    } else if (view === 'dokumen') {
      await Promise.all([loadReferences(), loadAgencies(), loadCatalog()]);
      renderDocuments();
    } else {
      const [,, sel] = await Promise.all([loadCatalog(), loadLogos(), loadSelectMod()]);
      selectMod = sel;
      wireFormasiEvents();
      // Warm secondary data & modules in the background right after first paint
      loadAll().catch(error => console.error(error));
      Promise.all([loadAgencies(), loadSnapshots(), loadSearchMod(), loadInsight(), loadDetailMod()]).then(([,, srch, ins, det]) => {
        searchMod = srch;
        insightMod = ins;
        detailMod = det;
      }).catch(() => {});
    }
  } catch (error) {
    initializedViews.delete(view);
    if (view === 'formasi') {
      $('#source').textContent = 'Katalog gagal dimuat. Buka situs melalui server lokal dan muat ulang halaman.';
      $('#count').textContent = 'Data belum tersedia';
      $('#results').textContent = error.message;
    } else {
      $(`#${view}`).innerHTML = `<div class="intro"><h1>Data gagal dimuat</h1><p>${escapeHtml(error.message)}</p></div>`;
    }
    console.error(error);
  }
}

function route() {
  const current = currentView();
  const section = sectionOf(current);
  delete document.documentElement.dataset.initialView;
  document.querySelectorAll('[data-view]').forEach(view => { view.hidden = view.id !== section; });
  document.querySelectorAll('.header nav a').forEach(link => {
    if (link.hash === `#${current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  $('#compare-tray').hidden = section !== 'formasi' || !selected.size;
  if (section !== 'formasi') window.scrollTo(0, 0);
  ensureView(section).then(() => {
    if (section === 'formasi' && initializedViews.has('formasi')) setScope(current === 'semua' ? 'semua' : 'ilkom');
  });
}

window.addEventListener('hashchange', route);
route();
