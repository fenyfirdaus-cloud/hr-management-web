/**
 * ================================================================================
 * LAPORAN ABSENSI & PENGELOLAAN KARYAWAN
 * code.gs - High Performance Backend Controller, API Engine & Router
 * ================================================================================
 * Standar Arsitektur: ZettBOT v4.1 (Performance & High Efficiency Engine)
 * - CacheService Script Cache (TTL 300s) dengan Invalidasi Otomatis saat Mutasi
 * - Lazy Loading Endpoints (getDashboardData, getAbsensiData, getRaportData, getKaryawanData)
 * - Batch Spreadsheet Reading (Zero Cell-by-Cell & Zero Redundant Sheet Calls)
 * - Single Final SpreadsheetApp.flush() Hanya pada Operasi Tulis (Mutasi)
 * - Index-Based Column Mapping (100% Sesuai Spreadsheet HRD ABSENSI & RAPORT)
 * - Timezone-Safe String Extraction (getDisplayValues())
 * - Kompatibel dengan Sheet Tarikan Rumus LogAbsensi dari M. Absensi & In - Gaji.id
 */

// Konstanta Pemetaan Kolom Referensi (0-based Index) — Operasi Baca/Tulis Menggunakan Dynamic Header-Based Mapping
var COL_KARYAWAN = {
  ID: 0,                // Kolom A: KaryawanID
  NAMA: 1,              // Kolom B: NamaLengkap
  JABATAN: 2,           // Kolom C: Jabatan
  DEPARTEMEN: 3,        // Kolom D: Departemen
  GENDER: 4,            // Kolom E: Gender / Jenis Kelamin
  EMAIL: 5,             // Kolom F: Email
  TELEPON: 6,           // Kolom G: NoTelepon
  STATUS: 7,            // Kolom H: StatusKaryawan
  TANGGAL_BERGABUNG: 8, // Kolom I: TanggalBergabung
  MASA_KERJA: 9         // Kolom J: Masa Kerja
};

var COL_ABSENSI = {
  NO: 0,                // Kolom A: NO
  KARYAWAN_ID: 1,       // Kolom B: ID karyawan
  NAMA: 2,              // Kolom C: Nama Karyawan
  JABATAN: 3,           // Kolom D: Nama Jabatan
  DEPARTEMEN: 4,        // Kolom E: Nama Departemen
  PERIODE: 5,           // Kolom F: PeriodeBulan
  HARI_KERJA: 6,        // Kolom G: TotalHariKerja
  HADIR: 7,             // Kolom H: JumlahHadir
  OFF: 8,               // Kolom I: JumlahOFF
  CUTI: 9,              // Kolom J: JumlahCuti
  SAKIT: 10,            // Kolom K: JumlahSakit
  IZIN: 11,             // Kolom L: JumlahIzin
  ALPA: 12,             // Kolom M: JumlahAlpa
  RATIO: 13,            // Kolom N: AttendanceRatio
  STATUS_RASIO: 14,     // Kolom O: StatusRasio
  CATATAN: 15           // Kolom P: CatatanHRD (jika ada)
};

var INDO_MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

/**
 * Auto-Discovery Posisi Kolom Berdasarkan Header Row (Header-Based Mapping)
 * Melindungi dari pergeseran atau penambahan kolom di Google Sheets
 */
function getHeaderMapLogAbsensi(headerRow) {
  var map = {
    no: 0,
    karyawanId: 1,
    nama: 2,
    jabatan: 3,
    departemen: 4,
    periode: 5,
    hariKerja: 6,
    hadir: 7,
    off: 8,
    cuti: 9,
    sakit: 10,
    izin: 11,
    alpa: 12,
    ratio: 13,
    statusRasio: 14,
    catatan: 15
  };

  if (!headerRow || !headerRow.length) return map;

  for (var col = 0; col < headerRow.length; col++) {
    var raw = (headerRow[col] || "").toString().toLowerCase().trim();
    var clean = raw.replace(/[^a-z0-9]/g, '');

    if (clean === "no" || clean === "nomor") {
      map.no = col;
    } else if (clean === "idkaryawan" || clean === "karyawanid" || (clean.indexOf("id") >= 0 && clean.indexOf("karyawan") >= 0)) {
      map.karyawanId = col;
    } else if (clean === "namakaryawan" || clean === "namalengkap" || clean === "nama") {
      map.nama = col;
    } else if (clean === "namajabatan" || clean === "jabatan") {
      map.jabatan = col;
    } else if (clean === "namadepartemen" || clean === "departemen" || clean === "dept") {
      map.departemen = col;
    } else if (clean === "periodebulan" || clean === "periode" || clean === "bulan") {
      map.periode = col;
    } else if (clean === "totalharikerja" || clean === "harikerja" || clean === "jumlahharikerja" || clean === "jmlharikerja" || clean === "hk") {
      map.hariKerja = col;
    } else if (clean === "jumlahhadir" || clean === "hadir" || clean === "totalhadir" || clean === "jmlhadir" || clean === "kehadiran") {
      map.hadir = col;
    } else if (clean === "jumlahoff" || clean === "off" || clean === "totaloff" || clean === "jmloff") {
      map.off = col;
    } else if (clean === "jumlahcuti" || clean === "cuti" || clean === "totalcuti" || clean === "jmlcuti") {
      map.cuti = col;
    } else if (clean === "jumlahsakit" || clean === "sakit" || clean === "totalsakit" || clean === "jmlsakit") {
      map.sakit = col;
    } else if (clean === "jumlahizin" || clean === "izin" || clean === "totalizin" || clean === "jmlizin") {
      map.izin = col;
    } else if (clean === "jumlahalpa" || clean === "alpa" || clean === "jumlahalfa" || clean === "alfa" || clean === "totalalpa" || clean === "jmlalpa" || clean === "alpha" || clean === "jumlahalpha") {
      map.alpa = col;
    } else if (clean === "attendanceratio" || clean === "ratio" || clean === "rasio" || clean === "atr" || clean === "rasiokehadiran") {
      map.ratio = col;
    } else if (clean === "statusrasio" || clean === "status" || clean === "statusatr") {
      map.statusRasio = col;
    } else if (clean === "catatanhrd" || clean === "catatan") {
      map.catatan = col;
    }
  }

  return map;
}

/**
 * Auto-Discovery Posisi Kolom Berdasarkan Header Row Sheet DataKaryawan
 * Mendukung variasi penamaan header seperti "ID karyawan" vs "KaryawanID", "Nama Karyawan" vs "NamaLengkap", dsb.
 */
function getHeaderMapDataKaryawan(headerRow) {
  var map = {
    id: 0,
    nama: 1,
    jabatan: 2,
    departemen: 3,
    email: -1,
    telepon: -1,
    status: -1,
    tanggalBergabung: -1,
    masaKerja: -1,
    gender: -1
  };

  if (!headerRow || !headerRow.length) return map;

  for (var col = 0; col < headerRow.length; col++) {
    var raw = (headerRow[col] || "").toString().toLowerCase().trim();
    var clean = raw.replace(/[^a-z0-9]/g, '');

    if (clean === "idkaryawan" || clean === "karyawanid" || (clean.indexOf("id") >= 0 && clean.indexOf("karyawan") >= 0)) {
      map.id = col;
    } else if (clean === "namalengkap" || clean === "namakaryawan" || clean === "nama") {
      map.nama = col;
    } else if (clean === "namajabatan" || clean === "jabatan") {
      map.jabatan = col;
    } else if (clean === "namadepartemen" || clean === "departemen" || clean === "dept") {
      map.departemen = col;
    } else if (clean === "email") {
      map.email = col;
    } else if (clean === "notelepon" || clean === "telepon" || clean === "hp" || clean === "kontak" || clean === "nohp") {
      map.telepon = col;
    } else if (clean === "statuskaryawan" || clean === "status") {
      map.status = col;
    } else if (clean === "tanggalbergabung" || clean === "tglgabung" || clean === "joindate" || clean === "tglmasuk") {
      map.tanggalBergabung = col;
    } else if (clean === "masakerja" || clean === "masa") {
      map.masaKerja = col;
    } else if (clean === "jeniskelamin" || clean === "gender" || clean === "kelamin" || clean === "jk" || clean === "sex" || clean === "lp") {
      map.gender = col;
    }
  }

  return map;
}

/**
 * Normalisasi nilai Gender dari sheet DataKaryawan secara aman
 * Tidak pernah menebak gender dari nama karyawan; bila kosong/tidak dikenali -> "Unknown"
 */
function normalizeGender(raw) {
  if (raw === undefined || raw === null) return "Unknown";
  var str = raw.toString().trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!str || str === "null" || str === "undefined" || str === "na" || str === "unknown") return "Unknown";
  if (str === "l" || str === "lk" || str === "laki" || str === "lakilaki" || str === "pria" || str === "male" || str === "m") {
    return "Laki-laki";
  }
  if (str === "p" || str === "pr" || str === "perempuan" || str === "wanita" || str === "female" || str === "f") {
    return "Perempuan";
  }
  return "Unknown";
}

/**
 * Normalisasi Format Periode Apapun ke Internal Key "YYYY-MM" & Label Bahasa Indonesia
 * Mendukung format: "November-26", "Desember-26", "11-26", "12-26", "November 2026", Date Object
 * Timezone: Asia/Jakarta
 */
function normalizePeriod(rawVal) {
  if (rawVal === undefined || rawVal === null) return null;

  var str = rawVal.toString().trim();
  if (!str) return null;

  var year = 0;
  var month = 0; // 1-12

  // 1. Cek jika rawVal adalah Date object
  if (Object.prototype.toString.call(rawVal) === '[object Date]' && !isNaN(rawVal.getTime())) {
    var dateStr = Utilities.formatDate(rawVal, 'Asia/Jakarta', 'yyyy-MM');
    var parts = dateStr.split('-');
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
  } else {
    // 2. Format YYYY-MM (misal: "2026-11")
    var mIso = str.match(/^(\d{4})[-/.](\d{1,2})$/);
    if (mIso) {
      year = parseInt(mIso[1], 10);
      month = parseInt(mIso[2], 10);
    }

    // 3. Format MM-YY atau MM-YYYY (misal: "11-26", "11/26", "11-2026")
    if (!year) {
      var mMmYy = str.match(/^(\d{1,2})[-/.](\d{2,4})$/);
      if (mMmYy) {
        var p1 = parseInt(mMmYy[1], 10);
        var p2 = parseInt(mMmYy[2], 10);
        if (p1 >= 1 && p1 <= 12) {
          month = p1;
          year = p2 < 100 ? (2000 + p2) : p2;
        }
      }
    }

    // 4. Format NamaBulan-YY / NamaBulan YYYY (misal: "November-26", "Desember 2026", "Nov-26", "Dec-26")
    if (!year) {
      var monthMap = {
        "jan": 1, "januari": 1, "january": 1,
        "feb": 2, "februari": 2, "february": 2,
        "mar": 3, "maret": 3, "march": 3,
        "apr": 4, "april": 4,
        "mei": 5, "may": 5,
        "jun": 6, "juni": 6, "june": 6,
        "jul": 7, "juli": 7, "july": 7,
        "agu": 8, "agt": 8, "agustus": 8, "aug": 8, "august": 8,
        "sep": 9, "sept": 9, "september": 9,
        "okt": 10, "oct": 10, "oktober": 10, "october": 10,
        "nov": 11, "november": 11,
        "des": 12, "dec": 12, "desember": 12, "december": 12
      };

      var partsTxt = str.toLowerCase().replace(/[^a-z0-9]/g, ' ').split(/\s+/);
      var foundMonth = 0;
      var foundYear = 0;

      for (var pi = 0; pi < partsTxt.length; pi++) {
        var word = partsTxt[pi];
        if (monthMap[word]) {
          foundMonth = monthMap[word];
        } else if (/^\d{2,4}$/.test(word)) {
          var yNum = parseInt(word, 10);
          foundYear = yNum < 100 ? (2000 + yNum) : yNum;
        }
      }

      if (foundMonth && foundYear) {
        month = foundMonth;
        year = foundYear;
      }
    }
  }

  // Fallback jika tidak ter-parse
  if (!year || !month || month < 1 || month > 12) {
    return {
      key: str,
      label: str,
      raw: str,
      year: 0,
      month: 0
    };
  }

  var monthPad = (month < 10 ? "0" : "") + month;
  var key = year + "-" + monthPad;
  var label = INDO_MONTHS[month - 1] + " " + year;

  return {
    key: key,
    label: label,
    raw: str,
    year: year,
    month: month
  };
}

/**
 * Menentukan Periode Payroll Berjalan Berdasarkan Siklus Cutoff 21st PTBL
 * Timezone: Asia/Jakarta
 */
function getCurrentRunningPayrollPeriodKey() {
  try {
    var now = new Date();
    var jakartaDateStr = Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd');
    var parts = jakartaDateStr.split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);

    // Jika tanggal >= 21, masuk siklus payroll bulan berikutnya
    // Misal: 30 Nov 2026 (d=30, m=11) -> Payroll Desember 2026 (m=12)
    if (d >= 21) {
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }

    var mPad = (m < 10 ? "0" : "") + m;
    return y + "-" + mPad;
  } catch (e) {
    return "2026-12";
  }
}

/**
 * Parsing bilangan bulat aman dari string display Google Sheets (contoh: "31 Hari", "31.0", "", "#N/A")
 */
function parseIntSafe(val) {
  if (val === undefined || val === null || val === "") return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : Math.round(val);
  var str = val.toString().replace(/,/g, ".").trim();
  var m = str.match(/-?\d+(\.\d+)?/);
  if (!m) return 0;
  var parsed = parseFloat(m[0]);
  return isNaN(parsed) ? 0 : Math.round(parsed);
}

/**
 * Parsing Nilai Numerik Asli Attendance Ratio dari Kolom N
 * Menangani string persentase ("96%"), desimal ("0.96"), float ("96.5"), atau nilai kosong / error formula (#DIV/0!, N/A)
 */
function parseNumericRatio(rawRatio) {
  if (rawRatio === undefined || rawRatio === null) return null;
  var str = rawRatio.toString().trim();
  if (str === "" || str === "-" || str.toUpperCase() === "N/A" || str.indexOf("#") === 0) return null;

  var hasPercent = str.indexOf("%") >= 0;
  var cleanStr = str.replace(/%/g, '').replace(/,/g, '.').trim();
  var num = parseFloat(cleanStr);
  if (isNaN(num)) return null;

  // Jika nilai raw berupa desimal 0.96 di spreadsheet tanpa %
  if (!hasPercent && num <= 1.0 && num > 0) {
    num = num * 100;
  }

  return Math.round(num * 100) / 100;
}

var COL_RAPORT = {
  KARYAWAN_ID: 0,       // Kolom A: KaryawanID
  NAMA: 1,              // Kolom B: Nama Karyawan
  JABATAN: 2,           // Kolom C: Jabatan
  DEPARTEMEN: 3,        // Kolom D: Departemen
  JENIS: 4,             // Kolom E: JenisTindakan (SP1, SP2, SP3, Konseling, Penarikan Komitmen)
  TANGGAL: 5,           // Kolom F: TanggalTindakan
  ALASAN: 6,            // Kolom G: PelanggaranAlasan
  KOMITMEN: 7,          // Kolom H: PoinKomitmen
  MASA_BERLAKU: 8,      // Kolom I: MasaBerlakuHingga
  STATUS_SANKSI: 9,     // Kolom J: StatusSanksi (Aktif, Non Aktif)
  KONSELOR: 10,         // Kolom K: KonselorHRD
  LAMPIRAN: 11          // Kolom L: LampiranBukti
};

var CACHE_TTL_SECONDS = 300; // 5 Menit Caching

/**
 * Helper Serializer Respon JSON REST API
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * ================================================================================
 * LAYER 1 BACKEND SECURITY GUARD: isAuthorizedBackendRequest(e, body)
 * ================================================================================
 * Memvalidasi token rahasia bersama (HRIS_BACKEND_SECRET) yang dikirim oleh
 * Vercel Serverless Proxy untuk mencegah akses langsung / data scraping publik.
 */
function isAuthorizedBackendRequest(e, body) {
  var props = PropertiesService.getScriptProperties();
  var expectedSecret = props.getProperty("HRIS_AUTH_SECRET") || "ptbl-hris-backend-secret-2026";

  var p = (e && e.parameter) ? e.parameter : {};
  var providedToken = p.token || p.apiKey || p.secret || (body && (body.token || body.apiKey || body.secret)) || "";

  if (!providedToken) return false;
  return providedToken.toString().trim() === expectedSecret.toString().trim();
}

/**
 * ================================================================================
 * REST API CONTROLLER & ROUTER: doGet(e)
 * ================================================================================
 * Jika terdapat parameter ?action=... -> Kembalikan respon JSON REST API untuk Vercel / External Client
 * Jika dibuka langsung tanpa parameter -> Render antarmuka HTML index.html (Backward Compatibility)
 */
function doGet(e) {
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var action = (p.action || "").toLowerCase().trim();

    if (action) {
      // Validasi Token Autentikasi Backend (Layer 1 Security Guard)
      if (!isAuthorizedBackendRequest(e, null)) {
        return createJsonResponse({
          success: false,
          unauthorized: true,
          message: "Akses ditolak: Token autentikasi backend tidak valid atau tidak disertakan."
        });
      }

      var bypassCache = (p.bypassCache === "true" || p.refresh === "true");

      if (action === "dashboard") {
        var dashResult = getDashboardData(p.periode, bypassCache);
        return createJsonResponse(dashResult);
      } else if (action === "employees" || action === "karyawan") {
        var karyResult = getKaryawanData(bypassCache);
        return createJsonResponse(karyResult);
      } else if (action === "attendance" || action === "absensi") {
        var absResult = getAbsensiData(p.periode, bypassCache);
        return createJsonResponse(absResult);
      } else if (action === "reports" || action === "raport") {
        var rapResult = getRaportData(bypassCache);
        return createJsonResponse(rapResult);
      } else if (action === "initial" || action === "all") {
        var initResult = getInitialData(bypassCache);
        return createJsonResponse(initResult);
      } else if (action === "ping" || action === "status") {
        return createJsonResponse({
          success: true,
          message: "HRIS REST API is online, authenticated, and connected to Google Sheets.",
          serverTime: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
        });
      } else {
        return createJsonResponse({
          success: false,
          message: "Action GET '" + action + "' tidak dikenali. Opsi yang valid: dashboard, employees, attendance, reports, initial, ping."
        });
      }
    }

    // Default: Buka antarmuka jika diakses langsung di Apps Script
    return HtmlService.createHtmlOutputFromFile('index')
      .setTitle('LAPORAN ABSENSI & PENGELOLAAN KARYAWAN')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
  } catch (err) {
    Logger.log("Error doGet: " + err.toString());
    return createJsonResponse({
      success: false,
      message: "Terjadi kesalahan internal pada doGet: " + err.toString()
    });
  }
}

/**
 * ================================================================================
 * REST API CONTROLLER & ROUTER: doPost(e)
 * ================================================================================
 * Menangani seluruh operasi tulis / mutasi data dari Vercel Frontend
 * Payload dikirim via HTTP POST (text/plain untuk menghindari CORS preflight OPTIONS)
 */
function doPost(e) {
  try {
    var rawContent = "";
    if (e && e.postData && e.postData.contents) {
      rawContent = e.postData.contents;
    }

    var body = {};
    if (rawContent) {
      try {
        body = JSON.parse(rawContent);
      } catch (pe) {
        body = {};
      }
    }

    var params = (e && e.parameter) ? e.parameter : {};
    var action = body.action || params.action || "";
    var payload = body.payload || body.data || body;

    // Validasi Token Autentikasi Backend (Layer 1 Security Guard)
    if (!isAuthorizedBackendRequest(e, body)) {
      return createJsonResponse({
        success: false,
        unauthorized: true,
        message: "Akses ditolak: Token autentikasi backend tidak valid atau tidak disertakan pada operasi tulis."
      });
    }

    var result;

    if (action === "saveKaryawan") {
      result = saveKaryawan(payload);
    } else if (action === "deleteKaryawan") {
      var targetKId = payload.karyawanId || payload.id || params.id;
      result = deleteKaryawan(targetKId);
    } else if (action === "saveAbsensi") {
      result = saveAbsensi(payload);
    } else if (action === "deleteAbsensi") {
      var delKId = payload.karyawanId || payload.id || params.karyawanId;
      var delPeriode = payload.periode || params.periode;
      result = deleteAbsensi(delKId, delPeriode);
    } else if (action === "saveRaport") {
      result = saveRaport(payload);
    } else if (action === "deleteRaport") {
      var delRow = payload.rowIndex || payload.id || payload.tindakanId || params.rowIndex;
      result = deleteRaport(delRow);
    } else {
      result = {
        success: false,
        message: "Action POST '" + action + "' tidak dikenali. Opsi yang valid: saveKaryawan, deleteKaryawan, saveAbsensi, deleteAbsensi, saveRaport, deleteRaport."
      };
    }

    return createJsonResponse(result);
  } catch (err) {
    Logger.log("Error doPost: " + err.toString());
    return createJsonResponse({
      success: false,
      message: "Terjadi kesalahan internal pada doPost: " + err.toString()
    });
  }
}

/**
 * Helper Spreadsheet Singleton
 */
var _ssInstance = null;
function getSpreadsheet() {
  if (!_ssInstance) {
    _ssInstance = SpreadsheetApp.getActiveSpreadsheet();
    if (!_ssInstance) {
      throw new Error("Spreadsheet aktif tidak ditemukan. Pastikan script ini dijalankan terikat pada Spreadsheet.");
    }
  }
  return _ssInstance;
}

/**
 * Helper Pencarian Sheet Case-Insensitive, Alias-Tolerant, dan Content-Based
 * Menjamin pembacaan sheet berhasil meskipun nama sheet di Google Sheets memiliki spasi atau variasi penamaan.
 */
function getSheetByNameRobust(ss, targetName) {
  if (!ss) return null;
  // 1. Direct match
  var sheet = ss.getSheetByName(targetName);
  if (sheet) return sheet;

  // 2. Exact match case-insensitive / spasi dihilangkan
  var targetClean = targetName.toLowerCase().replace(/[^a-z0-9]/g, '');
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    var sClean = s.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (sClean === targetClean) {
      return s;
    }
  }

  // 3. Robust alias fallback untuk DataKaryawan
  if (targetClean === "datakaryawan") {
    for (var j = 0; j < sheets.length; j++) {
      var s2 = sheets[j];
      var s2Clean = s2.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (s2Clean === "karyawan" || s2Clean === "masterkaryawan" || s2Clean === "datapegawai" || s2Clean === "pegawai" || s2Clean === "datakaryawanptbl") {
        return s2;
      }
    }
    // Content-based discovery: cari sheet yang kolom pertamanya memiliki header "ID karyawan" / "KaryawanID"
    for (var k = 0; k < sheets.length; k++) {
      var s3 = sheets[k];
      var s3Name = s3.getName().toLowerCase();
      if (s3Name.indexOf("log") >= 0 || s3Name.indexOf("absensi") >= 0 || s3Name.indexOf("raport") >= 0) continue;
      if (s3.getLastRow() >= 1 && s3.getLastColumn() >= 2) {
        var firstRow = s3.getRange(1, 1, 1, Math.min(s3.getLastColumn(), 10)).getDisplayValues()[0];
        var joined = firstRow.join(" ").toLowerCase();
        if ((joined.indexOf("id") >= 0 && joined.indexOf("karyawan") >= 0) && joined.indexOf("nama") >= 0) {
          return s3;
        }
      }
    }
  }

  // 4. Robust alias fallback untuk LogAbsensi
  if (targetClean === "logabsensi") {
    for (var m = 0; m < sheets.length; m++) {
      var s4 = sheets[m];
      var s4Clean = s4.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (s4Clean === "absensi" || s4Clean === "presensi" || s4Clean === "logpresensi" || s4Clean === "rekapabsensi" || s4Clean === "mabsensi") {
        return s4;
      }
    }
  }

  // 5. Robust alias fallback untuk RaportKaryawan
  if (targetClean === "raportkaryawan") {
    for (var n = 0; n < sheets.length; n++) {
      var s5 = sheets[n];
      var s5Clean = s5.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (s5Clean === "raport" || s5Clean === "disiplin" || s5Clean === "sanksi" || s5Clean === "raportpegawai") {
        return s5;
      }
    }
  }

  return null;
}

/**
 * ================================================================================
 * CACHE HELPERS (Google Apps Script CacheService)
 * ================================================================================
 */
function getCachedPayload(key) {
  try {
    var cache = CacheService.getScriptCache();
    var raw = cache.get(key);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (err) {
    Logger.log("Cache get notice: " + err.toString());
  }
  return null;
}

function setCachedPayload(key, data, ttlSeconds) {
  try {
    var cache = CacheService.getScriptCache();
    var jsonString = JSON.stringify(data);
    // Limit ukuran key CacheService Google Apps Script adalah 100KB
    if (jsonString.length < 98000) {
      cache.put(key, jsonString, ttlSeconds || CACHE_TTL_SECONDS);
    }
  } catch (err) {
    Logger.log("Cache set notice: " + err.toString());
  }
}

function invalidateDataCache() {
  try {
    var cache = CacheService.getScriptCache();
    cache.removeAll([
      "INITIAL_DATA",
      "KARYAWAN_LOOKUP",
      "KARYAWAN_DATA",
      "RAPORT_DATA",
      "PERIODS_LIST"
    ]);
  } catch (err) {
    Logger.log("Cache invalidate notice: " + err.toString());
  }
}

/**
 * ================================================================================
 * BATCH DATA READERS (In-Memory Processing)
 * ================================================================================
 */

/**
 * Membaca sheet DataKaryawan secara batch dengan Dynamic Header-Based Mapping
 */
function readDataKaryawanBatch(ss) {
  var sheet = getSheetByNameRobust(ss, "DataKaryawan");
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var hMap = getHeaderMapDataKaryawan(headerRow);

  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = (hMap.id >= 0 && row[hMap.id] ? row[hMap.id] : "").toString().trim();
    if (id && id.toLowerCase() !== "karyawanid" && id.toLowerCase() !== "id karyawan" && id.toLowerCase() !== "no") {
      list.push({
        id: id,
        nama: (hMap.nama >= 0 && row[hMap.nama]) ? row[hMap.nama] : "",
        jabatan: (hMap.jabatan >= 0 && row[hMap.jabatan]) ? row[hMap.jabatan] : "",
        departemen: (hMap.departemen >= 0 && row[hMap.departemen]) ? row[hMap.departemen] : "",
        email: (hMap.email >= 0 && row[hMap.email]) ? row[hMap.email] : "",
        telepon: (hMap.telepon >= 0 && row[hMap.telepon]) ? row[hMap.telepon] : "",
        status: (hMap.status >= 0 && row[hMap.status]) ? row[hMap.status] : "Tetap",
        tanggalBergabung: (hMap.tanggalBergabung >= 0 && row[hMap.tanggalBergabung]) ? row[hMap.tanggalBergabung] : "",
        masaKerja: (hMap.masaKerja >= 0 && row[hMap.masaKerja]) ? row[hMap.masaKerja] : "",
        gender: (hMap.gender >= 0 && row[hMap.gender]) ? normalizeGender(row[hMap.gender]) : "Unknown"
      });
    }
  }
  return list;
}

/**
 * Membaca sheet LogAbsensi secara batch dengan Dynamic Header-Based Mapping & Normalisasi Periode
 */
function readLogAbsensiBatch(ss) {
  var sheet = getSheetByNameRobust(ss, "LogAbsensi");
  if (!sheet) return { list: [], periods: [], duplicates: [] };
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return { list: [], periods: [], duplicates: [] };

  // 1. Dapatkan pemetaan kolom dinamis berdasarkan Header Row (Baris 1)
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var hMap = getHeaderMapLogAbsensi(headerRow);

  // 2. Baca seluruh baris data (mulai baris 2)
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
  var list = [];
  var periodMap = {};
  var periods = [];
  var seenKeys = {}; // kId + "_" + periodKey
  var duplicates = [];

  for (var j = 0; j < values.length; j++) {
    var rA = values[j];
    var kId = (rA[hMap.karyawanId] || "").toString().trim();

    // Lewati baris kosong atau baris header yang terulang
    if (!kId) continue;
    var kIdLower = kId.toLowerCase();
    if (kIdLower === "id karyawan" || kIdLower === "karyawanid" || kIdLower === "no" || kIdLower === "total") continue;

    var rawPeriode = (rA[hMap.periode] || "").toString().trim();
    if (!rawPeriode) continue;

    var normP = normalizePeriod(rawPeriode);
    if (!normP) continue;

    var periodKey = normP.key;
    var uniqueRowKey = kId + "_" + periodKey;

    // Deteksi duplikasi ID dalam satu periode yang sama
    if (seenKeys[uniqueRowKey]) {
      duplicates.push({
        karyawanId: kId,
        periode: periodKey,
        rowIndex: j + 2
      });
      continue; // Cegah double counting dalam satu periode
    }
    seenKeys[uniqueRowKey] = true;

    // Registrasi periode unik
    if (!periodMap[periodKey]) {
      periodMap[periodKey] = normP;
      periods.push(normP);
    }

    var hariKerja = parseIntSafe(rA[hMap.hariKerja]);
    var hadir = parseIntSafe(rA[hMap.hadir]);
    var off = (hMap.off >= 0 && hMap.off < rA.length) ? parseIntSafe(rA[hMap.off]) : 0;
    var cuti = (hMap.cuti >= 0 && hMap.cuti < rA.length) ? parseIntSafe(rA[hMap.cuti]) : 0;
    var sakit = parseIntSafe(rA[hMap.sakit]);
    var izin = parseIntSafe(rA[hMap.izin]);
    var alpa = parseIntSafe(rA[hMap.alpa]);

    // Parsing Attendance Ratio dari Kolom N (sumber formula Google Sheets)
    var rawRatio = rA[hMap.ratio];
    var ratioVal = parseNumericRatio(rawRatio);

    // Evaluasi Status Rasio (Standar Perusahaan: >=98% Within Standard, <98% Below Standard)
    // Validasi: Jika TotalHariKerja (denominator) = 0 atau ratio tidak valid -> N/A / Belum Ada Data (BUKAN 0% Below Standard)
    var isBelow = false;
    var statusFinal = "";
    var dataAnomaly = "";

    if (hariKerja <= 0) {
      ratioVal = null;
      isBelow = false;
      statusFinal = "Belum Ada Data";
    } else if (ratioVal !== null) {
      isBelow = ratioVal < 98.0;
      statusFinal = isBelow ? "Below Standard" : "Within Standard";
    } else {
      isBelow = false;
      statusFinal = "Belum Ada Data";
    }

    // Validasi Anomali Data Kehadiran: 0 hari hadir padahal Hari Kerja > 0 dan S+I+A belum mencakup seluruh hari kerja
    var totalSIA = sakit + izin + alpa;
    if (hariKerja > 0 && hadir === 0 && totalSIA < hariKerja) {
      if ((off + cuti + totalSIA) >= hariKerja) {
        dataAnomaly = "Full OFF/Cuti";
      } else {
        dataAnomaly = "Perlu Cek Data (0 Hadir, S/I/A < HK)";
      }
    }

    list.push({
      id: uniqueRowKey,
      karyawanId: kId,
      nama: rA[hMap.nama] || "",
      jabatan: rA[hMap.jabatan] || "",
      departemen: rA[hMap.departemen] || "",
      periode: periodKey,             // Standard Key: YYYY-MM
      periodeKey: periodKey,
      periodeLabel: normP.label,       // Indonesian Label: "November 2026"
      rawPeriode: rawPeriode,          // Original Sheet Value
      hariKerja: hariKerja,
      hadir: hadir,
      off: off,
      cuti: cuti,
      sakit: sakit,
      izin: izin,
      alpa: alpa,
      ratio: ratioVal,                 // Float murni atau null
      statusRasio: statusFinal,
      dataAnomaly: dataAnomaly,
      catatan: rA[hMap.catatan] || "",
      rowIndex: j + 2
    });
  }

  // Urutkan daftar periode secara kronologis (Terbaru di atas)
  periods.sort(function(a, b) {
    return b.key.localeCompare(a.key);
  });

  return { list: list, periods: periods, duplicates: duplicates };
}

/**
 * Membaca sheet RaportKaryawan secara batch
 */
function readRaportBatch(ss) {
  var sheet = getSheetByNameRobust(ss, "RaportKaryawan");
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];

  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
  var list = [];
  for (var k = 0; k < values.length; k++) {
    var rR = values[k];
    var rKId = rR[COL_RAPORT.KARYAWAN_ID];
    if (rKId) {
      list.push({
        id: "RAP-" + (k + 1),
        karyawanId: rKId,
        nama: rR[COL_RAPORT.NAMA] || "",
        jabatan: rR[COL_RAPORT.JABATAN] || "",
        departemen: rR[COL_RAPORT.DEPARTEMEN] || "",
        jenis: rR[COL_RAPORT.JENIS] || "Konseling",
        tanggal: rR[COL_RAPORT.TANGGAL] || "",
        alasan: rR[COL_RAPORT.ALASAN] || "",
        komitmen: rR[COL_RAPORT.KOMITMEN] || "",
        masaBerlaku: rR[COL_RAPORT.MASA_BERLAKU] || "",
        statusSanksi: rR[COL_RAPORT.STATUS_SANKSI] || "Aktif",
        konselor: rR[COL_RAPORT.KONSELOR] || "",
        lampiran: rR[COL_RAPORT.LAMPIRAN] || "",
        rowIndex: k + 2
      });
    }
  }
  return list;
}

/**
 * ================================================================================
 * ENDPOINT UTAMA: LAZY LOADING & DASHBOARD DATA
 * ================================================================================
 */

/**
 * API: Ambil Data Khusus Dashboard (Ringan, Cepat, Minimal Round-Trip)
 * Hanya memuat ringkasan, list Below Standard (<98%), rekap departemen, list periode dinamis,
 * dan employee lookup list untuk dropdown.
 */
function getDashboardData(targetPeriode, bypassCache) {
  var cacheKey = "DASHBOARD_DATA_" + (targetPeriode || "DEFAULT");
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) {
      return { success: true, data: cached, fromCache: true };
    }
  }

  try {
    var ss = getSpreadsheet();

    // 1. Baca Master DataKaryawan (Total Pegawai Riil 400+ & Normalisasi Dept/Jabatan)
    var sheetK = getSheetByNameRobust(ss, "DataKaryawan");
    var totalKaryawan = 0;
    var karyawanLookup = [];
    var employeeMap = {}; // In-Memory Lookup O(1)
    var employeeMapNorm = {}; // Fallback case-insensitive NIK lookup
    var deptEmployeeCount = {};

    if (sheetK) {
      var lastRowK = sheetK.getLastRow();
      var lastColK = sheetK.getLastColumn();
      if (lastRowK > 1 && lastColK > 0) {
        var headerRowK = sheetK.getRange(1, 1, 1, lastColK).getDisplayValues()[0];
        var hMapK = getHeaderMapDataKaryawan(headerRowK);
        var valsK = sheetK.getRange(2, 1, lastRowK - 1, lastColK).getDisplayValues();
        for (var k = 0; k < valsK.length; k++) {
          var idK = (hMapK.id >= 0 && valsK[k][hMapK.id] ? valsK[k][hMapK.id] : "").toString().trim();
          if (idK && idK.toLowerCase() !== "karyawanid" && idK.toLowerCase() !== "id karyawan" && idK.toLowerCase() !== "no") {
            var idKKey = idK.toUpperCase();
            if (employeeMapNorm[idKKey]) continue; // Cegah duplikasi ID karyawan unik
            totalKaryawan++;
            var namaK = (hMapK.nama >= 0 && valsK[k][hMapK.nama]) ? valsK[k][hMapK.nama] : "";
            var jabK = (hMapK.jabatan >= 0 && valsK[k][hMapK.jabatan]) ? valsK[k][hMapK.jabatan] : "";
            var rawDeptK = (hMapK.departemen >= 0 && valsK[k][hMapK.departemen]) ? valsK[k][hMapK.departemen].toString().trim() : "";
            var deptK = (rawDeptK && rawDeptK !== "-" && rawDeptK !== "null" && rawDeptK !== "undefined") ? rawDeptK : "Umum";
            var genderK = (hMapK.gender >= 0 && valsK[k][hMapK.gender]) ? normalizeGender(valsK[k][hMapK.gender]) : "Unknown";

            deptEmployeeCount[deptK] = (deptEmployeeCount[deptK] || 0) + 1;
            var empObj = {
              id: idK,
              nama: namaK,
              departemen: deptK,
              jabatan: jabK,
              gender: genderK
            };
            employeeMap[idK] = empObj;
            employeeMapNorm[idKKey] = empObj;
            karyawanLookup.push(empObj);
          }
        }
      }
    }

    // 2. Batch read LogAbsensi dengan pemetaan dinamis & deduplikasi
    var absensiResult = readLogAbsensiBatch(ss);
    var allAbsensi = absensiResult.list;
    var periods = absensiResult.periods; // Array of { key, label, raw, year, month }

    // 3. Tentukan Periode Terpilih / Default
    var defaultPeriodeKey = "";
    var defaultPeriodeObj = null;

    if (targetPeriode) {
      for (var pIdx = 0; pIdx < periods.length; pIdx++) {
        var pItem = periods[pIdx];
        if (pItem.key === targetPeriode || pItem.label === targetPeriode || pItem.raw === targetPeriode) {
          defaultPeriodeKey = pItem.key;
          defaultPeriodeObj = pItem;
          break;
        }
      }
      if (!defaultPeriodeKey) {
        var normTarget = normalizePeriod(targetPeriode);
        if (normTarget) defaultPeriodeKey = normTarget.key;
        else defaultPeriodeKey = targetPeriode;
      }
    }

    // Jika belum ada targetPeriode, utamakan periode payroll berjalan (cut-off 21st)
    if (!defaultPeriodeKey) {
      var runningPayrollKey = getCurrentRunningPayrollPeriodKey(); // Misal "2026-12"
      for (var rIdx = 0; rIdx < periods.length; rIdx++) {
        if (periods[rIdx].key === runningPayrollKey) {
          defaultPeriodeKey = periods[rIdx].key;
          defaultPeriodeObj = periods[rIdx];
          break;
        }
      }
    }

    // Jika masih belum ada, gunakan periode paling mutakhir yang tersedia
    if (!defaultPeriodeKey && periods.length > 0) {
      defaultPeriodeKey = periods[0].key;
      defaultPeriodeObj = periods[0];
    }

    // 4. Filter absensi untuk periode terpilih
    var filteredAbsensi = [];
    var totalRasio = 0;
    var validRatioCount = 0;
    var countKritis = 0;
    var belowStandard = [];
    var deptStats = {};

    for (var i = 0; i < allAbsensi.length; i++) {
      var a = allAbsensi[i];
      var isMatch = (a.periodeKey === defaultPeriodeKey) ||
                    (a.rawPeriode === defaultPeriodeKey) ||
                    (defaultPeriodeObj && (a.periodeKey === defaultPeriodeObj.key || a.rawPeriode === defaultPeriodeObj.raw));

      if (isMatch) {
        // Normalisasi data dengan master DataKaryawan via KaryawanID / NIK
        var emp = employeeMap[a.karyawanId] || employeeMapNorm[(a.karyawanId || "").toString().trim().toUpperCase()];
        var rawD = (emp && emp.departemen) ? emp.departemen : (a.departemen || "");
        var d = (rawD && rawD.toString().trim() && rawD.toString().trim() !== "-" && rawD.toString().trim() !== "null") ? rawD.toString().trim() : "Umum";
        var j = (emp && emp.jabatan) ? emp.jabatan : (a.jabatan || "");
        var n = (emp && emp.nama) ? emp.nama : (a.nama || "");

        a.departemen = d;
        a.jabatan = j;
        if (!a.nama) a.nama = n;
        a.gender = (emp && emp.gender) ? emp.gender : "Unknown";

        filteredAbsensi.push(a);

        // Akumulasi statistik kehadiran berdasarkan Nama Departemen (abaikan hariKerja = 0 dalam pembagi ATR)
        if (!deptStats[d]) {
          deptStats[d] = {
            name: d,
            periodEmpCount: 0,
            totalHadir: 0,
            totalRatio: 0,
            validRatioCount: 0,
            logCount: 0,
            withinCount: 0,
            belowCount: 0
          };
        }
        deptStats[d].periodEmpCount++;

        // Hanya hitung pegawai dengan denominator Hari Kerja > 0 dan nilai ratio numerik valid
        var isValidDenominator = (a.hariKerja > 0 && typeof a.ratio === 'number');
        if (isValidDenominator) {
          totalRasio += a.ratio;
          validRatioCount++;

          if (a.ratio < 98.0) {
            countKritis++;
            belowStandard.push(a);
            deptStats[d].belowCount++;
          } else {
            deptStats[d].withinCount++;
          }
        }

        if (a.hariKerja > 0) {
          deptStats[d].totalHadir += a.hadir;
          deptStats[d].logCount++;
          if (typeof a.ratio === 'number') {
            deptStats[d].totalRatio += a.ratio;
            deptStats[d].validRatioCount++;
          }
        }
      }
    }

    // Urutkan belowStandard dari Attendance Ratio terendah (ascending)
    belowStandard.sort(function(x, y) {
      var rx = typeof x.ratio === 'number' ? x.ratio : 999;
      var ry = typeof y.ratio === 'number' ? y.ratio : 999;
      if (rx !== ry) return rx - ry;
      return (y.alpa || 0) - (x.alpa || 0);
    });

    var hasAttendanceData = filteredAbsensi.length > 0;
    var avgRatio = validRatioCount > 0 ? (totalRasio / validRatioCount).toFixed(1) : "0.0";

    // Hitung jumlah dokumen Raport
    var sheetR = getSheetByNameRobust(ss, "RaportKaryawan");
    var totalRaport = (sheetR && sheetR.getLastRow() > 1) ? (sheetR.getLastRow() - 1) : 0;

    // Susun Ringkasan Departemen (Hanya departemen valid dengan jumlah pegawai > 0 pada periode terpilih)
    var deptSummary = [];
    var deptNames = [];
    if (hasAttendanceData) {
      for (var dn in deptStats) {
        var tDn = dn ? dn.toString().trim() : "";
        if (tDn && tDn !== "-" && tDn !== "null" && tDn !== "undefined" && (deptStats[dn].periodEmpCount || 0) > 0) {
          if (deptNames.indexOf(tDn) === -1) deptNames.push(tDn);
        }
      }
    } else {
      for (var kName in deptEmployeeCount) {
        var tK = kName ? kName.toString().trim() : "";
        if (tK && tK !== "-" && tK !== "null" && tK !== "undefined" && (deptEmployeeCount[kName] || 0) > 0) {
          if (deptNames.indexOf(tK) === -1) deptNames.push(tK);
        }
      }
    }
    deptNames.sort();

    for (var m = 0; m < deptNames.length; m++) {
      var dName = deptNames[m];
      var info = deptStats[dName] || { periodEmpCount: 0, totalHadir: 0, totalRatio: 0, validRatioCount: 0, logCount: 0, withinCount: 0, belowCount: 0 };
      var empCount = hasAttendanceData ? (info.periodEmpCount || 0) : (deptEmployeeCount[dName] || 0);
      if (empCount <= 0) continue; // Hilangkan baris departemen kosong atau jumlah 0 pegawai sesuai instruksi

      var avgD = info.validRatioCount > 0 ? (info.totalRatio / info.validRatioCount).toFixed(1) : "0.0";
      deptSummary.push({
        name: dName,
        count: empCount,
        avgHadir: info.logCount > 0 ? Math.round(info.totalHadir / info.logCount) : 0,
        avgRatio: avgD,
        withinCount: info.withinCount || 0,
        belowCount: info.belowCount || 0,
        isUnder: parseFloat(avgD) < 98.0 && info.validRatioCount > 0
      });
    }

    // Hitung Manpower Overview Dinamis Berdasarkan ID Karyawan Unik Sesuai Periode Terpilih
    var manpowerSourceList = hasAttendanceData ? filteredAbsensi : karyawanLookup;
    var seenManpowerIds = {};
    var mpTotal = 0;
    var mpMale = 0;
    var mpFemale = 0;
    var mpUnknown = 0;
    for (var mpIdx = 0; mpIdx < manpowerSourceList.length; mpIdx++) {
      var mpItem = manpowerSourceList[mpIdx];
      var rawMpId = mpItem.karyawanId || mpItem.id || "";
      var mpKey = rawMpId.toString().trim().toUpperCase();
      if (!mpKey || seenManpowerIds[mpKey]) continue;
      seenManpowerIds[mpKey] = true;
      mpTotal++;
      var mpGender = normalizeGender(mpItem.gender);
      if (mpGender === "Laki-laki") mpMale++;
      else if (mpGender === "Perempuan") mpFemale++;
      else mpUnknown++;
    }

    var resultPayload = {
      summary: {
        totalKaryawan: totalKaryawan,
        avgRatio: avgRatio,
        countKritis: countKritis,
        totalRaport: totalRaport,
        hasAttendanceData: hasAttendanceData,
        validLogCount: filteredAbsensi.length
      },
      manpowerSummary: {
        total: mpTotal,
        male: mpMale,
        female: mpFemale,
        unknown: mpUnknown,
        source: hasAttendanceData ? "period" : "master",
        hasGenderData: (mpMale > 0 || mpFemale > 0)
      },
      belowStandard: belowStandard,
      allAbsensi: filteredAbsensi,
      deptSummary: deptSummary,
      periods: periods,
      defaultPeriode: defaultPeriodeKey,
      defaultPeriodeLabel: defaultPeriodeObj ? defaultPeriodeObj.label : defaultPeriodeKey,
      karyawanLookup: karyawanLookup,
      duplicateWarnings: absensiResult.duplicates || [],
      serverTime: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
    };

    setCachedPayload(cacheKey, resultPayload, CACHE_TTL_SECONDS);

    return { success: true, data: resultPayload };
  } catch (err) {
    Logger.log("Error getDashboardData: " + err.toString());
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Data Tab Rekap Presensi & ATR (Lazy Loaded)
 */
function getAbsensiData(periode, bypassCache) {
  var cacheKey = "ABSENSI_DATA_" + (periode || "ALL");
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) return { success: true, data: cached, fromCache: true };
  }

  try {
    var ss = getSpreadsheet();
    var res = readLogAbsensiBatch(ss);
    var list = res.list;

    // Normalisasi dengan master DataKaryawan via KaryawanID
    var listK = readDataKaryawanBatch(ss);
    var empMap = {};
    for (var ek = 0; ek < listK.length; ek++) {
      empMap[listK[ek].id] = listK[ek];
      empMap[listK[ek].id.toString().trim().toUpperCase()] = listK[ek];
    }
    for (var la = 0; la < list.length; la++) {
      var itemA = list[la];
      var empA = empMap[itemA.karyawanId] || empMap[(itemA.karyawanId || "").toString().trim().toUpperCase()];
      if (empA) {
        if (empA.departemen) itemA.departemen = empA.departemen;
        if (empA.jabatan) itemA.jabatan = empA.jabatan;
        if (!itemA.nama && empA.nama) itemA.nama = empA.nama;
        itemA.gender = empA.gender || "Unknown";
      } else {
        itemA.gender = "Unknown";
      }
    }

    if (periode) {
      var normP = normalizePeriod(periode);
      var targetKey = normP ? normP.key : periode;
      list = list.filter(function(a) { 
        return a.periodeKey === targetKey || a.periode === targetKey || a.rawPeriode === periode || a.periodeLabel === periode; 
      });
    }

    setCachedPayload(cacheKey, list, CACHE_TTL_SECONDS);
    return { success: true, data: list };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Data Tab Raport Karyawan (Lazy Loaded)
 */
function getRaportData(bypassCache) {
  var cacheKey = "RAPORT_DATA";
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) return { success: true, data: cached, fromCache: true };
  }

  try {
    var ss = getSpreadsheet();
    var list = readRaportBatch(ss);
    setCachedPayload(cacheKey, list, CACHE_TTL_SECONDS);
    return { success: true, data: list };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Data Tab Master Karyawan (Lazy Loaded)
 */
function getKaryawanData(bypassCache) {
  var cacheKey = "KARYAWAN_DATA";
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) return { success: true, data: cached, fromCache: true };
  }

  try {
    var ss = getSpreadsheet();
    var list = readDataKaryawanBatch(ss);
    setCachedPayload(cacheKey, list, CACHE_TTL_SECONDS);
    return { success: true, data: list };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Seluruh Data Awal (Backward-Compatibility & Full Sync)
 */
function getInitialData(bypassCache) {
  var cacheKey = "INITIAL_DATA";
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) {
      return { success: true, data: cached, fromCache: true };
    }
  }

  try {
    var ss = getSpreadsheet();
    var listKaryawan = readDataKaryawanBatch(ss);
    var empMap = {};
    for (var ek = 0; ek < listKaryawan.length; ek++) {
      empMap[listKaryawan[ek].id] = listKaryawan[ek];
    }

    var absensiRes = readLogAbsensiBatch(ss);
    var listAbsensi = absensiRes.list;
    for (var la = 0; la < listAbsensi.length; la++) {
      var itemA = listAbsensi[la];
      var empA = empMap[itemA.karyawanId];
      if (empA) {
        if (empA.departemen) itemA.departemen = empA.departemen;
        if (empA.jabatan) itemA.jabatan = empA.jabatan;
        if (!itemA.nama && empA.nama) itemA.nama = empA.nama;
      }
    }
    var distinctPeriods = absensiRes.periods;
    var listRaport = readRaportBatch(ss);

    var nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    var defaultPeriode = distinctPeriods.length > 0 ? distinctPeriods[0] : "11-26";

    var fullPayload = {
      karyawan: listKaryawan,
      absensi: listAbsensi,
      raport: listRaport,
      periods: distinctPeriods.length > 0 ? distinctPeriods : ["11-26"],
      defaultPeriode: defaultPeriode,
      serverTime: nowStr
    };

    setCachedPayload(cacheKey, fullPayload, CACHE_TTL_SECONDS);

    return {
      success: true,
      data: fullPayload
    };
  } catch (err) {
    Logger.log("Error getInitialData: " + err.toString());
    return { success: false, message: err.toString() };
  }
}

/**
 * ================================================================================
 * API WRITE OPERATIONS (Simpan, Ubah, Hapus dengan Safe Flush & Cache Invalidation)
 * ================================================================================
 */

/**
 * API: Simpan / Edit Data Karyawan
 */
function saveKaryawan(payload) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = getSpreadsheet();
    var sheet = getSheetByNameRobust(ss, "DataKaryawan");
    if (!sheet) throw new Error("Sheet DataKaryawan tidak ditemukan.");

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastCol < 1) throw new Error("Tabel DataKaryawan tidak memiliki kolom.");
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    var hMap = getHeaderMapDataKaryawan(headerRow);

    var targetId = payload.id && payload.id.trim() !== "" ? payload.id.trim() : payload.karyawanId;
    if (!targetId) {
      targetId = "260" + Math.floor(10000000 + Math.random() * 90000000);
    }

    var rowIndexToUpdate = -1;
    var targetIdNorm = String(targetId).trim().toUpperCase();
    if (lastRow > 1 && hMap.id >= 0) {
      var ids = sheet.getRange(2, hMap.id + 1, lastRow - 1, 1).getDisplayValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0] || "").trim().toUpperCase() === targetIdNorm) {
          rowIndexToUpdate = i + 2;
          break;
        }
      }
    }

    // Pertahankan nilai & rumus existing saat Edit agar kolom tambahan / Gender tidak tertimpa kosong
    var rowValues = new Array(lastCol);
    if (rowIndexToUpdate > 0) {
      var existingRange = sheet.getRange(rowIndexToUpdate, 1, 1, lastCol);
      var existingVals = existingRange.getValues()[0];
      var existingFormulas = existingRange.getFormulas()[0];
      for (var c = 0; c < lastCol; c++) {
        rowValues[c] = (existingFormulas[c] && existingFormulas[c] !== "") ? existingFormulas[c] : existingVals[c];
      }
    } else {
      for (var c = 0; c < lastCol; c++) rowValues[c] = "";
    }

    if (hMap.id >= 0 && hMap.id < lastCol) rowValues[hMap.id] = targetId;
    if (hMap.nama >= 0 && hMap.nama < lastCol && payload.nama !== undefined) rowValues[hMap.nama] = payload.nama || "";
    if (hMap.jabatan >= 0 && hMap.jabatan < lastCol && payload.jabatan !== undefined) rowValues[hMap.jabatan] = payload.jabatan || "";
    if (hMap.departemen >= 0 && hMap.departemen < lastCol && payload.departemen !== undefined) rowValues[hMap.departemen] = payload.departemen || "";
    if (hMap.email >= 0 && hMap.email < lastCol && payload.email !== undefined) rowValues[hMap.email] = payload.email || "";
    if (hMap.telepon >= 0 && hMap.telepon < lastCol && payload.telepon !== undefined) rowValues[hMap.telepon] = payload.telepon || "";
    if (hMap.status >= 0 && hMap.status < lastCol && payload.status !== undefined) rowValues[hMap.status] = payload.status || "Tetap";
    if (hMap.tanggalBergabung >= 0 && hMap.tanggalBergabung < lastCol && payload.tanggalBergabung !== undefined) rowValues[hMap.tanggalBergabung] = payload.tanggalBergabung || "";
    if (hMap.masaKerja >= 0 && hMap.masaKerja < lastCol && payload.masaKerja !== undefined) {
      // Jangan timpa rumus Masa Kerja yang sudah ada jika input kosong saat edit
      var hasFormulaMasa = (rowIndexToUpdate > 0 && typeof rowValues[hMap.masaKerja] === "string" && rowValues[hMap.masaKerja].indexOf("=") === 0);
      if (!hasFormulaMasa || String(payload.masaKerja || "").trim() !== "") {
        rowValues[hMap.masaKerja] = payload.masaKerja || "";
      }
    }
    var savedGender = "Unknown";
    if (hMap.gender >= 0 && hMap.gender < lastCol) {
      var rawInputGender = (payload.gender !== undefined && payload.gender !== null) ? String(payload.gender).trim() : "";
      if (rawInputGender !== "") {
        var normG = normalizeGender(rawInputGender);
        rowValues[hMap.gender] = (normG !== "Unknown") ? normG : rawInputGender;
      }
      savedGender = normalizeGender(rowValues[hMap.gender]);
    }

    if (rowIndexToUpdate > 0) {
      sheet.getRange(rowIndexToUpdate, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }

    // Safe Single Flush
    SpreadsheetApp.flush();
    // Invalidasi cache agar data terbaru langsung tersinkron
    invalidateDataCache();

    return {
      success: true,
      message: "Data pegawai berhasil disimpan!",
      id: targetId,
      data: {
        id: targetId,
        nama: payload.nama || "",
        jabatan: payload.jabatan || "",
        departemen: payload.departemen || "",
        gender: savedGender,
        email: payload.email || "",
        telepon: payload.telepon || "",
        status: payload.status || "Tetap",
        tanggalBergabung: payload.tanggalBergabung || "",
        masaKerja: payload.masaKerja || ""
      }
    };
  } catch (err) {
    Logger.log("Error saveKaryawan: " + err.toString());
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * API: Hapus Karyawan
 */
function deleteKaryawan(karyawanId) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = getSpreadsheet();
    var sheet = getSheetByNameRobust(ss, "DataKaryawan");
    var lastRow = sheet ? sheet.getLastRow() : 0;
    if (!sheet || lastRow <= 1) return { success: false, message: "Data tidak ditemukan." };

    var lastCol = sheet.getLastColumn();
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    var hMap = getHeaderMapDataKaryawan(headerRow);
    if (hMap.id < 0) return { success: false, message: "Kolom ID Karyawan tidak ditemukan." };

    var ids = sheet.getRange(2, hMap.id + 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < ids.length; i++) {
      if (ids[i][0] === karyawanId) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        invalidateDataCache();
        return { success: true, message: "Pegawai berhasil dihapus." };
      }
    }
    return { success: false, message: "ID Karyawan tidak ditemukan." };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * API: Simpan / Update Log Absensi
 * Melindungi formula tarikan di sheet LogAbsensi
 */
function saveAbsensi(payload) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = getSpreadsheet();
    var sheet = getSheetByNameRobust(ss, "LogAbsensi");
    if (!sheet) throw new Error("Sheet LogAbsensi tidak ditemukan.");

    var lastCol = sheet.getLastColumn();
    if (lastCol < 1) throw new Error("Tabel LogAbsensi tidak memiliki kolom.");
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    var hMap = getHeaderMapLogAbsensi(headerRow);

    var hariKerja = parseInt(payload.hariKerja, 10) || 0;
    var hadir = parseInt(payload.hadir, 10) || 0;
    var off = parseInt(payload.off, 10) || 0;
    var cuti = parseInt(payload.cuti, 10) || 0;
    var sakit = parseInt(payload.sakit, 10) || 0;
    var izin = parseInt(payload.izin, 10) || 0;
    var alpa = parseInt(payload.alpa, 10) || 0;

    // Perhitungan Attendance Ratio (jika TotalHariKerja = 0 -> N/A / Belum Ada Data):
    var ratio = null;
    var ratioString = "N/A";
    var statusRasio = "Belum Ada Data";
    if (hariKerja > 0) {
      ratio = Math.round(((hadir / hariKerja) * 100) * 100) / 100;
      ratioString = Math.round(ratio) + "%";
      statusRasio = ratio < 98.0 ? "Below Standard" : "Within Standard";
    }

    var targetKId = payload.karyawanId;
    var targetPeriode = payload.periode;
    var normP = normalizePeriod(targetPeriode);
    var targetKey = normP ? normP.key : targetPeriode;

    var lastRow = sheet.getLastRow();
    var rowIndexToUpdate = -1;

    if (lastRow > 1) {
      var dataAll = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
      for (var i = 0; i < dataAll.length; i++) {
        var rowKId = (dataAll[i][hMap.karyawanId] || "").toString().trim();
        var rowP = (dataAll[i][hMap.periode] || "").toString().trim();
        var rowNorm = normalizePeriod(rowP);
        var rowKey = rowNorm ? rowNorm.key : rowP;

        if (rowKId === targetKId && (rowKey === targetKey || rowP === targetPeriode)) {
          rowIndexToUpdate = i + 2;
          break;
        }
      }
    }

    var namaK = payload.nama || "";
    var deptK = payload.departemen || "";
    var jabK = payload.jabatan || "";

    // Efisiensi: Hanya query DataKaryawan jika nama belum terisi dari client
    if (!namaK) {
      var sheetK = getSheetByNameRobust(ss, "DataKaryawan");
      if (sheetK && sheetK.getLastRow() > 1 && sheetK.getLastColumn() > 0) {
        var hMapK = getHeaderMapDataKaryawan(sheetK.getRange(1, 1, 1, sheetK.getLastColumn()).getDisplayValues()[0]);
        var valsK = sheetK.getRange(2, 1, sheetK.getLastRow() - 1, sheetK.getLastColumn()).getDisplayValues();
        for (var k = 0; k < valsK.length; k++) {
          if ((hMapK.id >= 0 && valsK[k][hMapK.id] || "").toString().trim() === targetKId) {
            namaK = hMapK.nama >= 0 ? valsK[k][hMapK.nama] : "";
            jabK = hMapK.jabatan >= 0 ? valsK[k][hMapK.jabatan] : "";
            deptK = hMapK.departemen >= 0 ? valsK[k][hMapK.departemen] : "";
            break;
          }
        }
      }
    }

    var numCols = lastCol;
    var rowValues = new Array(numCols);
    for (var c = 0; c < numCols; c++) {
      rowValues[c] = "";
    }

    if (hMap.no !== undefined && hMap.no >= 0 && hMap.no < numCols) {
      rowValues[hMap.no] = rowIndexToUpdate > 0 ? (rowIndexToUpdate - 1) : lastRow;
    }
    if (hMap.karyawanId >= 0 && hMap.karyawanId < numCols) rowValues[hMap.karyawanId] = targetKId;
    if (hMap.nama >= 0 && hMap.nama < numCols) rowValues[hMap.nama] = namaK;
    if (hMap.jabatan >= 0 && hMap.jabatan < numCols) rowValues[hMap.jabatan] = jabK;
    if (hMap.departemen >= 0 && hMap.departemen < numCols) rowValues[hMap.departemen] = deptK;
    if (hMap.periode >= 0 && hMap.periode < numCols) rowValues[hMap.periode] = targetPeriode;
    if (hMap.hariKerja >= 0 && hMap.hariKerja < numCols) rowValues[hMap.hariKerja] = hariKerja;
    if (hMap.hadir >= 0 && hMap.hadir < numCols) rowValues[hMap.hadir] = hadir;
    if (hMap.off !== undefined && hMap.off >= 0 && hMap.off < numCols) rowValues[hMap.off] = off;
    if (hMap.cuti !== undefined && hMap.cuti >= 0 && hMap.cuti < numCols) rowValues[hMap.cuti] = cuti;
    if (hMap.sakit >= 0 && hMap.sakit < numCols) rowValues[hMap.sakit] = sakit;
    if (hMap.izin >= 0 && hMap.izin < numCols) rowValues[hMap.izin] = izin;
    if (hMap.alpa >= 0 && hMap.alpa < numCols) rowValues[hMap.alpa] = alpa;
    if (hMap.ratio >= 0 && hMap.ratio < numCols) rowValues[hMap.ratio] = ratioString;
    if (hMap.statusRasio >= 0 && hMap.statusRasio < numCols) rowValues[hMap.statusRasio] = statusRasio;
    if (hMap.catatan !== undefined && hMap.catatan >= 0 && hMap.catatan < numCols) rowValues[hMap.catatan] = payload.catatan || "";

    if (rowIndexToUpdate > 0) {
      sheet.getRange(rowIndexToUpdate, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }

    SpreadsheetApp.flush();
    invalidateDataCache();

    return {
      success: true,
      message: "Data absensi berhasil disimpan! Rasio: " + ratioString + " (" + statusRasio + ")",
      id: targetKId + "_" + targetKey,
      data: {
        id: targetKId + "_" + targetKey,
        karyawanId: targetKId,
        nama: namaK,
        jabatan: jabK,
        departemen: deptK,
        periode: targetPeriode,
        hariKerja: hariKerja,
        hadir: hadir,
        off: off,
        cuti: cuti,
        sakit: sakit,
        izin: izin,
        alpa: alpa,
        ratio: ratio,
        statusRasio: statusRasio,
        catatan: payload.catatan || ""
      }
    };
  } catch (err) {
    Logger.log("Error saveAbsensi: " + err.toString());
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * API: Hapus Log Absensi
 */
function deleteAbsensi(karyawanId, periode) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = getSpreadsheet();
    var sheet = getSheetByNameRobust(ss, "LogAbsensi");
    var lastRow = sheet ? sheet.getLastRow() : 0;
    if (!sheet || lastRow <= 1) return { success: false, message: "Data tidak ditemukan." };

    var lastCol = sheet.getLastColumn();
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    var hMap = getHeaderMapLogAbsensi(headerRow);

    var normTarget = periode ? normalizePeriod(periode) : null;
    var targetKey = normTarget ? normTarget.key : periode;

    var dataAll = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
    for (var i = 0; i < dataAll.length; i++) {
      var rowKId = (dataAll[i][hMap.karyawanId] || "").toString().trim();
      var rowP = (dataAll[i][hMap.periode] || "").toString().trim();
      var rowNorm = normalizePeriod(rowP);
      var rowKey = rowNorm ? rowNorm.key : rowP;

      if (rowKId === karyawanId && (!targetKey || rowKey === targetKey || rowP === periode)) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        invalidateDataCache();
        return { success: true, message: "Catatan absensi berhasil dihapus." };
      }
    }
    return { success: false, message: "Catatan absensi tidak ditemukan." };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * API: Simpan / Edit Raport Karyawan (Konseling, SP1, SP2, SP3, Penarikan Komitmen)
 */
function saveRaport(payload) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = getSpreadsheet();
    var sheet = getSheetByNameRobust(ss, "RaportKaryawan");
    if (!sheet) throw new Error("Sheet RaportKaryawan tidak ditemukan.");

    var targetKId = payload.karyawanId;
    var namaK = payload.nama || "";
    var deptK = payload.departemen || "";
    var jabK = payload.jabatan || "";

    // Efisiensi: Hanya query DataKaryawan jika nama belum ada
    if (!namaK) {
      var sheetK = getSheetByNameRobust(ss, "DataKaryawan");
      if (sheetK && sheetK.getLastRow() > 1 && sheetK.getLastColumn() > 0) {
        var hMapK = getHeaderMapDataKaryawan(sheetK.getRange(1, 1, 1, sheetK.getLastColumn()).getDisplayValues()[0]);
        var valsK = sheetK.getRange(2, 1, sheetK.getLastRow() - 1, sheetK.getLastColumn()).getDisplayValues();
        for (var k = 0; k < valsK.length; k++) {
          if ((hMapK.id >= 0 && valsK[k][hMapK.id] || "").toString().trim() === targetKId) {
            namaK = hMapK.nama >= 0 ? valsK[k][hMapK.nama] : "";
            jabK = hMapK.jabatan >= 0 ? valsK[k][hMapK.jabatan] : "";
            deptK = hMapK.departemen >= 0 ? valsK[k][hMapK.departemen] : "";
            break;
          }
        }
      }
    }

    var rowIndexToUpdate = payload.rowIndex ? parseInt(payload.rowIndex, 10) : -1;

    var rowValues = [
      targetKId,
      namaK,
      jabK,
      deptK,
      payload.jenis || "Konseling",
      payload.tanggal || "",
      payload.alasan || "",
      payload.komitmen || "Terlampir pada File",
      payload.masaBerlaku || "",
      payload.statusSanksi || "Aktif",
      payload.konselor || "Feny Septiani (OC)",
      payload.lampiran || "-"
    ];

    if (rowIndexToUpdate > 1 && rowIndexToUpdate <= sheet.getLastRow()) {
      sheet.getRange(rowIndexToUpdate, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }

    SpreadsheetApp.flush();
    invalidateDataCache();

    return {
      success: true,
      message: "Dokumen raport " + (payload.jenis || "Tindakan") + " berhasil disimpan!",
      data: {
        karyawanId: targetKId,
        nama: namaK,
        jabatan: jabK,
        departemen: deptK,
        jenis: payload.jenis,
        tanggal: payload.tanggal,
        alasan: payload.alasan,
        komitmen: payload.komitmen || "Terlampir pada File",
        masaBerlaku: payload.masaBerlaku,
        statusSanksi: payload.statusSanksi || "Aktif",
        konselor: payload.konselor || "Feny Septiani (OC)",
        lampiran: payload.lampiran || "-"
      }
    };
  } catch (err) {
    Logger.log("Error saveRaport: " + err.toString());
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * API: Hapus Dokumen Raport Berdasarkan Baris
 */
function deleteRaport(rowIndex) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = getSpreadsheet();
    var sheet = getSheetByNameRobust(ss, "RaportKaryawan");
    var row = parseInt(rowIndex, 10);
    if (sheet && row > 1 && row <= sheet.getLastRow()) {
      sheet.deleteRow(row);
      SpreadsheetApp.flush();
      invalidateDataCache();
      return { success: true, message: "Dokumen tindakan disiplin berhasil dihapus." };
    }
    return { success: false, message: "Baris raport tidak valid." };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}
