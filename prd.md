# PRODUCT REQUIREMENT DOCUMENT (PRD)
# Sistem Absensi Karyawan & Raport Pengelolaan Disiplin HRD

================================================================================
ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT AWAL)
================================================================================

## 1. NAMA PROJEK & PROBLEM STATEMENT
- **Nama Aplikasi:** SI-ABSEN & RAPORT HRD (Sistem Absensi & Pengelolaan Disiplin Karyawan)
- **Problem Statement:** 
  Manajemen HRD kesulitan memantau kedisiplinan karyawan secara objektif, mendeteksi penurunan rasio kehadiran, serta melacak riwayat tindakan indisipliner (konseling, SP1/SP2/SP3, dan penarikan komitmen perbaikan). Seringkali catatan absensi terpisah dari berkas penindakan karyawan, sehingga evaluasi kinerja dan pembinaan tidak terstruktur.
- **Solusi Utama:** 
  Aplikasi terpusat berbasis Google Apps Script & Google Sheets yang otomatis menghitung **Attendance Ratio** (Rasio Kehadiran). Karyawan dengan rasio kehadiran **di bawah 98%** langsung ditandai dengan **indikator Merah Kritis**, rekapitulasi data ketidakhadiran (Alpa, Izin, Sakit) tersaji real-time, serta dilengkapi modul **Raport Pengelolaan Karyawan** untuk mencatat kronologi pembinaan (Konseling, SP1, SP2, SP3, dan Penarikan Komitmen).

---

## 2. PERAN PENGGUNA (USER ROLES)
- **Admin / HRD:**
  - Mengelola data master karyawan (NIP/ID, Nama, Departemen, Jabatan, Tanggal Masuk, Status).
  - Melakukan input dan rekapitulasi absensi harian/periode (Hadir, Sakit, Izin, Alpa).
  - Memantau Dashboard Metrik Rasio Kehadiran (highlight merah jika < 98%).
  - Mencatat dan mengelola rekam jejak Raport Karyawan: Konseling, SP1, SP2, SP3, dan Penarikan Komitmen.
  - Mencetak / Mengunduh Raport Karyawan dan Surat Peringatan / Lembar Komitmen.
- **Manajemen / Pimpinan (Read-Only Viewer):**
  - Melihat ringkasan grafik kehadiran per departemen dan daftar karyawan yang membutuhkan intervensi kedisiplinan.

---

## 3. ARSITEKTUR & LINGKUNGAN KERJA
- **Platform Host & Database:** Google Apps Script (Backend & API) + Google Sheets (Database Spreadsheet).
- **Frontend Framework:** Single Page Application (SPA) responsive dengan HTML5, Tailwind CSS modern via CDN, ikon SVG inline elegan (Anti-AI Human-Crafted Aesthetic).
- **Palet Warna Desain:** Fresh Emerald & Corporate Blue (Nuansa segar profesional, kartu metrik berkontras tinggi, status indikator tegas: Emerald = Normal >=98%, Red Rose = Kritis <98%, Amber = Peringatan).
- **Model Arsitektur:** Modular Monolith (3 Berkas Utama: `code.gs` untuk controller/backend API, `setup.gs` untuk skema & migrasi idempoten database, `index.html` untuk tampilan frontend interaktif lengkap).

---

## 4. ALUR KERJA APLIKASI (USER FLOW)
1. **Layar Utama (Dashboard Metrik Eksekutif):**
   - Menampilkan total karyawan aktif, rata-rata rasio kehadiran bulan ini, jumlah karyawan dengan rasio kritis (<98% bertanda Merah), dan total kasus pembinaan aktif (Konseling/SP/Komitmen).
2. **Menu Rekap & Input Absensi:**
   - HRD memilih periode (bulan & tahun) dan memasukkan/mengupdate kehadiran karyawan (Hari Kerja, Hadir, Sakit, Izin, Alpa).
   - Sistem secara instan menghitung rasio kehadiran. Jika rasio < 98%, badge status otomatis berubah menjadi MERAH dengan peringatan "Perlu Evaluasi".
3. **Menu Raport Pengelolaan Karyawan:**
   - HRD memilih karyawan untuk melihat riwayat perjalanan disiplin (kronologi pembinaan).
   - HRD dapat menambahkan catatan tindakan baru:
     - **Konseling:** Catatan pembinaan informal / tatap muka awal.
     - **SP1, SP2, SP3:** Penerbitan surat peringatan bertahap dengan tanggal terbit & masa berlaku.
     - **Penarikan Komitmen:** Perjanjian kesepakatan tertulis perubahan perilaku karyawan dengan tenggat waktu evaluasi.
   - **Fitur Export PDF Raport Individual:** Tombol khusus untuk mengunduh/mencetak dokumen resmi Raport Karyawan ke format PDF berstandar A4 yang mencakup biodata, rekap kehadiran (Hadir/Sakit/Izin/Alpa & Rasio Kehadiran), seluruh kronologi pembinaan, serta kolom tanda tangan 3 pihak (Karyawan, Atasan Langsung, HRD).
4. **Menu Master Karyawan:**
   - Tambah, edit, nonaktifkan data karyawan dengan ID otomatis (`EMP-YYYYMM-XXX`).

---

## 5. DESAIN BASIS DATA (GOOGLE SHEETS)
*Catatan Standar ZettBOT: Nama sheet dilarang menggunakan underscore (`_`).*

### Sheet 1: `DataKaryawan`
| Indeks | Kolom | Tipe Data | Deskripsi & Contoh |
| :--- | :--- | :--- | :--- |
| COL[0] | `KaryawanID` | String | ID Unik Karyawan (cth: `EMP-202611-001`) |
| COL[1] | `NIP` | String | Nomor Induk Pegawai (cth: `102938`) |
| COL[2] | `NamaLengkap` | String | Nama Karyawan (cth: `Budi Pratama`) |
| COL[3] | `Departemen` | String | Departemen / Divisi (cth: `Operasional`) |
| COL[4] | `Jabatan` | String | Jabatan (cth: `Staff Logistik`) |
| COL[5] | `NoTelepon` | String | Nomor Kontak / WA (cth: `08123456789`) |
| COL[6] | `StatusKaryawan` | String | `Tetap`, `Kontrak`, `Probation`, `Nonaktif` |
| COL[7] | `TanggalBergabung` | String | Format: `YYYY-MM-DD` |

### Sheet 2: `LogAbsensi`
| Indeks | Kolom | Tipe Data | Deskripsi & Contoh |
| :--- | :--- | :--- | :--- |
| COL[0] | `AbsensiID` | String | ID Catatan (cth: `ABS-202611-001`) |
| COL[1] | `KaryawanID` | String | Relasi ke `DataKaryawan` |
| COL[2] | `PeriodeBulan` | String | Format: `YYYY-MM` (cth: `2026-11`) |
| COL[3] | `TotalHariKerja` | Number | Jumlah hari kerja efektif (cth: `22`) |
| COL[4] | `JumlahHadir` | Number | Hari hadir tepat waktu & terlambat (cth: `20`) |
| COL[5] | `JumlahSakit` | Number | Jumlah hari sakit (cth: `1`) |
| COL[6] | `JumlahIzin` | Number | Jumlah hari izin resmi (cth: `0`) |
| COL[7] | `JumlahAlpa` | Number | Jumlah hari tanpa keterangan (cth: `1`) |
| COL[8] | `AttendanceRatio` | Number | Persentase Kehadiran (%) (cth: `90.91`) |
| COL[9] | `StatusRasio` | String | `NORMAL` (>=98%) atau `KRITIS_MERAH` (<98%) |
| COL[10] | `CatatanHRD` | String | Keterangan tambahan HRD |
| COL[11] | `UpdatedAt` | String | Tanggal pembaruan data |

### Sheet 3: `RaportKaryawan`
| Indeks | Kolom | Tipe Data | Deskripsi & Contoh |
| :--- | :--- | :--- | :--- |
| COL[0] | `TindakanID` | String | ID Dokumen (cth: `DOC-202611-001`) |
| COL[1] | `KaryawanID` | String | Relasi ke `DataKaryawan` |
| COL[2] | `JenisTindakan` | String | `Konseling`, `SP1`, `SP2`, `SP3`, `Penarikan Komitmen` |
| COL[3] | `TanggalTindakan` | String | Tanggal penetapan (cth: `2026-11-23`) |
| COL[4] | `NomorSurat` | String | Nomor berkas resmi (cth: `SP1/HRD/XI/2026/012`) |
| COL[5] | `PelanggaranAlasan` | String | Latar belakang masalah / pelanggaran absensi |
| COL[6] | `PoinKomitmen` | String | Butir kesepakatan komitmen karyawan |
| COL[7] | `MasaBerlakuHingga` | String | Tanggal evaluasi / akhir masa berlaku SP |
| COL[8] | `StatusSanksi` | String | `Aktif`, `Selesai/Membaik`, `Eskalasi` |
| COL[9] | `KonselorHRD` | String | Nama staf HRD / Atasan penanggung jawab |
| COL[10] | `LampiranBukti` | String | URL / Keterangan berkas pendukung |
| COL[11] | `CreatedAt` | String | Timestamp pembuatan sistem |

---

## 6. ATURAN VALIDASI & LOGIKA KHUSUS
1. **Formula Attendance Ratio:**
   $$\text{Attendance Ratio} = \left(\frac{\text{Jumlah Hadir}}{\text{Total Hari Kerja}}\right) \times 100\%$$
   *Atau versi pengurangan:*
   $$\text{Attendance Ratio} = \left(\frac{\text{Total Hari Kerja} - (\text{Alpa} + \text{Izin} + \text{Sakit})}{\text{Total Hari Kerja}}\right) \times 100\%$$
2. **Aturan Ambang Batas 98%:**
   - Jika $\text{Attendance Ratio} < 98.0\%$:
     - Ditandai **BADGE MERAH** (`KRITIS`).
     - Sistem memunculkan rekomendasi tindakan otomatis: *"Disarankan Konseling atau Penerbitan Peringatan"*.
   - Jika $\text{Attendance Ratio} \ge 98.0\%$:
     - Ditandai **BADGE HIJAU** (`NORMAL / TELADAN`).
3. **Penomoran Kode Unik Otomatis (Sequential ID Generator):**
   - Format: `EMP-YYYYMM-XXX`, `ABS-YYYYMM-XXX`, `DOC-YYYYMM-XXX`.
   - Dihitung dari angka urut tertinggi (`MAX + 1`) di database dengan perlindungan `LockService` di Google Apps Script untuk mencegah benturan multi-user.
4. **Integritas Waktu & Data:**
   - Seluruh pembacaan spreadsheet menggunakan `getDisplayValues()` untuk mencegah pergeseran timezone (GMT+7 Asia/Jakarta).
   - Penulisan data selalu diakhiri dengan `SpreadsheetApp.flush()`.
5. **Standar Dokumen Cetak & Export PDF Raport Individual:**
   - Format dokumen dioptimalkan untuk ukuran kertas standar A4 dengan orientasi Portrait.
   - Dokumen mencakup: Kop Resmi Perusahaan ("LAPORAN ABSENSI & PENGELOLAAN KARYAWAN"), Identitas Lengkap Pegawai, Rekapitulasi Presensi Periode (Hadir, Sakit, Izin, Alpa & Rasio Kehadiran dengan Badge Warna Status), Tabel Riwayat Pembinaan (Konseling, SP, Komitmen), serta Kolom Tanda Tangan 3 Pihak (Karyawan, Atasan Langsung, HRD).
   - Memiliki print stylesheet `@media print` khusus yang otomatis menyembunyikan tombol antarmuka, navbar, dan elemen interaktif sehingga hasil cetak atau penyimpanan file PDF menjadi sangat rapi, bersih, dan profesional.

---

## 7. RENCANA ANTARMUKA PENGGUNA (UI/UX)
- **Header & Navbar:**
  - Identitas Sistem "LAPORAN ABSENSI & PENGELOLAAN KARYAWAN", periode aktif, dan tombol tab:
    1. 📊 **Dashboard** (Metrik, Ringkasan Rasio < 98%, Kasus Aktif)
    2. 📝 **Rekap & Input Absensi** (Tabel absensi, form input/update kehadiran, filter departemen)
    3. 📋 **Raport & Tindakan Disiplin** (Timeline konseling, pembuatan SP1-SP3, komitmen kerja)
    4. 👥 **Data Karyawan** (Manajemen master pegawai)
- **Komponen Visual Dashboard:**
  - 4 Kartu Metrik Grid Responsif (Total Karyawan, Rasio Rata-Rata, Karyawan Kritis <98% [Aksen Merah], Kasus Disiplin Aktif).
  - Quick Alert Panel: Daftar cepat nama karyawan yang rasio kehadirannya < 98% bulan ini.
- **Komponen Raport Karyawan:**
  - Kartu profil karyawan (NIP, Departemen, Rasio Kehadiran kumulatif).
  - Timeline interaktif riwayat penindakan (Konseling -> SP1 -> SP2 -> SP3 -> Penarikan Komitmen).
  - Tombol aksi: "Export PDF Raport", "Tambah Catatan Tindakan", "Buat Lembar Komitmen".
  - **Modal Pratinjau Raport Siap Cetak (A4 Layout):** Menampilkan lembar raport formal dengan tombol "🖨️ Cetak / Simpan PDF".
- **Desain Anti-AI Human-Crafted:**
  - Menggunakan Ikon SVG inline tajam (Lucide/Heroicons style).
  - Typography clean dengan font sans inter/system.
  - Baris tabel rapi, teks tidak terpotong (fluid table typography).

---

## 8. KRITERIA PENGUJIAN (ACCEPTANCE CRITERIA)
- [ ] Sheet Google Sheets terinisialisasi otomatis tanpa error saat menjalankan `setup()` (sheet: `DataKaryawan`, `LogAbsensi`, `RaportKaryawan`).
- [ ] Fitur Safe Migration berjalan mulus (menjalankan `setup()` berulang kali tidak menghapus data pengguna yang sudah ada).
- [ ] Input absensi berhasil menghitung nilai Attendance Ratio secara akurat.
- [ ] Karyawan dengan rasio < 98% otomatis mendapatkan indikator warna Merah tegas di tabel maupun dashboard.
- [ ] Form Raport Karyawan dapat mencatat Konseling, SP1, SP2, SP3, dan Penarikan Komitmen dengan nomor dokumen unik otomatis.
- [ ] Riwayat raport per karyawan dapat difilter dan ditampilkan dalam bentuk kronologi/timeline yang rapi.
- [ ] Fitur 'Export PDF Raport' pada masing-masing karyawan membuka tampilan dokumen A4 formal lengkap dengan rekap absensi, riwayat disiplin, dan tanda tangan 3 pihak, serta dapat disimpan langsung sebagai PDF.

================================================================================
ZONA BAWAH: MASTER CONTEXT & LOGIKA SISTEM TERKINI (LIVING CONTEXT)
================================================================================
- **Status Arsitektur:** Dual-Mode Cloud Architecture — Vercel Serverless API Proxy & Two-Layer Authentication (`https://hris-atr-ptbl.vercel.app/` -> `/api/proxy` Node.js Serverless Function -> Google Apps Script Web App) + Native Google Apps Script Web App (`google.script.run`) terhubung ke Google Sheets Database "HRD ABSENSI & RAPORT".
- **Skema Database Berjalan (100% Sesuai Spreadsheet Riil):**
  - Tab `DataKaryawan` (KaryawanID, NamaLengkap/Nama Karyawan, Jabatan/Nama Jabatan, Departemen/Nama Departemen, Jenis Kelamin/Gender [auto-discovery opsional], Email, NoTelepon, StatusKaryawan, TanggalBergabung, Masa Kerja). Menggunakan Dynamic Header-Based Mapping.
  - Tab `LogAbsensi` (15 Kolom: NO, ID karyawan, Nama Karyawan, Nama Jabatan, Nama Departemen, PeriodeBulan, TotalHariKerja, JumlahHadir, JumlahOFF, JumlahCuti, JumlahSakit, JumlahIzin, JumlahAlpa, AttendanceRatio, StatusRasio, CatatanHRD). Menggunakan Dynamic Header-Based Mapping.
  - Tab `RaportKaryawan` (12 Kolom: KaryawanID, Nama Karyawan, Jabatan, Departemen, JenisTindakan, TanggalTindakan, PelanggaranAlasan, PoinKomitmen, MasaBerlakuHingga, StatusSanksi, KonselorHRD, LampiranBukti). Menggunakan Dynamic Header-Based Mapping (`getHeaderMapRaport`).
- **Logika Bisnis & Performa Terkini (Single Source of Truth v4.7):**
  - **Single Source of Truth (`DataKaryawan`):** Sheet `DataKaryawan` adalah satu-satunya sumber utama untuk 10 field master (`KaryawanID/NIK`, `NamaLengkap`, `Jabatan`, `Departemen`, `Gender`, `Email`, `NoTelepon`, `StatusKaryawan`, `TanggalBergabung`, `Masa Kerja`) serta populasi manpower aktif di seluruh sistem (`Total Pegawai`, `Gender Ratio`, `Department Distribution`, `Ringkasan Kehadiran Departemen`, `Menu Data Karyawan`, `Filter Departemen`, `Rekap Presensi & ATR`, `Download PDF Ringkasan Kehadiran Departemen`). `LogAbsensi` hanya menjadi sumber data kehadiran & ATR, sedangkan `RaportKaryawan` hanya menjadi sumber riwayat pengelolaan.
  - **Integrasi Composite Key (`NIK|Periode`), Proteksi Sumber Sheet, & Validasi Manpower (v4.7.1):** Seluruh integrasi identitas menggunakan normalisasi NIK string tanpa spasi/NBSP (`normalizeNik` / `normalizeNikKey`), sedangkan seluruh lookup, deduplikasi, dan pemetaan presensi (`LogAbsensi`) WAJIB menggunakan **Composite Key `NormalizedNIK|YYYY-MM`** (misal `2107240241|2026-11` dan `2107240241|2026-12`). Normalisasi periode mendukung `November-26`, `Desember-26`, `Nov-26`, `Dec-26`, `Des-26`, `YYYY-MM`, `YYYY-MM-DD`, `DD/MM/YYYY`, dan Date object asli Google Sheets (Asia/Jakarta). Apabila data presensi periode terpilih tidak ditemukan, sistem **tidak pernah fallback ke periode sebelumnya** — langsung tampil **`Belum Ada Data`** dan ATR **`N/A`**. Nilai `AttendanceRatio` (termasuk format tampilan verbatim `ratioDisplay` seperti `97.5%`, `13%`, `100%`) & `StatusRasio` individual dari `LogAbsensi` dipertahankan langsung tanpa dihitung ulang. Proteksi `isForbiddenSourceSheetName()` pada `getSheetByNameRobust()` secara eksplisit melarang pembacaan langsung dari sheet mentah `M. Absensi Nov-Des` maupun `In - Gaji.id`. Mesin rekonsiliasi **100% read-only** (`reconcilePeriodsReadOnly()`, `runReconciliationNovDes2026()`, & route terautentikasi `?action=reconcile`) memverifikasi kesesuaian 1:1 seluruh karyawan terhadap output API & web. Apabila terdapat perbedaan nama, jabatan, atau departemen antara `LogAbsensi`/`RaportKaryawan` dan `DataKaryawan` (kasus mutasi), sistem otomatis memprioritaskan `DataKaryawan` tanpa mengubah data historis sheet. Baris kosong dan baris tanpa NIK/Nama valid diabaikan; NIK duplikat pada master dideduplikasi tanpa double counting; departemen kosong **tidak pernah ditetapkan otomatis sebagai `"Umum"`** dan dilaporkan pada `dataAnomalies` melalui ikon notifikasi peringatan amber ber-badge angka di header (sebelah tombol Refresh) yang membuka modal detail (tertutup default, tersembunyi bila 0 anomali atau belum terautentikasi); data absensi yatim (NIK tidak ada di `DataKaryawan`) tidak dihapus dari database, cukup dikeluarkan dari populasi manpower aktif dan dilaporkan sebagai anomali.
  - Zero-Config Client via Relative Proxy: Seluruh perangkat (laptop, HP, tablet, browser baru) langsung terhubung secara otomatis ke `/api/proxy` (dilengkapi `Cache-Control: no-store, no-cache, must-revalidate`) tanpa perlu memasukkan URL API Google Apps Script secara manual.
  - Layer 1 Server-to-Server Auth Guard: URL Google Apps Script dilindungi token rahasia (`HRIS_BACKEND_SECRET` / `HRIS_AUTH_SECRET`). Akses langsung atau scraping dari luar tanpa token ini otomatis diblokir (`401 Unauthorized`).
  - Layer 2 User Access Control (Fail-Closed): Kredensial PIN Akses HRD (`HRIS_ACCESS_PIN`) dan secret penanda tangan (`HRIS_BACKEND_SECRET`) dibaca ketat dari Vercel Environment Variables **tanpa fallback PIN/secret default** (perbandingan `timingSafeEqual`). Jika salah satu env belum disetel, `/api/proxy` langsung menolak seluruh permintaan (`HTTP 503`); jika sesi HMAC tidak valid/kosong, ditolak `HTTP 401`. Mencegah pengunjung liar di internet mengakses data karyawan.
  - Light Mode & Dark Mode Global: Toggle tema pada header (`HRIS_THEME` di `localStorage`) dengan Anti-FOUC bootstrap, sinkronisasi penuh seluruh halaman, kartu KPI, tabel, modal, scrollbar, grafik Chart.js, hingga hasil Copy & Export PNG.
  - Dynamic Payroll Period Filter (Desktop & Mobile): Dropdown periode (desktop `#filterPeriodeGlobal` & mobile `#filterPeriodeMobile`) mengekstrak otomatis seluruh nilai unik dari kolom PeriodeBulan, dinormalisasi ke standar key `YYYY-MM` dengan label Bahasa Indonesia (misal: "November 2026", "Desember 2026"), terurut kronologis, dan default ke periode payroll berjalan (cutoff 21st PTBL).
  - Header-Based Mapping (`getHeaderMapLogAbsensi` & `getHeaderMapDataKaryawan`): Auto-discovery posisi kolom berbasis baris header (termasuk kolom `Gender`/`Jenis Kelamin` via `normalizeGender()`) untuk mencegah kesalahan pembacaan jika ada pergeseran/penambahan kolom.
  - Perhitungan ATR Asli, Validasi Denominator 0/0, & Anti-Double Counting: Membaca nilai numerik Kolom N (`AttendanceRatio`), ambang batas `>=98% Within Standard` dan `<98% Below Standard`. Jika `TotalHariKerja` (denominator) = 0 atau nilai ATR belum tersedia (`null`/`#DIV/0!`), sistem wajib menampilkan status `N/A (Belum Ada Data)` dan tidak menghitungnya ke dalam rata-rata maupun daftar Below Standard. Anomali `0 Hadir` ketika `S/I/A < TotalHariKerja` ditandai dengan indikator cek data tanpa mengubah formula ATR Spreadsheet. Deduplikasi baris menggunakan unique composite key `KaryawanID + "_" + PeriodKey`.
  - Section Manpower Overview & 3 Diagram Dinamis (Chart.js 4.4.4, High-DPI >= 2x):
    1. **Sebaran ATR per Departemen (Horizontal Bar Chart):** Skala horizontal tetap `0%–100%` (tick `0%, 25%, 50%, 75%, 100%`) dengan panjang bar proporsional akurat (`100%` penuh, `75%` = 3/4, `50%` = 1/2, `25%` = 1/4, `0%` = tanpa panjang bar), data tidak valid tampil `N/A` tanpa bar (tidak dianggap `0%`), garis indikator standar `98%` berwarna kuning, warna hijau (`>=98%`) vs merah (`<98%`), label 1 desimal anti-tabrak garis `98%`, dan legend 3 item (`Within Standard`, `Below Standard`, `Standar 98%`).
    2. **Gender Ratio (Pie Chart):** Komposisi Laki-laki vs Perempuan berbasis ID karyawan unik pada periode/filter aktif dengan angka jumlah & persentase permanen pada irisan dan legend.
    3. **Department Distribution (Doughnut Chart):** Distribusi jumlah & persentase karyawan per departemen secara permanen pada irisan dan legend.
    - Ketiga diagram reaktif terhadap **Filter Periode**, **Filter Departemen** (default `Semua Departemen` = seluruh perusahaan), dan **Light/Dark Mode**, serta dilengkapi tombol **Copy** dan **Download PNG** resolusi HD (`>= 2x`) yang otomatis menanamkan **logo asli PT BATUBARA LAHAT (`assets/logo.png`)** pada kontainer putih di kiri atas berdampingan dengan nama perusahaan, judul diagram, periode, filter departemen, angka/persentase, dan legend.
  - Default Dashboard & Global Search Karyawan: Saat dibuka tanpa pencarian/filter aktif, Dashboard menampilkan **"Top 5 Lowest Attendance Ratio"** (maksimal 5 pegawai Below Standard diurutkan ascending dari ATR terendah). Saat pencarian Nama/NIK, filter departemen, atau filter status ATR (`Semua Karyawan`, `Below Standard`, `Within Standard`) diaktifkan, judul berubah menjadi **"Daftar Attendance Ratio Karyawan"** dan mencari seluruh database karyawan (`DataKaryawan` digabung `LogAbsensi` berdasarkan NIK sebagai unique identifier), menampilkan seluruh hasil yang cocok. Kartu KPI Summary selalu dihitung dari keseluruhan data periode terpilih.
  - Ringkasan Kehadiran Departemen & Export PDF A4 Landscape: Tabel ringkasan seluruh departemen (baris kosong/0 pegawai dieliminasi) dilengkapi kolom ke-6 **Download PDF** (`jsPDF 2.5.1 + AutoTable 3.8.2`) yang menghasilkan laporan resmi A4 Landscape per departemen dengan logo asli `assets/logo.png` proporsional di kiri kop, strip 5 KPI departemen, tabel 14 kolom lengkap, dan footer halaman.
  - Dokumen Export PDF Raport Individual A4 Portrait: Tersedia tombol **Download PDF** langsung (`jsPDF + AutoTable`) maupun **Cetak / Print** HTML dengan logo asli `assets/logo.png` proporsional di kiri kop (tanpa kotak placeholder `"PTBL"`), identitas lengkap berdasarkan NIK (termasuk email, masa kerja), rekap presensi ATR periode berjalan, rekam jejak sanksi (atau keterangan `"Tidak Ada Riwayat Pengelolaan"` jika bersih tanpa data fiktif), serta catatan arsip & monitoring HRD (tanpa bagian validasi/tanda tangan).
  - Penanganan State Kosong: Jika periode baru belum memiliki catatan presensi, dashboard menampilkan indikator informatif "Belum ada data presensi" dan tidak memunculkan klaim palsu "Seluruh pegawai Within Standard".
  - Formula Status Rasio: `=IF(K58="";"";IF(K58>=98%;"Within Standard";"Below Standard"))`.
  - Ambang batas kehadiran: `< 98% = Below Standard` (Ditandai BADGE MERAH KRITIS), `≥ 98% = Within Standard` (Ditandai BADGE HIJAU), `Hari Kerja = 0` = `N/A (Belum Ada Data)`.
  - Jenis tindakan raport: `SP1`, `SP2`, `SP3`, `Konseling`, `Penarikan Komitmen`.
  - **Arsitektur Performa Tinggi & Cache Hygiene (v4.2 – v4.7):**
    - Server Caching Ber-Versi (Chunked + Cache Epoch): Menggunakan `CacheService.getScriptCache()` (TTL 300 detik) dengan dukungan chunking otomatis (`85KB/chunk`) untuk payload > 100KB (414+ karyawan) dan key ber-epoch (`HRIS_CACHE_EPOCH_V47`).
    - Invalidasi Otomatis Menyeluruh: `invalidateDataCache()` menaikkan cache epoch secara atomik sehingga seluruh cache periode (`DASHBOARD_DATA_*`, `ABSENSI_DATA_*`) dan tab (`KARYAWAN_DATA`, `RAPORT_DATA`) langsung gugur saat operasi tulis maupun saat pengguna menekan tombol **Refresh** (`bypassCache=true`). Di sisi klien, `fetchLatestData()` membersihkan total `appState` (termasuk `karyawanMap`) dan menandai `forceFreshTabs` sehingga perubahan langsung di Google Sheets terbaca instan tanpa deployment ulang.
    - Tab Lazy Loading: Initial load hanya mengambil data Dashboard. Tab Rekap Presensi, Raport, dan Data Karyawan dimuat on-demand saat tab pertama kali diklik.
    - Zero Layout Thrashing: Seluruh perenderan tabel di frontend menggunakan batch DOM insertion (`innerHTML = rows.join('')`), meniadakan perenderan berulang di dalam loop.
    - Index Lookup O(1): In-memory map `karyawanMap` untuk pencarian data pegawai instan tanpa perulangan array `find()`.
    - Safe Flush: `SpreadsheetApp.flush()` hanya dieksekusi 1 kali pada operasi tulis/mutasi data, ditiadakan pada operasi baca.
    - Guard Anti-Duplicate: State `isLoading` mencegah request ganda pada tombol refresh dan submit form.
    - Isolasi Production: File uji lokal `preview_dummy.html` dikecualikan melalui `.gitignore` dan `.vercelignore` agar tidak ikut terpublikasi ke Git maupun Vercel production.
- **Riwayat Log Pembaruan:**
  - [v1.0] Inisialisasi awal arsitektur dan spesifikasi sistem LAPORAN ABSENSI & PENGELOLAAN KARYAWAN.
  - [v1.1] Penambahan modul Export PDF Raport individual per karyawan (rekap presensi + kronologi disiplin + lembar pengesahan tanda tangan).
  - [v2.0] Penyelarasan skema 100% dengan spreadsheet riil pengguna ("HRD ABSENSI & RAPORT"), adaptasi penarikan formula LogAbsensi dari M. Absensi & In - Gaji.id, penambahan kolom Email & Masa Kerja, serta penerapan status Below/Within Standard.
  - [v3.0] Optimasi performa menyeluruh: CacheService server caching (300s), lazy loading antar tab, batch spreadsheet reading, eliminasi flush berlebih, batch DOM insertion di frontend, dan perlindungan anti-freeze / anti-duplicate request.
  - [v3.1] Perbaikan fitur Cetak / Simpan PDF Raport Pegawai: Mengatasi halaman putih/kosong pada Chrome Print Preview melalui restrukturisasi CSS @media print (pelepasan class no-print dari modalExportPdf, overflow visible, penataan print-color-adjust, avoid-break), serta implementasi nama file PDF otomatis dinamis: 'Laporan Absensi dan Pengelolaan - [Nama Karyawan] - [Periode].pdf'.
  - [v3.2] Revisi Dashboard & Koreksi Mapping Departemen: Koreksi pemetaan kolom Kolom C = Nama Jabatan dan Kolom D = Nama Departemen pada LogAbsensi & setup.gs, pengelompokan Ringkasan Departemen murni berbasis Nama Departemen riil dengan normalisasi O(1) in-memory employeeMap via KaryawanID, pembatasan display tabel Below Standard maksimal 10 pegawai dengan prioritas ATR terendah (KPI card tetap menampilkan total penuh), serta integrasi search box case-insensitive instan (Nama/ID) berbasis filtering in-memory tanpa round-trip server.
  - [v4.0] Decoupled Cloud Architecture & REST API Engine: Transformasi sistem menjadi decoupled frontend-backend untuk hosting Vercel. Implementasi REST API Controller pada code.gs via doGet(e) dan doPost(e) berbasis JSON ContentService. Eliminasi total data sample statis 11 pegawai pada frontend Vercel, penggantian pemanggilan google.script.run menjadi modul callApi() berbasis HTTP Fetch (GET & POST via text/plain untuk bypass preflight OPTIONS CORS Google Apps Script), integrasi modal konfigurasi runtime API_BASE_URL dan penyimpanan localStorage, serta penanganan error & loading banner elegan saat menarik 400+ data karyawan aktual dari Google Spreadsheet.
  - [v4.1] Dynamic Payroll Period & Header-Based Mapping Synchronization: Perbaikan akar masalah pembacaan kolom akibat penambahan kolom NO, JumlahOFF, dan JumlahCuti di LogAbsensi. Implementasi Header-Based Mapping dinamis (auto-discovery kolom) pada LogAbsensi dan DataKaryawan. Ekstraksi periode dinamis berbasis key YYYY-MM dan label Bahasa Indonesia yang terurut kronologis dengan default periode payroll berjalan (cutoff 21st PTBL). Sinkronisasi seluruh metrik KPI, rata-rata ATR (Kolom N numerik), indikator Below Standard (<98%), rekap departemen, tabel presensi dengan kolom OFF & Cuti, deduplikasi komposit KaryawanID + PeriodeBulan, serta penanganan informatif kondisi 'No Data' pada periode kosong.
  - [v4.2] Vercel Serverless API Proxy & Two-Layer Enterprise Security: Eliminasi ketergantungan localStorage untuk URL backend, pengalihan endpoint otomatis ke relative path /api/proxy (Zero-Config Client pada laptop, HP, dan akun berbeda), implementasi Layer 1 Server-to-Server Auth Guard pada code.gs (isAuthorizedBackendRequest) untuk memblokir akses langsung tanpa secret token, serta implementasi Layer 2 User Access Control (HR Access PIN & HMAC session token) dengan modal autentikasi elegan dan opsi ingat perangkat.
  - [v4.3] Dual Environment Compatibility (Google Apps Script & Vercel Mode): Pemulihan kompatibilitas penuh lingkungan Google Apps Script Web App (/exec) dan Google Sites iframe. Implementasi isGasEnvironment() untuk deteksi otomatis runtime; pengalihan instan ke google.script.run secara native tanpa endpoint relatif /api/proxy di lingkungan Google (menghilangkan error HTTP 404), sekaligus mempertahankan 100% arsitektur Serverless API Proxy, Two-Layer Auth PIN, dan zero-config client saat diakses melalui domain Vercel.
  - [v4.4] Feature Improvement 01: Penambahan logo resmi PT Batubara Lahat pada Navbar, Modal PIN, Kop Surat Raport PDF, dan Favicon; eliminasi baris departemen kosong/0 pegawai dari tabel statistik departemen; penambahan multi-filter Dashboard; penghapusan seksi tanda tangan 3 pihak pada dokumen cetak Raport Karyawan.
  - [v4.5] Global Employee Search, Top 5 Lowest ATR Default, & Denominator 0/0 Validation: Penyempurnaan Global Search menggunakan NIK sebagai unique identifier yang menggabungkan 100% database DataKaryawan + LogAbsensi + RaportKaryawan (mencakup ATR <98%, 98%-100%, maupun tanpa pelanggaran); pembatasan tampilan default Dashboard menjadi "Top 5 Lowest Attendance Ratio" ascending dan kembali ke mode tersebut saat filter dikosongkan; on-demand sync untuk Export PDF Raport langsung dari Dashboard dengan keterangan baku "Tidak Ada Riwayat Pengelolaan" bila bersih; validasi denominator 0/0 Hari menjadi status N/A (Belum Ada Data) dan deteksi anomali 0 Hadir pada LogAbsensi tanpa mengubah formula spreadsheet.
  - [v4.6] ATR Optimal (Light/Dark Mode, 3 Diagram Analitik Dinamis, Copy/PNG & PDF Berlogo Asli PTBL): Implementasi penuh Light/Dark Mode dengan Anti-FOUC dan sinkronisasi mobile period dropdown; auto-discovery kolom gender & agregasi `withinCount`/`belowCount`/`manpowerSummary` pada `code.gs`; 3 diagram Chart.js 4.4.4 High-DPI (`>= 2x`) yang reaktif terhadap filter periode, departemen, & tema — **Sebaran ATR per Departemen** (horizontal bar skala tetap proporsional `0%–100%`, garis kuning standar `98%`, label 1 desimal anti-tabrak, dukungan `N/A`, legend 3 item), **Gender Ratio** (pie dengan jumlah & persentase permanen), dan **Department Distribution** (doughnut dengan jumlah & persentase permanen); penghapusan kartu duplikat di atas diagram; fitur **Copy & Download PNG HD** dengan logo asli `assets/logo.png` (berlatar putih bersih pada Light/Dark Mode) + metadata periode/filter; **Export PDF Ringkasan Kehadiran per Departemen** (A4 Landscape) dan **Download PDF Raport Individual** (A4 Portrait) dengan logo asli `assets/logo.png` proporsional di kiri kop (menggantikan 100% placeholder PTBL); serta isolasi file preview dummy melalui `.gitignore` & `.vercelignore`.
  - [v4.7] Optimalisasi Sinkronisasi Master Data Karyawan (Single Source of Truth, Cache Epoch, Audit Anomali, & Fail-Closed Proxy Auth): Penetapan `DataKaryawan` via `readDataKaryawanMaster(ss)` sebagai satu-satunya sumber populasi & identitas (10 kolom) untuk seluruh Dashboard, grafik Gender/Departemen, Ringkasan Departemen, Rekap Presensi & ATR, Raport, Filter Departemen, dan PDF; penghapusan total fallback `"Umum"`; isolasi absensi yatim (tetap tersimpan historis) dan pelaporan anomali database (departemen kosong, NIK duplikat, baris invalid, absensi yatim) melalui `dataAnomalies` dengan ikon notifikasi amber ber-badge angka pada header (sebelah tombol Refresh) + modal detail tertutup default & proteksi otorisasi/logout; Dynamic Header-Based Mapping pada `RaportKaryawan`; normalisasi NIK string tanpa spasi/NBSP pada seluruh operasi baca dan tulis; Cache Epoch Versioning + Chunked CacheService (`>85KB`) pada `code.gs`, purge total `appState` + `forceFreshTabs` pada `index.html`, serta penghapusan fallback PIN/secret default (`fail-closed` HTTP 503/401) + `Cache-Control: no-store` pada `api/proxy.js`. Terverifikasi 14/14 uji dummy + matriks keamanan fail-closed 100% lulus.
  - [v4.7.1] Urgent Bug Fix — Sinkronisasi Absensi Berdasarkan Composite Key `NIK|Periode` & Rekonsiliasi Read-Only: Mengatasi kebocoran data lintas periode (contoh: data November tampil saat periode Desember dipilih pada Raport/Dashboard) dengan menghapus hardcode awal `selectedPeriode: "11-26"`, menerapkan Composite Key `NormalizedNIK|YYYY-MM` di seluruh lookup backend (`code.gs`) & frontend (`index.html`), memperluas normalisasi periode (`November-26`, `Desember-26`, `Nov-26`, `Dec-26`, `Des-26`, `YYYY-MM`, `DD/MM/YYYY`, dan Date object asli Google Sheets), mempertahankan langsung `AttendanceRatio` (`ratioDisplay` verbatim tanpa pembulatan ulang) & `StatusRasio` dari `LogAbsensi`, menambahkan proteksi eksplisit `isForbiddenSourceSheetName()` agar tidak pernah membaca `M. Absensi Nov-Des` maupun `In - Gaji.id`, menghapus cache periode lama saat `applyPeriodeChange()`, menambahkan sequence guard (`_dashboardReqSeq` & `_tabReqSeq`) anti-race-condition, serta menambahkan mesin rekonsiliasi 100% read-only (`reconcilePeriodsReadOnly()`, `runReconciliationNovDes2026()`, & `?action=reconcile`). Terverifikasi 828/828 rekonsiliasi dummy 414×2 periode (0 mismatch, 0 forbidden reads, 0 write ops) + 6/6 uji multi-periode + 14/14 regresi v4.7.
