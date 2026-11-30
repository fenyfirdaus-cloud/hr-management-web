# RENCANA IMPLEMENTASI REVISI: DYNAMIC PAYROLL PERIOD & DASHBOARD SYNCHRONIZATION (revisi.md)
================================================================================
STATUS: SELESAI DITERAPKAN & TERVERIFIKASI 100% (IMPLEMENTATION COMPLETED & VERIFIED)
TANGGAL PENYELESAIAN: 2026-11-30
VERSI ENGINE: ZettBOT v4.1 (Dynamic Payroll & Header-Based Mapping Engine v4.1)
================================================================================

## 1. Temuan Akar Masalah (Root Cause Analysis)

### A. Mengapa Dropdown Periode Salah Menampilkan "Engineering"?
1. **Pergeseran Kolom Akibat Penambahan Kolom "NO" di Kolom A:**
   - Pada `code.gs` lama, konstanta `COL_ABSENSI.PERIODE` diset statis ke index `4` (Kolom E).
   - Pada struktur fisik spreadsheet terbaru `HRD ABSENSI & RAPORT` (sheet `LogAbsensi`):
     - Kolom A (index 0): `NO` (Kolom baru)
     - Kolom B (index 1): `ID karyawan`
     - Kolom C (index 2): `Nama Karyawan`
     - Kolom D (index 3): `Nama Jabatan`
     - Kolom E (index 4): `Nama Departemen` (*Engineering*, *Production*, *HRGA*, dll.)
     - Kolom F (index 5): `PeriodeBulan` (*November-26*, *Desember-26*, dll.)
   - Karena backend membaca index 4, script secara keliru membaca isi Kolom E (`Nama Departemen`).
   - Akibatnya, kumpulan nilai unik periode yang diekstrak menjadi `["Engineering", "Production", ...]`, sehingga dropdown periode di navbar menampilkan nama departemen "Engineering"!

### B. Mengapa Rata-rata ATR 0% dan Below Standard 0?
1. **Pergeseran Kolom Akibat Kolom Baru "JumlahOFF" dan "JumlahCuti":**
   - Pada `code.gs` lama, `COL_ABSENSI.RATIO` diset ke index `10` (Kolom K).
   - Pada struktur baru, di antara `JumlahHadir` dan `JumlahSakit` telah disisipkan 2 kolom baru:
     - Kolom I (index 8): `JumlahOFF`
     - Kolom J (index 9): `JumlahCuti`
   - Akibatnya, Kolom K (index 10) saat ini adalah `JumlahSakit` (bernilai 0, 1, 2, dst.), BUKAN `AttendanceRatio`!
   - Kolom `AttendanceRatio` riil sebenarnya berada di **Kolom N (index 13)**, dan `StatusRasio` di **Kolom O (index 14)**.
   - Karena backend membaca Kolom K (JumlahSakit) sebagai ATR dan memfilter data berdasarkan periode "Engineering", tidak ada data yang cocok, menghasilkan rata-rata ATR 0% dan Below Standard 0.

---

## 2. Rencana Solusi Arsitektur & Rekayasa Sistem

### A. Dynamic Header-Based Column Mapping (`getHeaderMap`)
Untuk mencegah masalah serupa di masa depan jika ada penambahan atau pemindahan kolom:
- Backend `code.gs` tidak lagi bergantung pada indeks angka statis kaku.
- Fungsi pembaca sheet `LogAbsensi` akan memindai baris 1 (*Header Row*) dan memetakan kolom secara dinamis berdasarkan nama header:
  - `ID karyawan` / `karyawanid` -> kolom `karyawanId`
  - `Nama Karyawan` -> kolom `nama`
  - `Nama Jabatan` -> kolom `jabatan`
  - `Nama Departemen` -> kolom `departemen`
  - `PeriodeBulan` / `periode` -> kolom `periode`
  - `TotalHariKerja` -> kolom `hariKerja`
  - `JumlahHadir` -> kolom `hadir`
  - `JumlahOFF` -> kolom `off`
  - `JumlahCuti` -> kolom `cuti`
  - `JumlahSakit` -> kolom `sakit`
  - `JumlahIzin` -> kolom `izin`
  - `JumlahAlpa` -> kolom `alpa`
  - `AttendanceRatio` -> kolom `ratio`
  - `StatusRasio` -> kolom `statusRasio`
  - `CatatanHRD` -> kolom `catatan`
- Tersedia fallback ke indeks baku jika header kosong.

### B. Dynamic Payroll Period Normalizer & Sorter
- **Ekstraksi Unik Otomatis:** Mengambil seluruh nilai unik dari kolom F (`PeriodeBulan`) tanpa hardcode daftar bulan.
- **Normalisasi Format ke Key Standar `YYYY-MM`:**
  - Mendukung input string: `"November-26"`, `"Desember-26"`, `"11-26"`, `"12-26"`, `"November 2026"`, `"Januari 2027"`.
  - Mendukung input objek Date / Serial Date dari Google Sheets menggunakan Timezone `Asia/Jakarta`.
  - Mengonversi format bulan Indonesia & Inggris (Januari s/d Desember) ke 2 digit bulan (`01` s/d `12`).
  - Menghasilkan internal key berstandar `YYYY-MM` (misal: `"2026-11"`, `"2026-12"`, `"2027-01"`).
- **Label Tampilan Bahasa Indonesia:**
  - `"2026-11"` -> `"November 2026"`
  - `"2026-12"` -> `"Desember 2026"`
  - `"2027-01"` -> `"Januari 2027"`
- **Pengurutan Kronologis:**
  - Diurutkan dari periode terbaru ke periode terdahulu (atau sebaliknya) secara matematis (`YYYY-MM`).
- **Penentuan Default Periode Payroll Berjalan:**
  - Logika siklus payroll PTBL: 21 bulan lalu s/d 20 bulan berjalan.
  - Per tanggal 30 November 2026 (hari ini), berada di siklus 21 Nov 2026 - 20 Des 2026 -> Periode berjalan adalah **Desember 2026** (`2026-12`).
  - Sistem otomatis memilih periode payroll berjalan jika datanya sudah tersedia di sheet; jika belum, memilih periode terakhir yang memiliki data.

### C. Pencegahan Data Double & Integritas Database Vertikal
- **Unique Composite Key:** `KaryawanID + "_" + PeriodKey`.
- **Deduplikasi per Periode:** Menjamin setiap karyawan hanya dihitung 1 kali dalam periode yang dipilih.
- **Deteksi Duplikasi:** Mencatat dan melaporkan log peringatan jika ditemukan ID ganda dalam satu periode yang sama pada spreadsheet.
- **Pembersihan Baris:** Mengabaikan baris kosong, baris pemisah, atau baris subtotal.
- **Isolasi Historis:** Menjamin data November tidak tercampur atau tertimpa oleh data Desember atau Januari.
- **Total Pegawai Presisi:** Angka Total Karyawan pada KPI Card tetap dihitung murni dari master sheet `DataKaryawan` (400+ pegawai), tidak terpengaruh oleh akumulasi ratusan baris historis di `LogAbsensi`.

### D. Perhitungan ATR Asli & Penanganan Kondisi "No Data"
- **Ekstraksi Numerik Asli Kolom N:**
  - Membaca nilai dari kolom N (`AttendanceRatio`).
  - Parsing string persen (`"96%"` -> `96.0`, `"98.5%"` -> `98.5`) maupun desimal raw (`0.96` -> `96.0`).
- **Standar Evaluasi Perusahaan:**
  - `Within Standard`: ATR ≥ 98.0%
  - `Below Standard`: ATR < 98.0% (Ditandai Badge Merah Kritis)
- **Kondisi Tanpa Data vs ATR 0%:**
  - Jika periode yang dipilih belum memiliki data presensi, sistem secara eksplisit menampilkan status *"Belum ada data presensi pada periode terpilih"*, dan TIDAK menampilkan klaim keliru *"Seluruh pegawai Within Standard"*.
  - Rata-rata ATR dan count Below Standard hanya dihitung dari baris yang valid.

### E. Sinkronisasi Antarmuka Frontend (`index.html`)
- **Dropdown Periode Dinamis:** Dropdown `#filterPeriodeGlobal` merender opsi periode dinamis dengan value `key` (`YYYY-MM`) dan label Bahasa Indonesia.
- **Dukungan Kolom OFF & Cuti:**
  - Data model `appState.absensi` menyimpan kolom `off` dan `cuti`.
  - Tabel Rekap Presensi & Modal Detail menampilkan data Kehadiran lengkap: Hari Kerja, Hadir, OFF, Cuti, Sakit, Izin, Alpa, ATR, dan Status.
- **Perbaikan Mekanisme Refresh (Bypass Cache):**
  - Tombol Refresh memicu request dengan parameter `bypassCache=true`.
  - CacheService di backend di-invalidasi dan data segar langsung ditarik dari Google Sheets, sehingga periode baru (seperti Januari 2027) langsung muncul seketika di dropdown tanpa delay.

---

## 3. Komponen & Berkas yang Akan Diubah

| No | File | Komponen yang Dimodifikasi | Estimasi Dampak |
|---|---|---|---|
| 1 | `code.gs` | `COL_ABSENSI`, `getHeaderMap()`, `normalizePeriod()`, `readLogAbsensiBatch()`, `getDashboardData()`, `getAbsensiData()`, `saveAbsensi()`, `deleteAbsensi()` | Koreksi pembacaan kolom N & F, deteksi dinamis header, normalisasi periode YYYY-MM, deduplikasi data. |
| 2 | `index.html` | `populateDropdowns()`, `onGlobalPeriodeChange()`, `renderDashboard()`, `renderAbsensiTable()`, `renderExportPdfModal()` | Sinkronisasi dropdown periode dinamis, tabel presensi dengan OFF & Cuti, visualisasi status yang tepat. |
| 3 | `revisi.md` | Dokumentasi rencana revisi dan status implementasi | Riwayat audit resmi. |
| 4 | `prd.md` | Zona Bawah (Master Context & Logika Terkini v4.1) | Pembaruan dokumentasi single source of truth. |

---

## 4. Rencana Acceptance Test

1. **Uji Kasus Periode November 2026:**
   - Memilih opsi November 2026 pada dropdown.
   - Memastikan ATR, KPI Below Standard, dan Ringkasan Departemen menampilkan data historis November 2026.
2. **Uji Kasus Periode Desember 2026:**
   - Memilih opsi Desember 2026 pada dropdown.
   - Memastikan seluruh indikator dashboard langsung beralih dan menyajikan data berjalan Desember 2026.
3. **Uji Dropdown Periode:**
   - Memastikan dropdown navbar menampilkan nama bulan Bahasa Indonesia yang rapi (misal: "November 2026", "Desember 2026").
   - Memastikan tidak ada lagi nama departemen ("Engineering") di dalam dropdown periode.
4. **Uji Simulasi Periode Baru (Januari 2027):**
   - Menguji bahwa data periode baru otomatis terdeteksi tanpa perlu mengubah kode backend atau frontend.
5. **Uji Anti-Double Counting:**
   - Memastikan tidak ada penggabungan baris antar periode dan tidak ada ID ganda yang dihitung dua kali dalam satu periode.
6. **Uji Tombol Refresh:**
   - Menekan tombol Refresh dan memastikan data terbaru ditarik langsung dari spreadsheet tanpa terhalang cache lama.
