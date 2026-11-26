# LOG REVISI & PERBAIKAN DASHBOARD HRIS (revisi.md)
================================================================================
STATUS: SELESAI DITERAPKAN & TERVERIFIKASI 100% (COMPLETED & VERIFIED)
TANGGAL PENERAPAN: 2026-11-24
VERSI ENGINE: ZettBOT v4.1 (Dashboard Precision & Department Mapping Engine v3.2)
================================================================================

## 1. Temuan Akar Masalah (Root Cause Analysis)

### A. Ringkasan Kehadiran Departemen Menampilkan Nama Jabatan & "0 Pegawai"
1. **Inversi Indeks Kolom pada COL_ABSENSI:**
   - Pada `code.gs` sebelumnya:
     `COL_ABSENSI.DEPARTEMEN = 2` (Kolom C) dan `COL_ABSENSI.JABATAN = 3` (Kolom D).
   - Berdasarkan foto fisik spreadsheet `HRD ABSENSI & RAPORT` (sheet `LogAbsensi`):
     - Kolom A (0): `ID karyawan`
     - Kolom B (1): `Nama Karyawan`
     - Kolom C (2): `Nama Jabatan` (*Geology & Geotechnical Section Head*, *Dumpman*, *Production Admin*, *Trainer Admin*, *Pit Control Foreman*, dll.)
     - Kolom D (3): `Nama Departemen` (*Engineering*, *Production*, *HRGA*, *CSR & ER*, *Plant*, *FAT*, *HSE*, dll.)
   - Akibat pemetaan yang tertukar, `a.departemen` membaca nilai dari Kolom C (Jabatan).
   - Di `getDashboardData()`, variabel `deptStats` mengelompokkan data berdasarkan nama jabatan.
   - Ketika menghitung jumlah pegawai per grup, sistem mencocokkannya dengan `deptEmployeeCount` dari master `DataKaryawan` (yang berisi nama Departemen riil). Karena nama jabatan tidak pernah cocok dengan nama departemen di `DataKaryawan`, jumlah pegawai tertulis **0 Pegawai**.
2. **Fungsi Tulis `saveAbsensi()` Tertukar:**
   - Baris penulisan data `rowValues` di `saveAbsensi()` sebelumnya menaruh `deptK` di Kolom C dan `jabK` di Kolom D.

### B. Daftar Pegawai Below Standard (<98%) Terlalu Panjang
- Sebelumnya tabel `tbodyKritisList` merender seluruh pegawai Below Standard tanpa batasan.
- Card KPI `BELOW STANDARD (<98%)` harus tetap menampilkan total keseluruhan (misal 120 orang), namun baris tabel dashboard harus dibatasi maksimal 10 orang teratas yang diprioritaskan dari Attendance Ratio terendah (paling kritis).

### C. Kebutuhan Pencarian Cepat di Dashboard
- Belum ada search box di atas tabel Below Standard untuk mencari nama atau ID karyawan secara instan.

---

## 2. Hasil Implementasi Perbaikan (Surgical & Non-Destructive)

### A. Perbaikan Mapping & Relasi Backend (`code.gs`):
1. **Konstanta `COL_ABSENSI`:**
   - `JABATAN: 2` (Kolom C: Nama Jabatan)
   - `DEPARTEMEN: 3` (Kolom D: Nama Departemen)
2. **Fungsi `readLogAbsensiBatch()`:**
   - Memetakan `jabatan: rA[COL_ABSENSI.JABATAN]` dan `departemen: rA[COL_ABSENSI.DEPARTEMEN]`.
3. **Fungsi `getDashboardData()`:**
   - Membaca master `DataKaryawan` terlebih dahulu untuk menyusun `employeeMap` (`karyawanId -> {id, nama, departemen, jabatan}`) dan `deptEmployeeCount` per departemen riil.
   - Menghubungkan setiap data presensi `LogAbsensi` via `KaryawanID` menggunakan in-memory lookup O(1) untuk memastikan atribut `departemen` dan `jabatan` 100% konsisten dan valid.
   - Menghitung statistik kehadiran `deptStats` murni berdasarkan Nama Departemen yang benar (*Engineering*, *Production*, *HRGA*, *CSR & ER*, *Plant*, *FAT*, *HSE*, dll.).
   - Menyusun `deptSummary` dengan jumlah pegawai riil dari `DataKaryawan` serta rata-rata hari hadir dan rata-rata rasio per departemen.
   - Mengurutkan array `belowStandard` secara ascending berdasarkan `ratio` (`a.ratio - b.ratio`) agar pegawai dengan ATR terendah (0%, 32%, 85%, dst.) berada di urutan teratas.
4. **Fungsi `saveAbsensi()`:**
   - Menyimpan `jabK` di Kolom C dan `deptK` di Kolom D sesuai struktur lembar kerja.
5. **Fungsi `getInitialData()` & `getAbsensiData()`:**
   - Menambahkan normalisasi relasi `KaryawanID` ke master `DataKaryawan` agar konsisten di semua tab.

### B. Penyelarasan Skema & Sampel Data (`setup.gs`):
1. Header `headersAbsensi` diselaraskan: Kolom C = "Nama Jabatan", Kolom D = "Nama Departemen".
2. Sampel data `dummyAbsensi` disesuaikan urutannya (Jabatan di COL[2] dan Departemen di COL[3]).

### C. Pembuatan Search Box & Pembatasan Tampilan 10 Orang (`index.html`):
1. **Komponen Search Box di Dashboard:**
   - Ditambahkan input search `#searchDashboardKritis` dengan placeholder `"Cari Nama / ID Karyawan..."` tepat di atas tabel Below Standard.
   - Dilengkapi elemen info `#belowStandardCountInfo` yang dinamis.
2. **Logika Limit 10 & Filter In-Memory:**
   - Card KPI `statKritisCount` tetap menampilkan total keseluruhan (contoh: 120 orang).
   - Dibuat fungsi `renderBelowStandardRows(rowsToDisplay, totalBelowStandard, isSearchActive)`.
   - Pada initial display (tanpa search): memotong data dengan `.slice(0, 10)` dan menampilkan info *"Menampilkan 10 dari X pegawai (Prioritas ATR Terendah)"*.
   - Saat user mengetik di search box: fungsi `onSearchDashboardKritis()` memfilter seluruh array in-memory `belowStandard` secara case-insensitive berdasarkan Nama atau ID Karyawan tanpa melakukan request server (`google.script.run`).
   - Pegawai di urutan ke-50 atau ke-100 tetap langsung ditemukan seketika.
   - Seluruh tombol aksi cepat (`+ Buat Raport`, `Raport PDF`, badge rasio, dan detail S/I/A) tetap aktif normal.
3. **Simulasi Standalone Preview (`localMockData`):**
   - Diselaraskan agar fallback preview mode merefleksikan sorting ATR dan mapping departemen yang akurat.
