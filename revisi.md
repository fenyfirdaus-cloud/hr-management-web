# RENCANA ARSITEKTUR REST API & SINKRONISASI DATA VERCEL (revisi.md)
================================================================================
STATUS: SELESAI DITERAPKAN & TERVERIFIKASI 100% (COMPLETED & VERIFIED)
TANGGAL PENERAPAN: 2026-11-26
VERSI ENGINE: ZettBOT v4.1 (Decoupled Cloud Architecture & REST API Engine v4.0)
================================================================================

## 1. Temuan Akar Masalah (Root Cause Analysis)

### Mengapa di Vercel Tampil Data Statis 11 Pegawai?
1. **Ketergantungan pada `google.script.run`:**
   - Script frontend di `index.html` sebelumnya mendeteksi lingkungan via:
     `isGAS: (typeof google !== 'undefined' && google.script && google.script.run)`
   - Di server Vercel (eksternal), objek global `google` tidak ada (`undefined`).
   - Akibatnya, `appState.isGAS` selalu bernilai `false`.
2. **Fallback Otomatis ke `localMockData`:**
   - Saat `isGAS === false`, logika aplikasi masuk ke percabangan simulasi lokal (`localMockData`) yang hanya berisi 11 baris data contoh (*sample data*).
   - Akibatnya, angka total karyawan muncul 11 pegawai, bukan 400+ pegawai data aktual dari Google Sheets.

---

## 2. Rencana Solusi Arsitektur Baru (Decoupled Cloud Architecture)

```
┌─────────────────────────────────┐
│       Frontend di Vercel        │
│          (index.html)           │
└────────────────┬────────────────┘
                 │
                 │ HTTP Fetch (GET / POST)
                 │ [No CORS Preflight via text/plain]
                 ▼
┌─────────────────────────────────┐
│  Google Apps Script Web App API │
│      (code.gs: doGet / doPost)  │
└────────────────┬────────────────┘
                 │
                 │ SpreadsheetApp Service
                 │ + In-Memory employeeMap & CacheService
                 ▼
┌─────────────────────────────────┐
│     Google Spreadsheet Database │
│     ("HRD ABSENSI & RAPORT")    │
│  - DataKaryawan (400+ Pegawai)  │
│  - LogAbsensi                   │
│  - RaportKaryawan               │
└─────────────────────────────────┘
```

### A. Transformasi Backend (`code.gs`) Menjadi REST API:
1. **Endpoint `doGet(e)` dengan Action Router:**
   - `?action=dashboard&periode=11-26`: memanggil `getDashboardData(periode, bypassCache)`.
   - `?action=employees`: memanggil `getKaryawanData(bypassCache)`.
   - `?action=attendance&periode=11-26`: memanggil `getAbsensiData(periode, bypassCache)`.
   - `?action=reports`: memanggil `getRaportData(bypassCache)`.
   - `?action=initial`: memanggil `getInitialData(bypassCache)`.
   - `?action=ping`: tes koneksi server.
   - Mengembalikan `ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON)`.
   - Jika diakses langsung tanpa parameter `action`, tetap mendukung `HtmlService.createHtmlOutputFromFile('index')` untuk backward compatibility.
2. **Endpoint `doPost(e)` untuk Mutasi Data:**
   - Menangani operasi tulis: `saveKaryawan`, `deleteKaryawan`, `saveAbsensi`, `deleteAbsensi`, `saveRaport`, `deleteRaport`.
   - Membaca payload dari `e.postData.contents`.
   - Menghasilkan respon JSON standar `{ success: true, message: "...", data: ... }`.

### B. Pembaruan Frontend (`index.html`):
1. **Konfigurasi Terpusat `API_BASE_URL`:**
   - Variabel konstanta `DEFAULT_API_URL` dan penyimpanan dinamis `localStorage.getItem('HRIS_API_URL')`.
   - Ditambahkan tombol & modal ringkas di Navbar: **"⚙️ Pengaturan API"** yang memungkinkan pengguna melihat dan mengubah URL Apps Script Web App langsung dari antarmuka Vercel tanpa perlu deploy ulang kode frontend.
2. **Kunci Sukses CORS Google Apps Script (Zero Preflight):**
   - Google Apps Script Web App **tidak mendukung preflight HTTP OPTIONS**.
   - Untuk mencegah error CORS di browser klien Vercel:
     - Request `GET` dipanggil langsung via URL query parameters.
     - Request `POST` dikirim dengan header `Content-Type: text/plain;charset=utf-8` (CORS Simple Request) membawa JSON stringified payload, sehingga browser tidak mengirim request OPTIONS dan diterima mulus oleh Apps Script.
3. **Pembersihan Data Statis & Penanganan Error:**
   - Menghapus fallback data sample 11 pegawai.
   - Menambahkan banner/notifikasi status jika API belum terhubung atau sedang memuat data aktual.
   - Tampilan loading state yang elegan pada saat data 400+ pegawai sedang ditarik dari Google Sheets.

---

## 3. Komponen & Berkas yang Diperbarui
1. `revisi.md`: Dokumentasi rencana teknis dan analisis akar masalah.
2. `code.gs`: Penambahan API router `doGet(e)` dan `doPost(e)` berbasis JSON `ContentService`.
3. `index.html`: Penggantian `google.script.run` dengan modul `callApi()`, penambahan `API_BASE_URL` & modal setting koneksi, penanganan loading & error banner.
4. `prd.md`: Pembaruan Master Context ke v4.0 (*Decoupled Cloud Architecture & REST API Engine*).
