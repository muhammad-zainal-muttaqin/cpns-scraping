// Rekap view: every S-1 Ilmu Komputer formation grouped by instansi, jabatan, provinsi, or jalur.
// Group bodies render only when a group is opened, so the page stays light until the user asks.
import { icon } from './icons.js';

const MODES = [
  ['instansi', 'Instansi', r => r.instansi],
  ['jabatan', 'Jabatan', r => r.nama_jabatan],
  ['provinsi', 'Provinsi', r => r.region?.provinsi || 'Tidak tercantum'],
  ['jalur', 'Jalur', r => r.jenis_formasi],
];

export function renderRekap(root, ctx) {
  const {records, catalog, escapeHtml, quantity, money, agencyMark, analysis, insight} = ctx;

  // Pay projection per record, computed once on first need.
  const payCache = new Map();
  const payOf = record => {
    let rows = payCache.get(record.id);
    if (!rows) {
      const allowance = analysis.allowanceOf(record);
      rows = insight.projection(record, insight.careerPath(record, record.career), allowance);
      payCache.set(record.id, rows);
    }
    return rows;
  };

  const present = new Set(records.map(r => r.instansi));
  const closed = Object.entries(catalog.agency_capacity || {}).filter(([name]) => !present.has(name));
  const seats = records.reduce((sum, r) => sum + r.jumlah, 0);
  let mode = 'instansi';

  root.innerHTML = `<div class="intro"><h1>Rekap <em>formasi</em></h1><p>Semua formasi S-1 Ilmu Komputer CPNS 2026 dari SSCASN, lengkap dengan jenjang karier, THP, dan persyaratan. Buka grup untuk melihat isinya.</p></div>
    <dl class="facts rekap-facts"><div><dt>Formasi</dt><dd>${quantity(records.length)}</dd></div><div><dt>Kursi</dt><dd>${quantity(seats)}</dd></div><div><dt>Instansi membuka Ilkom</dt><dd>${quantity(present.size)} dari ${quantity(present.size + closed.length)}</dd></div><div><dt>Sumber</dt><dd>SSCASN · ${escapeHtml(new Date(catalog.source_date).toLocaleDateString('id-ID', {dateStyle: 'long'}))}</dd></div></dl>
    <div class="rekap-modes" role="group" aria-label="Kelompokkan menurut">${MODES.map(([id, label]) => `<button type="button" class="outline" data-rekap-mode="${id}" ${id === mode ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${label}</button>`).join('')}</div>
    <div id="rekap-groups"></div>
    ${closed.length ? `<h2 class="rekap-closed-title">Instansi tanpa formasi S-1 Ilmu Komputer</h2><p class="muted">Instansi ini membuka CPNS 2026, tetapi SSCASN tidak mencantumkan S-1 Ilmu Komputer pada formasinya.</p>
      <ul class="rekap-closed">${closed.map(([name, total]) => `<li>${agencyMark(name)}<span>${escapeHtml(name)}</span><span class="muted">${quantity(total)} kursi total</span></li>`).join('')}</ul>` : ''}`;

  const groupsEl = root.querySelector('#rekap-groups');

  function groupsFor(modeId) {
    const key = MODES.find(([id]) => id === modeId)[2];
    const map = new Map();
    for (const r of records) {
      const k = key(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return [...map.entries()].sort((a, b) => b[1].reduce((s, r) => s + r.jumlah, 0) - a[1].reduce((s, r) => s + r.jumlah, 0));
  }

  function renderGroups() {
    const groups = groupsFor(mode);
    groupsEl.innerHTML = groups.map(([name, items], index) => {
      const kursi = items.reduce((s, r) => s + r.jumlah, 0);
      const min = Math.min(...items.map(r => r.penghasilan_min || Infinity));
      const max = Math.max(...items.map(r => r.penghasilan_max || 0));
      const pay = Number.isFinite(min) && max ? ` · SSCASN ${money(min)}–${money(max)}` : '';
      return `<details class="rekap-group" data-rekap-group="${index}"><summary>${mode === 'instansi' ? agencyMark(name) : ''}<span class="rekap-name">${escapeHtml(name)}</span><span class="muted">${quantity(items.length)} formasi · ${quantity(kursi)} kursi${pay}</span></summary><div class="rekap-body"></div></details>`;
    }).join('');
    groupsEl._groups = groups;
  }

  function rowHtml(r) {
    const rows = payOf(r);
    const first = rows[0], fourth = rows[1] || rows[0], last = rows.at(-1);
    const reqs = (r.persyaratan || []).filter(item => item.nama);
    const other = mode === 'instansi' ? '' : `<div class="muted">${escapeHtml(r.instansi)}</div>`;
    return `<tr>
      <td><strong>${escapeHtml(r.nama_jabatan)}</strong>${other}<div class="muted">${escapeHtml(r.lokasi_raw || '')}</div></td>
      <td>${escapeHtml(r.jenis_formasi)}</td>
      <td class="num">${quantity(r.jumlah)}</td>
      <td>${escapeHtml(r.career.label)}</td>
      <td class="num">${money(first.net)}</td>
      <td class="num">${money(fourth.net)}</td>
      <td class="num">${money(last.net)}<div class="muted">${last.grade}, th ${last.year}</div></td>
      <td>${reqs.length ? `<details><summary>${quantity(reqs.length)} syarat</summary><ul>${reqs.map(item => `<li>${escapeHtml(item.nama)}</li>`).join('')}</ul></details>` : '<span class="muted">—</span>'}</td>
      <td><button type="button" class="outline" data-rekap-detail="${escapeHtml(r.id)}">Detail</button></td>
    </tr>`;
  }

  function fillGroup(details) {
    const body = details.querySelector('.rekap-body');
    if (body.dataset.loaded) return;
    body.dataset.loaded = '1';
    const items = groupsEl._groups[+details.dataset.rekapGroup][1].slice().sort((a, b) => b.jumlah - a.jumlah);
    body.innerHTML = `<div class="table-wrap"><table class="rekap-table"><thead><tr><th>Jabatan</th><th>Jalur</th><th class="num">Kursi</th><th>Jenjang karier</th><th class="num">THP CPNS</th><th class="num">THP tahun 4</th><th class="num">THP puncak</th><th>Persyaratan</th><th></th></tr></thead><tbody>${items.map(rowHtml).join('')}</tbody></table></div>
      <p class="muted">THP per bulan untuk pegawai lajang: gaji pokok, tunjangan jabatan, tukin per kelas, dan uang makan bersih, dikurangi iuran. Rincian ada di Detail, tab Karier dan gaji.</p>`;
  }

  root.addEventListener('toggle', event => {
    const details = event.target;
    if (details.matches?.('.rekap-group') && details.open) fillGroup(details);
  }, true);

  root.addEventListener('click', event => {
    const modeBtn = event.target.closest('[data-rekap-mode]');
    if (modeBtn) {
      mode = modeBtn.dataset.rekapMode;
      root.querySelectorAll('[data-rekap-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === modeBtn)));
      renderGroups();
      return;
    }
    const detailBtn = event.target.closest('[data-rekap-detail]');
    if (detailBtn) ctx.openDetail(detailBtn.dataset.rekapDetail);
  });

  renderGroups();
}

export const rekapIcon = () => icon('chart');
