# Panduan Agent · CPNS Scraping (`Formasi Ilkom · CPNS 2026`)

Catatan teknis dan jebakan yang sudah terbukti di repositori ini agar tidak terulang di sesi berikutnya.

## 1. GitHub Pages & Cache Safari (`?v=N`)

- **Cache `index.html` 10 menit**: GitHub Pages mengirim `Cache-Control: max-age=600` pada `index.html`.
  - Setelah push deploy baru, reload biasa (`Cmd+R`) di Safari masih bisa memuat `index.html` lama dari cache selama hingga 10 menit.
  - Untuk menguji deploy baru di Safari, pakai **`Cmd+Option+R`** (*Reload From Origin*) atau tambahkan query baru seperti `?r=6#semua`.
- **Cache-busting `?v=N` wajib konsisten**: Setiap kali mengubah JS, CSS, atau `data/catalog.bin`, naikkan nomor `?v=N` secara serempak di **semua** file:
  - `index.html` (`preload`, `modulepreload`, `style.css`, `app.js`)
  - `app.js`, `store.js`, `ui.js` (seluruh `import ... from './...?v=N'` dan `data/catalog.bin?v=N`)
  - `tests/verify.mjs` (import modul + uji konsistensi `?v=N`)
  - Mismatch versi menyebabkan Safari memuat campuran modul lama/baru dan stuck saat load.

## 2. Aturan Performa Safari WebKit untuk 28.683 Formasi

- **JANGAN menaruh seluruh 28.683 baris / jutaan karakter teks ke DOM** (baik dengan `content-visibility: auto`, `IntersectionObserver`, maupun `hidden="until-found"`):
  - `content-visibility: auto` pada 1.435 chunk memicu hang **98,2% CPU & 392 MB RAM** di Safari serta **+915 MB RAM & 788 ms scroll stall** di Chrome.
  - `hidden="until-found"` dengan ~7,2 juta karakter memicu lonjakan **741 MB RAM & 1.275 ms freeze** saat `Cmd+F` memanggil `TextIterator` WebKit, serta **2.088 ms stall** di Chrome.
- **Pertahankan arsitektur virtual grid terpadu**:
  - Karena `Cmd+F` langsung diarahkan ke `#search`, tidak ada alasan membuang ratusan/ribuan kartu ke DOM.
  - Hasil `<= 24`: render flat langsung ke DOM (`#results.grid-real`).
  - Hasil `> 24` (termasuk 494/595 formasi Ilkom di `#formasi` hingga 28.683 formasi di `#semua`): gunakan **sliding-window virtual grid** (`updateVirtualWindow`) dengan ~16–20 kartu aktif (~775 DOM node total) dan **tanpa tombol `#more` ("Muat lebih banyak")**.
- **Dropdown & panel berat harus virtual/lazy**:
  - `#prodi` (4.464 opsi) dan `#kota` (514 opsi) wajib memakai `setVirtualOptions(...)` (1 `<option>` di DOM).
  - `#region-panel` (44 wilayah + peta SVG) dan 4 `<select>` di `.advanced` di-mount/enhance secara lazy saat `<details>` dibuka.
- **Perilaku `Cmd+F` / `Ctrl+F`**:
  - Di halaman `#formasi` dan `#semua`, `Cmd+F` / `Ctrl+F` (dan `/`) langsung fokus ke kotak pencarian pintar `#search` (`focusSearch()`), tanpa Find Bar terpisah.
  - Saat modal `<dialog>` terbuka atau di halaman `#pelamar`/`#dokumen`/`#jadwal`, **jangan** intercept `Cmd+F` agar pencarian bawaan browser tetap berjalan di dalam detail/tabel.
  - Catatan Safari: fokus harus berada di area halaman (bukan di address bar atau bar Find Safari yang sudah terbuka) agar `keydown` `Cmd+F` diterima halaman.

## 3. Aturan `<dialog>` & WebKit Lainnya

- **JANGAN pakai `contain: layout` / `contain: layout style` pada `.detail-section` di dalam `<dialog>`**: memicu bug tile-clipping putih/kosong di Safari top-layer.
- **Isolasi scroll modal**:
  - `.dialog-head` adalah header flex non-sticky; `.dialog-body` (`#detail-content`) adalah satu-satunya scroll container dengan `overscroll-behavior: contain` dan `position: relative`.
  - Kunci scroll latar belakang dengan `html.modal-open { overflow: hidden }` (hindari `:has(dialog[open])` di `html` yang memicu style recalc global) agar tidak terjadi *scroll chaining* ke daftar di belakang modal.
- **Hindari forced synchronous layout di modal**:
  - Jangan memanggil `getBoundingClientRect()` di dalam listener `scroll` modal (cache `offsetTop` sekali per pembukaan/resize).
  - Jangan set `scrollTop = 0` tepat setelah `innerHTML` + `showModal()`; reset `scrollTop = 0` sebelum `innerHTML` (jika sudah terbuka) atau pada event `close`.
- **WebKit `deflate-raw`**: selalu gunakan `new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))` di `store.js`.

## 4. Verifikasi Wajib Sebelum Commit

1. Jalankan `node tests/verify.mjs` — seluruh 25 tes (invariant, property, fuzz, differential oracle, cache-busting, guard Safari) harus **PASS**.
2. Perubahan UI/DOM/CSS harus diuji di **engine WebKit/Safari nyata** (bukan Chrome saja), terutama skenario `#semua` dengan `jalur = ""` (28.683 formasi), buka/scroll/tutup modal detail, `Cmd+Down`/`Cmd+Up`, dan `Cmd+F`.
