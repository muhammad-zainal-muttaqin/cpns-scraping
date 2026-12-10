import { loadCatalogBin } from './store.js?v=5';
import { official, chance, workload } from './analysis.js?v=5';
import { createStoreSearch, describeIntent, norm } from './search.js?v=5';
import {
  escapeHtml, quantity, money, officialLink, icon, cardCssRules, mapPoint,
  enhanceSearchableSelect, refreshSearchableSelect, setVirtualOptions, renderAgencySummary, renderDetailView, renderCompareHtml,
} from './ui.js?v=5';

const $ = sel => document.querySelector(sel);
const form = $('#filters'), dialog = $('#detail'), content = $('#detail-content');
const VIEWS = ['formasi', 'semua', 'pelamar', 'dokumen', 'jadwal'];
const sectionOf = v => (v === 'semua' ? 'formasi' : v);
const VALID_SORTS = new Set(['quota', 'salary', 'degrees', 'balance', 'title']);
const REAL_DOM_LIMIT = 600, V_OVERSCAN = 5;
const SCOPE_TEXT = {
  ilkom: ['Khusus <strong>S-1 Ilmu Komputer</strong>. Bandingkan penempatan, penghasilan, dan syarat seleksi.', 'Filter formasi'],
  semua: ['<strong>Semua jurusan</strong>, seluruh formasi CPNS 2026 dari SSCASN. Bandingkan penempatan, penghasilan, jenjang karier, dan syarat seleksi.', 'Semua jurusan'],
};
const normal = v => String(v ?? '').toLocaleLowerCase('id-ID');
const saved = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const btn = $('#theme-toggle');
  btn.setAttribute('aria-pressed', String(dark));
  btn.setAttribute('aria-label', dark ? 'Mode terang' : 'Mode malam');
  btn.innerHTML = icon(dark ? 'sun' : 'moon');
}
applyTheme(saved('ilkom-theme', null) === 'dark');
$('#theme-toggle').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  applyTheme(dark); save('ilkom-theme', dark ? 'dark' : 'light');
});

let store, search, scope = 'ilkom', selected = new Set();
let escInst = [], escJab = [], escJenis = [], escLok = [], salText = [], langTag = [], selTag = [], carTag = [], hasLogo = [];
let lowInst = [], lowJab = [], lowJenis = [], lowLok = [], lowSal = [];
let lastIndices = new Int32Array(0), relaxations = [];
let vActive = false, vCols = 2, vStride = 264, vTotalRows = 0, vStart = -1, vEnd = -1, vTop = 0, vRaf = 0;
const vRows = new Map();
let vWrap = null, vWin = null;
let findMatches = [], findCursor = -1, findHitPos = -1, findTables = null;
let lastRegionKey = null, regionButtons = [], detailRecord = null, detailPos = -1;
let detailSections = [], detailTabButtons = [], detailOffsets = null, detailTabsH = 44;
let activeDetailTab = '', detailScrollRaf = 0, saveTimer = 0, pendingFilters = null;
let ready = false, formWired = false, statsRendered = false, docsRendered = false, schedRendered = false;
let filterSelectsEnhanced = false, advSelectsEnhanced = false, prodiPopulated = false, regionsRendered = false;

const elSearch = $('#search'), elSort = $('#sort'), elProv = $('#provinsi'), elKota = $('#kota');
const elJalur = $('#jalur'), elInst = $('#instansi'), elProdi = $('#prodi'), elResults = $('#results');
const elFindBar = $('#find-bar'), elFindInput = $('#find-input'), elFindCount = $('#find-count');
const elCount = $('#count'), elExport = $('#export-results');
const elCompareToggle = $('#compare-toggle'), elCompareTray = $('#compare-tray'), elCompareStatus = $('#compare-status');
const elFeedback = $('#search-feedback'), elIntents = $('#search-intents'), elNotes = $('#search-notes');
const elChecks = ['underTenDegrees', 'long', 'nonLang', 'catOnly'].map(n => [n, form.elements[n]]);
const elSingle = ['balance', 'bahasa', 'skb', 'karier', 'usia', 'jurusan'].map(n => [n, form.elements[n]]);
const elRadios = ['kuota', 'gaji', 'gajiMaks'].map(n => [n, [...form.querySelectorAll(`input[name="${n}"]`)]]);

function scheduleSaveFilters(filters) {
  pendingFilters = filters; clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (pendingFilters) { save('ilkom-filters', pendingFilters); pendingFilters = null; } }, 250);
}
window.addEventListener('pagehide', () => { if (pendingFilters) { save('ilkom-filters', pendingFilters); pendingFilters = null; } });

const normalizeList = v => Array.isArray(v) ? [...new Set(v.filter(Boolean))] : (v ? [String(v)] : []);
const selectedProvinces = () => {
  const out = [], opts = elProv.options;
  for (let i = 0; i < opts.length; i++) if (opts[i].selected && opts[i].value) out.push(opts[i].value);
  return out;
};
function formFilters() {
  const f = { prodi: elProdi.value, jalur: elJalur.value, instansi: elInst.value, kota: elKota.value, provinsi: selectedProvinces() };
  for (let i = 0; i < elChecks.length; i++) if (elChecks[i][1].checked) f[elChecks[i][0]] = 'on';
  for (let i = 0; i < elSingle.length; i++) f[elSingle[i][0]] = elSingle[i][1].value;
  for (let i = 0; i < elRadios.length; i++) {
    const list = elRadios[i][1];
    for (let j = 0; j < list.length; j++) if (list[j].checked) { f[elRadios[i][0]] = list[j].value; break; }
  }
  return f;
}
const currentFilters = (base = formFilters()) => ({ ...base, search: elSearch.value, sort: elSort.value });
const currentView = () => { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'formasi'; };

function setSelectedProvinces(values) {
  const chosen = new Set(normalizeList(values));
  for (const o of elProv.options) o.selected = o.value === '' ? chosen.size === 0 : chosen.has(o.value);
  refreshSearchableSelect(elProv);
}

function setOptions(el, values, any, preferred = '') {
  let html = `<option value="">${escapeHtml(any)}</option>`;
  for (let i = 0; i < values.length; i++) { const v = escapeHtml(values[i]); html += `<option value="${v}">${v}</option>`; }
  el.innerHTML = html;
  if (el.multiple) {
    const chosen = new Set(normalizeList(preferred));
    for (const o of el.options) o.selected = o.value === '' ? chosen.size === 0 : chosen.has(o.value);
  } else el.value = values.includes(preferred) ? preferred : '';
  refreshSearchableSelect(el);
}

const cityOptions = (preferred = '') => setVirtualOptions(elKota, store.citiesFor(scope, selectedProvinces()), 'Semua kabupaten / kota', preferred);
const refreshFormDropdowns = () => document.querySelectorAll('#filters select, #sort').forEach(refreshSearchableSelect);
function ensureFilterSelectsEnhanced() {
  if (filterSelectsEnhanced) return;
  filterSelectsEnhanced = true;
  [elProdi, elJalur, elInst, elProv, elKota].forEach(enhanceSearchableSelect);
}
function ensureAdvancedSelectsEnhanced() {
  if (advSelectsEnhanced) return;
  advSelectsEnhanced = true;
  form.querySelectorAll('.advanced select').forEach(enhanceSearchableSelect);
}

function applyFilters(profile) {
  for (const field of form.elements) {
    if (field.type === 'checkbox' || field.type === 'radio') field.checked = field.defaultChecked;
    if (field.type === 'number' || field.tagName === 'SELECT') field.value = '';
  }
  const vals = store.scopeValues(scope);
  setOptions(elJalur, vals.jalur, 'Semua jalur', profile.jalur ?? 'UMUM');
  elJalur.querySelector('[value="UMUM"]')?.setAttribute('selected', '');
  elJalur.value = profile.jalur ?? 'UMUM';
  setOptions(elInst, vals.instansi, 'Semua instansi', profile.instansi);
  setOptions(elProv, vals.provinsi, 'Semua provinsi', profile.provinsi);
  if (scope === 'semua') {
    if (!prodiPopulated) { setVirtualOptions(elProdi, store.meta.pendidikan, 'Semua jurusan', profile.prodi, store.pendRaw); prodiPopulated = true; }
    else { elProdi.value = profile.prodi || ''; refreshSearchableSelect(elProdi); }
  }
  cityOptions(profile.kota);
  for (const field of form.elements) {
    if (!field.name || !(field.name in profile) || ['jalur','instansi','provinsi','kota','prodi'].includes(field.name)) continue;
    if (field.type === 'radio') field.checked = field.value === String(profile[field.name]);
    else if (field.type === 'checkbox') field.checked = Boolean(profile[field.name]);
    else field.value = profile[field.name];
  }
  elSearch.value = profile.search || '';
  elSort.value = VALID_SORTS.has(profile.sort) ? profile.sort : 'quota';
  refreshFormDropdowns();
}

function updateProfileButtons(status = '') {
  const has = Boolean(saved('ilkom-profile', null));
  $('#apply-profile').hidden = $('#clear-profile').hidden = !has;
  $('#profile-status').textContent = status;
}

function renderRegions() {
  regionsRendered = false;
  regionButtons = [];
  lastRegionKey = null;
  if ($('#region-panel').open) mountRegions();
}

function mountRegions() {
  if (regionsRendered || !store) return;
  regionsRendered = true;
  const ordered = store.regionCounts(scope);
  $('#regions').innerHTML = ordered.map(([name, reg]) =>
    `<button type="button" class="region-chip" data-region="${escapeHtml(name)}" aria-pressed="false"><span class="region-check">${icon('check')}</span>${escapeHtml(name)} <span class="region-count">${quantity(reg.count)}</span></button>`
  ).join('');
  $('#region-map').innerHTML = '<img src="assets/indonesia.svg" alt="" width="576" height="224" loading="lazy">' + ordered.map(([name, reg]) => {
    const pt = mapPoint(reg.id);
    return pt ? `<button type="button" class="map-point" style="--x:${pt[0]}%;--y:${pt[1]}%" data-region="${escapeHtml(name)}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}" aria-pressed="false"></button>` : '';
  }).join('');
  regionButtons = [...document.querySelectorAll('[data-region]')];
  lastRegionKey = null;
  updateRegionSelection(selectedProvinces());
}

function updateRegionSelection(provs) {
  if (!regionsRendered) return;
  const key = provs.join('\0');
  if (key === lastRegionKey) return;
  lastRegionKey = key;
  const chosen = new Set(provs);
  $('#region-selected').textContent = !provs.length ? 'Semua wilayah dipilih' : provs.length <= 2 ? provs.join(', ')
    : `${quantity(provs.length)} wilayah dipilih · ${provs.slice(0, 2).join(', ')}, +${quantity(provs.length - 2)}`;
  for (let i = 0; i < regionButtons.length; i++) regionButtons[i].setAttribute('aria-pressed', String(chosen.has(regionButtons[i].dataset.region)));
}

const markCache = new Map();
function agencyMark(agency) {
  let html = markCache.get(agency);
  if (!html) {
    const asset = store.meta.logos[agency];
    markCache.set(agency, html = `<span class="agency-mark">${asset ? `<img src="assets/logos/${escapeHtml(asset)}" alt="" width="36" height="36" loading="lazy" decoding="async">` : icon('building')}</span>`);
  }
  return html;
}

const I_CMP = icon('compare');
const HTML_SPECIAL = /[&<>"']/;
const fastEsc = s => (HTML_SPECIAL.test(s) ? escapeHtml(s) : s);

// Hybrid rendering:
// - <= 600 results (including all Ilkom formations): mount directly in real DOM (~5ms, native Cmd+F works on every card).
// - > 600 results (up to 28,683): O(1) incremental sliding-window virtual grid (~24 visible cards in DOM, ~0 MB RAM churn,
//   zero IntersectionObserver / content-visibility:auto stalls in Safari WebKit, zero "Muat lebih banyak" button).
function cardHtml(idx, pos) {
  const { jab, inst, jenis, jumlah, pendList, pendLen, lokasi, salIdx, selObjIdx, langObjIdx } = store;
  const ii = inst[idx], ji = jab[idx], picked = selected.has(idx), t = escJab[ji], lok = escLok[lokasi[idx]];
  return `<article class="record${pos === findHitPos ? ' find-hit' : ''}"><span class="spots">${quantity(jumlah[idx])} kursi</span><h3 class="r-h" data-ag="${hasLogo[ii] ? ii : ''}"><b>${escInst[ii]}</b>${t}</h3><p class="r-lok" title="${lok}">${lok}</p><p class="r-meta"><b>${salText[salIdx[idx]]}</b> · ${pendLen[pendList[idx]]} jurusan · ${escJenis[jenis[idx]]}</p><p class="r-tags">${langTag[langObjIdx[idx]]}${selTag[selObjIdx[idx]]}${carTag[ji]}</p><p class="r-act"><button class="outline" data-pick="${idx}" aria-pressed="${picked}" aria-label="Bandingkan ${t}">${picked ? '✓ Dipilih' : 'Bandingkan'}</button><button class="primary" data-id="${idx}" data-pos="${pos}" aria-label="Detail ${t}">Lihat detail →</button></p></article>`;
}

function setFindHit(pos) {
  const prev = elResults.querySelector('.record.find-hit');
  if (prev) prev.classList.remove('find-hit');
  findHitPos = pos;
  if (pos < 0 || !vActive) return;
  syncVirtualOrigin();
  const targetY = Math.max(0, vTop + Math.floor(pos / vCols) * vStride - Math.floor(window.innerHeight * 0.25));
  window.scrollTo({ top: targetY, behavior: 'instant' });
  updateVirtualWindow();
  elResults.querySelector(`[data-pos="${pos}"]`)?.closest('.record')?.classList.add('find-hit');
}

function updateFindStatus() {
  const q = elFindInput.value.trim();
  const n = findMatches.length;
  elFindCount.textContent = !q ? '' : n ? `${quantity(findCursor + 1)} / ${quantity(n)}` : '0 / 0';
  $('#find-prev').disabled = $('#find-next').disabled = n === 0;
}

function runVirtualFind(raw) {
  const q = raw.trim().toLowerCase();
  findMatches = []; findCursor = -1;
  if (!q || !vActive) { setFindHit(-1); updateFindStatus(); return; }
  if (!findTables) {
    findTables = {
      iM: new Uint8Array(lowInst.length), jM: new Uint8Array(lowJab.length),
      lM: new Uint8Array(lowLok.length), jeM: new Uint8Array(lowJenis.length), sM: new Uint8Array(lowSal.length),
    };
  }
  const { iM, jM, lM, jeM, sM } = findTables;
  let anyI = 0, anyJ = 0, anyL = 0, anyJe = 0, anyS = 0;
  for (let i = 0; i < lowInst.length; i++) anyI |= (iM[i] = lowInst[i].includes(q) ? 1 : 0);
  for (let i = 0; i < lowJab.length; i++) anyJ |= (jM[i] = lowJab[i].includes(q) ? 1 : 0);
  for (let i = 0; i < lowLok.length; i++) anyL |= (lM[i] = lowLok[i].includes(q) ? 1 : 0);
  for (let i = 0; i < lowJenis.length; i++) anyJe |= (jeM[i] = lowJenis[i].includes(q) ? 1 : 0);
  for (let i = 0; i < lowSal.length; i++) anyS |= (sM[i] = lowSal[i].includes(q) ? 1 : 0);
  const checkExtra = /\d|kursi|jurusan/.test(q);
  const { inst, jab, lokasi, jenis, salIdx, jumlah, pendList, pendLen } = store;
  for (let k = 0; k < lastIndices.length; k++) {
    const idx = lastIndices[k];
    if ((anyI && iM[inst[idx]]) || (anyJ && jM[jab[idx]]) || (anyL && lM[lokasi[idx]]) ||
        (anyJe && jeM[jenis[idx]]) || (anyS && sM[salIdx[idx]]) ||
        (checkExtra && (`${jumlah[idx]} kursi ${pendLen[pendList[idx]]} jurusan`).includes(q))) {
      findMatches.push(k);
    }
  }
  if (findMatches.length) {
    findCursor = 0;
    setFindHit(findMatches[0]);
  } else {
    setFindHit(-1);
  }
  updateFindStatus();
}

function stepVirtualFind(delta) {
  if (!findMatches.length) return;
  findCursor = (findCursor + delta + findMatches.length) % findMatches.length;
  setFindHit(findMatches[findCursor]);
  updateFindStatus();
}

function openFindBar() {
  elFindBar.hidden = false;
  elFindInput.focus();
  elFindInput.select();
  if (elFindInput.value.trim()) runVirtualFind(elFindInput.value);
  else updateFindStatus();
}

function closeFindBar() {
  if (elFindBar.hidden) return;
  elFindBar.hidden = true;
  findMatches = []; findCursor = -1;
  setFindHit(-1);
}

function makeVirtualRow(row) {
  const d = document.createElement('div');
  d.className = 'v-row';
  const start = row * vCols, end = Math.min(lastIndices.length, start + vCols);
  let html = '';
  for (let k = start; k < end; k++) html += cardHtml(lastIndices[k], k);
  d.innerHTML = html;
  return d;
}

function syncVirtualOrigin() {
  if (!vActive) return;
  vTop = elResults.getBoundingClientRect().top + window.scrollY;
}

function updateVirtualWindow(force = false) {
  if (!vActive) return;
  const maxRel = Math.max(0, vTotalRows * vStride - window.innerHeight);
  const relTop = Math.min(maxRel, Math.max(0, window.scrollY - vTop));
  const start = Math.max(0, Math.floor(relTop / vStride) - V_OVERSCAN);
  const end = Math.min(vTotalRows, Math.ceil((relTop + window.innerHeight) / vStride) + V_OVERSCAN);
  if (!force && start === vStart && end === vEnd) return;

  if (force || start >= vEnd || end <= vStart || !vRows.size) {
    vRows.clear();
    const frag = document.createDocumentFragment();
    for (let r = start; r < end; r++) {
      const node = makeVirtualRow(r);
      vRows.set(r, node);
      frag.append(node);
    }
    vWin.replaceChildren(frag);
  } else {
    for (let r = vStart; r < start; r++) { vRows.get(r)?.remove(); vRows.delete(r); }
    for (let r = end; r < vEnd; r++) { vRows.get(r)?.remove(); vRows.delete(r); }
    if (start < vStart) {
      const frag = document.createDocumentFragment();
      for (let r = start; r < vStart; r++) {
        const node = makeVirtualRow(r);
        vRows.set(r, node);
        frag.append(node);
      }
      vWin.prepend(frag);
    }
    if (end > vEnd) {
      const frag = document.createDocumentFragment();
      for (let r = vEnd; r < end; r++) {
        const node = makeVirtualRow(r);
        vRows.set(r, node);
        frag.append(node);
      }
      vWin.append(frag);
    }
  }
  vStart = start; vEnd = end;
  vWin.style.transform = `translate3d(0,${start * vStride}px,0)`;
}

function scheduleVirtualUpdate() {
  if (!vActive || vRaf) return;
  vRaf = requestAnimationFrame(() => { vRaf = 0; updateVirtualWindow(); });
}

function resetVirtual() {
  vActive = false; vStart = -1; vEnd = -1; vRows.clear();
  if (vWin) vWin.textContent = '';
  if (vRaf) { cancelAnimationFrame(vRaf); vRaf = 0; }
  findHitPos = -1;
}

function renderAllCards(count) {
  resetVirtual();
  if (count <= REAL_DOM_LIMIT) {
    closeFindBar();
    elResults.className = 'grid-real';
    let html = '';
    for (let k = 0; k < count; k++) html += cardHtml(lastIndices[k], k);
    elResults.innerHTML = html;
    return;
  }
  vCols = window.innerWidth <= 540 ? 1 : 2;
  vStride = vCols === 1 ? 274 : 264;
  vTotalRows = Math.ceil(count / vCols);
  if (!vWrap) {
    vWrap = document.createElement('div');
    vWrap.className = 'v-wrap';
    vWin = document.createElement('div');
    vWin.className = 'v-win';
    vWrap.append(vWin);
  }
  vWrap.style.height = `${Math.max(0, vTotalRows * vStride - 12)}px`;
  elResults.className = '';
  if (vWrap.parentNode !== elResults) elResults.replaceChildren(vWrap);
  vActive = true;
  syncVirtualOrigin();
  updateVirtualWindow(true);
  if (!elFindBar.hidden && elFindInput.value.trim()) runVirtualFind(elFindInput.value);
}

let lastCompareKey = '', compareToggleNode = null;
function updateCompare() {
  const inFormasi = sectionOf(currentView()) === 'formasi', key = `${selected.size}:${inFormasi}`;
  if (key === lastCompareKey) return;
  lastCompareKey = key;
  if (!compareToggleNode) {
    elCompareToggle.innerHTML = `${I_CMP} <span></span>`;
    compareToggleNode = elCompareToggle.lastElementChild;
  }
  compareToggleNode.textContent = `Bandingkan (${selected.size})`;
  elCompareToggle.disabled = !selected.size;
  elCompareTray.hidden = !inFormasi || !selected.size;
  elCompareStatus.textContent = `${selected.size} dari 4 formasi dipilih`;
}

function searchFeedback(parsed, intents) {
  const fixes = parsed.terms.filter(t => t.near.length).map(t => `${t.term} → ${t.near.slice(0, 2).join(', ')}`);
  const labels = [...new Set(intents.map(s => describeIntent(s.entity)))];
  const hidden = !labels.length && !fixes.length && !parsed.ignored.length;
  elFeedback.hidden = hidden;
  if (hidden) return;
  elIntents.innerHTML = labels.map(l => `<span class="tag green">${icon('filter')} ${escapeHtml(l)}</span>`).join('');
  elNotes.textContent = [fixes.length ? `Ejaan disesuaikan: ${fixes.join(' · ')}.` : '', parsed.ignored.length ? `Kata tanpa kecocokan: ${parsed.ignored.join(', ')}.` : ''].filter(Boolean).join(' ');
}

function renderResults() {
  const rawFilters = formFilters(), query = elSearch.value, sortKey = elSort.value;
  let count, seats, parsed, intents;
  if (!query.trim()) {
    const res = store.filterIndices(rawFilters, scope, sortKey);
    lastIndices = res.indices; count = res.count; seats = res.seats;
    parsed = { terms: [], ignored: [], previews: [] }; intents = [];
  } else {
    const res = search.evaluate(query, rawFilters, scope, sortKey);
    lastIndices = res.indices; count = res.count; seats = res.seats; parsed = res.parsed; intents = res.intents;
  }
  searchFeedback(parsed, intents);
  relaxations = count ? [] : search.relaxations(query, rawFilters, parsed, scope);
  elCount.textContent = `${quantity(count)} formasi · ${quantity(seats)} kursi`;
  if (count) {
    renderAllCards(count);
  } else {
    resetVirtual();
    elResults.className = '';
    elResults.innerHTML = `<div class="empty"><p>${icon('search')} Belum ada formasi untuk kombinasi ini.</p>${relaxations.length ? `<div class="relax-options">${relaxations.map((item, i) => `<button class="outline" data-relax="${i}">${escapeHtml(item.label)} · ${quantity(item.count)} formasi</button>`).join('')}</div>` : ''}</div>`;
  }
  elExport.disabled = !count;
  updateRegionSelection(rawFilters.provinsi);
  updateCompare();
  scheduleSaveFilters(currentFilters(rawFilters));
  return rawFilters;
}

function editSelection(idx, button = null) {
  if (selected.has(idx)) selected.delete(idx);
  else if (selected.size < 4) selected.add(idx);
  else {
    $('#selection-status').textContent = 'Maksimal 4 formasi. Hapus satu pilihan untuk menambah.';
    elCompareStatus.textContent = 'Maksimal 4 formasi';
    $('#compare-open').focus();
    return;
  }
  save('ilkom-compare', [...selected].map(i => store.uuidAt(i)));
  const btn = button || elResults.querySelector(`[data-pick="${idx}"]`);
  if (btn) {
    const picked = selected.has(idx);
    btn.setAttribute('aria-pressed', String(picked));
    btn.textContent = picked ? '✓ Dipilih' : 'Bandingkan';
  }
  updateCompare();
}

function ensureInsight(r) {
  if (!r.odds) r.odds = chance(r, store.agencyStats(r.instansi));
  if (!r.work) r.work = workload(r);
  return r;
}

function showDetail(idx, pos = -1) {
  const r = detailRecord = ensureInsight(store.getRecord(idx));
  detailPos = pos >= 0 && lastIndices[pos] === idx ? pos : lastIndices.indexOf(idx);
  const { pagerHtml, bodyHtml } = renderDetailView(r, {
    agencyMark, agencyInfo: store.agencyInfo, agencyStats: store.agencyStats,
    references: store.meta.referensi, detailIndex: detailPos, detailTotal: lastIndices.length,
  });
  const wasOpen = dialog.open;
  if (wasOpen) content.scrollTop = 0;
  $('#detail-pager').innerHTML = pagerHtml;
  content.dataset.record = String(idx);
  content.innerHTML = bodyHtml;
  detailSections = [...content.querySelectorAll('[data-tab]')];
  detailTabButtons = [...content.querySelectorAll('[data-jump]')];
  detailOffsets = null;
  activeDetailTab = 'data';
  if (!wasOpen) {
    document.documentElement.classList.add('modal-open');
    dialog.showModal();
  }
}

function setActiveTab(id) {
  if (id === activeDetailTab) return;
  activeDetailTab = id;
  for (let i = 0; i < detailTabButtons.length; i++) detailTabButtons[i].toggleAttribute('aria-current', detailTabButtons[i].dataset.jump === id);
}

function openCompare() {
  const items = [...selected].map(i => ensureInsight(store.getRecord(i)));
  const wasOpen = dialog.open;
  if (wasOpen) content.scrollTop = 0;
  $('#detail-pager').innerHTML = ''; delete content.dataset.record;
  detailPos = -1; detailSections = []; detailTabButtons = []; detailOffsets = null;
  content.innerHTML = renderCompareHtml(items);
  if (!wasOpen) {
    document.documentElement.classList.add('modal-open');
    dialog.showModal();
  }
}

function exportResults() {
  const cell = v => { const s = String(v ?? ''); return '"' + (typeof v === 'string' && /^[\s]*[=+@-]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"'; };
  const lines = [['Jabatan','Instansi','Penempatan','Jalur','Kuota','Jumlah jurusan','Penghasilan minimum','Penghasilan maksimum'].map(cell).join(',')];
  const { meta, jab, inst, lokasi, jenis, jumlah, pendList, pendLen, salIdx, salMin, salMax } = store;
  for (let k = 0; k < lastIndices.length; k++) {
    const i = lastIndices[k], si = salIdx[i];
    lines.push([meta.jabatan[jab[i]], meta.instansi[inst[i]], meta.lokasi[lokasi[i]], meta.jenis[jenis[i]],
      jumlah[i], pendLen[pendList[i]], salMin[si] < 0 ? '' : salMin[si], salMax[si] < 0 ? '' : salMax[si]].map(cell).join(','));
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: 'formasi-ilkom.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wireSearch() {
  const listEl = $('#search-suggestions');
  let candidates = [], active = -1;
  const close = () => { listEl.hidden = true; active = -1; elSearch.setAttribute('aria-expanded', 'false'); elSearch.removeAttribute('aria-activedescendant'); };
  function show(rawFilters) {
    if (!elSearch.value.trim()) return close();
    candidates = search.suggest(elSearch.value, rawFilters || formFilters(), scope, 6);
    if (!candidates.length) return close();
    active = -1;
    listEl.innerHTML = candidates.map((item, idx) =>
      `<li id="search-option-${idx}" role="option" aria-selected="false" data-index="${idx}"><span><small>${escapeHtml(item.type)}</small>${escapeHtml(item.value)}</span><small>${quantity(item.count)} formasi</small></li>`
    ).join('');
    listEl.hidden = false; elSearch.setAttribute('aria-expanded', 'true'); elSearch.removeAttribute('aria-activedescendant');
  }
  function choose(idx) {
    const item = candidates[idx];
    elSearch.value = elSearch.value.slice(0, item.start) + item.value + elSearch.value.slice(item.end);
    close(); renderResults(); elSearch.focus();
  }
  elSearch.addEventListener('input', e => { if (!e.isComposing) show(renderResults()); });
  elSearch.addEventListener('focus', () => show());
  elSearch.addEventListener('blur', close);
  elSearch.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && !listEl.hidden) { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && !listEl.hidden) { e.preventDefault(); active >= 0 ? choose(active) : close(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (listEl.hidden) show();
      if (listEl.hidden) return;
      e.preventDefault();
      listEl.children[active]?.setAttribute('aria-selected', 'false');
      active = e.key === 'ArrowDown' ? (active + 1) % candidates.length : active <= 0 ? candidates.length - 1 : active - 1;
      const row = listEl.children[active];
      row.setAttribute('aria-selected', 'true'); elSearch.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({ block: 'nearest' });
    }
  });
  listEl.addEventListener('mousedown', e => { if (e.target.closest('[role="option"]')) e.preventDefault(); });
  listEl.addEventListener('click', e => { const r = e.target.closest('[data-index]'); if (r) choose(Number(r.dataset.index)); });
}

function wireFormasi() {
  if (formWired) return;
  formWired = true;
  applyFilters(saved('ilkom-filters', { jalur: 'UMUM' }));
  enhanceSearchableSelect(elSort);
  if (window.innerWidth > 800) ensureFilterSelectsEnhanced();
  renderRegions();
  updateProfileButtons();

  $('#region-panel').addEventListener('click', e => {
    const name = e.target.closest('[data-region]')?.dataset.region;
    if (!name) return;
    const chosen = new Set(selectedProvinces());
    chosen.has(name) ? chosen.delete(name) : chosen.add(name);
    setSelectedProvinces([...chosen]); cityOptions(elKota.value); renderResults();
  });
  $('#clear-region').addEventListener('click', () => { setSelectedProvinces([]); cityOptions(elKota.value); renderResults(); });
  $('#save-profile').addEventListener('click', () => { save('ilkom-profile', currentFilters()); updateProfileButtons('Profil disimpan.'); });
  $('#apply-profile').addEventListener('click', () => { applyFilters(saved('ilkom-profile', { jalur: 'UMUM' })); renderResults(); updateProfileButtons('Profil diterapkan.'); });
  $('#clear-profile').addEventListener('click', () => { save('ilkom-profile', null); updateProfileButtons('Profil dihapus.'); });
  elExport.addEventListener('click', exportResults);
  $('#compare-open').addEventListener('click', openCompare);
  elCompareToggle.addEventListener('click', openCompare);
  form.addEventListener('input', e => { if (e.target.id === 'provinsi') cityOptions(elKota.value); renderResults(); });
  form.addEventListener('reset', () => requestAnimationFrame(() => {
    elSearch.value = ''; elSort.value = 'quota'; setSelectedProvinces([]); cityOptions(); refreshFormDropdowns(); renderResults();
  }));
  wireSearch();
  elSort.addEventListener('change', () => renderResults());
  elResults.addEventListener('click', e => {
    const btn = e.target.closest('[data-id],[data-pick],[data-relax]');
    if (!btn) return;
    if (btn.dataset.id !== undefined) showDetail(Number(btn.dataset.id), btn.dataset.pos !== undefined ? Number(btn.dataset.pos) : -1);
    if (btn.dataset.pick !== undefined) editSelection(Number(btn.dataset.pick), btn);
    if (btn.dataset.relax !== undefined) {
      const item = relaxations[Number(btn.dataset.relax)], filters = currentFilters();
      if (item.key) filters[item.key] = Array.isArray(filters[item.key]) ? [] : '';
      applyFilters({ ...filters, search: item.query }); renderResults(); elCount.focus();
    }
  });
  window.addEventListener('scroll', scheduleVirtualUpdate, { passive: true });
  elFindInput.addEventListener('input', () => runVirtualFind(elFindInput.value));
  elFindInput.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeFindBar(); }
    else if (e.key === 'Enter') { e.preventDefault(); stepVirtualFind(e.shiftKey ? -1 : 1); }
  });
  $('#find-prev').addEventListener('click', () => stepVirtualFind(-1));
  $('#find-next').addEventListener('click', () => stepVirtualFind(1));
  $('#find-close').addEventListener('click', closeFindBar);
  window.addEventListener('resize', () => {
    detailOffsets = null;
    if (!vActive) return;
    const nextCols = window.innerWidth <= 540 ? 1 : 2;
    if (nextCols !== vCols) renderAllCards(lastIndices.length);
    else { syncVirtualOrigin(); updateVirtualWindow(); }
  }, { passive: true });
  $('#region-panel').addEventListener('toggle', e => {
    if (e.currentTarget.open) mountRegions();
    if (vActive) { syncVirtualOrigin(); updateVirtualWindow(); }
  });
  form.querySelector('.advanced').addEventListener('toggle', e => {
    if (e.currentTarget.open) ensureAdvancedSelectsEnhanced();
  });
  // Instant Cmd+F virtual find bar (>600 items), Cmd+Down/Up/End/Home, and '/' to focus search.
  window.addEventListener('keydown', e => {
    if (dialog.open) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'f' && vActive) {
      e.preventDefault(); openFindBar(); return;
    }
    if (!elFindBar.hidden && ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g' || e.key === 'F3')) {
      e.preventDefault(); stepVirtualFind(e.shiftKey ? -1 : 1); return;
    }
    if (!elFindBar.hidden && e.key === 'Escape') { e.preventDefault(); closeFindBar(); return; }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); elSearch.focus(); elSearch.select();
    } else if ((e.metaKey && e.key === 'ArrowDown') || (!e.metaKey && !e.ctrlKey && e.key === 'End')) {
      e.preventDefault();
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      updateVirtualWindow();
    } else if ((e.metaKey && e.key === 'ArrowUp') || (!e.metaKey && !e.ctrlKey && e.key === 'Home')) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'instant' });
      updateVirtualWindow();
    }
  });
  $('#filter-toggle').addEventListener('click', e => {
    const btn = e.currentTarget, expanded = btn.getAttribute('aria-expanded') === 'true';
    if (!expanded) ensureFilterSelectsEnhanced();
    btn.setAttribute('aria-expanded', String(!expanded));
    btn.innerHTML = `${icon('filter')} ${expanded ? 'Tampilkan filter' : 'Sembunyikan filter'}`;
    if (vActive) requestAnimationFrame(() => { syncVirtualOrigin(); updateVirtualWindow(); });
  });
  window.matchMedia('(min-width: 801px)').addEventListener('change', e => { if (e.matches) ensureFilterSelectsEnhanced(); });
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('modal-open');
    content.scrollTop = 0;
  });
  $('#detail-pager').addEventListener('click', e => {
    const step = Number(e.target.closest('[data-step]')?.dataset.step);
    const pos = (detailPos >= 0 ? detailPos : lastIndices.indexOf(Number(content.dataset.record))) + step;
    if (step && pos >= 0 && pos < lastIndices.length) showDetail(lastIndices[pos], pos);
  });
  content.addEventListener('scroll', () => {
    if (detailScrollRaf || !detailSections.length) return;
    detailScrollRaf = requestAnimationFrame(() => {
      detailScrollRaf = 0;
      if (!detailOffsets) {
        detailTabsH = content.querySelector('.detail-tabs')?.offsetHeight || 44;
        detailOffsets = detailSections.map(s => s.offsetTop);
      }
      const y = content.scrollTop + detailTabsH + 28;
      let cur = detailSections[0];
      for (let i = 1; i < detailSections.length; i++) {
        if (detailOffsets[i] <= y) cur = detailSections[i]; else break;
      }
      if (cur) setActiveTab(cur.dataset.tab);
    });
  }, { passive: true });
  content.addEventListener('submit', e => {
    const sim = e.target.closest('[data-simulate]');
    if (!sim) return;
    e.preventDefault();
    const r = store.getRecord(Number(sim.dataset.simulate)) || detailRecord, apps = Number(sim.elements.applicants.value);
    if (!(apps > 0)) return;
    sim.querySelector('[data-simulate-result]').textContent = apps <= r.jumlah
      ? `${quantity(apps)} pelamar untuk ${quantity(r.jumlah)} kursi. Jumlah pelamar tidak melebihi kursi, sehingga kelulusan bergantung pada ambang batas SKD dan SKB, bukan persaingan peringkat.`
      : `${quantity(apps)} pelamar untuk ${quantity(r.jumlah)} kursi: 1 kursi diperebutkan ${quantity(apps / r.jumlah)} orang. Jika semua pelamar setara, peluang kasar ${quantity(Math.min(100, r.jumlah / apps * 100))}%. ${apps > r.jumlah * 3 ? `Hanya ${quantity(r.jumlah * 3)} peserta terbaik yang lanjut ke SKB.` : 'Semua pelamar yang lolos ambang SKD dapat lanjut ke SKB.'}`;
  });
  content.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) dialog.close();
    const jump = e.target.closest('[data-jump]');
    if (jump) { content.querySelector(`#detail-${jump.dataset.jump}`)?.scrollIntoView({ block: 'start' }); setActiveTab(jump.dataset.jump); }
    const btn = e.target.closest('button');
    if (btn?.dataset.id !== undefined) showDetail(Number(btn.dataset.id));
    if (btn?.dataset.remove !== undefined) { editSelection(Number(btn.dataset.remove)); openCompare(); }
  });
}

function setScope(next, initial = false) {
  const changed = next !== scope;
  scope = next; document.documentElement.dataset.scope = next;
  const [lead, heading] = SCOPE_TEXT[next];
  $('#scope-lead').innerHTML = lead; $('#filter-title').textContent = heading;
  $('#degree-lock').hidden = next === 'semua'; $('#prodi-field').hidden = next !== 'semua';
  $('#source').textContent = next === 'semua'
    ? `${quantity(store.N)} formasi · ${quantity(store.meta.pendidikan.length)} jurusan · ${quantity(store.meta.instansi.length)} instansi`
    : `${quantity(store.ilkomIndices.length)} formasi dari ${quantity(store.meta.records_scanned)} entri sumber`;
  if (initial) { renderResults(); return; }
  if (!changed) return;
  renderRegions();
  const keep = currentFilters();
  applyFilters({ ...keep, prodi: next === 'semua' ? keep.prodi : '' });
  renderResults();
}

// --- Pelamar, Dokumen, Jadwal views ---
const STATS_COLS = [
  { key:'instansi', label:'Instansi', dir:'ascending' }, { key:'pelamar', label:'Pelamar', dir:'descending' },
  { key:'submit', label:'Submit', dir:'descending' }, { key:'ilkom', label:'Kursi Ilkom umum', dir:'descending' },
  { key:'proxy', label:'Submit/kursi Ilkom umum', opt:'Submit per kursi Ilkom umum', dir:'ascending' },
  { key:'all', label:'Semua kursi', dir:'descending' }, { key:'macro', label:'Submit/semua kursi', opt:'Submit per seluruh kursi', dir:'ascending' },
  { key:'completion', label:'% submit', opt:'Persentase submit', dir:'descending' },
];
const statsCollator = new Intl.Collator('id-ID', { sensitivity: 'base' });
let statsDir = 'ascending';

function renderStats() {
  const view = $('#pelamar');
  if (!statsRendered) {
    statsRendered = true;
    view.innerHTML = `<div class="intro"><h1>Statistik <em>pelamar</em></h1><p>Perbandingan instansi yang membuka formasi S-1 Ilmu Komputer.</p></div>
      <div class="toolbar"><label class="field">Cari instansi<input id="stats-search" type="search" placeholder="Contoh Kejaksaan"></label><label class="field">Snapshot<select id="snapshot"></select></label>
      <label class="field">Urutkan<select id="stats-sort">${STATS_COLS.map(c => `<option value="${c.key}"${c.key === 'proxy' ? ' selected' : ''}>${c.opt || c.label}</option>`).join('')}</select></label></div>
      <div id="stats-table"><p class="muted">Jumlah pelamar dan submit mencakup seluruh jabatan di instansi. Rasio Ilkom memakai penyebut kursi jalur umum yang menerima S-1 Ilmu Komputer. Data ini menunjukkan persaingan tingkat instansi.</p>
        <div class="table-wrap" tabindex="0" aria-label="Tabel pelamar per instansi"><table><thead><tr>${STATS_COLS.map(c => `<th scope="col" class="${c.key === 'instansi' ? '' : 'num'}"><button type="button" class="stats-heading" data-sort="${c.key}">${c.label}<span class="stats-sort-indicator">${icon('sort')}</span></button></th>`).join('')}</tr></thead><tbody></tbody></table></div>
        <p class="source" id="stats-source"></p></div>`;
    store.meta.snapshots.forEach((s, i) => $('#snapshot').add(new Option(s.as_of_label, i)));
    $('#snapshot').addEventListener('change', renderStats);
    $('#stats-sort').addEventListener('change', e => { statsDir = STATS_COLS.find(c => c.key === e.target.value).dir; renderStats(); });
    $('#stats-search').addEventListener('input', renderStats);
    $('#stats-table thead').addEventListener('click', e => {
      const btn = e.target.closest('[data-sort]');
      if (!btn) return;
      const sel = $('#stats-sort'), key = btn.dataset.sort;
      statsDir = sel.value === key ? (statsDir === 'ascending' ? 'descending' : 'ascending') : STATS_COLS.find(c => c.key === key).dir;
      sel.value = key; refreshSearchableSelect(sel); renderStats();
    });
    view.querySelectorAll('select').forEach(enhanceSearchableSelect);
  }
  const snap = store.meta.snapshots[Number($('#snapshot').value)], seats = store.umumSeats;
  const sort = $('#stats-sort').value, q = normal($('#stats-search').value).trim(), dir = statsDir === 'ascending' ? 1 : -1;
  const rows = snap.agencies.filter(a => seats.has(a.instansi) && (!q || normal(a.instansi).includes(q)))
    .map(a => { const ilkom = seats.get(a.instansi), all = store.meta.agency_capacity?.[a.instansi]; return { ...a, ilkom, all, proxy: a.submit / ilkom, macro: all ? a.submit / all : null, completion: a.pelamar ? a.submit / a.pelamar * 100 : null }; })
    .sort((a, b) => {
      const tie = statsCollator.compare(a.instansi, b.instansi);
      if (sort === 'instansi') return dir * tie;
      const l = a[sort], r = b[sort];
      return !Number.isFinite(l) ? (Number.isFinite(r) ? 1 : tie) : (Number.isFinite(r) ? dir * (l - r) || tie : -1);
    });
  for (const btn of view.querySelectorAll('[data-sort]')) {
    const th = btn.closest('th'), d = btn.dataset.sort === sort ? statsDir : '';
    d ? th.setAttribute('aria-sort', d) : th.removeAttribute('aria-sort');
    btn.querySelector('.stats-sort-indicator').innerHTML = icon(d ? 'chevron' : 'sort');
  }
  $('#stats-table tbody').innerHTML = rows.map(r => `<tr>${STATS_COLS.map(({ key }) =>
    key === 'instansi' ? `<td>${escapeHtml(r.instansi)}</td>` : `<td class="num">${Number.isFinite(r[key]) ? quantity(r[key]) + (key === 'completion' ? '%' : '') : '—'}</td>`
  ).join('')}</tr>`).join('') || `<tr><td colspan="${STATS_COLS.length}">Instansi tidak ditemukan.</td></tr>`;
  $('#stats-source').innerHTML = `${officialLink(snap.source_url, snap.source)} · ${escapeHtml(snap.as_of_label)}`;
}

function renderDocuments() {
  if (docsRendered) return;
  docsRendered = true;
  const refs = store.meta.referensi, active = store.ilkomAgencies, names = new Set([...active].map(normal));
  const docs = [
    { name: 'KepmenPANRB No. 674 Tahun 2026 · mekanisme dan ambang batas SKD', url: official.selection },
    { name: 'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026 · jadwal seleksi', url: refs.schedule_url },
    { name: 'Pengumuman resmi Kejaksaan RI · CPNS 2026', url: official.prosecutor },
    { name: 'Portal rekrutmen Mahkamah Agung · CPNS 2026', url: official.court },
    ...refs.docs.filter(i => names.has(normal(i.instansi))),
  ].map((item, idx) => ({ ...item, idx, haystack: normal(`${item.name} ${item.instansi || ''}`), previewable: /drive\.google\.com\/file\/d\//.test(item.url) || /\.pdf(?:$|#)/i.test(item.url) }));
  const entries = store.meta.instansi_info.map(info => ({ info, name: info.instansi || info.instansi_pdf, haystack: norm(`${info.instansi_pdf} ${info.sumber_pdf}`) }));
  $('#dokumen').innerHTML = `<div class="intro"><h1>Dokumen <em>seleksi</em></h1><p>Pengumuman instansi, jadwal, dan dasar hukum CPNS 2026.</p></div>
    <label class="field">Cari instansi atau dokumen<input type="search" id="doc-search" placeholder="Contoh Kejaksaan"></label>
    <div class="document-layout"><ul class="doclist" id="doc-list"></ul><section id="doc-preview" hidden aria-label="Pratinjau dokumen"></section></div>
    <section class="agency-directory"><h2>Ringkasan seleksi per instansi</h2><div id="agency-directory">
      ${entries.map(e => `<details class="agency-archive"><summary><span>${escapeHtml(e.name)}</span>${active.has(e.name) ? '' : '<small>Di luar katalog Ilkom</small>'}</summary><div>${renderAgencySummary(e.info)}</div></details>`).join('')}
      <p class="muted" id="agency-empty" hidden>Ringkasan instansi tidak ditemukan.</p></div></section>`;
  const archiveNodes = [...$('#agency-directory').querySelectorAll('.agency-archive')], emptyNote = $('#agency-empty');
  function refresh() {
    const q = normal($('#doc-search').value), words = q.trim() ? q.trim().split(/\s+/) : [];
    let vis = 0;
    for (let i = 0; i < entries.length; i++) { const show = !words.length || words.every(w => entries[i].haystack.includes(w)); archiveNodes[i].hidden = !show; if (show) vis++; }
    emptyNote.hidden = vis > 0;
    const items = q ? docs.filter(i => i.haystack.includes(q)) : docs;
    $('#doc-list').innerHTML = items.length ? items.map(i => `<li>${icon('file')} ${officialLink(i.url, i.name)} ${i.previewable ? `<button class="text-button" type="button" data-doc="${i.idx}">Pratinjau</button>` : ''}</li>`).join('') : '<li>Dokumen tidak ditemukan.</li>';
  }
  $('#doc-search').addEventListener('input', refresh);
  $('#doc-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-doc]');
    if (!btn) return;
    const item = docs[Number(btn.dataset.doc)], url = item.url.replace(/(drive\.google\.com\/file\/d\/[^/]+)\/view$/, '$1/preview');
    const preview = $('#doc-preview');
    preview.hidden = false;
    preview.innerHTML = `<div class="document-head">${officialLink(item.url, item.name)} <button class="outline" type="button" data-clear-doc>Tutup</button></div><iframe title="${escapeHtml(item.name)}" src="${escapeHtml(url)}" referrerpolicy="no-referrer"></iframe>`;
    preview.querySelector('button').focus(); preview.scrollIntoView({ block: 'nearest' });
  });
  $('#doc-preview').addEventListener('click', e => { if (e.target.closest('[data-clear-doc]')) { $('#doc-preview').hidden = true; $('#doc-preview').replaceChildren(); $('#doc-search').focus(); } });
  refresh();
}

const MONTHS = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
function renderSchedule() {
  if (schedRendered) return;
  schedRendered = true;
  const { schedule, schedule_url } = store.meta.referensi, stage = schedule.find(e => e.no === 2);
  let statusHtml = '';
  const m = /^(\d{1,2}) (\w{3}) s\.d\. (\d{1,2}) (\w{3}) (\d{4})$/.exec(stage?.dates);
  if (m) {
    const [, sd, sm, ed, em, y] = m, day = 86400000;
    const open = Date.UTC(+y, MONTHS.indexOf(sm), +sd), close = Date.UTC(+y, MONTHS.indexOf(em), +ed);
    const today = Date.parse(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format() + 'T00:00:00Z');
    const rem = (close - today) / day;
    const txt = today < open ? 'Pendaftaran belum dibuka' : rem > 0 ? `${quantity(rem)} hari menuju batas pendaftaran` : rem === 0 ? 'Hari terakhir pendaftaran' : 'Masa pendaftaran telah berakhir';
    statusHtml = `<div class="schedule-status">${icon('calendar')} <div><strong>${txt}</strong><div class="muted">${escapeHtml(stage.dates)} · WIB</div></div></div>`;
  }
  $('#jadwal').innerHTML = `<div class="intro"><h1>Jadwal <em>seleksi</em></h1><p>Rencana nasional dari pengumuman sampai usul penetapan NIP. Cek pengumuman instansi untuk penyesuaian.</p></div>${statusHtml}
    <p>${officialLink(schedule_url, 'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026')}</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Tahap</th><th scope="col">Jadwal</th></tr></thead><tbody>${schedule.map(e => `<tr><td>${escapeHtml(e.name)}</td><td>${escapeHtml(e.dates)}</td></tr>`).join('')}</tbody></table></div>`;
}

function route() {
  const cur = currentView(), sec = sectionOf(cur);
  delete document.documentElement.dataset.initialView;
  document.querySelectorAll('[data-view]').forEach(v => { v.hidden = v.id !== sec; });
  document.querySelectorAll('.header nav a').forEach(a => a.hash === `#${cur}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  elCompareTray.hidden = sec !== 'formasi' || !selected.size;
  if (sec !== 'formasi') { closeFindBar(); window.scrollTo(0, 0); }
  if (!ready) return;
  if (sec === 'jadwal') renderSchedule();
  else if (sec === 'pelamar') renderStats();
  else if (sec === 'dokumen') renderDocuments();
  else {
    const first = !formWired;
    if (first) { scope = cur === 'semua' ? 'semua' : 'ilkom'; wireFormasi(); }
    setScope(cur === 'semua' ? 'semua' : 'ilkom', first);
  }
}

window.addEventListener('hashchange', route);
route();

loadCatalogBin('data/catalog.bin?v=5').then(s => {
  store = s;
  const st = document.createElement('style');
  st.textContent = cardCssRules(s.meta.instansi, s.meta.logos);
  document.head.append(st);
  escInst = s.meta.instansi.map(fastEsc);
  escJab = s.meta.jabatan.map(fastEsc);
  escJenis = s.meta.jenis.map(fastEsc);
  escLok = s.meta.lokasi.map(fastEsc);
  lowInst = s.meta.instansi.map(v => v.toLowerCase());
  lowJab = s.meta.jabatan.map(v => v.toLowerCase());
  lowJenis = s.meta.jenis.map(v => v.toLowerCase());
  lowLok = s.meta.lokasi.map(v => v.toLowerCase());
  hasLogo = s.meta.instansi.map(ag => Boolean(s.meta.logos[ag]));
  langTag = s.langObjList.map(l => `<i class="t${l.type === 'post' || l.type === 'admin' ? ' a' : ''}">${fastEsc(l.label)}</i>`);
  selTag = s.selObjList.map(k => `<i class="t${k.type === 'cat' ? ' g' : ''}">${fastEsc(k.label)}</i>`);
  carTag = s.careerByJab.map(c => `<i class="t${c.type === 'principal' || c.type === 'middle' ? ' g' : ''}">${fastEsc(c.label)}</i>`);
  salText = Array.from({ length: s.salMin.length }, (_, i) => {
    const lo = s.salMin[i], hi = s.salMax[i];
    return lo > 0 && hi > 0 ? (lo === hi ? money(lo) : `${money(lo)} – ${money(hi)}`)
      : lo > 0 ? `Mulai ${money(lo)}` : hi > 0 ? `Hingga ${money(hi)}` : 'Tidak dicantumkan SSCASN (lihat proyeksi THP)';
  });
  lowSal = salText.map(v => v.toLowerCase());
  selected = new Set(store.findIndicesByUuids(saved('ilkom-compare', []).slice(0, 4)));
  search = createStoreSearch(store, idx => selected.has(idx));
  ready = true;
  route();
}).catch(err => {
  $('#source').textContent = 'Katalog gagal dimuat. Buka situs melalui server lokal dan muat ulang halaman.';
  elCount.textContent = 'Data belum tersedia';
  elResults.textContent = err.message;
  console.error(err);
});
