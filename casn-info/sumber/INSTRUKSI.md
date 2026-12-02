# Tugas: ekstraksi pengumuman CPNS 2026 satu instansi

Pelamar: lulusan S-1 Ilmu Komputer, formasi UMUM saja. Abaikan seluruh ketentuan khusus disabilitas, putra/putri Papua, lulusan terbaik/cumlaude, diaspora, PPPK, dan jenjang selain S-1/D-IV (kecuali ketentuan itu juga berlaku untuk umum).

## Sumber
- Teks PDF per halaman: `SCRATCH/txt/<KODE>.txt` (penanda `=== PAGE n ===`). Berkas besar: jangan baca seluruhnya; isi pengumuman biasanya di halaman awal atau akhir, sisanya lampiran tabel formasi. Gunakan Grep (kata kunci: "PERSYARATAN", "JADWAL", "TAHAPAN", "BOBOT", "SKB", "Seleksi Kompetensi Bidang", "Pranata Komputer", "Ilmu Komputer", "Informatika", "Sistem Informasi", "penghasilan", "IPK", "akreditasi", "ikatan dinas", "TOEFL", "tinggi badan", "psikotes", "wawancara", "kesehatan", "kesamaptaan") lalu baca rentang halaman yang relevan.
- Halaman hasil pindai tanpa teks dirender sebagai PNG: `SCRATCH/img/<KODE>-pNNN.png`. Baca dengan Read (gambar). Untuk berkas yang memiliki PNG, isi pengumuman kemungkinan besar ada di PNG tersebut. Baca seluruh PNG milik kode Anda yang berisi teks pengumuman; lewati yang jelas tabel lampiran formasi setelah memastikannya.
- Contoh hasil baku (format dan tingkat kerincian yang diharapkan): `D:/Project/CPNS-Scraping/casn-info/12.json`. Baca berkas ini terlebih dahulu dan ikuti skemanya persis.
- PDF asli: `D:/Project/CPNS-Scraping/CASN/`.

## Keluaran
Tulis satu berkas `D:/Project/CPNS-Scraping/casn-info/<KODE>.json` (UTF-8, JSON valid) dengan kunci yang sama seperti contoh:
- `instansi`: harus persis sama dengan nama yang diberikan pada prompt (nama di data web), atau `null` jika prompt menyatakan instansi tidak ada di data web.
- `jabatan_relevan`: jabatan yang menerima S-1 Ilmu Komputer (atau rumpun Informatika/Sistem Informasi/Teknik Informatika apabila lampiran menyebut rumpun itu) pada formasi umum. Prioritaskan jabatan yang disebut di prompt. Untuk tiap jabatan isi alokasi umum (jika tabel ada; jika tidak, null), rentang penghasilan, tugas singkat, syarat khusus jabatan (mis. TOEFL, sertifikat, tinggi badan, tidak buta warna), materi SKB jika disebut, dan nomor halaman sumber.
- `syarat_umum`, `dokumen`, `ketentuan_unggah`, `jadwal`, `jadwal_catatan`, `tahapan`, `bobot`, `kelulusan`, `ketentuan_penting` (ikatan dinas, larangan pindah, masa kerja minimal, penempatan, dll.), `kontak`, `catatan_ekstraksi`.
- `tahapan`: setiap tahap seleksi beserta metode, bobot (angka persen atau null), dan keterangan (ambang batas, sistem gugur, jumlah peserta). Jika SKB terdiri dari beberapa komponen (CAT BKN, wawancara, psikotes, kesehatan, kesamaptaan, praktik kerja, tes bahasa), rinci di `bobot.rincian_skb` dengan bobot masing-masing persis seperti dokumen.
- Gunakan `null` atau daftar kosong untuk informasi yang tidak ada. Jangan mengarang. Tanggal ditulis "d Bulan yyyy" seperti contoh.

## Ketelitian
- Salin angka (bobot, tanggal, nominal, IPK, usia) persis dari dokumen. Periksa ulang setiap angka terhadap sumber sebelum menulis.
- Ringkas kalimat panjang tanpa mengubah maknanya. Bahasa Indonesia baku.
- Jika dokumen bertentangan atau ambigu, catat di `catatan_ekstraksi`.
- Setelah menulis, validasi dengan: `python -c "import json;json.load(open(r'D:/Project/CPNS-Scraping/casn-info/<KODE>.json',encoding='utf-8'))"`.

## Laporan akhir
Balas maksimal 5 baris: jabatan relevan yang ditemukan, bobot SKD/SKB, komponen SKB, dan keraguan yang perlu diperiksa manusia.
