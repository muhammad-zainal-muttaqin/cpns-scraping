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

Skrip membaca manifest, semua bagian katalog publik, status, dan statistik pelamar LangitCASN. Katalog LangitCASN mencatat bahwa data formasi berasal dari SSCASN. Situs lokal menyimpan entri CPNS yang cocok dengan jurusan secara eksplisit, beserta jumlah kursi semua jurusan per instansi untuk konteks statistik. Sumber dan tanggal salinan tercatat dalam `data/formasi.json`.

- `formasi.json` memuat 543 entri dan 3.143 kursi dari snapshot katalog SSCASN 1 Desember 2026. Di antaranya ada 459 entri jalur umum. Penyaringan eksak sengaja mengecualikan nama prodi yang serupa dan formasi semua jurusan tanpa pencantuman S-1 Ilmu Komputer.
- `pelamar-langitcasn.json` menyimpan snapshot pelamar publik yang dimuat LangitCASN. `pelamar-2026-12-04.json` adalah transkripsi infografik BKN yang dilampirkan pengguna. Jumlahnya berlaku pada tingkat instansi.
- `instansi.json` memuat ringkasan pengumuman 22 instansi dari versi arsip cpns-scraping. Detail formasi dan tab Dokumen memberi tautan PDF yang dipatok ke commit sumber.
- `referensi.json` memuat indeks dokumen publik dari LangitCASN dan jadwal 27 tahap. Jadwal dicocokkan dengan pengumuman resmi Kejaksaan RI, bagian IV, yang mengutip surat BKN No. 7758/B-KS.04.01/SD/K/2026.
- `analysis.js` memuat aturan bahasa, jenjang dan SKB yang dikurasi. Periksa tautan sumber pada detail. Jenjang tertinggi, SKB tambahan dan ketentuan pasca-SKD memerlukan dokumen khusus jabatan atau instansi. Jika masih belum terpetakan, detail menampilkan status dan tautan yang relevan.
- Rasio submit per kursi memakai total tingkat instansi. Situs tidak mengubah rasio itu menjadi jumlah pelamar per jabatan atau persentase peluang lolos.

Logo instansi berasal dari aset publik [SSCASN BKN](https://sscasn.bkn.go.id/daftar-formasi/). Siluet peta memakai geometri [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) dan titik wilayah ditampilkan sebagai penunjuk, bukan batas administratif. Font Barlow Semi Condensed disertakan dengan lisensi OFL.
