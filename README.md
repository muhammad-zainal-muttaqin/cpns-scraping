# Formasi Ilkom · CPNS 2026

Situs lokal untuk menjelajahi formasi CPNS yang mencantumkan `S-1 ILMU KOMPUTER` di kualifikasi pendidikan. Tampilan awal memakai jalur umum. Ubah filter **Jalur formasi** untuk melihat jalur khusus.

## Menjalankan situs

Dari folder `clone-cpns`:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Buka http://127.0.0.1:8765/. Aplikasi memakai HTML, CSS, JavaScript dan JSON lokal. Filter terakhir, profil yang disimpan, mode tampilan, dan maksimal empat pilihan perbandingan tersimpan di browser. Direktori wilayah dan peta bisa langsung menyaring provinsi, dan tombol CSV mengunduh hasil sesuai filter aktif. Kotak pencarian memahami istilah seperti `BPS di Sumatera Utara usia 30` dan menampilkan saran jika kombinasi filter kosong.

## Memperbarui data

```sh
python3 scrape.py
```

Skrip membaca seluruh formasi langsung dari API SSCASN (`api-rekrutmen.bkn.go.id`) dan statistik pelamar dari LangitCASN. Wilayah entri lama dipertahankan. Wilayah entri baru dipetakan dari nama provinsi atau kamus `PLACES` di `scrape.py`. Jika ada lokasi yang belum terpetakan, skrip berhenti dan menampilkan daftarnya. Skrip juga mencetak entri yang baru dan yang hilang. Situs lokal menyimpan entri CPNS yang cocok dengan jurusan secara eksplisit, beserta jumlah kursi semua jurusan per instansi untuk konteks statistik. Sumber dan tanggal salinan tercatat dalam `data/formasi.json`.

- `formasi.json` memuat 595 entri dan 3.270 kursi dari API SSCASN per 8 Desember 2026. Di antaranya ada 494 entri dan 2.990 kursi jalur umum. Penyaringan eksak sengaja mengecualikan nama prodi yang serupa dan formasi semua jurusan tanpa pencantuman S-1 Ilmu Komputer.
- `pelamar-langitcasn.json` menyimpan snapshot pelamar publik yang dimuat LangitCASN. `pelamar-2026-12-08.json` dan `pelamar-2026-12-04.json` adalah transkripsi infografik BKN yang dilampirkan pengguna. Snapshot terbaru menjadi bawaan halaman statistik dan analisis peluang. Jumlahnya berlaku pada tingkat instansi.
- `instansi.json` memuat ringkasan pengumuman 22 instansi dari versi arsip cpns-scraping, ditambah Kemdiktisaintek dari pengumuman resmi No. 4471/DST/A3/KP.01.00/2026. Entri dengan `sumber_url` menautkan PDF resmi. Entri lain menautkan PDF yang dipatok ke commit sumber.
- `referensi.json` memuat indeks dokumen publik dari LangitCASN dan jadwal 27 tahap. Jadwal dicocokkan dengan pengumuman resmi Kejaksaan RI, bagian IV, yang mengutip surat BKN No. 7758/B-KS.04.01/SD/K/2026.
- `analysis.js` memuat aturan bahasa, jenjang dan SKB yang dikurasi. Periksa tautan sumber pada detail. Jenjang tertinggi, SKB tambahan dan ketentuan pasca-SKD memerlukan dokumen khusus jabatan atau instansi. Jika masih belum terpetakan, detail menampilkan status dan tautan yang relevan.
- `insight.js` menyusun analisis per formasi: roadmap tes, skor peluang, proyeksi gaji, tunjangan, skor beban kerja, serta exit dan ikatan. Skor peluang dan skor beban kerja adalah estimasi heuristik. Setiap faktor dan bobotnya ditampilkan di detail formasi. Gaji pokok mengikuti PP 5/2024 dan uang makan mengikuti PMK 39/2024.
- Rasio submit per kursi memakai total tingkat instansi. Situs tidak mengubah rasio itu menjadi jumlah pelamar per jabatan atau persentase peluang lolos.

Logo instansi berasal dari aset publik [SSCASN BKN](https://sscasn.bkn.go.id/daftar-formasi/). Siluet peta memakai geometri [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) dan titik wilayah ditampilkan sebagai penunjuk, bukan batas administratif. Font Barlow Semi Condensed disertakan dengan lisensi OFL.
