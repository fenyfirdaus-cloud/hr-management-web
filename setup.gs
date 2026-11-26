/**
 * ================================================================================
 * LAPORAN ABSENSI & PENGELOLAAN KARYAWAN
 * setup.gs - Inisialisasi Database Google Sheets & Safe Migration (Idempoten)
 * ================================================================================
 * Standar Arsitektur: ZettBOT v4.1 (Safe Migration, Index-Based Mapping)
 * Disesuaikan 100% dengan struktur fisik Spreadsheet "HRD ABSENSI & RAPORT":
 * 1. DataKaryawan (KaryawanID, NamaLengkap, Jabatan, Departemen, Email, NoTelepon, StatusKaryawan, TanggalBergabung, Masa Kerja)
 * 2. LogAbsensi (ID karyawan, Nama Karyawan, Nama Departemen, Nama Jabatan, PeriodeBulan, TotalHariKerja, JumlahHadir, JumlahSakit, JumlahIzin, JumlahAlpa, AttendanceRatio, StatusRasio, CatatanHRD)
 * 3. RaportKaryawan (KaryawanID, Nama Karyawan, Jabatan, Departemen, JenisTindakan, TanggalTindakan, PelanggaranAlasan, PoinKomitmen, MasaBerlakuHingga, StatusSanksi, KonselorHRD, LampiranBukti)
 * 
 * Catatan Integrasi: Sheet "LogAbsensi" menarik rumus dari sheet "M. Absensi" & "In - Gaji.id".
 */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error("Jalankan script ini dari Spreadsheet terikat (Bound Script) atau periksa konfigurasi Google Spreadsheet Anda.");
  }

  // 1. Definisi Header Baku Berdasarkan Struktur Riil Pengguna
  var headersKaryawan = [
    "KaryawanID",       // COL[0]
    "NamaLengkap",      // COL[1]
    "Jabatan",          // COL[2]
    "Departemen",       // COL[3]
    "Email",            // COL[4]
    "NoTelepon",        // COL[5]
    "StatusKaryawan",   // COL[6]
    "TanggalBergabung", // COL[7]
    "Masa Kerja"        // COL[8]
  ];

  var headersAbsensi = [
    "ID karyawan",      // COL[0]
    "Nama Karyawan",    // COL[1]
    "Nama Jabatan",     // COL[2]
    "Nama Departemen",  // COL[3]
    "PeriodeBulan",     // COL[4]
    "TotalHariKerja",   // COL[5]
    "JumlahHadir",      // COL[6]
    "JumlahSakit",      // COL[7]
    "JumlahIzin",       // COL[8]
    "JumlahAlpa",       // COL[9]
    "AttendanceRatio",  // COL[10]
    "StatusRasio",      // COL[11]
    "CatatanHRD"        // COL[12]
  ];

  var headersRaport = [
    "KaryawanID",        // COL[0]
    "Nama Karyawan",     // COL[1]
    "Jabatan",           // COL[2]
    "Departemen",        // COL[3]
    "JenisTindakan",     // COL[4]
    "TanggalTindakan",   // COL[5]
    "PelanggaranAlasan", // COL[6]
    "PoinKomitmen",      // COL[7]
    "MasaBerlakuHingga", // COL[8]
    "StatusSanksi",      // COL[9]
    "KonselorHRD",       // COL[10]
    "LampiranBukti"      // COL[11]
  ];

  // 2. Data Awal Berdasarkan Data Riil Pengguna (Hanya jika sheet baru dibuat / kosong)
  var dummyKaryawan = [
    ["20611260113", "Lucki Indra Lukmana", "Pit Control Foreman", "Engineering", "luckiindra55@gmail.com", "88210390891", "Tetap", "11 Nov 2026", "0 Tahun 0 Bulan 12 Hari"],
    ["20611260114", "M hasan Ihsan", "Production Dept Head", "Production", "mhasanihsan5@gmail.com", "85393364409", "Tetap", "11 Nov 2026", "0 Tahun 0 Bulan 12 Hari"],
    ["20611260116", "Muhamad Tedi", "Dumpman", "Production", "muhamadtedi2809@gmail.com", "81879124704", "Tetap", "12 Nov 2026", "0 Tahun 0 Bulan 11 Hari"],
    ["20611260117", "Hariswatul Iskandar", "Security", "CSR & ER", "iskandarhariswatul@gmail.com", "81274978463", "Tetap", "12 Nov 2026", "0 Tahun 0 Bulan 11 Hari"],
    ["2101240219", "Devara Azaria Nurhidayat", "Mechanic - M1", "Plant", "devar1901@gmail.com", "81515862003", "Tetap", "30 Jan 2024", "2 Tahun 9 Bulan 24 Hari"],
    ["2601260498", "Kardoso Hindrik Pirmando", "Operator Wide Body DT", "Production", "kardoso@gmail.com", "081234567890", "Tetap", "01 Jan 2026", "0 Tahun 10 Bulan"],
    ["2602250353", "Jumhadi", "Mechanic - M1", "Plant", "jumhadi@gmail.com", "081234567891", "Tetap", "25 Feb 2025", "1 Tahun 8 Bulan"],
    ["2002250360", "Yulhaidir", "Electric - M2", "Plant", "yulhaidir@gmail.com", "081234567892", "Tetap", "25 Feb 2025", "1 Tahun 8 Bulan"],
    ["2603250371", "Tipen Kaidi", "Operator Terex TSS", "Production", "tipen@gmail.com", "081234567893", "Tetap", "25 Mar 2025", "1 Tahun 7 Bulan"],
    ["2609250406", "Suyoto", "Operator Excavator 50 Ton", "Production", "suyoto@gmail.com", "081234567894", "Tetap", "25 Sep 2025", "1 Tahun 1 Bulan"]
  ];

  var dummyAbsensi = [
    // Periode 11-26 (Bulan November 2026)
    // Kardoso: 31 HK, 24 Hadir, 0 S, 0 I, 1 A -> 96% -> Below Standard (Merah)
    ["2601260498", "Kardoso Hindrik Pirmando", "Operator Wide Body DT", "Production", "11-26", 31, 24, 0, 0, 1, "96%", "Below Standard", "Pengelolaan"],
    // Juntri: 31 HK, 16 Hadir -> 100% -> Within Standard
    ["2001260499", "Juntri Saputra", "Operator Wide Body DT", "Production", "11-26", 31, 16, 0, 0, 0, "100%", "Within Standard", "-"],
    // Jumhadi: 31 HK, 30 Hadir, 1 Sakit -> 97% -> Below Standard (Merah)
    ["2602250353", "Jumhadi", "Mechanic - M1", "Plant", "11-26", 31, 30, 1, 0, 0, "97%", "Below Standard", "Home Visit"],
    // Yulhaidir: 31 HK, 30 Hadir, 1 Sakit -> 97% -> Below Standard (Merah)
    ["2002250360", "Yulhaidir", "Electric - M2", "Plant", "11-26", 31, 30, 1, 0, 0, "97%", "Below Standard", "Home Visit"],
    // Rahmal: 31 HK, 27 Hadir, 1 Sakit -> 96% -> Below Standard (Merah)
    ["2603250368", "Rahmal", "Operator Excavator 40 Ton", "Production", "11-26", 31, 27, 1, 0, 0, "96%", "Below Standard", "Home Visit"],
    // Benny Herawan: 31 HK, 21 Hadir, 1 Sakit -> 85% -> Below Standard (Merah)
    ["2603260509", "Benny Herawan", "Operator Excavator 80 Ton", "Production", "11-26", 31, 21, 1, 0, 0, "85%", "Below Standard", "Home Visit"],
    // Suryani: 31 HK, 30 Hadir, 1 Sakit -> 97% -> Below Standard (Merah)
    ["2605260515", "Suryani", "HSE Section Head", "HSE", "11-26", 31, 30, 1, 0, 0, "97%", "Below Standard", "Home Visit"]
  ];

  var dummyRaport = [
    [
      "2603250371",
      "TIPEN KAIDI",
      "OPERATOR TEREX TSS",
      "PRODUCTION",
      "SP1",
      "4-Sep-2026",
      "PULANG KARENA SAKIT TGL 05/09/26 NS",
      "Terlampir pada File",
      "2026-12-03",
      "Aktif",
      "Feny Septiani (OC)",
      "-"
    ],
    [
      "2609250406",
      "SUYOTO",
      "OPERATOR EXCAVATOR 50 TON",
      "PRODUCTION",
      "SP1",
      "4-Sep-2026",
      "SAKIT TGL 06/09/26 NS",
      "Terlampir pada File",
      "2026-12-03",
      "Aktif",
      "Feny Septiani (OC)",
      "-"
    ],
    [
      "2608260472",
      "DEKA PUTRA",
      "OPERATOR SANY",
      "PRODUCTION",
      "SP1",
      "16-Sep-2026",
      "Izin Tidak Sah Tanggal 12/09/2026",
      "Terlampir pada File",
      "2026-12-15",
      "Aktif",
      "Feny Septiani (OC)",
      "-"
    ],
    [
      "2607240081",
      "MAYKO JOHAN",
      "OPERATOR SANY",
      "PRODUCTION",
      "SP1",
      "24-Sep-2026",
      "Eksident Pelanggaran SHE",
      "Terlampir pada File",
      "2026-12-23",
      "Aktif",
      "Feny Septiani (OC)",
      "-"
    ],
    [
      "2607240083",
      "RICKY NUGRAHA",
      "OPERATOR SANY",
      "PRODUCTION",
      "SP3",
      "2-Agu-2025",
      "INDISIPLINER",
      "-",
      "2025-10-31",
      "Non Aktif",
      "HRD Periode Kemarin",
      "-"
    ]
  ];

  // 3. Eksekusi Safe Migration pada Masing-Masing Tab
  safeMigrateSheet(ss, "DataKaryawan", headersKaryawan, dummyKaryawan, [140, 180, 170, 130, 200, 130, 100, 120, 160]);
  safeMigrateSheet(ss, "LogAbsensi", headersAbsensi, dummyAbsensi, [130, 180, 130, 160, 110, 110, 100, 100, 100, 100, 120, 130, 160]);
  safeMigrateSheet(ss, "RaportKaryawan", headersRaport, dummyRaport, [130, 180, 170, 130, 100, 110, 240, 160, 120, 100, 150, 110]);

  SpreadsheetApp.flush();
  Logger.log("SETUP BERHASIL: Seluruh tabel telah diselaraskan dengan struktur spreadsheet HRD ABSENSI & RAPORT.");
  return { success: true, message: "Database dan tabel berhasil diselaraskan!" };
}

/**
 * Helper Safe Migration Idempoten (Non-Destruktif)
 */
function safeMigrateSheet(ss, sheetName, requiredHeaders, sampleData, columnWidths) {
  var sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();

  if (lastRow === 0 || lastCol === 0) {
    sheet.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
    var headerRange = sheet.getRange(1, 1, 1, requiredHeaders.length);
    headerRange.setBackground("#065f46")
               .setFontColor("#ffffff")
               .setFontWeight("bold")
               .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);

    if (columnWidths && columnWidths.length > 0) {
      for (var w = 0; w < columnWidths.length; w++) {
        sheet.setColumnWidth(w + 1, columnWidths[w]);
      }
    }

    if (sampleData && sampleData.length > 0) {
      sheet.getRange(2, 1, sampleData.length, requiredHeaders.length).setValues(sampleData);
      sheet.getRange(2, 1, sampleData.length, requiredHeaders.length).setFontFamily("Segoe UI").setFontSize(10);
    }
  } else {
    var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var newColumnsToAdd = [];

    for (var i = 0; i < requiredHeaders.length; i++) {
      if (existingHeaders.indexOf(requiredHeaders[i]) === -1) {
        newColumnsToAdd.push(requiredHeaders[i]);
      }
    }

    if (newColumnsToAdd.length > 0) {
      var startCol = lastCol + 1;
      sheet.getRange(1, startCol, 1, newColumnsToAdd.length).setValues([newColumnsToAdd]);
      var newColRange = sheet.getRange(1, startCol, 1, newColumnsToAdd.length);
      newColRange.setBackground("#047857")
                 .setFontColor("#ffffff")
                 .setFontWeight("bold")
                 .setHorizontalAlignment("center");
    }
  }
}
