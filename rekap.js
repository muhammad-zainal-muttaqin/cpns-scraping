// Rekap view: every CPNS 2026 formation across all degrees, grouped by instansi, jabatan, jurusan,
// provinsi, or jalur. Only a small index loads with the view; an agency's formations load when a
// group that needs them is opened, and each formation opens the same full analysis as Jelajah.
const MODES = [
  ['instansi', 'Instansi'], ['jabatan', 'Jabatan'], ['jurusan', 'Jurusan'],
  ['provinsi', 'Provinsi'], ['jalur', 'Jalur'],
];
const GROUP_PAGE = 150;
const ROW_PAGE = 100;

export async function renderRekap(root, ctx) {
  const {escapeHtml, quantity, money, agencyMark, analysis, insight, loadJson, prepare} = ctx;
  const index = await loadJson('data/semua/index.json');
  const agencyNames = index.agencies.map(a => a[0]);
  const groups = {instansi: index.agencies.map((a, i) => [a[0], a[1], a[2], [i]]), ...index.groups};
  const agencyCache = new Map();
  const loadAgency = i => {
    if (!agencyCache.has(i)) agencyCache.set(i, loadJson(`data/semua/${i}.json`).then(prepare));
    return agencyCache.get(i);
  };
  const payCache = new Map();
  const payOf = record => {
    let rows = payCache.get(record.id);
    if (!rows) {
      rows = insight.projection(record, insight.careerPath(record, record.career), analysis.allowanceOf(record));
      payCache.set(record.id, rows);
    }
    return rows;
  };
  const byId = new Map();
  let mode = 'instansi', filter = '', shown = GROUP_PAGE;
  const flags = {antiMentok: false, umum: false};
  const passes = r => (!flags.umum || r.jenis_formasi === 'UMUM')
    && (!flags.antiMentok || r.career.type === 'principal' || r.career.type === 'middle');

  root.innerHTML = `<div class="intro"><h1>Rekap <em>semua formasi</em></h1><p>Seluruh formasi CPNS 2026 dari SSCASN, semua jurusan. Buka grup untuk memuat formasinya, lalu klik Detail untuk analisis lengkap: peluang, roadmap tes, jenjang karier, THP, tunjangan, beban kerja, serta exit dan ikatan.</p></div>
    <dl class="facts rekap-facts"><div><dt>Formasi</dt><dd>${quantity(index.formasi)}</dd></div><div><dt>Kursi</dt><dd>${quantity(index.kursi)}</dd></div><div><dt>Instansi</dt><dd>${quantity(index.agencies.length)}</dd></div><div><dt>Jurusan</dt><dd>${quantity(index.groups.jurusan.length)}</dd></div><div><dt>Sumber</dt><dd>SSCASN · ${escapeHtml(new Date(index.source_date).toLocaleDateString('id-ID', {dateStyle: 'long'}))}</dd></div></dl>
    <div class="rekap-modes" role="group" aria-label="Kelompokkan menurut">${MODES.map(([id, label]) => `<button type="button" class="outline" data-rekap-mode="${id}" aria-pressed="${id === mode}">${label}</button>`).join('')}</div>
    <div class="rekap-flags"><label><input type="checkbox" data-rekap-flag="antiMentok"> Anti mentok (bisa sampai golongan IV)</label><label><input type="checkbox" data-rekap-flag="umum"> Jalur UMUM saja</label></div>
    <label class="field rekap-filter">Cari grup<input type="search" id="rekap-filter" placeholder="Contoh: informatika, Kemenkes, Jawa Timur" autocomplete="off"></label>
    <p class="muted" id="rekap-count" role="status"></p>
    <div id="rekap-groups"></div>`;

  const groupsEl = root.querySelector('#rekap-groups');
  let visible = [];

  function renderGroups() {
    const term = filter.toLowerCase();
    visible = groups[mode].filter(g => !term || g[0].toLowerCase().includes(term));
    root.querySelector('#rekap-count').textContent = `${quantity(visible.length)} grup${visible.length > shown ? `, ${quantity(shown)} ditampilkan` : ''}`;
    groupsEl.innerHTML = visible.slice(0, shown).map(([name, formasi, kursi], i) =>
      `<details class="rekap-group" data-rekap-group="${i}"><summary>${mode === 'instansi' ? agencyMark(name) : ''}<span class="rekap-name">${escapeHtml(name)}</span><span class="muted">${quantity(formasi)} formasi · ${quantity(kursi)} kursi</span></summary><div class="rekap-body"></div></details>`).join('')
      + (visible.length > shown ? `<button type="button" class="outline" data-rekap-more-groups>Tampilkan ${quantity(Math.min(GROUP_PAGE, visible.length - shown))} grup lagi</button>` : '');
  }

  const keyOf = {
    instansi: r => r.instansi, jabatan: r => r.nama_jabatan, jalur: r => r.jenis_formasi,
    provinsi: r => r.region?.provinsi || 'Belum terpetakan',
  };
  const inGroup = (r, name) => mode === 'jurusan'
    ? (r.pendidikan_list.length ? r.pendidikan_list : ['Tidak tercantum']).includes(name)
    : keyOf[mode](r) === name;

  function rowHtml(r) {
    byId.set(r.id, r);
    const rows = payOf(r);
    const first = rows[0], fourth = rows[1] || rows[0], last = rows.at(-1);
    const reqs = (r.persyaratan || []).filter(item => item.nama);
    const degrees = r.pendidikan_list;
    return `<tr>
      <td><strong>${escapeHtml(r.nama_jabatan)}</strong>${mode === 'instansi' ? '' : `<div class="muted">${escapeHtml(r.instansi)}</div>`}<div class="muted">${escapeHtml(r.lokasi_raw || '')}</div></td>
      <td>${escapeHtml(r.jenis_formasi)}</td>
      <td class="num">${quantity(r.jumlah)}</td>
      <td>${degrees.length > 3 ? `<details><summary>${quantity(degrees.length)} jurusan</summary><ul>${degrees.map(d => `<li>${escapeHtml(d)}</li>`).join('')}</ul></details>` : escapeHtml(degrees.join(', ') || '—')}</td>
      <td>${escapeHtml(r.career.label)}</td>
      <td class="num">${money(first.net)}</td>
      <td class="num">${money(fourth.net)}</td>
      <td class="num">${money(last.net)}<div class="muted">${last.grade}, th ${last.year}</div></td>
      <td>${reqs.length ? `<details><summary>${quantity(reqs.length)} syarat</summary><ul>${reqs.map(item => `<li>${escapeHtml(item.nama)}</li>`).join('')}</ul></details>` : '<span class="muted">—</span>'}</td>
      <td><button type="button" class="outline" data-rekap-detail="${escapeHtml(r.id)}">Detail</button></td>
    </tr>`;
  }

  function appendRows(body) {
    const items = body._items, start = body._shown || 0, end = Math.min(items.length, start + ROW_PAGE);
    body.querySelector('tbody').insertAdjacentHTML('beforeend', items.slice(start, end).map(rowHtml).join(''));
    body._shown = end;
    const more = body.querySelector('[data-rekap-more-rows]');
    if (end >= items.length) more?.remove();
    else if (more) more.textContent = `Tampilkan ${quantity(Math.min(ROW_PAGE, items.length - end))} formasi lagi`;
  }

  async function fillGroup(details) {
    const body = details.querySelector('.rekap-body');
    if (body.dataset.loaded) return;
    body.dataset.loaded = '1';
    const [name, , , agencyIdx] = visible[+details.dataset.rekapGroup];
    body.innerHTML = '<p class="muted">Memuat formasi…</p>';
    try {
      const lists = await Promise.all(agencyIdx.map(loadAgency));
      body._items = lists.flat().filter(r => inGroup(r, name) && passes(r)).sort((a, b) => b.jumlah - a.jumlah);
      if (!body._items.length) { body.innerHTML = '<p class="muted">Tidak ada formasi yang cocok dengan filter.</p>'; return; }
      body.innerHTML = `<div class="table-wrap"><table class="rekap-table"><thead><tr><th>Jabatan</th><th>Jalur</th><th class="num">Kursi</th><th>Jurusan</th><th>Jenjang karier</th><th class="num">THP CPNS</th><th class="num">THP tahun 4</th><th class="num">THP puncak</th><th>Persyaratan</th><th></th></tr></thead><tbody></tbody></table></div>
        ${body._items.length > ROW_PAGE ? '<button type="button" class="outline" data-rekap-more-rows></button>' : ''}
        <p class="muted">THP per bulan, pegawai lajang: gaji pokok, tunjangan, tukin per kelas, dan uang makan bersih, dikurangi iuran. Rincian dan dasar hukumnya ada di Detail, tab Karier dan gaji.</p>`;
      appendRows(body);
    } catch (error) {
      delete body.dataset.loaded;
      body.innerHTML = `<p class="muted">Gagal memuat: ${escapeHtml(error.message)}</p>`;
    }
  }

  root.addEventListener('toggle', event => {
    if (event.target.matches?.('.rekap-group') && event.target.open) fillGroup(event.target);
  }, true);

  root.addEventListener('change', event => {
    const flag = event.target.dataset?.rekapFlag;
    if (!flag) return;
    flags[flag] = event.target.checked;
    // Opened groups re-render under the new filter.
    root.querySelectorAll('.rekap-group').forEach(group => {
      const body = group.querySelector('.rekap-body');
      delete body.dataset.loaded; body._shown = 0;
      if (group.open) fillGroup(group);
    });
  });

  let filterTimer;
  root.querySelector('#rekap-filter').addEventListener('input', event => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => { filter = event.target.value.trim(); shown = GROUP_PAGE; renderGroups(); }, 150);
  });

  root.addEventListener('click', event => {
    const modeBtn = event.target.closest('[data-rekap-mode]');
    if (modeBtn) {
      mode = modeBtn.dataset.rekapMode;
      shown = GROUP_PAGE;
      root.querySelectorAll('[data-rekap-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === modeBtn)));
      renderGroups();
      return;
    }
    if (event.target.closest('[data-rekap-more-groups]')) { shown += GROUP_PAGE; renderGroups(); return; }
    const moreRows = event.target.closest('[data-rekap-more-rows]');
    if (moreRows) { appendRows(moreRows.closest('.rekap-body')); return; }
    const detailBtn = event.target.closest('[data-rekap-detail]');
    if (detailBtn) ctx.openDetail(byId.get(detailBtn.dataset.rekapDetail));
  });

  renderGroups();
  return agencyNames;
}
