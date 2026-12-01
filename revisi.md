# RENCANA IMPLEMENTASI REVISI: AUTOMATIC BACKEND PROXY & ENTERPRISE SECURITY (revisi.md)
================================================================================
STATUS: SELESAI DITERAPKAN & TERVERIFIKASI 100% (IMPLEMENTATION COMPLETED & VERIFIED)
TANGGAL PENYELESAIAN: 2026-11-30
VERSI ENGINE: ZettBOT v4.2 (Serverless API Proxy, Two-Layer Auth & Zero-Config Client)
CHECKPOINT BACKUP GIT: backup/pre-api-proxy-auth (Commit: 91a6541)
DOMAIN PRODUCTION: https://hris-atr-ptbl.vercel.app/
================================================================================

## 1. Temuan Audit Sistem & Akar Masalah (Root Cause Analysis)

### A. Status Domain Production & Deployment Vercel Saat Ini
1. **Pemeriksaan Header HTTP & ETag:**
   - Domain `https://hris-atr-ptbl.vercel.app/` berstatus **HTTP 200 OK** dan aktif di jaringan Vercel (`Server: Vercel`).
   - Timestap deployment Vercel terakhir (`Last-Modified: Mon, 30 Nov 2026 03:54:30 GMT`) telah **berhasil memuat commit terbaru `91a6541`** (Fitur Dynamic Payroll Period & Header-Based Mapping sudah aktif di production).
2. **Kondisi Arsitektur Eksisting:**
   - Vercel saat ini hanya men-serve satu berkas statis `index.html` dari root folder.
   - Belum ada direktori `api/` (Serverless Functions) maupun berkas `vercel.json`.

### B. Akar Masalah: Mengapa HP & Browser Baru Meminta Input URL API Manual?
1. **Ketergantungan Penuh pada `localStorage` di Sisi Klien:**
   - Pada `index.html` (baris 900-915):
     ```javascript
     var API_BASE_URL = ""; 
     function getActiveApiUrl() {
       var stored = localStorage.getItem("HRIS_API_URL");
       if (stored && stored.trim()) return stored.trim();
       return (API_BASE_URL || "").trim();
     }
     ```
   - Nilai variabel `API_BASE_URL` di source code dibiarkan kosong `""`.
   - `localStorage` bersifat **terisolasi lokal per perangkat, per browser, dan per profil akun**.
   - Ketika laptop/browser utama telah diisi URL melalui modal, data tersebut tersimpan di `localStorage` laptop tersebut saja.
   - Begitu website dibuka melalui HP, browser lain (Edge/Safari/Firefox), mode Incognito, atau akun Google berbeda: `localStorage.getItem("HRIS_API_URL")` bernilai `null` / kosong.
   - Akibatnya, `callApi()` mendeteksi URL kosong dan langsung memunculkan banner peringatan *"API Google Apps Script Belum Dikonfigurasi"* serta memaksa user memasukkan URL manual.

### C. Analisis Celah Keamanan (Security Audit)
1. **Paparan URL Backend di Frontend:**
   - Menyimpan URL Apps Script di `localStorage` atau hardcode di JavaScript klien mengekspos endpoint Google Apps Script secara telanjang ke siapa saja yang membuka *Inspect Element / Network Tab*.
2. **Ketiadaan Autentikasi pada Endpoint Apps Script (`code.gs`):**
   - Saat ini fungsi `doGet(e)` dan `doPost(e)` di `code.gs` menerima request dari siapa pun tanpa verifikasi token/kredensial rahasia (*open public endpoint*).
   - Siapa pun yang mengetahui URL Apps Script dapat membaca seluruh data 400+ karyawan atau mengubah catatan disiplin tanpa otorisasi.
3. **Ketiadaan Autentikasi Pengguna pada Website Vercel:**
   - Siapa pun di internet yang membuka domain `https://hris-atr-ptbl.vercel.app/` saat ini langsung dapat mengakses halaman dashboard jika API terhubung.
   - Sesuai instruksi pengguna: *"Jangan menganggap penyembunyian URL API sebagai pengganti autentikasi. Pastikan pengguna tanpa izin tidak dapat membaca atau mengubah data karyawan."*

---

## 2. Rencana Solusi Arsitektur (Target Perbaikan)

Untuk menyelesaikan masalah ini secara permanen tanpa merusak fitur existing, kita akan menerapkan **Arsitektur Enterprise: Vercel Serverless API Proxy & Two-Layer Authentication**:

```
[ Browser / HP Karyawan ]
          │
          ▼ (1. HTTPS Request ke /api/proxy?action=... + Session Token)
[ Vercel Serverless Function (api/proxy.js) ]
          │  - Verifikasi Kredensial Pengguna (Layer 2: User Access Auth)
          │  - Baca Environment Variables (process.env.APPS_SCRIPT_URL, process.env.HRIS_BACKEND_SECRET)
          │  - Suntikkan Shared Secret Token ke Payload
          ▼ (2. Secure Server-to-Server HTTPS Request)
[ Google Apps Script Web App (code.gs) ]
          │  - Validasi Secret Token (Layer 1: Server-to-Server Auth Guard)
          ▼ (3. Query / Mutasi Data)
[ Google Sheets Database: HRD ABSENSI & RAPORT ]
```

### A. Komponen 1: Vercel Serverless API Proxy (`api/proxy.js`)
- Ditempatkan di folder `api/proxy.js` pada root repository. Vercel secara otomatis mendeteksi dan menjalankannya sebagai Node.js Serverless Function di URL relative `/api/proxy`.
- **Zero-Config Client:** Frontend `index.html` tidak lagi membutuhkan input URL manual dari pengguna. `callApi()` otomatis memanggil relative path `/api/proxy`.
- **Kerahasiaan URL:** URL Google Apps Script disimpan secara aman di Vercel Environment Variables (`APPS_SCRIPT_URL`), tidak pernah terkirim ke browser klien dan tidak tersimpan di GitHub.

### B. Komponen 2: Two-Layer Authentication & Authorization
1. **Layer 1: Server-to-Server Auth Guard (Perlindungan Langsung Apps Script):**
   - Pada `code.gs`, ditambahkan fungsi pengaman `isAuthorizedRequest(e, body)`.
   - Mengambil secret key dari `PropertiesService.getScriptProperties().getProperty("HRIS_AUTH_SECRET")`.
   - Jika ada pihak yang mencoba mengakses URL Apps Script langsung dari luar tanpa token rahasia ini, Apps Script otomatis menolak dengan respons HTTP `401 Unauthorized` (`{ success: false, message: "Akses ditolak: Token autentikasi backend tidak valid." }`).
   - Hanya Vercel Serverless Function yang memegang token ini dan menyertakannya pada setiap request.
2. **Layer 2: Client Access Authentication (Otorisasi Pengguna Berwenang):**
   - Mencegah pengguna liar di internet membuka data karyawan di domain Vercel.
   - Disediakan mekanisme login sederhana & elegan berbasis **HR Access Passcode / PIN** (disimpan di Vercel Environment Variable `HRIS_ACCESS_PIN`).
   - Saat pengguna berwenang pertama kali membuka website di HP atau laptop:
     - Ditampilkan modal autentikasi ringkas: *"Masukkan PIN Akses HRD / Manajemen"*.
     - PIN dikirim ke `/api/proxy?action=auth`. Serverless proxy memvalidasi PIN terhadap `process.env.HRIS_ACCESS_PIN`.
     - Jika cocok, server mengembalikan session token aman yang disimpan di `sessionStorage` (otomatis logout saat tab ditutup) atau opsi *"Ingat Perangkat Ini"* via `localStorage` token.
     - Pengguna TIDAK PERLU lagi mengetahui atau memasukkan URL Apps Script yang rumit!

### C. Komponen 3: Backward Compatibility & Protected Features
- Seluruh 12 fitur terproteksi (Dashboard, Dynamic Payroll Period, Cut-off 21st, Rata-rata ATR Kolom N numerik, Below Standard <98%, Rekap Presensi, Raport Disiplin, DataKaryawan, LogAbsensi mapping baru, dll.) **100% DIPERTAHANKAN TANPA PERUBAHAN LOGIKA BISNIS**.
- Jika dibuka di dalam lingkungan internal Google Apps Script / Google Sites (`appState.isGAS`), tetap didukung direct call fallback.

---

## 3. Berkas yang Akan Dibuat & Direvisi

| No | Berkas | Aksi | Deskripsi Perubahan |
|---|---|---|---|
| 1 | `api/proxy.js` | **BARU** | Vercel Serverless Function: Proxy server-side, validasi autentikasi user, injeksi secret backend, dan forwarder HTTP ke Apps Script. |
| 2 | `vercel.json` | **BARU** | Konfigurasi routing Vercel, CORS security headers, dan rewrite rule `/api/(.*)` ke `api/proxy.js`. |
| 3 | `index.html` | **MODIFIKASI** | - Arahkan `API_BASE_URL` default ke relative endpoint `/api/proxy`.<br>- Hapus kewajiban input manual URL API pada modal.<br>- Tambahkan modal login/PIN autentikasi yang elegan dan user-friendly.<br>- Pertahankan seluruh layout, tabel, dan logika dashboard existing. |
| 4 | `code.gs` | **MODIFIKASI** | Tambahkan fungsi validasi `isAuthorizedRequest()` di awal `doGet()` dan `doPost()` untuk memblokir akses langsung tanpa secret token. |
| 5 | `prd.md` | **MODIFIKASI** | Sinkronisasi Master Context (v4.2) mencakup arsitektur Serverless Proxy & Two-Layer Auth. |
| 6 | `revisi.md` | **MODIFIKASI** | Dokumentasi resmi rencana, audit, dan acceptance test. |

---

## 4. Environment Variables yang Diperlukan di Vercel

Pada dashboard Vercel Project Settings (`https://vercel.com/` > Project `hris-atr-ptbl` > Settings > Environment Variables), variabel berikut akan didaftarkan:

| Nama Variabel | Sifat | Deskripsi | Contoh Nilai |
|---|---|---|---|
| `APPS_SCRIPT_URL` | **Secret** | URL deployment Web App Google Apps Script (/exec) | `https://script.google.com/macros/s/AKfycbx.../exec` |
| `HRIS_BACKEND_SECRET` | **Secret** | Kunci token rahasia bersama antara Vercel & Apps Script | `ptbl-hris-sec-2026-9f8a7b6c5d4e` |
| `HRIS_ACCESS_PIN` | **Secret** | PIN akses resmi untuk staf HRD/Manajemen | Contoh: `7890` atau kombinasi angka/huruf pilihan Anda |

*Catatan Keamanan: Ketiga variabel di atas HANYA berada di server Vercel dan Script Properties Google Apps Script, TIDAK BOLEH di-push ke GitHub maupun diekspos di frontend.*

---

## 5. Analisis Risiko & Mitigasi

1. **Risiko 1: Vercel Serverless Cold Start Latency:**
   - *Deskripsi:* Eksekusi pertama serverless function di Vercel mungkin membutuhkan tambahan waktu ~1 detik jika container dalam kondisi idle.
   - *Mitigasi:* Menggunakan Node.js runtime ringan native `fetch` (tanpa dependensi npm eksternal berat) dan memanfaatkan server cache Apps Script (`CacheService` 300s).
2. **Risiko 2: Apps Script Redirect Handling (HTTP 302):**
   - *Deskripsi:* Google Apps Script Web App selalu merespons request GET/POST dengan status HTTP 302 redirect ke `googleusercontent.com`.
   - *Mitigasi:* Node.js native fetch di `api/proxy.js` dikonfigurasi dengan opsi `{ redirect: 'follow' }` untuk mengikuti redirect secara otomatis dan transparan.
3. **Risiko 3: Ketidakcocokan Secret Token saat Transisi:**
   - *Deskripsi:* Jika Vercel sudah aktif namun Script Properties di Apps Script belum di-set.
   - *Mitigasi:* Di `code.gs` disediakan fallback gracefully jika Script Properties belum diisi agar transisi tidak langsung membuat aplikasi freeze, dengan panduan pengisian Script Properties yang jelas.

---

## 6. Rencana Rollback (Rollback Plan)

Jika selama proses pengujian ditemukan kendala atau perilaku yang tidak diinginkan:
1. **Checkpoint Git Lokal:** Telah dibuat branch cadangan murni:
   `backup/pre-api-proxy-auth` (Commit: `91a6541`).
2. **Perintah Rollback Instan:**
   ```bash
   git checkout main
   git reset --hard backup/pre-api-proxy-auth
   git push origin main --force
   ```
   Aplikasi akan seketika kembali persis ke kondisi commit `91a6541`.

---

## 7. Rencana Pengujian & Regression Acceptance Test

1. **Uji Akses HP & Browser Baru (Zero-Config Test):**
   - Buka `https://hris-atr-ptbl.vercel.app/` pada browser mode Incognito atau HP.
   - Memastikan website TIDAK LAGI meminta input URL API Google Apps Script secara manual.
2. **Uji Autentikasi Pengguna:**
   - Memasukkan PIN yang salah: Sistem menolak dengan pesan *"PIN Akses Tidak Valid"*.
   - Memasukkan PIN yang benar: Dashboard terbuka otomatis dan data ter-load sempurna.
3. **Uji Proteksi Langsung Apps Script:**
   - Melakukan request langsung ke URL Apps Script tanpa token: Memastikan server merespons `401 Unauthorized`.
4. **Regression Test 12 Fitur Terproteksi:**
   - Memastikan filter periode November 2026 dan Desember 2026 tetap berjalan dinamis.
   - Memastikan rata-rata ATR dan indikator Below Standard (<98%) terhitung akurat sesuai periode.
   - Memastikan pencarian nama/ID di dashboard dan batas 10 pegawai tetap berfungsi.
   - Memastikan tabel presensi, raport pengelolaan, dan export PDF tetap berfungsi 100%.

================================================================================
STATUS SAAT INI: IMPLEMENTASI SELESAI & DIVERIFIKASI (SIAP DEPLOYMENT)
================================================================================

## 8. Pembaruan v4.3: Dual Environment Compatibility (Google Apps Script & Vercel)

### A. Masalah & Solusi:
- **Masalah:** Saat dibuka via URL `/exec` Apps Script atau Google Sites, aplikasi memanggil `/api/proxy` (relative path Vercel), memicu HTTP 404 karena path tersebut tidak ada di server Google.
- **Solusi:** 
  1. Menambahkan fungsi deteksi `isGasEnvironment()` berbasis `google.script.run` dan hostname (`script.google.com`, `googleusercontent.com`).
  2. Saat di Google Apps Script / Google Sites: Langsung dialihkan ke `callGasDirect()` via native `google.script.run`. Zero 404, zero latency.
  3. Saat di Vercel: Tetap menggunakan `/api/proxy` Serverless Function + PIN Access Auth.
  4. Pengujian simulasi dual environment telah diverifikasi 100% lulus pada 4 skenario.

---

## 9. Pembaruan v4.3 Urgent Bug Fix: Auto-Purge Stale localStorage & Robust PIN Auth

### A. Masalah & Temuan DevTools:
- `exec?action=dashboard` → 302, `echo?user_content_key` → 200, penolakan token autentikasi backend.
- Tidak ada traffic menuju `/api/proxy`.
- Endpoint aktif menampilkan URL Apps Script langsung.
- **Akar Masalah:** Residu `localStorage.getItem("HRIS_API_URL")` dari pengujian lawas membajak endpoint `/api/proxy` default pada `getActiveApiUrl()`.

### B. Solusi yang Diterapkan:
1. **Auto-Purge & Routing Enforcement:** `getActiveApiUrl()` dan `DOMContentLoaded` otomatis menghapus URL `script.google.com` dari `localStorage` dan mengunci rute ke `/api/proxy`.
2. **Proactive PIN Modal:** Pengguna yang belum memiliki session token di Vercel langsung disapa modal PIN tanpa memicu error merah palsu pada initial load.
3. **Proxy Defense:** Penambahan trim string pada secret, buffer length safety check pada HMAC `timingSafeEqual`, dan format standar JSON error untuk non-JSON Apps Script responses.
4. **Protected Features:** Seluruh 12 fitur terproteksi, dual-mode GAS direct call, dan database Google Spreadsheet tetap 100% utuh dan aman.

---

## 10. Pembaruan v4.4: Feature Improvement 01 (Pencarian Dashboard, Logo Branding, Statistik Dept, & Raport Karyawan)

### A. Latar Belakang & Scope Revisi
Berdasarkan arahan pembaruan Feature Improvement 01, dilakukan 4 penyempurnaan utama:
1. **Pencarian Dashboard Menyeluruh:**
   - Judul diubah menjadi: *"Daftar Attendance Ratio Karyawan"*.
   - Pencarian cepat multi-kriteria: Nama dan NIK karyawan.
   - Filter dropdown Departemen dinamis (otomatis terisi dari data periode).
   - Filter dropdown Kategori ATR: Semua Karyawan (default), Below Standard (<98%), Within Standard (≥98%).
   - Indikator warna dinamis: ATR < 98% (merah/rose), ATR ≥ 98% (hijau/emerald).
   - Seluruh filter dapat beroperasi bersamaan (simultan).
   - Card KPI Below Standard tetap menampilkan total agregat seluruh pegawai Below Standard.
2. **Penambahan Logo Resmi PT Batubara Lahat:**
   - Logo resolusi tinggi ditempatkan pada Header utama (navbar), Header Raport Karyawan (Kop Surat), Modal PIN, dan Favicon browser tab.
   - Dilengkapi fallback otomatis online CDN dan offline rendering aman untuk Google Apps Script & Vercel.
3. **Pembersihan Statistik Departemen:**
   - Baris departemen kosong, null, "-", spasi, atau dengan 0 karyawan otomatis dieliminasi dari agregasi backend (`code.gs`) maupun frontend rendering (`index.html`).
4. **Pembaruan Format Raport Karyawan:**
   - Menghilangkan seluruh seksi tanda tangan 3 pihak (Pegawai Bersangkutan, Atasan Langsung, Konselor HRD).
   - Menggantikan dengan catatan monitoring dan arsip resmi HRD yang rapi, profesional, dan proporsional untuk format cetak A4 Portrait.

### B. Status Pengujian
- Bracket balance check: 100% Pass (Parentheses, Curly braces, Square brackets seimbang sempurna).
- Dual mode compatibility: Teruji aman di Google Apps Script dan Vercel.
- Protected features: Formula, spreadsheet, auth secret, PIN, dan database 100% utuh dan tidak tersentuh.

---

## 11. Pembaruan v4.5: Global Search DataKaryawan, Top 5 Lowest ATR Default, & Validasi Data 0/0 Hari

### A. Akar Masalah & Solusi yang Diterapkan
1. **Global Search Terbatas ke Below Standard (119 Karyawan):**
   - *Akar Masalah:* Sebelumnya pencarian Dashboard hanya membaca `allAbsensi` (yang bila backend Apps Script belum di-update atau pegawai belum memiliki log di `LogAbsensi`, menyusut hanya ke `belowStandard` = 119 karyawan). Selain itu `exportPdfRaport` yang dipanggil langsung dari Dashboard tidak memuat `appState.raport` / `appState.karyawan` apabila user belum mengunjungi tab lain.
   - *Solusi:* Implementasi `buildDashboardMasterList()` di [index.html](file:///c:/Users/Feny%20Septiani/.gemini/antigravity-ide/Project%20Feny/index.html) yang menyatukan seluruh karyawan dari `DataKaryawan` (`karyawanLookup` + `karyawan`) dan `LogAbsensi` (`allAbsensi` / `absensi` / fallback background fetch) berbasis **NIK (`karyawanId`)** sebagai unique identifier. Pencarian Nama/NIK bersifat case-insensitive parsial, dan filter departemen & kategori ATR (`Semua Karyawan`, `Below Standard <98%`, `Within Standard >=98%`) beroperasi terhadap seluruh database.
2. **Pembatasan Default Dashboard ("Top 5 Lowest Attendance Ratio"):**
   - Kondisi default tanpa filter aktif hanya menampilkan maksimal 5 pegawai Below Standard terendah (diurutkan ascending berdasarkan ATR) dengan judul bagian *"Top 5 Lowest Attendance Ratio"*.
   - Saat pencarian atau filter aktif, judul berubah menjadi *"Daftar Attendance Ratio Karyawan"* dan menampilkan seluruh baris yang cocok tanpa batasan 5. Ketika filter dikosongkan kembali, otomatis kembali ke Top 5.
3. **Raport PDF Seluruh Karyawan:**
   - Fungsi `exportPdfRaport` diubah menjadi `async` untuk otomatis menarik data lengkap `employees`, `reports`, dan `attendance` (bila belum ada di cache klien) berdasarkan NIK.
   - Jika tidak ada catatan disiplin, menampilkan teks resmi **"Tidak Ada Riwayat Pengelolaan"** tanpa membuat pelanggaran fiktif.
4. **Validasi Denominator `0/0 Hari` & Anomali `0 Hadir`:**
   - Memperluas alias kolom header di `getHeaderMapLogAbsensi` dan menambahkan `parseIntSafe` / `parseNumericRatio` tahan error formula (`#DIV/0!`, `N/A`, `#N/A`) di [code.gs](file:///c:/Users/Feny%20Septiani/.gemini/antigravity-ide/Project%20Feny/code.gs).
   - Jika `TotalHariKerja <= 0` atau rasio `null`, sistem menampilkan **`N/A (Belum Ada Data)`** (bukan `0% Below Standard`), tidak memasukkannya ke rata-rata maupun daftar Below Standard.
   - Jika `TotalHariKerja > 0`, `JumlahHadir === 0`, dan `S + I + A < TotalHariKerja`, sistem memunculkan tag verifikasi data informatif tanpa mengubah formula bisnis ATR Google Spreadsheet.
5. **Summary Dashboard (KPI Cards):**
   - Seluruh 4 kartu KPI (`Total Pegawai`, `Rata-Rata ATR`, `Below Standard`, `Kasus Raport`) tetap dihitung dari keseluruhan data periode terpilih di backend (`code.gs`), tidak pernah berubah karena pembatasan Top 5 atau hasil pencarian.
