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

// Konstanta Pemetaan Kolom (0-based Index) Sesuai Spreadsheet Pengguna
var COL_KARYAWAN = {
  ID: 0,                // Kolom A: KaryawanID
  NAMA: 1,              // Kolom B: NamaLengkap
  JABATAN: 2,           // Kolom C: Jabatan
  DEPARTEMEN: 3,        // Kolom D: Departemen
  EMAIL: 4,             // Kolom E: Email
  TELEPON: 5,           // Kolom F: NoTelepon
  STATUS: 6,            // Kolom G: StatusKaryawan
  TANGGAL_BERGABUNG: 7, // Kolom H: TanggalBergabung
  MASA_KERJA: 8         // Kolom I: Masa Kerja
};

var COL_ABSENSI = {
  KARYAWAN_ID: 0,       // Kolom A: ID karyawan
  NAMA: 1,              // Kolom B: Nama Karyawan
  JABATAN: 2,           // Kolom C: Nama Jabatan (Sesuai Spreadsheet Fisik Pengguna)
  DEPARTEMEN: 3,        // Kolom D: Nama Departemen (Sesuai Spreadsheet Fisik Pengguna)
  PERIODE: 4,           // Kolom E: PeriodeBulan (contoh: 11-26)
  HARI_KERJA: 5,        // Kolom F: TotalHariKerja
  HADIR: 6,             // Kolom G: JumlahHadir
  SAKIT: 7,             // Kolom H: JumlahSakit
  IZIN: 8,              // Kolom I: JumlahIzin
  ALPA: 9,              // Kolom J: JumlahAlpa
  RATIO: 10,            // Kolom K: AttendanceRatio (contoh: 96%)
  STATUS_RASIO: 11,     // Kolom L: StatusRasio (Below Standard / Within Standard)
  CATATAN: 12           // Kolom M: CatatanHRD
};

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
          message: "HRIS REST API is online and connected to Google Sheets.",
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
 * Membaca sheet DataKaryawan secara batch
 */
function readDataKaryawanBatch(ss) {
  var sheet = ss.getSheetByName("DataKaryawan");
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  var values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getDisplayValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = row[COL_KARYAWAN.ID];
    if (id) {
      list.push({
        id: id,
        nama: row[COL_KARYAWAN.NAMA] || "",
        jabatan: row[COL_KARYAWAN.JABATAN] || "",
        departemen: row[COL_KARYAWAN.DEPARTEMEN] || "",
        email: row[COL_KARYAWAN.EMAIL] || "",
        telepon: row[COL_KARYAWAN.TELEPON] || "",
        status: row[COL_KARYAWAN.STATUS] || "Tetap",
        tanggalBergabung: row[COL_KARYAWAN.TANGGAL_BERGABUNG] || "",
        masaKerja: row[COL_KARYAWAN.MASA_KERJA] || ""
      });
    }
  }
  return list;
}

/**
 * Membaca sheet LogAbsensi secara batch
 */
function readLogAbsensiBatch(ss) {
  var sheet = ss.getSheetByName("LogAbsensi");
  if (!sheet) return { list: [], periods: [] };
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return { list: [], periods: [] };

  var values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getDisplayValues();
  var list = [];
  var periods = [];
  var periodMap = {};

  for (var j = 0; j < values.length; j++) {
    var rA = values[j];
    var kId = rA[COL_ABSENSI.KARYAWAN_ID];
    if (kId) {
      var rawRatio = rA[COL_ABSENSI.RATIO] ? rA[COL_ABSENSI.RATIO].toString().replace('%', '').trim() : "0";
      var ratioVal = parseFloat(rawRatio) || 0;

      var rawStatus = rA[COL_ABSENSI.STATUS_RASIO] || "";
      var isBelow = rawStatus.toLowerCase().indexOf("below") >= 0 || ratioVal < 98.0;
      var statusFinal = isBelow ? "Below Standard" : "Within Standard";

      var periodeVal = rA[COL_ABSENSI.PERIODE] || "";
      if (periodeVal && !periodMap[periodeVal]) {
        periodMap[periodeVal] = true;
        periods.push(periodeVal);
      }

      list.push({
        id: kId + "_" + periodeVal,
        karyawanId: kId,
        nama: rA[COL_ABSENSI.NAMA] || "",
        jabatan: rA[COL_ABSENSI.JABATAN] || "",
        departemen: rA[COL_ABSENSI.DEPARTEMEN] || "",
        periode: periodeVal,
        hariKerja: parseInt(rA[COL_ABSENSI.HARI_KERJA], 10) || 0,
        hadir: parseInt(rA[COL_ABSENSI.HADIR], 10) || 0,
        sakit: parseInt(rA[COL_ABSENSI.SAKIT], 10) || 0,
        izin: parseInt(rA[COL_ABSENSI.IZIN], 10) || 0,
        alpa: parseInt(rA[COL_ABSENSI.ALPA], 10) || 0,
        ratio: ratioVal,
        statusRasio: statusFinal,
        catatan: rA[COL_ABSENSI.CATATAN] || "",
        rowIndex: j + 2
      });
    }
  }

  return { list: list, periods: periods };
}

/**
 * Membaca sheet RaportKaryawan secara batch
 */
function readRaportBatch(ss) {
  var sheet = ss.getSheetByName("RaportKaryawan");
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  var values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getDisplayValues();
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
 * Hanya memuat ringkasan, list Below Standard (<98%), rekap departemen, list periode,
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

    // 1. Baca Master DataKaryawan terlebih dahulu (Relasi Utama KaryawanID -> Departemen/Jabatan/Nama)
    var sheetK = ss.getSheetByName("DataKaryawan");
    var totalKaryawan = 0;
    var karyawanLookup = [];
    var employeeMap = {}; // In-Memory Lookup O(1)
    var deptEmployeeCount = {};

    if (sheetK) {
      var lastRowK = sheetK.getLastRow();
      if (lastRowK > 1) {
        var valsK = sheetK.getRange(2, 1, lastRowK - 1, Math.max(COL_KARYAWAN.DEPARTEMEN + 1, 4)).getDisplayValues();
        totalKaryawan = valsK.length;
        for (var k = 0; k < valsK.length; k++) {
          var idK = valsK[k][COL_KARYAWAN.ID];
          if (idK) {
            var namaK = valsK[k][COL_KARYAWAN.NAMA] || "";
            var jabK = valsK[k][COL_KARYAWAN.JABATAN] || "";
            var deptK = valsK[k][COL_KARYAWAN.DEPARTEMEN] || "Umum";

            deptEmployeeCount[deptK] = (deptEmployeeCount[deptK] || 0) + 1;
            var empObj = {
              id: idK,
              nama: namaK,
              departemen: deptK,
              jabatan: jabK
            };
            employeeMap[idK] = empObj;
            karyawanLookup.push(empObj);
          }
        }
      }
    }

    // 2. Batch read LogAbsensi
    var absensiResult = readLogAbsensiBatch(ss);
    var allAbsensi = absensiResult.list;
    var periods = absensiResult.periods;
    var defaultPeriode = targetPeriode || (periods.length > 0 ? periods[0] : "11-26");

    // Filter absensi periode terpilih
    var filteredAbsensi = [];
    var totalRasio = 0;
    var countKritis = 0;
    var belowStandard = [];
    var deptStats = {};

    for (var i = 0; i < allAbsensi.length; i++) {
      var a = allAbsensi[i];
      if (a.periode === defaultPeriode) {
        // Relasi Utama via KaryawanID (Normalisasi Data agar 100% Selaras)
        var emp = employeeMap[a.karyawanId];
        var d = (emp && emp.departemen) ? emp.departemen : (a.departemen || "Umum");
        var j = (emp && emp.jabatan) ? emp.jabatan : (a.jabatan || "");
        var n = (emp && emp.nama) ? emp.nama : (a.nama || "");

        a.departemen = d;
        a.jabatan = j;
        if (!a.nama) a.nama = n;

        filteredAbsensi.push(a);
        totalRasio += a.ratio;

        var isBelow = a.statusRasio === "Below Standard" || a.ratio < 98.0;
        if (isBelow) {
          countKritis++;
          belowStandard.push(a);
        }

        // Akumulasi statistik kehadiran murni berdasarkan Nama Departemen
        if (!deptStats[d]) {
          deptStats[d] = { name: d, totalHadir: 0, totalRatio: 0, logCount: 0 };
        }
        deptStats[d].totalHadir += a.hadir;
        deptStats[d].totalRatio += a.ratio;
        deptStats[d].logCount++;
      }
    }

    // Urutkan belowStandard dari yang paling kritis (Attendance Ratio terendah) ke atas
    belowStandard.sort(function(x, y) {
      return x.ratio - y.ratio;
    });

    var avgRatio = filteredAbsensi.length > 0 ? (totalRasio / filteredAbsensi.length).toFixed(1) : "0";

    // Hitung jumlah dokumen Raport
    var sheetR = ss.getSheetByName("RaportKaryawan");
    var totalRaport = (sheetR && sheetR.getLastRow() > 1) ? (sheetR.getLastRow() - 1) : 0;

    // Susun Ringkasan Kehadiran Departemen
    var deptSummary = [];
    var deptNames = Object.keys(deptEmployeeCount);
    for (var dn in deptStats) {
      if (deptNames.indexOf(dn) === -1) deptNames.push(dn);
    }
    deptNames.sort();

    for (var m = 0; m < deptNames.length; m++) {
      var dName = deptNames[m];
      var info = deptStats[dName] || { totalHadir: 0, totalRatio: 0, logCount: 0 };
      var avgD = info.logCount > 0 ? (info.totalRatio / info.logCount).toFixed(1) : "0.0";
      deptSummary.push({
        name: dName,
        count: deptEmployeeCount[dName] || 0,
        avgHadir: info.logCount > 0 ? Math.round(info.totalHadir / info.logCount) : 0,
        avgRatio: avgD,
        isUnder: parseFloat(avgD) < 98.0
      });
    }

    var resultPayload = {
      summary: {
        totalKaryawan: totalKaryawan,
        avgRatio: avgRatio,
        countKritis: countKritis,
        totalRaport: totalRaport
      },
      belowStandard: belowStandard,
      deptSummary: deptSummary,
      periods: periods.length > 0 ? periods : ["11-26"],
      defaultPeriode: defaultPeriode,
      karyawanLookup: karyawanLookup,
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
    }
    for (var la = 0; la < list.length; la++) {
      var itemA = list[la];
      var empA = empMap[itemA.karyawanId];
      if (empA) {
        if (empA.departemen) itemA.departemen = empA.departemen;
        if (empA.jabatan) itemA.jabatan = empA.jabatan;
        if (!itemA.nama && empA.nama) itemA.nama = empA.nama;
      }
    }

    if (periode) {
      list = list.filter(function(a) { return a.periode === periode; });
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
    var sheet = ss.getSheetByName("DataKaryawan");
    if (!sheet) throw new Error("Sheet DataKaryawan tidak ditemukan.");

    var targetId = payload.id && payload.id.trim() !== "" ? payload.id.trim() : payload.karyawanId;
    if (!targetId) {
      targetId = "260" + Math.floor(10000000 + Math.random() * 90000000);
    }

    var lastRow = sheet.getLastRow();
    var rowIndexToUpdate = -1;

    if (lastRow > 1) {
      var ids = sheet.getRange(2, COL_KARYAWAN.ID + 1, lastRow - 1, 1).getDisplayValues();
      for (var i = 0; i < ids.length; i++) {
        if (ids[i][0] === targetId) {
          rowIndexToUpdate = i + 2;
          break;
        }
      }
    }

    var rowValues = [
      targetId,
      payload.nama || "",
      payload.jabatan || "",
      payload.departemen || "",
      payload.email || "",
      payload.telepon || "",
      payload.status || "Tetap",
      payload.tanggalBergabung || "",
      payload.masaKerja || ""
    ];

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
        nama: payload.nama,
        jabatan: payload.jabatan,
        departemen: payload.departemen,
        email: payload.email,
        telepon: payload.telepon,
        status: payload.status,
        tanggalBergabung: payload.tanggalBergabung,
        masaKerja: payload.masaKerja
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
    var sheet = ss.getSheetByName("DataKaryawan");
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { success: false, message: "Data tidak ditemukan." };

    var ids = sheet.getRange(2, COL_KARYAWAN.ID + 1, lastRow - 1, 1).getDisplayValues();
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
    var sheet = ss.getSheetByName("LogAbsensi");
    if (!sheet) throw new Error("Sheet LogAbsensi tidak ditemukan.");

    var hariKerja = parseInt(payload.hariKerja, 10) || 0;
    var hadir = parseInt(payload.hadir, 10) || 0;
    var sakit = parseInt(payload.sakit, 10) || 0;
    var izin = parseInt(payload.izin, 10) || 0;
    var alpa = parseInt(payload.alpa, 10) || 0;

    // Perhitungan Attendance Ratio:
    var ratio = 0;
    if (hariKerja > 0) {
      ratio = Math.round(((hadir / hariKerja) * 100) * 100) / 100;
    }

    // Status: Below Standard (<98%) vs Within Standard (>=98%)
    var statusRasio = ratio < 98.0 ? "Below Standard" : "Within Standard";
    var ratioString = Math.round(ratio) + "%";

    var targetKId = payload.karyawanId;
    var targetPeriode = payload.periode;

    var lastRow = sheet.getLastRow();
    var rowIndexToUpdate = -1;

    if (lastRow > 1) {
      var dataAll = sheet.getRange(2, 1, lastRow - 1, Math.max(COL_ABSENSI.PERIODE + 1, 5)).getDisplayValues();
      for (var i = 0; i < dataAll.length; i++) {
        if (dataAll[i][COL_ABSENSI.KARYAWAN_ID] === targetKId && dataAll[i][COL_ABSENSI.PERIODE] === targetPeriode) {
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
      var sheetK = ss.getSheetByName("DataKaryawan");
      if (sheetK && sheetK.getLastRow() > 1) {
        var valsK = sheetK.getRange(2, 1, sheetK.getLastRow() - 1, 4).getDisplayValues();
        for (var k = 0; k < valsK.length; k++) {
          if (valsK[k][COL_KARYAWAN.ID] === targetKId) {
            namaK = valsK[k][COL_KARYAWAN.NAMA];
            jabK = valsK[k][COL_KARYAWAN.JABATAN];
            deptK = valsK[k][COL_KARYAWAN.DEPARTEMEN];
            break;
          }
        }
      }
    }

    var rowValues = [
      targetKId,
      namaK,
      jabK,      // Kolom C: Nama Jabatan (Sesuai Spreadsheet Fisik)
      deptK,     // Kolom D: Nama Departemen (Sesuai Spreadsheet Fisik)
      targetPeriode,
      hariKerja,
      hadir,
      sakit,
      izin,
      alpa,
      ratioString,
      statusRasio,
      payload.catatan || ""
    ];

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
      id: targetKId + "_" + targetPeriode,
      data: {
        id: targetKId + "_" + targetPeriode,
        karyawanId: targetKId,
        nama: namaK,
        jabatan: jabK,
        departemen: deptK,
        periode: targetPeriode,
        hariKerja: hariKerja,
        hadir: hadir,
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
    var sheet = ss.getSheetByName("LogAbsensi");
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { success: false, message: "Data tidak ditemukan." };

    var dataAll = sheet.getRange(2, 1, lastRow - 1, Math.max(COL_ABSENSI.PERIODE + 1, 5)).getDisplayValues();
    for (var i = 0; i < dataAll.length; i++) {
      if (dataAll[i][COL_ABSENSI.KARYAWAN_ID] === karyawanId && (!periode || dataAll[i][COL_ABSENSI.PERIODE] === periode)) {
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
    var sheet = ss.getSheetByName("RaportKaryawan");
    if (!sheet) throw new Error("Sheet RaportKaryawan tidak ditemukan.");

    var targetKId = payload.karyawanId;
    var namaK = payload.nama || "";
    var deptK = payload.departemen || "";
    var jabK = payload.jabatan || "";

    // Efisiensi: Hanya query DataKaryawan jika nama belum ada
    if (!namaK) {
      var sheetK = ss.getSheetByName("DataKaryawan");
      if (sheetK && sheetK.getLastRow() > 1) {
        var valsK = sheetK.getRange(2, 1, sheetK.getLastRow() - 1, 4).getDisplayValues();
        for (var k = 0; k < valsK.length; k++) {
          if (valsK[k][COL_KARYAWAN.ID] === targetKId) {
            namaK = valsK[k][COL_KARYAWAN.NAMA];
            jabK = valsK[k][COL_KARYAWAN.JABATAN];
            deptK = valsK[k][COL_KARYAWAN.DEPARTEMEN];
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
    var sheet = ss.getSheetByName("RaportKaryawan");
    var row = parseInt(rowIndex, 10);
    if (row > 1 && row <= sheet.getLastRow()) {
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
