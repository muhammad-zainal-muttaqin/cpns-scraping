// Icons, Indonesia map points, virtualized searchable select, agency notes, detail & compare views.
import { official, skdThreshold, allowanceOf, pay, careerPath, exitRules, projection, tukinScheme, tukinAt, generalAllowance } from './analysis.js?v=8';
import { norm } from './search.js?v=8';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, ch => ESC[ch]);
const numFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const idrFmt = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const quantity = v => (Number.isInteger(v) && v >= 0 && v < 1000 ? String(v) : numFmt.format(v));
export const money = v => idrFmt.format(v);
export const officialLink = (url, name) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
export const list = items => `<ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
export const finance = r => {
  const { penghasilan_min: min, penghasilan_max: max } = r;
  return min > 0 && max > 0 ? (min === max ? money(min) : `${money(min)} – ${money(max)}`)
    : min > 0 ? `Mulai ${money(min)}` : max > 0 ? `Hingga ${money(max)}` : 'Tidak dicantumkan SSCASN (lihat proyeksi THP)';
};

const PATHS = {
  brand:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m10 8-4 4 4 4m4-8 4 4-4 4"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
  chart:'<path d="M4 4v16h16M8 16v-3m4 3V8m4 8v-5m4 5V5"/>',
  file:'<path d="M7 3h7l4 4v14H6V3zm7 0v5h4M9 12h6m-6 4h6"/>',
  calendar:'<rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6m8-6v6M4 11h16m-11 5h2m3 0h2"/>',
  external:'<path d="M13 4h7v7m0-7-8 8m6 1v6H5V6h6"/>',
  moon:'<path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M19 5l-1.4 1.4"/>',
  filter:'<path d="M4 7h16M7 12h10m-7 5h4"/><circle cx="8" cy="7" r="1.8" fill="currentColor"/><circle cx="15" cy="12" r="1.8" fill="currentColor"/>',
  pin:'<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 12h18m-10 0v2h2v-2"/>',
  building:'<path d="m3 9 9-6 9 6H3Zm2 10h14m-11-9v7m4-7v7m4-7v7M3 21h18"/>',
  money:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01m12 0h.01"/>',
  cap:'<path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5m4-2v5"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h1m-1 6h1m-1 6h1"/>',
  compare:'<rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/>',
  save:'<path d="M6 4h12v16l-6-4-6 4z"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  trend:'<path d="m3 17 6-6 4 4 7-9m-6 0h6v6"/>',
  speech:'<path d="M4 5h16v12H9l-5 3V5Zm4 5h8m-8 3h5"/>',
  screen:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  angle:'<path d="m9 5 7 7-7 7"/>',
  sort:'<path d="m7 10 5-5 5 5m-10 4 5 5 5-5"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
};
let spriteMounted = false;
const iconCache = Object.create(null);
export function icon(name) {
  if (typeof document !== 'undefined' && !spriteMounted && document.body) {
    spriteMounted = true;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('hidden', ''); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = Object.entries(PATHS).map(([k, d]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${d}</symbol>`).join('');
    document.body.prepend(svg);
  }
  return iconCache[name] ??= `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">${spriteMounted ? `<use href="#i-${name}"/>` : (PATHS[name] || '')}</svg>`;
}

export function cardCssRules(instansi, logos) {
  const bldSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#13634c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS.building}</svg>`;
  return `.r-h[data-ag=""]{background-image:url("data:image/svg+xml,${encodeURIComponent(bldSvg)}");background-size:22px 22px}` + instansi.map((ag, i) => {
    const asset = logos[ag];
    return asset ? `.r-h[data-ag="${i}"]{background-image:url("assets/logos/${asset.replace(/"/g, '%22')}")}` : '';
  }).join('');
}

const POINTS = {
  aceh:[96,4.6], sumut:[98.7,2.5], sumbar:[100.5,-.9], riau:[101.8,.8], jambi:[103,-1.6], sumsel:[104,-3.2],
  bengkulu:[102.4,-3.7], lampung:[105,-5.1], babel:[106.4,-2.3], kepri:[104.6,1.8], banten:[106,-6.3], jakarta:[107,-5.95],
  jabar:[107.6,-6.9], jateng:[109.8,-7.05], diy:[110.5,-8], jatim:[112.6,-7.5], bali:[115.1,-8.4], ntb:[117.7,-8.6],
  ntt:[122.5,-9], kalbar:[110.1,.2], kalteng:[113.4,-1.6], kalsel:[115.2,-2.9], kaltim:[117,-.35], kaltara:[116.6,3.1],
  sulbar:[119.2,-2.7], sulsel:[120.1,-4.6], sulteng:[121.2,-1.2], sultra:[122.7,-4.05], gorontalo:[122.8,.7], sulut:[124.9,1.4],
  malut:[127.8,.9], maluku:[129.1,-3.5], papbar_daya:[131.2,-.9], papbar:[133.9,-1.8], pap_tengah:[136.2,-3.4],
  pap_peg:[139.2,-4.25], papua:[140.15,-2.25], pap_sel:[139.6,-7.2],
};
export const mapPoint = id => POINTS[id] ? [(POINTS[id][0] - 94) * 12 / 576 * 100, (7 - POINTS[id][1]) * 12 / 224 * 100] : null;

// --- Virtualized searchable select (handles 4,464 #prodi options in <1ms) ---
const controls = new WeakMap();
const NON_ASCII = /[^\x00-\x7F]/;
const searchNorm = v => NON_ASCII.test(v) ? v.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('id-ID') : v.toLowerCase();
const ROW_H = 34;
const selValueDesc = typeof HTMLSelectElement !== 'undefined' ? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value') : null;
export const refreshSearchableSelect = select => controls.get(select)?.();

function ensureVirtualData(select) {
  if (select._vItems) return select._vItems;
  const values = select._vValues;
  if (!values) return null;
  const norms = select._vRaw ? select._vRaw.toLowerCase().split('\x00') : null;
  const items = new Array(values.length + 1);
  items[0] = { value: '', text: select._vAny, norm: searchNorm(select._vAny) };
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    items[i + 1] = { value: v, text: v, norm: norms ? norms[i] : searchNorm(v) };
  }
  return (select._vItems = items);
}

function hasVirtualValue(select, s) {
  if (!s) return false;
  if (!select._vSet) select._vSet = new Set(select._vValues || []);
  return select._vSet.has(s);
}

export function setVirtualOptions(select, values, any, preferred = '', preRaw = null) {
  select._vValues = values; select._vRaw = preRaw; select._vAny = any;
  select._vItems = null; select._vSet = null;
  if (!select._vPatched) {
    select._vPatched = true;
    Object.defineProperty(select, 'value', {
      get() { return selValueDesc.get.call(this); },
      set(v) {
        const s = String(v ?? ''), valid = s && hasVirtualValue(this, s) ? s : '';
        if (!valid) {
          if (this.options.length !== 1 || this.options[0].textContent !== this._vAny) {
            this.innerHTML = `<option value="">${escapeHtml(this._vAny)}</option>`;
          }
          selValueDesc.set.call(this, '');
        } else {
          if (this.options.length !== 2 || this.options[1].value !== valid) {
            this.innerHTML = `<option value="">${escapeHtml(this._vAny)}</option><option value="${escapeHtml(valid)}">${escapeHtml(valid)}</option>`;
          }
          selValueDesc.set.call(this, valid);
        }
      },
      configurable: true,
    });
  }
  select.value = preferred;
  refreshSearchableSelect(select);
}

export function enhanceSearchableSelect(select) {
  if (controls.has(select)) return;
  const field = select.closest('.field');
  const labelText = [...field.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
  const id = select.id || select.name;
  const wrapper = document.createElement('div');
  wrapper.className = field.className;
  wrapper.innerHTML = `<div id="${id}-label" class="dropdown-label"></div><div class="dropdown">
    <button type="button" class="dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-panel" aria-labelledby="${id}-label ${id}-value"><span id="${id}-value"></span>${icon('chevron')}</button>
    <div id="${id}-panel" class="dropdown-panel" hidden>
      <label class="dropdown-input">${icon('search')}<input id="${id}-query" type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-options" autocomplete="off" spellcheck="false"></label>
      <ul id="${id}-options" class="dropdown-options" role="listbox" aria-label="Pilihan"></ul>
      <p class="dropdown-empty" role="status" hidden>Pilihan tidak ditemukan.</p>
    </div></div>`;
  wrapper.querySelector('.dropdown-label').textContent = labelText;
  field.replaceWith(wrapper); wrapper.append(select); select.hidden = true;

  const dropdown = wrapper.querySelector('.dropdown'), trigger = wrapper.querySelector('.dropdown-trigger');
  const display = trigger.querySelector('span'), input = wrapper.querySelector('input');
  const panel = wrapper.querySelector('.dropdown-panel'), listEl = wrapper.querySelector('.dropdown-options');
  const empty = wrapper.querySelector('.dropdown-empty'), isMulti = select.multiple;
  const searchLabel = `Cari ${labelText.toLocaleLowerCase('id-ID')}`;
  input.placeholder = searchLabel; input.setAttribute('aria-label', searchLabel);
  listEl.setAttribute('aria-label', labelText);
  if (isMulti) listEl.setAttribute('aria-multiselectable', 'true');

  let items = [], shown = [], active = -1, virtual = false, winStart = -1, winEnd = -1, hasSpecific = false, maxListH = 256;
  const checkSvg = icon('check');
  const fireChange = () => { select.dispatchEvent(new Event('input', { bubbles: true })); select.dispatchEvent(new Event('change', { bubbles: true })); };

  function rebuildItems() {
    if (select._vValues) { items = select._vItems || []; return; }
    const opts = select.options;
    items = new Array(opts.length);
    for (let i = 0; i < opts.length; i++) { const o = opts[i]; items[i] = { opt: o, value: o.value, text: o.text, norm: o._norm ??= searchNorm(o.text) }; }
  }

  function updateDisplay() {
    if (!isMulti) {
      display.textContent = select.selectedOptions[0]?.text ?? select._vAny ?? 'Pilih opsi';
      trigger.removeAttribute('title'); return;
    }
    const chosen = [...select.selectedOptions].filter(o => o.value !== '');
    if (!chosen.length) { display.textContent = select.options[0]?.text ?? 'Semua'; trigger.removeAttribute('title'); }
    else if (chosen.length === 1) { display.textContent = chosen[0].text; trigger.title = chosen[0].text; }
    else { display.textContent = `${chosen.length} ${labelText.toLocaleLowerCase('id-ID')} dipilih`; trigger.title = chosen.map(o => o.text).join(', '); }
  }

  const isSelected = it => it.opt ? (isMulti && it.value === '' ? !hasSpecific : it.opt.selected) : select.value === it.value;
  const rowHtml = (it, i) => {
    const sel = isSelected(it);
    return `<li id="${id}-option-${i}" data-index="${i}" role="option" aria-selected="${sel}"${i === active ? ' data-active=""' : ''}>${escapeHtml(it.text)}${sel ? checkSvg : ''}</li>`;
  };

  function renderWindow(force = false) {
    if (!virtual) return;
    const total = shown.length, start = Math.max(0, Math.floor(listEl.scrollTop / ROW_H) - 4);
    const end = Math.min(total, start + Math.ceil(maxListH / ROW_H) + 9);
    if (!force && start === winStart && end === winEnd) return;
    winStart = start; winEnd = end;
    listEl.style.paddingTop = `${start * ROW_H}px`;
    listEl.style.paddingBottom = `${(total - end) * ROW_H}px`;
    let html = '';
    for (let i = start; i < end; i++) html += rowHtml(shown[i], i);
    listEl.innerHTML = html;
  }

  function setActive(index, scroll = true) {
    listEl.querySelector('[data-active]')?.removeAttribute('data-active');
    active = index;
    if (active < 0 || active >= shown.length) { input.removeAttribute('aria-activedescendant'); return; }
    if (virtual) {
      if (scroll) {
        const top = active * ROW_H, bot = top + ROW_H;
        if (top < listEl.scrollTop) listEl.scrollTop = top;
        else if (bot > listEl.scrollTop + maxListH) listEl.scrollTop = bot - maxListH;
      }
      if (active < winStart || active >= winEnd) renderWindow(true);
    }
    const row = listEl.querySelector(`[data-index="${active}"]`);
    if (row) {
      row.dataset.active = ''; input.setAttribute('aria-activedescendant', row.id);
      if (scroll && !virtual) {
        const top = row.offsetTop, bot = top + row.offsetHeight;
        if (top < listEl.scrollTop) listEl.scrollTop = top;
        else if (bot > listEl.scrollTop + listEl.clientHeight) listEl.scrollTop = bot - listEl.clientHeight;
      }
    }
  }

  function positionPanel() {
    const rect = dropdown.getBoundingClientRect(), below = window.innerHeight - rect.bottom, above = rect.top;
    const opensUp = below < 220 && above > below;
    dropdown.dataset.direction = opensUp ? 'up' : 'down';
    dropdown.dataset.align = rect.left + Math.max(rect.width, 220) > window.innerWidth - 8 ? 'end' : 'start';
    maxListH = Math.max(80, Math.min(256, (opensUp ? above : below) - 62));
    listEl.style.maxHeight = `${maxListH}px`;
  }

  function render(query, preserveScroll = false) {
    if (select._vValues && !items.length) items = ensureVirtualData(select) || [];
    const prevScroll = preserveScroll ? listEl.scrollTop : 0, prevActive = active;
    const words = searchNorm(query).trim().split(/\s+/), hasFilter = words[0].length > 0;
    hasSpecific = isMulti && [...select.selectedOptions].some(o => o.value !== '');
    if (!hasFilter && select._vValues) shown = items;
    else {
      shown = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.opt?.disabled) continue;
        if (hasFilter) {
          let ok = true;
          for (let w = 0; w < words.length; w++) if (!it.norm.includes(words[w])) { ok = false; break; }
          if (!ok) continue;
        }
        shown.push(it);
      }
    }
    virtual = shown.length > 80;
    empty.hidden = shown.length > 0; listEl.hidden = !shown.length; winStart = winEnd = -1;
    active = preserveScroll ? (prevActive >= 0 && prevActive < shown.length ? prevActive : -1)
      : query ? (shown.length ? 0 : -1)
      : select._vValues ? (select.value ? shown.findIndex(it => it.value === select.value) : 0) : shown.findIndex(it => it.opt.selected);
    if (!virtual) {
      listEl.style.paddingTop = listEl.style.paddingBottom = '';
      listEl.innerHTML = shown.map(rowHtml).join('');
      listEl.scrollTop = preserveScroll ? prevScroll : 0;
    } else {
      listEl.scrollTop = preserveScroll ? prevScroll : (active > 0 ? Math.max(0, active * ROW_H - maxListH / 2) : 0);
      renderWindow(true);
    }
    const row = active >= 0 ? listEl.querySelector(`[data-index="${active}"]`) : null;
    if (row) input.setAttribute('aria-activedescendant', row.id); else input.removeAttribute('aria-activedescendant');
  }

  function close(restore = false) {
    panel.hidden = true; trigger.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant'); updateDisplay();
    if (restore) trigger.focus({ preventScroll: true });
  }
  function open() {
    positionPanel(); panel.hidden = false; trigger.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-expanded', 'true');
    input.value = ''; render(''); input.focus({ preventScroll: true });
  }
  function choose(index) {
    const it = shown[index];
    if (!it) return;
    if (isMulti) {
      const opt = it.opt;
      if (opt.value === '') {
        const had = [...select.selectedOptions].some(i => i.value !== '');
        for (const i of select.options) i.selected = i.value === '';
        updateDisplay(); render(input.value, true);
        if (!had) return;
      } else {
        opt.selected = !opt.selected;
        const any = [...select.selectedOptions].some(i => i.value !== '' && i.selected);
        for (const i of select.options) if (i.value === '') i.selected = !any;
        updateDisplay(); render(input.value, true);
      }
      return fireChange();
    }
    const changed = select.value !== it.value;
    select.value = it.value; close(true);
    if (changed) fireChange();
  }

  listEl.addEventListener('scroll', () => { if (virtual) renderWindow(); }, { passive: true });
  trigger.addEventListener('click', () => (panel.hidden ? open() : close(true)));
  trigger.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (panel.hidden) open(); } });
  dropdown.addEventListener('focusout', e => { if (!dropdown.contains(e.relatedTarget)) close(); });
  input.addEventListener('input', e => { e.stopPropagation(); render(input.value); });
  input.addEventListener('keydown', e => {
    if (e.isComposing || !['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Escape') { e.stopPropagation(); close(true); return; }
    if (e.key === 'Enter') { choose(active); return; }
    if (shown.length) setActive(e.key === 'ArrowDown' ? Math.min(active + 1, shown.length - 1) : active < 0 ? shown.length - 1 : Math.max(active - 1, 0));
  });
  listEl.addEventListener('mousedown', e => { if (e.target.closest('[role="option"]')) e.preventDefault(); });
  listEl.addEventListener('click', e => { const r = e.target.closest('[role="option"]'); if (r) choose(Number(r.dataset.index)); });

  const sync = () => { rebuildItems(); trigger.disabled = input.disabled = select.disabled; updateDisplay(); if (!panel.hidden) render(input.value, true); };
  select.addEventListener('change', sync);
  controls.set(select, sync);
  sync();
}

// --- Agency announcement summaries (rendered directly, zero lazy hydration) ---
const ARCHIVE_BASE = 'https://github.com/muhammad-zainal-muttaqin/cpns-scraping/blob/25eb506a0359007ba1a8858dd3b9bf9a7adfd09c/CASN/';
const present = v => v !== null && v !== undefined && v !== '';
const jobKey = name => norm(name?.split('(')[0]);

export function renderAgencySummary(info, jobName) {
  if (!info) return '';
  const det = (t, h) => h ? `<details class="agency-section"><summary>${t}</summary>${h}</details>` : '';
  const paras = vals => vals.filter(present).map(v => `<p>${escapeHtml(v)}</p>`).join('');
  const entries = vals => {
    const filled = vals.filter(([, v]) => present(v));
    return filled.length ? `<dl class="agency-facts">${filled.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>` : '';
  };
  const optList = items => items?.length ? list(items) : '';
  const key = jobKey(jobName);
  const jobs = key ? info.jabatan_relevan.filter(j => { const n = jobKey(j.nama); return n.startsWith(key) || key.startsWith(n); }) : info.jabatan_relevan;
  const jobsHtml = jobs.map(j => `<div class="agency-job"><h4>${escapeHtml(j.nama)}</h4>
    ${entries([['Kuota umum', j.alokasi_umum], ['Kuota seluruh jalur', j.alokasi_total], ['Penghasilan', j.penghasilan]])}
    ${paras([j.tugas])}${optList(j.syarat_khusus)}${j.tes_praktik_kerja ? `<p><strong>Tes praktik.</strong> ${escapeHtml(j.tes_praktik_kerja)}</p>` : ''}
    ${optList(j.materi_skb)}${j.halaman?.length ? `<p class="muted">Halaman sumber ${escapeHtml(j.halaman.join(', '))}</p>` : ''}</div>`).join('');
  const w = info.bobot || {}, g = info.syarat_umum || {};
  const wRows = w.rincian_skb?.map(p => `<tr><td>${escapeHtml(p.komponen)}</td><td class="num">${present(p.bobot) ? escapeHtml(p.bobot) + '%' : '—'}</td></tr>`).join('');
  const sRows = info.jadwal?.map(r => `<tr><td>${escapeHtml(r.kegiatan)}</td><td>${escapeHtml(r.waktu)}</td></tr>`).join('');
  const stages = info.tahapan?.map(s => `<li><strong>${escapeHtml(s.nama)}.</strong> ${escapeHtml([s.metode, s.keterangan].filter(Boolean).join(' · '))}</li>`).join('');
  const docs = info.dokumen?.map(d => `<li><strong>${escapeHtml(d.nama)}.</strong> ${escapeHtml(d.ketentuan)}</li>`).join('');
  return `<p class="muted">${escapeHtml([info.nomor_pengumuman, info.tanggal_pengumuman].filter(Boolean).join(' · '))} ${info.sumber_url ? officialLink(info.sumber_url, 'PDF sumber resmi') : officialLink(ARCHIVE_BASE + encodeURIComponent(info.sumber_pdf), 'PDF sumber dari arsip')}</p>
    ${paras([info.peringatan])}${jobsHtml}
    ${det('Tahapan dan bobot seleksi', entries([['SKD', present(w.skd) ? w.skd + '%' : null], ['SKB', present(w.skb) ? w.skb + '%' : null]]) + (stages ? `<ol>${stages}</ol>` : '') + (wRows ? `<div class="table-wrap"><table><thead><tr><th>Komponen SKB</th><th class="num">Bobot</th></tr></thead><tbody>${wRows}</tbody></table></div>` : '') + paras([w.catatan]) + optList(info.kelulusan))}
    ${det('Jadwal instansi', (sRows ? `<div class="table-wrap"><table><thead><tr><th>Tahap</th><th>Jadwal</th></tr></thead><tbody>${sRows}</tbody></table></div>` : '') + paras([info.jadwal_catatan]))}
    ${det('Syarat umum dan dokumen', entries([['Usia', g.usia], ['IPK minimal', g.ipk_min], ['Akreditasi', g.akreditasi]]) + optList(g.daftar) + (docs ? `<ul>${docs}</ul>` : '') + paras([info.ketentuan_unggah]) + optList(info.ketentuan_penting))}
    ${det('Catatan ekstraksi', optList(info.catatan_ekstraksi))}`;
}

// --- Detail & Compare Views ---
const careerCache = new WeakMap();
function cachedCareer(r) {
  let c = careerCache.get(r);
  if (!c) {
    const path = careerPath(r, r.career), allowance = allowanceOf(r);
    careerCache.set(r, c = { path, allowance, scheme: tukinScheme(r, r.career), rows: projection(r, path, allowance) });
  }
  return c;
}
const BKN_BOOK = 'https://www.bkn.go.id/wp-content/uploads/2024/12/Buku-Profil-JF-18122024.pdf';
const DETAIL_TABS = [['data','Data BKN'], ['roadmap','Roadmap tes'], ['peluang','Peluang'], ['karir','Karier dan gaji'], ['tunjangan','Tunjangan'], ['beban','Beban kerja'], ['exit','Exit dan ikatan']];

export function renderDetailView(record, { agencyMark, agencyInfo, agencyStats, references, detailIndex, detailTotal }) {
  const info = agencyInfo.get(record.instansi), reqs = (record.persyaratan || []).filter(i => i.nama);
  const stageDate = re => info?.jadwal?.find(r => re.test(r.kegiatan))?.waktu || references.schedule?.find(r => re.test(r.name))?.dates || '';
  const badge = (s, l, suf = '') => `<span class="score"><strong>${quantity(s)}${suf}</strong> ${escapeHtml(l)}</span>`;
  const factorTable = (fs, tot, lbl) => `<div class="table-wrap"><table class="factors"><tbody>${fs.map(f => `<tr><td>${escapeHtml(f.label)}</td><td class="num ${f.points > 0 ? 'up' : f.points < 0 ? 'down' : ''}">${f.points > 0 ? '+' : ''}${quantity(f.points)}</td></tr>`).join('')}<tr class="total"><th scope="row">${lbl}</th><td class="num">${quantity(tot)}</td></tr></tbody></table></div>`;

  const ls = record.language, sk = record.selection, odds = record.odds;
  const steps = [
    ['Seleksi administrasi', stageDate(/^seleksi administrasi/i), `Verifikasi ${quantity((record.persyaratan || []).length)} dokumen yang tercantum di SSCASN. Pelamar yang tidak memenuhi syarat dapat menyanggah dalam masa sanggah.`],
    ['SKD CAT BKN, bobot 40%', stageDate(/pelaksanaan skd|^pelaksanaan seleksi kompetensi dasar/i), `TWK, TIU, dan TKP. Ambang jalur ${record.jenis_formasi.toLowerCase()}: ${skdThreshold(record.jenis_formasi) || 'lihat Kepmen PANRB 674/2026'}. Peserta yang lolos ambang dan masuk peringkat 3 kali kuota, yaitu ${quantity(odds.skbSeats)} orang untuk formasi ini, lanjut ke SKB.`],
  ];
  if (ls.type === 'post' || ls.type === 'admin') steps.push([ls.type === 'post' ? 'Unggah sertifikat bahasa setelah SKD' : 'Sertifikat bahasa saat mendaftar', '', ls.text]);
  steps.push([`SKB, bobot 60%. ${sk.label}`, stageDate(/pelaksanaan skb/i), sk.text]);
  steps.push(['Integrasi nilai, sanggah, DRH, dan NIP', stageDate(/^pengumuman (kelulusan|hasil akhir|hasil integrasi)|pengumuman kelulusan/i), 'Nilai akhir = 40% SKD + 60% SKB. Peringkat terbaik sesuai kuota lanjut ke masa sanggah, pengisian DRH, dan usul penetapan NIP.']);
  const roadmapHtml = `<ol class="roadmap">${steps.map(([t, d, x]) => `<li><div class="roadmap-head"><strong>${escapeHtml(t)}</strong>${d ? `<span class="muted">${escapeHtml(d)}</span>` : ''}</div><p>${escapeHtml(x)}</p></li>`).join('')}</ol><p class="muted">${officialLink(official.selection, 'Kepmen PANRB 674/2026')} · ${officialLink(sk.url, 'Pengumuman atau sumber SKB')}${info ? ' · Jadwal dari pengumuman instansi' : ' · Jadwal nasional BKN'}</p>`;

  const stats = agencyStats(record.instansi);
  const chanceHtml = `${badge(odds.score, odds.label, '%')}<p>Skor ini estimasi heuristik dari struktur formasi. BKN tidak memublikasikan jumlah pelamar per formasi, sehingga skor ini bukan peluang lolos.</p>
    ${factorTable(odds.factors, odds.score, 'Skor (dasar 50, batas 5–95)')}
    <form class="simulate" data-simulate="${record.idx}"><label class="field">Jumlah pelamar formasi ini, jika Anda mengetahuinya<input type="number" min="1" name="applicants" placeholder="Contoh 45" required></label><button class="outline" type="submit">Hitung</button><p class="muted" role="status" data-simulate-result></p></form>
    ${stats ? `<h4>Pelamar instansi per ${escapeHtml(stats.label)}</h4><dl class="facts"><div><dt>Pelamar</dt><dd>${quantity(stats.pelamar)}</dd></div><div><dt>Sudah submit</dt><dd>${quantity(stats.submit)} (${quantity(stats.submit / stats.pelamar * 100)}%)</dd></div><div><dt>Submit per kursi instansi</dt><dd>${quantity(stats.ratio)} × (${quantity(stats.seats)} kursi)</dd></div></dl><p class="muted">Angka tingkat instansi untuk semua jabatan, bukan pelamar jabatan ini. ${officialLink(stats.source, 'Sumber infografik')} · <a href="#pelamar" data-close>Bandingkan instansi</a></p>` : '<p class="muted">Statistik pelamar untuk instansi ini belum tersedia.</p>'}`;

  const c = record.career, { path, allowance, scheme, rows } = cachedCareer(record), p = pay(record);
  const fmtLv = allowance.functional ? allowance.names.map((n, i) => `${n} ${allowance.levels[i] != null ? money(allowance.levels[i]) : 'tunjangan umum'}`).join(' → ') : '';
  const allowTxt = allowance.functional
    ? `${allowance.basis && allowance.levels.some(v => v != null) ? officialLink(allowance.url, allowance.basis) : 'Perpres tunjangan jabatan fungsional ini belum terbit'}: ${fmtLv}. ${allowance.general ? `Jenjang yang belum punya Perpres tunjangan menerima ${officialLink(allowance.generalUrl, 'tunjangan umum Perpres 12/2006 Pasal 2')} ${money(generalAllowance(p.entry))}. ` : ''}${allowance.bkn === 'match' ? `Besaran cocok dengan ${officialLink(BKN_BOOK, 'Buku Profil JF BKN 2024')}. ` : allowance.bkn === 'none' ? `${officialLink(BKN_BOOK, 'Buku Profil JF BKN 2024')} mencatat jabatan ini belum memiliki Perpres tunjangan. ` : ''}${allowance.note ? escapeHtml(allowance.note) + ' ' : ''}Selama CPNS: tunjangan umum ${money(generalAllowance(p.entry))}.`
    : `${officialLink(allowance.url, allowance.basis)}, ${money(generalAllowance(p.entry))} (golongan ${p.entry.split('/')[0]}).`;
  const careerHtml = `<p><strong>${escapeHtml(c.label)}</strong></p>${c.ladder.length ? list(c.ladder) : ''}<p>${escapeHtml(c.text)} ${officialLink(c.url, 'Dasar aturan')}</p>
    <h4>Proyeksi THP per bulan, naik pangkat reguler tiap 4 tahun</h4>
    <div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Gol.</th><th>Jenjang</th><th class="num">Kelas</th><th class="num">Gaji pokok</th><th class="num">${allowance.functional ? 'Tunj. fungsional' : 'Tunj. umum'}</th><th class="num">Tukin</th><th class="num">Uang makan</th><th class="num">Potongan</th><th class="num">THP / bulan</th><th class="num">Rata-rata + THR & gaji-13</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>Tahun ${r.year}${r.year === 0 ? ' (CPNS)' : ''}</td><td>${r.grade}</td><td>${r.level}</td><td class="num">${r.cls}</td><td class="num">${money(r.gapok)}</td><td class="num">${money(r.allow)}${r.profession ? `<div class="muted">+ profesi ${money(r.profession)}</div>` : ''}</td><td class="num">${money(r.tukin)}</td><td class="num">${money(r.mealNet)}</td><td class="num">−${money(r.cut)}</td><td class="num"><strong>${money(r.net)}</strong></td><td class="num">${money(r.averaged)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">Estimasi pegawai lajang dengan kinerja dan kehadiran penuh. Gaji pokok naik berkala tiap 2 tahun (${officialLink(official.salary, 'PP 5/2024')}); selama CPNS gaji pokok dan tukin dibayar 80%. Komponen dan dasar hukumnya ada di bagian Tunjangan.${rows.some(r => r.profession) ? ' Tunjangan profesi 1× gaji pokok setelah sertifikasi (diasumsikan mulai tahun ke-4), tukin dikurangi tunjangan profesi; profesor ditambah tunjangan kehormatan 2× gaji pokok (UU 14/2005, Perpres 19/2025 Pasal 7).' : ''} Potongan: iuran pensiun dan THT 8% gaji pokok, BPJS Kesehatan 1%; PPh 21 ditanggung pemerintah. Kolom terakhir: THP setahun ditambah THR dan gaji ke-13, dibagi 12, belum termasuk tunjangan keluarga dan beras. Puncak ${path.peak} memerlukan angka kredit, kinerja, dan formasi jenjang.</p>`;

  const allowRows = [
    [`Gaji pokok ${p.entry} (PP 5/2024)`, `${money(p.base)} / bulan`, `Selama CPNS dibayar 80%: ${money(p.probationBase)}.`],
    [`Tukin kelas ${scheme.entryClass}`, `${money(tukinAt(scheme.table, scheme.entryClass))} / bulan`, `${scheme.url ? officialLink(scheme.url, scheme.basis) : escapeHtml(scheme.basis)}${scheme.matched ? ', kelas cocok dengan angka SSCASN' : ''}. ${allowance.functional ? `Kelas per jenjang: ${escapeHtml(c.ladderData.levels.map(l => `${l.name} ${l.cls + scheme.shift}`).join(', '))}.` : 'Pelaksana tetap di kelas yang sama.'} Selama CPNS 80%. Dibayar sesuai capaian kinerja dan kehadiran.`, true],
    [allowance.functional ? `Tunjangan jabatan fungsional ${allowance.names[allowance.entry] || ''}` : 'Tunjangan umum', `${money(allowance.functional ? (allowance.amount ?? generalAllowance(p.entry)) : generalAllowance(p.entry))} / bulan`, allowTxt, true],
    [`Uang makan golongan ${p.entry.split('/')[0]}`, `${money(p.mealPerDay)} / hari`, `Sekitar ${money(p.meal)} per bulan untuk 22 hari kerja, bersih ${money(p.mealNet)}. Tidak dibayar saat cuti atau dinas luar.`],
    ['Tunjangan suami atau istri', `${money(p.spouse)} / bulan`, '10% gaji pokok. Jika pasangan sama-sama ASN, hanya dibayar kepada salah satu.'],
    ['Tunjangan anak', `${money(p.child)} / anak`, '2% gaji pokok per anak, paling banyak 2 anak.'],
    ['Tunjangan beras', `${money(p.rice)} / jiwa`, '10 kg per jiwa dengan harga Rp7.242/kg, untuk pegawai, pasangan, dan paling banyak 2 anak.'],
    ['THR dan gaji ke-13', '2 kali setahun', 'Dibayar pada dua waktu terpisah. Komponennya gaji pokok, tunjangan melekat, dan tukin sesuai PP tahun berjalan, tanpa uang makan.'],
  ];
  const allowanceHtml = `<div class="table-wrap"><table class="allowances"><tbody>${allowRows.map(([n, v, note, html]) => `<tr><th scope="row">${escapeHtml(n)}<span class="muted">${html ? note : escapeHtml(note)}</span></th><td class="num">${escapeHtml(v)}</td></tr>`).join('')}</tbody></table></div><p class="muted">${officialLink(official.salary, 'PP 5/2024')} · ${officialLink(official.probation, 'Gaji pokok CPNS 80%')} · ${officialLink(official.meal, 'PMK 32/2025 standar biaya masukan 2026')}. Tunjangan keluarga dan beras dihitung dari gaji pokok PNS penuh.</p>`;

  const w = record.work;
  const workloadHtml = `${badge(w.score, w.label, ' / 100')}<p>Skor ini estimasi heuristik dari nama jabatan, instansi, dan lokasi penempatan. Beban nyata bergantung pada unit kerja dan pimpinan.</p>${factorTable(w.factors, w.score, 'Skor beban kerja')}<dl class="facts"><div><dt>Jam kerja</dt><dd>07.30–16.00 pada hari kerja, sesuai ketentuan instansi</dd></div><div><dt>Mobilitas</dt><dd>${w.field ? 'Ada kegiatan lapangan atau dinas luar' : 'Sebagian besar di kantor'}</dd></div></dl><p class="muted">Acuan jam kerja: Perpres 21/2023 tentang hari kerja dan jam kerja ASN, 37,5 jam per minggu.</p>`;

  const rules = exitRules(info), docs = references.docs.filter(i => i.instansi === record.instansi);
  const exitHtml = `${rules.length ? `<h4>Ketentuan ${escapeHtml(record.instansi)}</h4>${list(rules)}` : '<p>Ringkasan pengumuman instansi ini belum memuat ketentuan khusus tentang pengunduran diri atau ikatan dinas. Periksa pengumuman resmi.</p>'}
    <h4>Aturan nasional</h4><ul><li><strong>Larangan melamar 2 tahun.</strong> Peserta yang mengundurkan diri setelah lulus tahap akhir atau setelah mendapat NIP tidak boleh melamar CASN pada 2 tahun anggaran berikutnya (PermenPANRB 6/2024).</li><li><strong>Masa pengabdian minimal 5 tahun.</strong> CPNS tidak boleh pindah instansi sebelum 5 tahun sejak diangkat. Pengajuan pindah sebelum waktunya dianggap mengundurkan diri.</li><li><strong>Sanksi kecurangan.</strong> Pelamar yang memberi keterangan tidak benar dapat digugurkan, termasuk setelah pengumuman akhir.</li></ul>
    ${info ? `<details class="agency-section"><summary>Ringkasan pengumuman instansi</summary>${renderAgencySummary(info, record.nama_jabatan)}</details>` : ''}
    ${docs.length ? `<p>${docs.map(d => officialLink(d.url, d.name)).join(' · ')}</p>` : ''}
    <p class="muted">${officialLink(official.sscasn, 'Daftar formasi resmi SSCASN')} · Kode ${escapeHtml(record.jabatan_kode || '—')}</p>`;

  const facts = [
    ['Jalur', record.jenis_formasi], ['Kuota', `${quantity(record.jumlah)} kursi`],
    ['Usia', record.usia_min && record.usia_max ? `${record.usia_min}–${record.usia_max} tahun` : 'Tidak tercantum'],
    ['Penghasilan', `${finance(record)} (gaji pokok + tukin menurut SSCASN, belum termasuk tunjangan dan uang makan)`],
    ['STR', record.is_butuh_str ? 'Tercantum pada formasi' : 'Tidak ditandai'],
    ['Penempatan', [record.region?.provinsi, record.region?.kab_kota].filter(Boolean).join(' · ') || 'Tidak tercantum'],
    ...(record.region?.cakupan ? [['Wilayah kerja', record.region.cakupan.join(', ')]] : []),
  ];
  const pagerHtml = detailIndex >= 0 ? `<button type="button" class="outline" data-step="-1" aria-label="Formasi sebelumnya" ${detailIndex === 0 ? 'disabled' : ''}>${icon('angle')}<span class="pager-label"> Sebelumnya</span></button><span class="muted">${quantity(detailIndex + 1)} / ${quantity(detailTotal)}</span><button type="button" class="outline" data-step="1" aria-label="Formasi berikutnya" ${detailIndex === detailTotal - 1 ? 'disabled' : ''}><span class="pager-label">Berikutnya </span>${icon('arrow')}</button>` : '';
  const blk = (id, t, b) => `<section class="detail-section" id="detail-${id}" data-tab="${id}"><h3>${t}</h3>${b}</section>`;
  const bodyHtml = `<div class="detail-agency">${agencyMark(record.instansi)}<p class="agency">${escapeHtml(record.instansi)} · ${escapeHtml(record.jabatan_kode || '')}</p></div><h2 id="detail-title">${escapeHtml(record.nama_jabatan)}</h2>
    <p class="placement">${icon('pin')} ${escapeHtml(record.lokasi_raw)}</p>
    <div class="tags">${[['screen', sk.label], ['speech', ls.label], ['trend', `Peluang ${odds.label.toLowerCase()} ${odds.score}%`], ['briefcase', `Beban ${w.label.toLowerCase()} ${w.score}/100`]].map(([n, t]) => `<span class="tag">${icon(n)} ${escapeHtml(t)}</span>`).join('')}</div>
    <nav class="detail-tabs" aria-label="Bagian detail formasi">${DETAIL_TABS.map(([id, l], i) => `<button type="button" data-jump="${id}" ${i === 0 ? 'aria-current="true"' : ''}>${l}</button>`).join('')}</nav>
    ${blk('data', 'Data resmi SSCASN', `<dl class="facts">${facts.map(([n, v]) => `<div><dt>${n}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>
      <h4>Kualifikasi pendidikan (${quantity(record.pendidikan_list.length)})</h4><ul class="degrees">${record.pendidikan_list.map(i => `<li${/^S-1 ILMU KOMPUTER$/i.test(i) ? ' class="match"' : ''}>${escapeHtml(i)}</li>`).join('')}</ul>
      <h4>Deskripsi pekerjaan</h4><p>${escapeHtml(record.jobdesc || 'SSCASN tidak mencantumkan uraian tugas untuk formasi ini. Uraian umum jabatan ada di tab Karier dan gaji (dasar aturan).')}</p>
      <h4>Persyaratan administrasi (${quantity(reqs.length)})</h4>${reqs.length ? `<ol>${reqs.map(i => `<li>${escapeHtml(i.nama)} <span class="tag ${i.mandatory === false ? '' : 'amber'}">${escapeHtml(i.mandatory === false ? 'Opsional' : i.wajib_label || 'Wajib')}</span></li>`).join('')}</ol>` : '<p>Belum tercantum.</p>'}`)}
    ${blk('roadmap', 'Roadmap seleksi', roadmapHtml)}${blk('peluang', 'Analisis peluang', chanceHtml)}
    ${blk('karir', 'Karier dan proyeksi gaji', careerHtml)}${blk('tunjangan', 'Gaji pokok dan tunjangan', allowanceHtml)}
    ${blk('beban', 'Pola kerja dan beban', workloadHtml)}${blk('exit', 'Exit, ikatan dinas, dan aturan instansi', exitHtml)}`;
  return { pagerHtml, bodyHtml };
}

export function renderCompareHtml(items) {
  return `<h2 id="detail-title">Bandingkan formasi</h2>${items.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Aspek</th>${items.map(i => `<th scope="col">${escapeHtml(i.nama_jabatan)}</th>`).join('')}</tr></thead><tbody>
    ${[['Instansi', r => r.instansi], ['Penempatan', r => [r.region?.provinsi, r.region?.kab_kota].filter(Boolean).join(' · ') || r.lokasi_raw], ['Jalur', r => r.jenis_formasi], ['Kuota', r => quantity(r.jumlah)], ['Jurusan yang diterima', r => quantity(r.pendidikan_list.length)], ['Penghasilan SSCASN', finance], ['Bahasa', r => r.language.label], ['SKB', r => r.selection.label], ['Jenjang', r => r.career.label], ['Golongan masuk → puncak', r => { const c = cachedCareer(r); return `${c.path.entry} → ${c.path.peak}`; }],
      ['THP CPNS / bulan', r => money(cachedCareer(r).rows[0].net)], ['THP tahun ke-4', r => cachedCareer(r).rows[1] ? money(cachedCareer(r).rows[1].net) : '—'],
      ['THP di puncak', r => money(cachedCareer(r).rows.at(-1).net)], ['Tukin kelas masuk', r => { const c = cachedCareer(r); return `${money(tukinAt(c.scheme.table, c.scheme.entryClass))} · kelas ${c.scheme.entryClass}`; }],
      ['Tunjangan jabatan', r => { const a = cachedCareer(r).allowance; return a.functional ? (a.amount != null ? `${money(a.amount)} (${a.names[a.entry]})` : 'Tunjangan umum, Perpres belum terbit') : 'Tunjangan umum'; }],
      ['Skor peluang', r => `${r.odds.score}% · ${r.odds.label}`], ['Skor beban kerja', r => `${r.work.score}/100 · ${r.work.label}`]]
      .map(([n, fn]) => `<tr><th scope="row">${n}</th>${items.map(i => `<td>${escapeHtml(fn(i))}</td>`).join('')}</tr>`).join('')}
    <tr><th scope="row">Tindakan</th>${items.map(i => `<td><button class="outline" data-id="${i.idx}">Detail</button> <button class="text-button" data-remove="${i.idx}">Hapus</button></td>`).join('')}</tr>
    </tbody></table></div>` : '<p>Belum ada formasi dipilih.</p>'}`;
}
