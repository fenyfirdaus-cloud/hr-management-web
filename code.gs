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
    } else if (clean === "idkaryawan" || clean === "karyawanid" || clean === "nik" || clean === "nip" || clean === "employeeid" || clean === "empid" || clean === "nokaryawan" || (clean.indexOf("id") >= 0 && clean.indexOf("karyawan") >= 0)) {
      map.karyawanId = col;
    } else if (clean === "namakaryawan" || clean === "namalengkap" || clean === "namapegawai" || clean === "nama") {
      map.nama = col;
    } else if (clean === "namajabatan" || clean === "jabatan" || clean === "posisi" || clean === "position") {
      map.jabatan = col;
    } else if (clean === "namadepartemen" || clean === "departemen" || clean === "dept" || clean === "department" || clean === "divisi") {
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

    if (clean === "idkaryawan" || clean === "karyawanid" || clean === "nik" || clean === "nip" || clean === "employeeid" || clean === "empid" || clean === "nokaryawan" || (clean.indexOf("id") >= 0 && clean.indexOf("karyawan") >= 0)) {
      map.id = col;
    } else if (clean === "namalengkap" || clean === "namakaryawan" || clean === "namapegawai" || clean === "nama") {
      map.nama = col;
    } else if (clean === "namajabatan" || clean === "jabatan" || clean === "posisi" || clean === "position") {
      map.jabatan = col;
    } else if (clean === "namadepartemen" || clean === "departemen" || clean === "dept" || clean === "department" || clean === "divisi") {
      map.departemen = col;
    } else if (clean === "email" || clean === "alamatemail") {
      map.email = col;
    } else if (clean === "notelepon" || clean === "telepon" || clean === "hp" || clean === "kontak" || clean === "nohp" || clean === "nowa" || clean === "telp" || clean === "notelp" || clean === "whatsapp") {
      map.telepon = col;
    } else if (clean === "statuskaryawan" || clean === "status" || clean === "statuspegawai") {
      map.status = col;
    } else if (clean === "tanggalbergabung" || clean === "tglgabung" || clean === "joindate" || clean === "tglmasuk" || clean === "tanggalmasuk" || clean === "tglbergabung") {
      map.tanggalBergabung = col;
    } else if (clean === "masakerja" || clean === "masa" || clean === "lamakerja") {
      map.masaKerja = col;
    } else if (clean === "jeniskelamin" || clean === "gender" || clean === "kelamin" || clean === "jk" || clean === "sex" || clean === "lp") {
      map.gender = col;
    }
  }

  return map;
}

/**
 * Auto-Discovery Posisi Kolom Berdasarkan Header Row Sheet RaportKaryawan (Dynamic Header-Based Mapping)
 * Melindungi dari pergeseran atau penambahan kolom pada RaportKaryawan
 */
function getHeaderMapRaport(headerRow) {
  var map = {
    karyawanId: COL_RAPORT.KARYAWAN_ID,
    nama: COL_RAPORT.NAMA,
    jabatan: COL_RAPORT.JABATAN,
    departemen: COL_RAPORT.DEPARTEMEN,
    jenis: COL_RAPORT.JENIS,
    tanggal: COL_RAPORT.TANGGAL,
    alasan: COL_RAPORT.ALASAN,
    komitmen: COL_RAPORT.KOMITMEN,
    masaBerlaku: COL_RAPORT.MASA_BERLAKU,
    statusSanksi: COL_RAPORT.STATUS_SANKSI,
    konselor: COL_RAPORT.KONSELOR,
    lampiran: COL_RAPORT.LAMPIRAN
  };

  if (!headerRow || !headerRow.length) return map;

  for (var col = 0; col < headerRow.length; col++) {
    var raw = (headerRow[col] || "").toString().toLowerCase().trim();
    var clean = raw.replace(/[^a-z0-9]/g, '');

    if (clean === "karyawanid" || clean === "idkaryawan" || clean === "nik" || clean === "nip" || clean === "employeeid" || (clean.indexOf("id") >= 0 && clean.indexOf("karyawan") >= 0)) {
      map.karyawanId = col;
    } else if (clean === "namakaryawan" || clean === "namalengkap" || clean === "namapegawai" || clean === "nama") {
      map.nama = col;
    } else if (clean === "namajabatan" || clean === "jabatan" || clean === "posisi") {
      map.jabatan = col;
    } else if (clean === "namadepartemen" || clean === "departemen" || clean === "dept" || clean === "department" || clean === "divisi") {
      map.departemen = col;
    } else if (clean === "jenistindakan" || clean === "tindakan" || clean === "jenis" || clean === "jenissanksi") {
      map.jenis = col;
    } else if (clean === "tanggaltindakan" || clean === "tgltindakan" || clean === "tanggal" || clean === "tgl") {
      map.tanggal = col;
    } else if (clean === "pelanggaranalasan" || clean === "alasan" || clean === "pelanggaran" || clean === "latarbelakang") {
      map.alasan = col;
    } else if (clean === "poinkomitmen" || clean === "komitmen") {
      map.komitmen = col;
    } else if (clean === "masaberlakuhingga" || clean === "masaberlaku" || clean === "berlakuhingga" || clean === "berlakusampai") {
      map.masaBerlaku = col;
    } else if (clean === "statussanksi" || clean === "status") {
      map.statusSanksi = col;
    } else if (clean === "konselorhrd" || clean === "konselor" || clean === "hrd" || clean === "penanggungjawab") {
      map.konselor = col;
    } else if (clean === "lampiranbukti" || clean === "lampiran" || clean === "bukti") {
      map.lampiran = col;
    }
  }

  return map;
}

/**
 * Normalisasi Primary Key NIK/KaryawanID ke String Bersih (Hilangkan Spasi/NBSP/Zero-Width)
 */
function normalizeNik(rawVal) {
  if (rawVal === undefined || rawVal === null) return "";
  var str = String(rawVal).replace(/[\s\u00A0\u200B]+/g, "").trim();
  if (!str) return "";
  var low = str.toLowerCase();
  if (low === "-" || low === "null" || low === "undefined" || low === "na" || low === "n/a" || low === "#n/a" || str.indexOf("#") === 0) {
    return "";
  }
  return str;
}

/**
 * Normalisasi Kunci Pencocokan NIK (Case-Insensitive String Tanpa Spasi)
 */
function normalizeNikKey(rawVal) {
  var clean = normalizeNik(rawVal);
  return clean ? clean.toUpperCase() : "";
}

/**
 * Cek Apakah NIK Merupakan Baris Header Terulang atau Baris Ringkasan (Total/No)
 */
function isHeaderOrSummaryNik(nikStr) {
  if (!nikStr) return true;
  var low = String(nikStr).toLowerCase().replace(/[^a-z0-9]/g, "");
  return (
    low === "karyawanid" ||
    low === "idkaryawan" ||
    low === "nik" ||
    low === "nip" ||
    low === "no" ||
    low === "nomor" ||
    low === "total" ||
    low === "jumlah" ||
    low === "rata" ||
    low === "ratarata" ||
    low === "average"
  );
}

/**
 * Validasi Nama Karyawan (Menolak Kosong, Placeholder, Error Rumus, atau Header Terulang)
 */
function isValidEmployeeName(rawName) {
  if (rawName === undefined || rawName === null) return false;
  var str = String(rawName).replace(/\s+/g, " ").trim();
  if (!str) return false;
  var low = str.toLowerCase();
  if (low === "-" || low === "null" || low === "undefined" || low === "na" || low === "n/a" || low === "#n/a" || str.indexOf("#") === 0) {
    return false;
  }
  var clean = low.replace(/[^a-z0-9]/g, "");
  if (!clean) return false;
  if (clean === "nama" || clean === "namalengkap" || clean === "namakaryawan" || clean === "namapegawai" || clean === "total" || clean === "jumlah") {
    return false;
  }
  return true;
}

/**
 * Sanitasi Nama Departemen Master Tanpa Fallback Paksa ke "Umum"
 * Departemen kosong / invalid dikembalikan sebagai "" agar dilaporkan sebagai anomali database.
 */
function sanitizeDepartmentMaster(rawDept) {
  if (rawDept === undefined || rawDept === null) return "";
  var str = String(rawDept).replace(/\s+/g, " ").trim();
  if (!str) return "";
  var low = str.toLowerCase();
  if (low === "-" || low === "null" || low === "undefined" || low === "na" || low === "n/a" || low === "#n/a" || str.indexOf("#") === 0) {
    return "";
  }
  return str;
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
 * Mendukung format: Date object Google Sheets, "November-26", "Desember-26", "Nov-26", "Dec-26",
 * "Des-26", "11-26", "12-26", "November 2026", "Desember 2026", "2026-12", "2026-12-01", "01/12/2026", "01-Des-26"
 * Timezone: Asia/Jakarta
 */
function normalizePeriod(rawVal) {
  if (rawVal === undefined || rawVal === null) return null;

  var isDateObj = (Object.prototype.toString.call(rawVal) === '[object Date]' && !isNaN(rawVal.getTime()));
  var str = isDateObj ? Utilities.formatDate(rawVal, 'Asia/Jakarta', 'yyyy-MM') : String(rawVal).trim();
  if (!str) return null;

  var year = 0;
  var month = 0; // 1-12

  // 1. Native Date object Google Sheets
  if (isDateObj) {
    var dParts = str.split('-');
    year = parseInt(dParts[0], 10);
    month = parseInt(dParts[1], 10);
  } else {
    // 2. Format ISO YYYY-MM atau YYYY-MM-DD (misal: "2026-11", "2026-12-01", "2026/12/01")
    var mIso = str.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:\s+.*)?$/);
    if (mIso) {
      var isoY = parseInt(mIso[1], 10);
      var isoM = parseInt(mIso[2], 10);
      if (isoM >= 1 && isoM <= 12) {
        year = isoY;
        month = isoM;
      }
    }

    // 3. Format DD/MM/YYYY atau DD-MM-YYYY (misal: "01/12/2026", "21-11-2026")
    if (!year) {
      var mDmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s+.*)?$/);
      if (mDmy) {
        var a1 = parseInt(mDmy[1], 10);
        var a2 = parseInt(mDmy[2], 10);
        var aY = parseInt(mDmy[3], 10);
        if (a2 >= 1 && a2 <= 12) {
          month = a2;
          year = aY;
        } else if (a1 >= 1 && a1 <= 12) {
          month = a1;
          year = aY;
        }
      }
    }

    // 4. Format MM-YY atau MM-YYYY (misal: "11-26", "12-26", "11/26", "12-2026")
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

    // 5. Format NamaBulan-YY / NamaBulan YYYY / DD-Mon-YY (misal: "November-26", "Desember-26", "Nov-26", "Dec-26", "Des-26", "01-Des-26")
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

      var partsTxt = str.toLowerCase().replace(/[^a-z0-9]/g, ' ').trim().split(/\s+/);
      var foundMonth = 0;
      var foundYear4 = 0;
      var foundYear2 = 0;

      for (var pi = 0; pi < partsTxt.length; pi++) {
        var word = partsTxt[pi];
        if (monthMap[word]) {
          foundMonth = monthMap[word];
        } else if (/^\d{4}$/.test(word)) {
          foundYear4 = parseInt(word, 10);
        } else if (/^\d{2}$/.test(word)) {
          // Ambil angka 2 digit terakhir (misal "01-Des-26" -> 26 -> 2026, bukan 01 -> 2001)
          foundYear2 = 2000 + parseInt(word, 10);
        }
      }

      var resolvedYear = foundYear4 || foundYear2;
      if (foundMonth && resolvedYear) {
        month = foundMonth;
        year = resolvedYear;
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
 * Membangun Composite Key Absensi Baku: "<NormalizedNIK>|<YYYY-MM>"
 * Contoh: "2107240241|2026-11", "2107240241|2026-12"
 */
function makeCompositeAttendanceKey(nikOrKey, periodeOrKey) {
  var nk = normalizeNikKey(nikOrKey);
  var normP = normalizePeriod(periodeOrKey);
  var pk = normP ? normP.key : String(periodeOrKey || "").trim();
  if (!nk || !pk) return "";
  return nk + "|" + pk;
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
      if (bypassCache) {
        invalidateDataCache();
      }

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
      } else if (action === "reconcile") {
        var reqPeriods = p.periodes ? String(p.periodes).split(",") : (p.periode ? [p.periode] : ["2026-11", "2026-12"]);
        var recResult = reconcilePeriodsReadOnly(reqPeriods);
        return createJsonResponse(recResult);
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
 * Guard Ketat Sumber Database:
 * DILARANG KERAS mengambil data langsung dari sheet sumber mentah "M. Absensi*" atau "In - Gaji.id".
 * Seluruh data kehadiran & ATR WAJIB bersumber tunggal dari "LogAbsensi".
 */
function isForbiddenSourceSheetName(sheetName) {
  if (!sheetName) return false;
  var low = String(sheetName).toLowerCase().trim();
  var clean = low.replace(/[^a-z0-9]/g, '');
  if (clean.indexOf("mabsensi") >= 0 || low.indexOf("m. absensi") >= 0 || low.indexOf("m absensi") >= 0) {
    return true;
  }
  if (clean.indexOf("gajiid") >= 0 || clean.indexOf("ingaji") >= 0 || low.indexOf("gaji.id") >= 0) {
    return true;
  }
  return false;
}

/**
 * Helper Pencarian Sheet Case-Insensitive & Alias-Tolerant
 * Menjamin pembacaan sheet berhasil tanpa pernah menyentuh sheet sumber mentah (M. Absensi* / In - Gaji.id).
 */
function getSheetByNameRobust(ss, targetName) {
  if (!ss) return null;
  // 1. Direct match
  var sheet = ss.getSheetByName(targetName);
  if (sheet && !isForbiddenSourceSheetName(sheet.getName())) return sheet;

  // 2. Exact match case-insensitive / spasi dihilangkan
  var targetClean = targetName.toLowerCase().replace(/[^a-z0-9]/g, '');
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    if (isForbiddenSourceSheetName(s.getName())) continue;
    var sClean = s.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (sClean === targetClean) {
      return s;
    }
  }

  // 3. Robust alias fallback untuk DataKaryawan
  if (targetClean === "datakaryawan") {
    for (var j = 0; j < sheets.length; j++) {
      var s2 = sheets[j];
      if (isForbiddenSourceSheetName(s2.getName())) continue;
      var s2Clean = s2.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (s2Clean === "karyawan" || s2Clean === "masterkaryawan" || s2Clean === "datapegawai" || s2Clean === "pegawai" || s2Clean === "datakaryawanptbl") {
        return s2;
      }
    }
    // Content-based discovery: cari sheet yang kolom pertamanya memiliki header "ID karyawan" / "KaryawanID"
    for (var k = 0; k < sheets.length; k++) {
      var s3 = sheets[k];
      if (isForbiddenSourceSheetName(s3.getName())) continue;
      var s3Name = s3.getName().toLowerCase();
      if (s3Name.indexOf("log") >= 0 || s3Name.indexOf("absensi") >= 0 || s3Name.indexOf("raport") >= 0 || s3Name.indexOf("gaji") >= 0) continue;
      if (s3.getLastRow() >= 1 && s3.getLastColumn() >= 2) {
        var firstRow = s3.getRange(1, 1, 1, Math.min(s3.getLastColumn(), 10)).getDisplayValues()[0];
        var joined = firstRow.join(" ").toLowerCase();
        if ((joined.indexOf("id") >= 0 && joined.indexOf("karyawan") >= 0) && joined.indexOf("nama") >= 0) {
          return s3;
        }
      }
    }
  }

  // 4. Robust alias fallback untuk LogAbsensi (STRICT: dilarang fallback ke M. Absensi* / In - Gaji.id)
  if (targetClean === "logabsensi") {
    for (var m = 0; m < sheets.length; m++) {
      var s4 = sheets[m];
      if (isForbiddenSourceSheetName(s4.getName())) continue;
      var s4Clean = s4.getName().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (s4Clean === "absensi" || s4Clean === "presensi" || s4Clean === "logpresensi" || s4Clean === "rekapabsensi") {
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
var CACHE_EPOCH_KEY = "HRIS_CACHE_EPOCH_V47";

function getCacheEpoch() {
  try {
    var cache = CacheService.getScriptCache();
    var epoch = cache.get(CACHE_EPOCH_KEY);
    if (!epoch) {
      epoch = String(new Date().getTime());
      cache.put(CACHE_EPOCH_KEY, epoch, 21600);
    }
    return epoch;
  } catch (err) {
    return "0";
  }
}

function buildVersionedCacheKey(baseKey) {
  return "E" + getCacheEpoch() + "_" + baseKey;
}

var CACHE_CHUNK_SIZE = 85000;
var CACHE_MAX_CHUNKS = 8;

function getCachedPayload(key) {
  try {
    var cache = CacheService.getScriptCache();
    var vKey = buildVersionedCacheKey(key);
    var raw = cache.get(vKey);
    if (!raw) return null;

    if (raw.indexOf("__CHUNKED__:") === 0) {
      var chunkCount = parseInt(raw.substring(12), 10);
      if (!chunkCount || chunkCount <= 0 || chunkCount > CACHE_MAX_CHUNKS) return null;
      var chunkKeys = [];
      for (var i = 0; i < chunkCount; i++) {
        chunkKeys.push(vKey + "_C" + i);
      }
      var chunksMap = cache.getAll(chunkKeys);
      var combined = "";
      for (var j = 0; j < chunkKeys.length; j++) {
        var part = chunksMap[chunkKeys[j]];
        if (part === undefined || part === null) return null;
        combined += part;
      }
      return JSON.parse(combined);
    }

    return JSON.parse(raw);
  } catch (err) {
    Logger.log("Cache get notice: " + err.toString());
  }
  return null;
}

function setCachedPayload(key, data, ttlSeconds) {
  try {
    var cache = CacheService.getScriptCache();
    var ttl = ttlSeconds || CACHE_TTL_SECONDS;
    var vKey = buildVersionedCacheKey(key);
    var jsonString = JSON.stringify(data);

    // Limit ukuran 1 key CacheService Google Apps Script adalah 100KB -> otomatis chunking bila > 85KB
    if (jsonString.length <= CACHE_CHUNK_SIZE) {
      cache.put(vKey, jsonString, ttl);
      return;
    }

    var chunkCount = Math.ceil(jsonString.length / CACHE_CHUNK_SIZE);
    if (chunkCount <= CACHE_MAX_CHUNKS) {
      var entries = {};
      entries[vKey] = "__CHUNKED__:" + chunkCount;
      for (var i = 0; i < chunkCount; i++) {
        entries[vKey + "_C" + i] = jsonString.substring(i * CACHE_CHUNK_SIZE, (i + 1) * CACHE_CHUNK_SIZE);
      }
      cache.putAll(entries, ttl);
    }
  } catch (err) {
    Logger.log("Cache set notice: " + err.toString());
  }
}

function invalidateDataCache() {
  try {
    var cache = CacheService.getScriptCache();
    var newEpoch = String(new Date().getTime()) + "_" + Math.floor(Math.random() * 10000);
    cache.put(CACHE_EPOCH_KEY, newEpoch, 21600);
    cache.removeAll([
      "INITIAL_DATA",
      "KARYAWAN_LOOKUP",
      "KARYAWAN_DATA",
      "RAPORT_DATA",
      "PERIODS_LIST",
      "DASHBOARD_DATA_DEFAULT",
      "ABSENSI_DATA_ALL"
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
 * SINGLE SOURCE OF TRUTH: Membaca Master Sheet DataKaryawan secara batch
 * - Menggunakan Dynamic Header-Based Mapping (10 kolom master)
 * - Mengabaikan baris kosong & baris tanpa NIK atau NamaLengkap yang valid
 * - Mendeteksi & mencegah double counting NIK duplikat
 * - Tidak pernah menetapkan departemen kosong sebagai "Umum" (dilaporkan sebagai anomali database)
 */
function readDataKaryawanMaster(ss) {
  var emptyResult = {
    list: [],
    mapByKey: {},
    deptCounts: {},
    anomalies: {
      emptyDepartments: [],
      duplicateMasterNiks: [],
      invalidMasterRows: []
    },
    stats: {
      totalRowsScanned: 0,
      validCount: 0,
      skippedEmptyRows: 0
    }
  };

  var sheet = getSheetByNameRobust(ss, "DataKaryawan");
  if (!sheet) return emptyResult;
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return emptyResult;

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var hMap = getHeaderMapDataKaryawan(headerRow);
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

  emptyResult.stats.totalRowsScanned = values.length;

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var sheetRowIndex = i + 2;

    // 1. Abaikan baris yang seluruh selnya kosong
    var hasAnyContent = false;
    for (var cIdx = 0; cIdx < row.length; cIdx++) {
      if (String(row[cIdx] || "").trim() !== "") {
        hasAnyContent = true;
        break;
      }
    }
    if (!hasAnyContent) {
      emptyResult.stats.skippedEmptyRows++;
      continue;
    }

    var rawId = (hMap.id >= 0 && row[hMap.id] !== undefined && row[hMap.id] !== null) ? String(row[hMap.id]).trim() : "";
    var cleanId = normalizeNik(rawId);
    var nikKey = normalizeNikKey(rawId);
    var rawNama = (hMap.nama >= 0 && row[hMap.nama] !== undefined && row[hMap.nama] !== null) ? String(row[hMap.nama]).replace(/\s+/g, " ").trim() : "";

    // Lewati baris header terulang atau baris ringkasan (Total/No)
    if (isHeaderOrSummaryNik(rawId) && !isValidEmployeeName(rawNama)) {
      continue;
    }

    // 2. Validasi wajib: NIK valid DAN NamaLengkap valid
    var hasValidNik = !!cleanId && !isHeaderOrSummaryNik(cleanId);
    var hasValidNama = isValidEmployeeName(rawNama);
    if (!hasValidNik || !hasValidNama) {
      emptyResult.anomalies.invalidMasterRows.push({
        rowIndex: sheetRowIndex,
        karyawanId: rawId || "(kosong)",
        nama: rawNama || "(kosong)",
        reason: (!hasValidNik && !hasValidNama)
          ? "NIK dan Nama Karyawan tidak valid"
          : (!hasValidNik ? "NIK kosong atau tidak valid" : "Nama Karyawan kosong atau tidak valid")
      });
      continue;
    }

    // 3. Deteksi NIK duplikat agar tidak terjadi double counting
    if (emptyResult.mapByKey[nikKey]) {
      emptyResult.anomalies.duplicateMasterNiks.push({
        karyawanId: cleanId,
        nama: rawNama,
        rowIndex: sheetRowIndex,
        firstRowIndex: emptyResult.mapByKey[nikKey].rowIndex
      });
      continue;
    }

    var jabClean = (hMap.jabatan >= 0 && row[hMap.jabatan]) ? String(row[hMap.jabatan]).replace(/\s+/g, " ").trim() : "";
    var deptClean = (hMap.departemen >= 0 && row[hMap.departemen]) ? sanitizeDepartmentMaster(row[hMap.departemen]) : "";
    var emailClean = (hMap.email >= 0 && row[hMap.email]) ? String(row[hMap.email]).trim() : "";
    var telpClean = (hMap.telepon >= 0 && row[hMap.telepon]) ? String(row[hMap.telepon]).trim() : "";
    var statusClean = (hMap.status >= 0 && row[hMap.status]) ? String(row[hMap.status]).trim() : "";
    var tglGabungClean = (hMap.tanggalBergabung >= 0 && row[hMap.tanggalBergabung]) ? String(row[hMap.tanggalBergabung]).trim() : "";
    var masaKerjaClean = (hMap.masaKerja >= 0 && row[hMap.masaKerja]) ? String(row[hMap.masaKerja]).trim() : "";
    var genderClean = (hMap.gender >= 0 && row[hMap.gender]) ? normalizeGender(row[hMap.gender]) : "Unknown";

    // 4. Departemen kosong TIDAK boleh ditetapkan otomatis sebagai "Umum" -> Laporkan sebagai anomali database
    if (!deptClean) {
      emptyResult.anomalies.emptyDepartments.push({
        karyawanId: cleanId,
        nama: rawNama,
        jabatan: jabClean || "-",
        rowIndex: sheetRowIndex
      });
    } else {
      emptyResult.deptCounts[deptClean] = (emptyResult.deptCounts[deptClean] || 0) + 1;
    }

    var empObj = {
      id: cleanId,
      nikKey: nikKey,
      nama: rawNama,
      jabatan: jabClean,
      departemen: deptClean,
      gender: genderClean,
      email: emailClean,
      telepon: telpClean,
      status: statusClean || "Tetap",
      tanggalBergabung: tglGabungClean,
      masaKerja: masaKerjaClean,
      rowIndex: sheetRowIndex
    };

    emptyResult.mapByKey[nikKey] = empObj;
    emptyResult.list.push(empObj);
  }

  emptyResult.stats.validCount = emptyResult.list.length;
  return emptyResult;
}

/**
 * Membaca sheet DataKaryawan secara batch (wrapper Single Source of Truth)
 */
function readDataKaryawanBatch(ss) {
  return readDataKaryawanMaster(ss).list;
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
  //    Baca juga raw values khusus kolom PeriodeBulan agar Date object asli Google Sheets terbaca akurat (Asia/Jakarta)
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
  var rawPeriodColVals = (hMap.periode >= 0 && hMap.periode < lastCol)
    ? sheet.getRange(2, hMap.periode + 1, lastRow - 1, 1).getValues()
    : null;
  var list = [];
  var periodMap = {};
  var periods = [];
  var seenKeys = {}; // Composite Key: NormalizedNIK + "|" + NormalizedPeriode (YYYY-MM)
  var duplicates = [];

  for (var j = 0; j < values.length; j++) {
    var rA = values[j];
    var rawKId = (hMap.karyawanId >= 0 && rA[hMap.karyawanId] !== undefined && rA[hMap.karyawanId] !== null) ? rA[hMap.karyawanId] : "";
    var kId = normalizeNik(rawKId);
    var kIdKey = normalizeNikKey(rawKId);

    // Lewati baris kosong atau baris header yang terulang
    if (!kId || !kIdKey || isHeaderOrSummaryNik(kId)) continue;

    var rawPeriodeDisplay = (hMap.periode >= 0 && rA[hMap.periode] !== undefined && rA[hMap.periode] !== null) ? String(rA[hMap.periode]).trim() : "";
    var rawPeriodeObj = (rawPeriodColVals && rawPeriodColVals[j]) ? rawPeriodColVals[j][0] : null;
    var isNativeDate = (Object.prototype.toString.call(rawPeriodeObj) === '[object Date]' && !isNaN(rawPeriodeObj.getTime()));

    if (!rawPeriodeDisplay && !isNativeDate) continue;

    // Prioritaskan Date object asli Google Sheets jika sel bertipe Date, selain itu gunakan string display
    var normP = isNativeDate ? normalizePeriod(rawPeriodeObj) : normalizePeriod(rawPeriodeDisplay);
    if (!normP || !normP.key) continue;

    var periodKey = normP.key;
    var compositeKey = kIdKey + "|" + periodKey;

    // Deteksi duplikasi BERDASARKAN KOMBINASI NIK + PERIODE (NIK sama pada periode berbeda BUKAN duplikat)
    if (seenKeys[compositeKey]) {
      duplicates.push({
        karyawanId: kId,
        periode: periodKey,
        compositeKey: compositeKey,
        rowIndex: j + 2
      });
      continue; // Cegah double counting dalam satu periode yang sama
    }
    seenKeys[compositeKey] = true;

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

    // Parsing AttendanceRatio & StatusRasio langsung dari LogAbsensi (JANGAN hitung ulang ATR individual)
    var rawRatio = rA[hMap.ratio];
    var rawRatioText = (rawRatio !== undefined && rawRatio !== null) ? String(rawRatio).trim() : "";
    var ratioVal = parseNumericRatio(rawRatio);
    var rawStatusCell = (hMap.statusRasio >= 0 && hMap.statusRasio < rA.length && rA[hMap.statusRasio])
      ? String(rA[hMap.statusRasio]).trim()
      : "";

    var isBelow = false;
    var statusFinal = "";
    var ratioDisplay = "N/A";
    var dataAnomaly = "";

    if (hariKerja <= 0 || ratioVal === null) {
      ratioVal = null;
      ratioDisplay = "N/A";
      isBelow = false;
      statusFinal = "Belum Ada Data";
    } else {
      // Pertahankan tampilan teks ATR asli dari LogAbsensi (misal "13%", "100%", "97.5%") tanpa pembulatan ulang
      ratioDisplay = (rawRatioText && rawRatioText.indexOf("%") >= 0)
        ? rawRatioText
        : (Math.round(ratioVal * 100) / 100) + "%";
      // Pertahankan StatusRasio dari LogAbsensi apabila valid; fallback standar <98% hanya bila kolom kosong
      var stLow = rawStatusCell.toLowerCase();
      if (stLow === "below standard") {
        statusFinal = "Below Standard";
        isBelow = true;
      } else if (stLow === "within standard") {
        statusFinal = "Within Standard";
        isBelow = false;
      } else {
        isBelow = ratioVal < 98.0;
        statusFinal = isBelow ? "Below Standard" : "Within Standard";
      }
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
      id: compositeKey,
      compositeKey: compositeKey,
      karyawanId: kId,
      nikKey: kIdKey,
      nama: (hMap.nama >= 0 && rA[hMap.nama]) ? String(rA[hMap.nama]).replace(/\s+/g, " ").trim() : "",
      jabatan: (hMap.jabatan >= 0 && rA[hMap.jabatan]) ? String(rA[hMap.jabatan]).replace(/\s+/g, " ").trim() : "",
      departemen: (hMap.departemen >= 0 && rA[hMap.departemen]) ? sanitizeDepartmentMaster(rA[hMap.departemen]) : "",
      periode: periodKey,             // Standard Key: YYYY-MM
      periodeKey: periodKey,
      periodeLabel: normP.label,       // Indonesian Label: "November 2026", "Desember 2026"
      rawPeriode: rawPeriodeDisplay || normP.raw,
      hariKerja: hariKerja,
      hadir: hadir,
      off: off,
      cuti: cuti,
      sakit: sakit,
      izin: izin,
      alpa: alpa,
      ratio: ratioVal,                 // Float murni langsung dari LogAbsensi atau null
      ratioDisplay: ratioDisplay,      // Teks asli ATR dari LogAbsensi (cth: "13%", "100%", "N/A")
      statusRasio: statusFinal,
      dataAnomaly: dataAnomaly,
      catatan: (hMap.catatan >= 0 && rA[hMap.catatan]) ? String(rA[hMap.catatan]).trim() : "",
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
 * Membaca sheet RaportKaryawan secara batch dengan Dynamic Header-Based Mapping
 * & sinkronisasi identitas aktual (Nama, Jabatan, Departemen) dari DataKaryawan via NIK.
 * Data historis pada sheet tidak pernah diubah.
 */
function readRaportBatch(ss, masterMapByKey) {
  var sheet = getSheetByNameRobust(ss, "RaportKaryawan");
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var hMap = getHeaderMapRaport(headerRow);
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
  var empLookup = masterMapByKey || null;
  var list = [];

  for (var k = 0; k < values.length; k++) {
    var rR = values[k];
    var rawKId = (hMap.karyawanId >= 0 && hMap.karyawanId < rR.length) ? rR[hMap.karyawanId] : "";
    var cleanId = normalizeNik(rawKId);
    var nikKey = normalizeNikKey(rawKId);
    if (!cleanId || !nikKey || isHeaderOrSummaryNik(cleanId)) continue;

    var empMaster = (empLookup && empLookup[nikKey]) ? empLookup[nikKey] : null;
    var histNama = (hMap.nama >= 0 && hMap.nama < rR.length && rR[hMap.nama]) ? String(rR[hMap.nama]).trim() : "";
    var histJab = (hMap.jabatan >= 0 && hMap.jabatan < rR.length && rR[hMap.jabatan]) ? String(rR[hMap.jabatan]).trim() : "";
    var histDept = (hMap.departemen >= 0 && hMap.departemen < rR.length && rR[hMap.departemen]) ? sanitizeDepartmentMaster(rR[hMap.departemen]) : "";

    list.push({
      id: "RAP-" + (k + 1),
      karyawanId: empMaster ? empMaster.id : cleanId,
      nikKey: nikKey,
      nama: empMaster ? empMaster.nama : histNama,
      jabatan: empMaster ? empMaster.jabatan : histJab,
      departemen: empMaster ? empMaster.departemen : histDept,
      isMasterActive: !!empMaster,
      jenis: (hMap.jenis >= 0 && hMap.jenis < rR.length && rR[hMap.jenis]) ? String(rR[hMap.jenis]).trim() : "Konseling",
      tanggal: (hMap.tanggal >= 0 && hMap.tanggal < rR.length && rR[hMap.tanggal]) ? String(rR[hMap.tanggal]).trim() : "",
      alasan: (hMap.alasan >= 0 && hMap.alasan < rR.length && rR[hMap.alasan]) ? String(rR[hMap.alasan]).trim() : "",
      komitmen: (hMap.komitmen >= 0 && hMap.komitmen < rR.length && rR[hMap.komitmen]) ? String(rR[hMap.komitmen]).trim() : "",
      masaBerlaku: (hMap.masaBerlaku >= 0 && hMap.masaBerlaku < rR.length && rR[hMap.masaBerlaku]) ? String(rR[hMap.masaBerlaku]).trim() : "",
      statusSanksi: (hMap.statusSanksi >= 0 && hMap.statusSanksi < rR.length && rR[hMap.statusSanksi]) ? String(rR[hMap.statusSanksi]).trim() : "Aktif",
      konselor: (hMap.konselor >= 0 && hMap.konselor < rR.length && rR[hMap.konselor]) ? String(rR[hMap.konselor]).trim() : "",
      lampiran: (hMap.lampiran >= 0 && hMap.lampiran < rR.length && rR[hMap.lampiran]) ? String(rR[hMap.lampiran]).trim() : "",
      rowIndex: k + 2
    });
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
  if (bypassCache) {
    invalidateDataCache();
  }
  var normReqPeriode = targetPeriode ? normalizePeriod(targetPeriode) : null;
  var reqPeriodeKey = normReqPeriode ? normReqPeriode.key : "";
  var cacheKey = "DASHBOARD_DATA_" + (reqPeriodeKey || "DEFAULT");
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) {
      return { success: true, data: cached, fromCache: true };
    }
  }

  try {
    var ss = getSpreadsheet();

    // 1. SINGLE SOURCE OF TRUTH: Baca Master DataKaryawan (Validasi, Deduplikasi NIK, Tanpa Fallback "Umum")
    var master = readDataKaryawanMaster(ss);
    var masterList = master.list;
    var employeeMapByKey = master.mapByKey;
    var totalKaryawan = masterList.length;

    // 2. Batch read LogAbsensi dengan pemetaan dinamis, normalisasi NIK & normalisasi PeriodeBulan
    var absensiResult = readLogAbsensiBatch(ss);
    var allAbsensi = absensiResult.list;
    var periods = absensiResult.periods; // Array of { key, label, raw, year, month }

    // 3. Tentukan Periode Terpilih secara KETAT (tanpa fallback diam-diam ke periode lain jika targetPeriode diminta)
    var defaultPeriodeKey = "";
    var defaultPeriodeObj = null;

    if (reqPeriodeKey) {
      defaultPeriodeKey = reqPeriodeKey;
      for (var pIdx = 0; pIdx < periods.length; pIdx++) {
        if (periods[pIdx].key === reqPeriodeKey) {
          defaultPeriodeObj = periods[pIdx];
          break;
        }
      }
      if (!defaultPeriodeObj) {
        defaultPeriodeObj = normReqPeriode;
      }
    }

    // Jika targetPeriode tidak dikirim (initial load), utamakan periode payroll berjalan (cut-off 21st)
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

    // 4. Petakan LogAbsensi periode terpilih menggunakan COMPOSITE KEY: NormalizedNIK + "|" + NormalizedPeriode
    //    - STRICT: Hanya baris dengan periodeKey === defaultPeriodeKey yang diterima (NOL fallback lintas periode)
    //    - Data absensi yang NIK-nya TIDAK ditemukan pada DataKaryawan TIDAK menambah manpower aktif (dilaporkan anomali)
    var periodAbsByCompositeKey = {};
    var unmatchedAttendance = [];
    var departmentMismatches = [];

    for (var i = 0; i < allAbsensi.length; i++) {
      var a = allAbsensi[i];
      if (a.periodeKey !== defaultPeriodeKey) continue;

      var aNikKey = a.nikKey || normalizeNikKey(a.karyawanId);
      var emp = aNikKey ? employeeMapByKey[aNikKey] : null;

      if (!emp) {
        // JANGAN hapus dari sheet; cukup keluarkan dari populasi manpower aktif & laporkan sebagai anomali
        unmatchedAttendance.push({
          karyawanId: a.karyawanId,
          nama: a.nama || "-",
          departemen: a.departemen || "(kosong)",
          periode: a.periodeKey || defaultPeriodeKey,
          rowIndex: a.rowIndex
        });
        continue;
      }

      // Deteksi perbedaan departemen (mutasi karyawan) untuk informasi transparansi sinkronisasi
      var absOrigDept = sanitizeDepartmentMaster(a.departemen);
      if (absOrigDept && emp.departemen && absOrigDept.toLowerCase() !== emp.departemen.toLowerCase()) {
        departmentMismatches.push({
          karyawanId: emp.id,
          nama: emp.nama,
          masterDepartemen: emp.departemen,
          absensiDepartemen: absOrigDept
        });
      }

      var cKey = emp.nikKey + "|" + defaultPeriodeKey;

      // Prioritaskan 100% identitas & organisasi dari DataKaryawan; pertahankan nilai presensi, ATR & StatusRasio dari LogAbsensi
      var syncedAbs = {
        id: cKey,
        compositeKey: cKey,
        karyawanId: emp.id,
        nikKey: emp.nikKey,
        nama: emp.nama,
        jabatan: emp.jabatan,
        departemen: emp.departemen,
        gender: emp.gender,
        email: emp.email,
        telepon: emp.telepon,
        status: emp.status,
        tanggalBergabung: emp.tanggalBergabung,
        masaKerja: emp.masaKerja,
        periode: defaultPeriodeKey,
        periodeKey: defaultPeriodeKey,
        periodeLabel: a.periodeLabel,
        rawPeriode: a.rawPeriode,
        hariKerja: a.hariKerja,
        hadir: a.hadir,
        off: a.off,
        cuti: a.cuti,
        sakit: a.sakit,
        izin: a.izin,
        alpa: a.alpa,
        ratio: a.ratio,
        ratioDisplay: a.ratioDisplay || "N/A",
        statusRasio: a.statusRasio,
        dataAnomaly: a.dataAnomaly,
        catatan: a.catatan,
        rowIndex: a.rowIndex,
        hasAttendanceRecord: true
      };

      if (!periodAbsByCompositeKey[cKey] || (syncedAbs.hariKerja > 0 && !(periodAbsByCompositeKey[cKey].hariKerja > 0))) {
        periodAbsByCompositeKey[cKey] = syncedAbs;
      }
    }

    // 5. Bangun agregasi Dashboard, Manpower Overview & Ringkasan Departemen 100% berbasis populasi DataKaryawan
    var filteredAbsensi = [];
    var karyawanLookup = [];
    var totalRasio = 0;
    var validRatioCount = 0;
    var countKritis = 0;
    var belowStandard = [];
    var deptStats = {};
    var mpTotal = 0;
    var mpMale = 0;
    var mpFemale = 0;
    var mpUnknown = 0;
    var mappedToDeptCount = 0;

    for (var mIdx = 0; mIdx < masterList.length; mIdx++) {
      var mEmp = masterList[mIdx];
      mpTotal++;
      if (mEmp.gender === "Laki-laki") mpMale++;
      else if (mEmp.gender === "Perempuan") mpFemale++;
      else mpUnknown++;

      karyawanLookup.push({
        id: mEmp.id,
        nama: mEmp.nama,
        departemen: mEmp.departemen,
        jabatan: mEmp.jabatan,
        gender: mEmp.gender,
        status: mEmp.status
      });

      var dName = mEmp.departemen; // Sudah bersih; "" bila kosong (TIDAK PERNAH menjadi "Umum")
      if (dName) {
        mappedToDeptCount++;
        if (!deptStats[dName]) {
          deptStats[dName] = {
            name: dName,
            empCount: 0,
            totalHadir: 0,
            totalRatio: 0,
            validRatioCount: 0,
            logCount: 0,
            withinCount: 0,
            belowCount: 0,
            noDataCount: 0
          };
        }
        deptStats[dName].empCount++;
      }

      var empCompositeKey = mEmp.nikKey + "|" + defaultPeriodeKey;
      var empAbs = periodAbsByCompositeKey[empCompositeKey];
      if (empAbs) {
        filteredAbsensi.push(empAbs);

        var isValidDenominator = (empAbs.hariKerja > 0 && typeof empAbs.ratio === 'number');
        if (isValidDenominator) {
          totalRasio += empAbs.ratio;
          validRatioCount++;

          var isEmpBelow = (empAbs.statusRasio === "Below Standard") || (empAbs.statusRasio !== "Within Standard" && empAbs.ratio < 98.0);
          if (isEmpBelow) {
            countKritis++;
            belowStandard.push(empAbs);
            if (dName) deptStats[dName].belowCount++;
          } else {
            if (dName) deptStats[dName].withinCount++;
          }

          if (dName) {
            deptStats[dName].totalRatio += empAbs.ratio;
            deptStats[dName].validRatioCount++;
          }
        } else {
          if (dName) deptStats[dName].noDataCount++;
        }

        if (empAbs.hariKerja > 0 && dName) {
          deptStats[dName].totalHadir += empAbs.hadir;
          deptStats[dName].logCount++;
        }
      } else {
        // Karyawan belum memiliki data absensi pada periode terpilih:
        // Tetap dihitung sebagai manpower (DataKaryawan), ATR = N/A (tidak masuk pembagi ATR / tidak dianggap 0% / Alpa)
        if (dName) deptStats[dName].noDataCount++;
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
    var avgRatio = validRatioCount > 0 ? (totalRasio / validRatioCount).toFixed(1) : null;

    // Hitung jumlah dokumen Raport valid (mengabaikan baris kosong)
    var raportList = readRaportBatch(ss, employeeMapByKey);
    var totalRaport = raportList.length;

    // Susun Ringkasan Departemen (Hanya departemen valid dari DataKaryawan dengan empCount > 0)
    var deptNames = Object.keys(deptStats).sort();
    var deptSummary = [];

    for (var m = 0; m < deptNames.length; m++) {
      var dn = deptNames[m];
      var info = deptStats[dn];
      if (!info || info.empCount <= 0) continue;

      var avgD = info.validRatioCount > 0 ? (info.totalRatio / info.validRatioCount).toFixed(1) : null;
      deptSummary.push({
        name: dn,
        count: info.empCount,
        avgHadir: info.logCount > 0 ? Math.round(info.totalHadir / info.logCount) : 0,
        avgRatio: avgD,
        validRatioCount: info.validRatioCount,
        noDataCount: info.noDataCount,
        withinCount: info.withinCount,
        belowCount: info.belowCount,
        isUnder: (avgD !== null) && parseFloat(avgD) < 98.0
      });
    }

    var resultPayload = {
      summary: {
        totalKaryawan: totalKaryawan,
        avgRatio: avgRatio,
        validRatioCount: validRatioCount,
        noDataCount: totalKaryawan - validRatioCount,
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
        source: "master",
        hasGenderData: (mpMale > 0 || mpFemale > 0)
      },
      manpowerValidation: {
        totalMaster: totalKaryawan,
        mappedToDepartment: mappedToDeptCount,
        emptyDepartmentCount: master.anomalies.emptyDepartments.length,
        isDepartmentSumConsistent: (mappedToDeptCount + master.anomalies.emptyDepartments.length === totalKaryawan)
      },
      dataAnomalies: {
        emptyDepartments: master.anomalies.emptyDepartments,
        duplicateMasterNiks: master.anomalies.duplicateMasterNiks,
        invalidMasterRows: master.anomalies.invalidMasterRows,
        unmatchedAttendance: unmatchedAttendance,
        duplicateAttendance: absensiResult.duplicates || [],
        departmentMismatchesCount: departmentMismatches.length
      },
      belowStandard: belowStandard,
      allAbsensi: filteredAbsensi,
      deptSummary: deptSummary,
      periods: periods,
      activePeriodeKey: defaultPeriodeKey,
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
 * API: Ambil Data Tab Rekap Presensi & ATR (Lazy Loaded, 100% Populasi DataKaryawan)
 * - Karyawan yang belum memiliki data absensi pada periode terpilih tetap ditampilkan dengan status "Belum Ada Data" & ATR N/A
 * - Data absensi yatim (NIK tidak ada di DataKaryawan) tidak dimasukkan ke populasi manpower aktif
 */
function getAbsensiData(periode, bypassCache) {
  if (bypassCache) {
    invalidateDataCache();
  }
  var normPReq = periode ? normalizePeriod(periode) : null;
  var targetKey = normPReq ? normPReq.key : (periode ? String(periode).trim() : "");
  var targetLabel = normPReq ? normPReq.label : targetKey;
  var cacheKey = "ABSENSI_DATA_" + (targetKey || "ALL");
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) return { success: true, data: cached, fromCache: true };
  }

  try {
    var ss = getSpreadsheet();
    var master = readDataKaryawanMaster(ss);
    var res = readLogAbsensiBatch(ss);
    var rawList = res.list;

    if (targetKey) {
      // Kumpulkan absensi periode terpilih secara KETAT menggunakan COMPOSITE KEY: NormalizedNIK + "|" + targetKey
      var absByCompositeKey = {};
      for (var la = 0; la < rawList.length; la++) {
        var a = rawList[la];
        if (a.periodeKey !== targetKey) continue; // STRICT: Nol fallback lintas periode
        var aKey = a.nikKey || normalizeNikKey(a.karyawanId);
        if (!aKey || !master.mapByKey[aKey]) continue; // Abaikan NIK yatim dari populasi aktif
        var cKey = aKey + "|" + targetKey;
        if (!absByCompositeKey[cKey] || (a.hariKerja > 0 && !(absByCompositeKey[cKey].hariKerja > 0))) {
          absByCompositeKey[cKey] = a;
        }
      }

      // Bangun populasi penuh berbasis DataKaryawan (Single Source of Truth)
      var syncedList = [];
      for (var ek = 0; ek < master.list.length; ek++) {
        var emp = master.list[ek];
        var empCKey = emp.nikKey + "|" + targetKey;
        var matchedAbs = absByCompositeKey[empCKey];
        if (matchedAbs) {
          syncedList.push({
            id: empCKey,
            compositeKey: empCKey,
            karyawanId: emp.id,
            nikKey: emp.nikKey,
            nama: emp.nama,
            jabatan: emp.jabatan,
            departemen: emp.departemen,
            gender: emp.gender,
            periode: targetKey,
            periodeKey: targetKey,
            periodeLabel: matchedAbs.periodeLabel || targetLabel,
            rawPeriode: matchedAbs.rawPeriode,
            hariKerja: matchedAbs.hariKerja,
            hadir: matchedAbs.hadir,
            off: matchedAbs.off,
            cuti: matchedAbs.cuti,
            sakit: matchedAbs.sakit,
            izin: matchedAbs.izin,
            alpa: matchedAbs.alpa,
            ratio: matchedAbs.ratio,
            ratioDisplay: matchedAbs.ratioDisplay || "N/A",
            statusRasio: matchedAbs.statusRasio,
            dataAnomaly: matchedAbs.dataAnomaly,
            catatan: matchedAbs.catatan,
            rowIndex: matchedAbs.rowIndex,
            hasAttendanceRecord: true
          });
        } else {
          // Belum ada catatan absensi pada periode terpilih: JANGAN ambil periode lain! Tampil "Belum Ada Data" & ATR N/A
          syncedList.push({
            id: empCKey,
            compositeKey: empCKey,
            karyawanId: emp.id,
            nikKey: emp.nikKey,
            nama: emp.nama,
            jabatan: emp.jabatan,
            departemen: emp.departemen,
            gender: emp.gender,
            periode: targetKey,
            periodeKey: targetKey,
            periodeLabel: targetLabel,
            rawPeriode: targetKey,
            hariKerja: 0,
            hadir: 0,
            off: 0,
            cuti: 0,
            sakit: 0,
            izin: 0,
            alpa: 0,
            ratio: null,
            ratioDisplay: "N/A",
            statusRasio: "Belum Ada Data",
            dataAnomaly: "",
            catatan: "",
            rowIndex: -1,
            hasAttendanceRecord: false
          });
        }
      }

      setCachedPayload(cacheKey, syncedList, CACHE_TTL_SECONDS);
      return { success: true, data: syncedList };
    }

    // Jika periode tidak dispesifikasikan: hanya kembalikan baris yang cocok DataKaryawan + overlay identitas master
    var allSynced = [];
    for (var iAll = 0; iAll < rawList.length; iAll++) {
      var itemA = rawList[iAll];
      var keyA = itemA.nikKey || normalizeNikKey(itemA.karyawanId);
      var empA = keyA ? master.mapByKey[keyA] : null;
      if (!empA) continue;
      itemA.karyawanId = empA.id;
      itemA.nama = empA.nama;
      itemA.jabatan = empA.jabatan;
      itemA.departemen = empA.departemen;
      itemA.gender = empA.gender;
      itemA.hasAttendanceRecord = true;
      allSynced.push(itemA);
    }

    setCachedPayload(cacheKey, allSynced, CACHE_TTL_SECONDS);
    return { success: true, data: allSynced };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Data Tab Raport Karyawan (Lazy Loaded + Sinkronisasi Identitas DataKaryawan via NIK)
 */
function getRaportData(bypassCache) {
  if (bypassCache) {
    invalidateDataCache();
  }
  var cacheKey = "RAPORT_DATA";
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) return { success: true, data: cached, fromCache: true };
  }

  try {
    var ss = getSpreadsheet();
    var master = readDataKaryawanMaster(ss);
    var list = readRaportBatch(ss, master.mapByKey);
    setCachedPayload(cacheKey, list, CACHE_TTL_SECONDS);
    return { success: true, data: list };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Data Tab Master Karyawan (Lazy Loaded, 100% Single Source of Truth)
 */
function getKaryawanData(bypassCache) {
  if (bypassCache) {
    invalidateDataCache();
  }
  var cacheKey = "KARYAWAN_DATA";
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) return { success: true, data: cached, fromCache: true };
  }

  try {
    var ss = getSpreadsheet();
    var master = readDataKaryawanMaster(ss);
    var list = master.list;
    setCachedPayload(cacheKey, list, CACHE_TTL_SECONDS);
    return { success: true, data: list, anomalies: master.anomalies };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * API: Ambil Seluruh Data Awal (Backward-Compatibility & Full Sync)
 */
function getInitialData(bypassCache) {
  if (bypassCache) {
    invalidateDataCache();
  }
  var cacheKey = "INITIAL_DATA";
  if (!bypassCache) {
    var cached = getCachedPayload(cacheKey);
    if (cached) {
      return { success: true, data: cached, fromCache: true };
    }
  }

  try {
    var ss = getSpreadsheet();
    var master = readDataKaryawanMaster(ss);
    var listKaryawan = master.list;
    var empMapByKey = master.mapByKey;

    var absensiRes = readLogAbsensiBatch(ss);
    var listAbsensi = [];
    for (var la = 0; la < absensiRes.list.length; la++) {
      var itemA = absensiRes.list[la];
      var keyA = itemA.nikKey || normalizeNikKey(itemA.karyawanId);
      var empA = keyA ? empMapByKey[keyA] : null;
      if (!empA) continue;
      itemA.karyawanId = empA.id;
      itemA.nama = empA.nama;
      itemA.jabatan = empA.jabatan;
      itemA.departemen = empA.departemen;
      itemA.gender = empA.gender;
      listAbsensi.push(itemA);
    }
    var distinctPeriods = absensiRes.periods;
    var listRaport = readRaportBatch(ss, empMapByKey);

    var nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    var defaultPeriode = distinctPeriods.length > 0 ? distinctPeriods[0] : "11-26";

    var fullPayload = {
      karyawan: listKaryawan,
      absensi: listAbsensi,
      raport: listRaport,
      periods: distinctPeriods.length > 0 ? distinctPeriods : ["11-26"],
      defaultPeriode: defaultPeriode,
      anomalies: master.anomalies,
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

    var targetId = normalizeNik(payload.id !== undefined && payload.id !== null && String(payload.id).trim() !== "" ? payload.id : payload.karyawanId);
    if (!targetId) {
      targetId = "260" + Math.floor(10000000 + Math.random() * 90000000);
    }

    var rowIndexToUpdate = -1;
    var targetIdNorm = normalizeNikKey(targetId);
    if (lastRow > 1 && hMap.id >= 0) {
      var ids = sheet.getRange(2, hMap.id + 1, lastRow - 1, 1).getDisplayValues();
      for (var i = 0; i < ids.length; i++) {
        if (normalizeNikKey(ids[i][0]) === targetIdNorm) {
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

    var cleanNama = (payload.nama !== undefined) ? String(payload.nama || "").replace(/\s+/g, " ").trim() : undefined;
    var cleanJab = (payload.jabatan !== undefined) ? String(payload.jabatan || "").replace(/\s+/g, " ").trim() : undefined;
    var cleanDept = (payload.departemen !== undefined) ? sanitizeDepartmentMaster(payload.departemen) : undefined;

    if (hMap.id >= 0 && hMap.id < lastCol) rowValues[hMap.id] = targetId;
    if (hMap.nama >= 0 && hMap.nama < lastCol && cleanNama !== undefined) rowValues[hMap.nama] = cleanNama;
    if (hMap.jabatan >= 0 && hMap.jabatan < lastCol && cleanJab !== undefined) rowValues[hMap.jabatan] = cleanJab;
    if (hMap.departemen >= 0 && hMap.departemen < lastCol && cleanDept !== undefined) rowValues[hMap.departemen] = cleanDept;
    if (hMap.email >= 0 && hMap.email < lastCol && payload.email !== undefined) rowValues[hMap.email] = String(payload.email || "").trim();
    if (hMap.telepon >= 0 && hMap.telepon < lastCol && payload.telepon !== undefined) rowValues[hMap.telepon] = String(payload.telepon || "").trim();
    if (hMap.status >= 0 && hMap.status < lastCol && payload.status !== undefined) rowValues[hMap.status] = String(payload.status || "Tetap").trim();
    if (hMap.tanggalBergabung >= 0 && hMap.tanggalBergabung < lastCol && payload.tanggalBergabung !== undefined) rowValues[hMap.tanggalBergabung] = String(payload.tanggalBergabung || "").trim();
    if (hMap.masaKerja >= 0 && hMap.masaKerja < lastCol && payload.masaKerja !== undefined) {
      // Jangan timpa rumus Masa Kerja yang sudah ada jika input kosong saat edit
      var hasFormulaMasa = (rowIndexToUpdate > 0 && typeof rowValues[hMap.masaKerja] === "string" && rowValues[hMap.masaKerja].indexOf("=") === 0);
      if (!hasFormulaMasa || String(payload.masaKerja || "").trim() !== "") {
        rowValues[hMap.masaKerja] = String(payload.masaKerja || "").trim();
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
        nama: cleanNama !== undefined ? cleanNama : String(rowValues[hMap.nama] || ""),
        jabatan: cleanJab !== undefined ? cleanJab : String(rowValues[hMap.jabatan] || ""),
        departemen: cleanDept !== undefined ? cleanDept : sanitizeDepartmentMaster(rowValues[hMap.departemen]),
        gender: savedGender,
        email: payload.email !== undefined ? String(payload.email || "").trim() : "",
        telepon: payload.telepon !== undefined ? String(payload.telepon || "").trim() : "",
        status: payload.status !== undefined ? String(payload.status || "Tetap").trim() : "Tetap",
        tanggalBergabung: payload.tanggalBergabung !== undefined ? String(payload.tanggalBergabung || "").trim() : "",
        masaKerja: payload.masaKerja !== undefined ? String(payload.masaKerja || "").trim() : ""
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

    var targetDelKey = normalizeNikKey(karyawanId);
    if (!targetDelKey) return { success: false, message: "ID Karyawan tidak valid." };

    var ids = sheet.getRange(2, hMap.id + 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < ids.length; i++) {
      if (normalizeNikKey(ids[i][0]) === targetDelKey) {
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

    var targetKId = normalizeNik(payload.karyawanId);
    var targetKIdKey = normalizeNikKey(targetKId);
    if (!targetKId || !targetKIdKey) {
      throw new Error("KaryawanID / NIK tidak valid.");
    }
    var targetPeriode = String(payload.periode || "").trim();
    var normP = normalizePeriod(targetPeriode);
    var targetKey = normP ? normP.key : targetPeriode;

    var lastRow = sheet.getLastRow();
    var rowIndexToUpdate = -1;

    if (lastRow > 1) {
      var dataAll = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
      var rawPCol = (hMap.periode >= 0 && hMap.periode < lastCol) ? sheet.getRange(2, hMap.periode + 1, lastRow - 1, 1).getValues() : null;
      for (var i = 0; i < dataAll.length; i++) {
        var rowKIdKey = normalizeNikKey(dataAll[i][hMap.karyawanId]);
        var rowP = (dataAll[i][hMap.periode] || "").toString().trim();
        var rawPObj = (rawPCol && rawPCol[i]) ? rawPCol[i][0] : null;
        var isDateP = (Object.prototype.toString.call(rawPObj) === '[object Date]' && !isNaN(rawPObj.getTime()));
        var rowNorm = isDateP ? normalizePeriod(rawPObj) : normalizePeriod(rowP);
        var rowKey = rowNorm ? rowNorm.key : rowP;

        if (rowKIdKey === targetKIdKey && rowKey === targetKey) {
          rowIndexToUpdate = i + 2;
          break;
        }
      }
    }

    // Prioritaskan identitas & organisasi aktual dari Single Source of Truth (DataKaryawan) via NIK
    var namaK = payload.nama || "";
    var deptK = sanitizeDepartmentMaster(payload.departemen);
    var jabK = payload.jabatan || "";
    var masterSnap = readDataKaryawanMaster(ss);
    var masterEmp = masterSnap.mapByKey[targetKIdKey];
    if (masterEmp) {
      targetKId = masterEmp.id;
      namaK = masterEmp.nama;
      jabK = masterEmp.jabatan;
      deptK = masterEmp.departemen;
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

    var savedCompositeKey = targetKIdKey + "|" + targetKey;
    return {
      success: true,
      message: "Data absensi berhasil disimpan! Rasio: " + ratioString + " (" + statusRasio + ")",
      id: savedCompositeKey,
      data: {
        id: savedCompositeKey,
        compositeKey: savedCompositeKey,
        karyawanId: targetKId,
        nikKey: targetKIdKey,
        nama: namaK,
        jabatan: jabK,
        departemen: deptK,
        periode: targetKey,
        periodeKey: targetKey,
        periodeLabel: normP ? normP.label : targetKey,
        rawPeriode: targetPeriode,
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

    var targetDelKey = normalizeNikKey(karyawanId);
    if (!targetDelKey) return { success: false, message: "ID Karyawan tidak valid." };

    var normTarget = periode ? normalizePeriod(periode) : null;
    var targetKey = normTarget ? normTarget.key : periode;

    var dataAll = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
    var rawPColDel = (hMap.periode >= 0 && hMap.periode < lastCol) ? sheet.getRange(2, hMap.periode + 1, lastRow - 1, 1).getValues() : null;
    for (var i = 0; i < dataAll.length; i++) {
      var rowKIdKey = normalizeNikKey(dataAll[i][hMap.karyawanId]);
      var rowP = (dataAll[i][hMap.periode] || "").toString().trim();
      var rawPObjDel = (rawPColDel && rawPColDel[i]) ? rawPColDel[i][0] : null;
      var isDateDel = (Object.prototype.toString.call(rawPObjDel) === '[object Date]' && !isNaN(rawPObjDel.getTime()));
      var rowNorm = isDateDel ? normalizePeriod(rawPObjDel) : normalizePeriod(rowP);
      var rowKey = rowNorm ? rowNorm.key : rowP;

      if (rowKIdKey === targetDelKey && (!targetKey || rowKey === targetKey)) {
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

    var lastCol = sheet.getLastColumn();
    if (lastCol < 1) throw new Error("Tabel RaportKaryawan tidak memiliki kolom.");
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    var hMap = getHeaderMapRaport(headerRow);

    var targetKId = normalizeNik(payload.karyawanId);
    var targetKIdKey = normalizeNikKey(targetKId);
    if (!targetKId || !targetKIdKey) {
      throw new Error("KaryawanID / NIK tidak valid.");
    }

    // Prioritaskan identitas & organisasi aktual dari Single Source of Truth (DataKaryawan) via NIK
    var namaK = payload.nama || "";
    var deptK = sanitizeDepartmentMaster(payload.departemen);
    var jabK = payload.jabatan || "";
    var masterSnap = readDataKaryawanMaster(ss);
    var masterEmp = masterSnap.mapByKey[targetKIdKey];
    if (masterEmp) {
      targetKId = masterEmp.id;
      namaK = masterEmp.nama;
      jabK = masterEmp.jabatan;
      deptK = masterEmp.departemen;
    }

    var rowIndexToUpdate = payload.rowIndex ? parseInt(payload.rowIndex, 10) : -1;
    var isEditing = (rowIndexToUpdate > 1 && rowIndexToUpdate <= sheet.getLastRow());

    var rowValues = new Array(lastCol);
    if (isEditing) {
      var existingRange = sheet.getRange(rowIndexToUpdate, 1, 1, lastCol);
      var existingVals = existingRange.getValues()[0];
      var existingFormulas = existingRange.getFormulas()[0];
      for (var c = 0; c < lastCol; c++) {
        rowValues[c] = (existingFormulas[c] && existingFormulas[c] !== "") ? existingFormulas[c] : existingVals[c];
      }
    } else {
      for (var c = 0; c < lastCol; c++) rowValues[c] = "";
    }

    if (hMap.karyawanId >= 0 && hMap.karyawanId < lastCol) rowValues[hMap.karyawanId] = targetKId;
    if (hMap.nama >= 0 && hMap.nama < lastCol) rowValues[hMap.nama] = namaK;
    if (hMap.jabatan >= 0 && hMap.jabatan < lastCol) rowValues[hMap.jabatan] = jabK;
    if (hMap.departemen >= 0 && hMap.departemen < lastCol) rowValues[hMap.departemen] = deptK;
    if (hMap.jenis >= 0 && hMap.jenis < lastCol) rowValues[hMap.jenis] = payload.jenis || "Konseling";
    if (hMap.tanggal >= 0 && hMap.tanggal < lastCol) rowValues[hMap.tanggal] = payload.tanggal || "";
    if (hMap.alasan >= 0 && hMap.alasan < lastCol) rowValues[hMap.alasan] = payload.alasan || "";
    if (hMap.komitmen >= 0 && hMap.komitmen < lastCol) rowValues[hMap.komitmen] = payload.komitmen || "Terlampir pada File";
    if (hMap.masaBerlaku >= 0 && hMap.masaBerlaku < lastCol) rowValues[hMap.masaBerlaku] = payload.masaBerlaku || "";
    if (hMap.statusSanksi >= 0 && hMap.statusSanksi < lastCol) rowValues[hMap.statusSanksi] = payload.statusSanksi || "Aktif";
    if (hMap.konselor >= 0 && hMap.konselor < lastCol) rowValues[hMap.konselor] = payload.konselor || "Feny Septiani (OC)";
    if (hMap.lampiran >= 0 && hMap.lampiran < lastCol) rowValues[hMap.lampiran] = payload.lampiran || "-";

    if (isEditing) {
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

/**
 * ================================================================================
 * REKONSILIASI READ-ONLY SELURUH KARYAWAN (DATAKARYAWAN + LOGABSENSI vs API)
 * ================================================================================
 * 100% READ-ONLY: Tidak pernah mengubah, menulis, atau menghapus data spreadsheet.
 * Memverifikasi target ketidaksesuaian = NOL untuk seluruh karyawan & periode diminta
 * (default: November 2026 & Desember 2026) antara sheet aktual vs getDashboardData & getAbsensiData.
 */
function reconcilePeriodsReadOnly(periodList) {
  try {
    var ss = getSpreadsheet();
    var sheetK = getSheetByNameRobust(ss, "DataKaryawan");
    var sheetA = getSheetByNameRobust(ss, "LogAbsensi");
    var sheetR = getSheetByNameRobust(ss, "RaportKaryawan");

    var resolvedSources = {
      DataKaryawan: sheetK ? sheetK.getName() : null,
      LogAbsensi: sheetA ? sheetA.getName() : null,
      RaportKaryawan: sheetR ? sheetR.getName() : null,
      usedForbiddenRawSheet: (
        isForbiddenSourceSheetName(sheetK ? sheetK.getName() : "") ||
        isForbiddenSourceSheetName(sheetA ? sheetA.getName() : "") ||
        isForbiddenSourceSheetName(sheetR ? sheetR.getName() : "")
      )
    };

    var master = readDataKaryawanMaster(ss);
    var absBatch = readLogAbsensiBatch(ss);

    // Indeks ground truth LogAbsensi berdasarkan Composite Key: NormalizedNIK|YYYY-MM
    var groundTruthByComposite = {};
    for (var i = 0; i < absBatch.list.length; i++) {
      var rec = absBatch.list[i];
      if (!rec.compositeKey) continue;
      if (!groundTruthByComposite[rec.compositeKey]) {
        groundTruthByComposite[rec.compositeKey] = rec;
      }
    }

    var targetPeriods = (Array.isArray(periodList) && periodList.length > 0)
      ? periodList
      : ["2026-11", "2026-12"];

    var periodReports = [];
    var grandTotalChecked = 0;
    var grandTotalMismatches = 0;

    for (var pIdx = 0; pIdx < targetPeriods.length; pIdx++) {
      var normP = normalizePeriod(targetPeriods[pIdx]);
      var pKey = normP ? normP.key : String(targetPeriods[pIdx]).trim();
      var pLabel = normP ? normP.label : pKey;

      var dashRes = getDashboardData(pKey, true);
      var absApiRes = getAbsensiData(pKey, true);

      if (!dashRes || !dashRes.success || !absApiRes || !absApiRes.success) {
        periodReports.push({
          periodeKey: pKey,
          periodeLabel: pLabel,
          success: false,
          error: (dashRes && !dashRes.success ? dashRes.message : "") || (absApiRes && !absApiRes.success ? absApiRes.message : "API error")
        });
        grandTotalMismatches++;
        continue;
      }

      var dashData = dashRes.data;
      var absApiList = absApiRes.data || [];

      var dashAbsByComposite = {};
      var dashAllAbs = dashData.allAbsensi || [];
      for (var da = 0; da < dashAllAbs.length; da++) {
        var dItem = dashAllAbs[da];
        var dKey = dItem.compositeKey || makeCompositeAttendanceKey(dItem.karyawanId, dItem.periodeKey || dItem.periode);
        if (dKey) dashAbsByComposite[dKey] = dItem;
      }

      var apiAbsByComposite = {};
      for (var aa = 0; aa < absApiList.length; aa++) {
        var aItem = absApiList[aa];
        var aKey = aItem.compositeKey || makeCompositeAttendanceKey(aItem.karyawanId, aItem.periodeKey || aItem.periode);
        if (aKey) apiAbsByComposite[aKey] = aItem;
      }

      var mismatches = [];
      var matchedCount = 0;
      var withAttendanceCount = 0;
      var noDataCount = 0;

      for (var mIdx = 0; mIdx < master.list.length; mIdx++) {
        var emp = master.list[mIdx];
        var cKey = emp.nikKey + "|" + pKey;
        var gt = groundTruthByComposite[cKey] || null;
        var apiRec = apiAbsByComposite[cKey] || null;
        var dashRec = dashAbsByComposite[cKey] || null;
        grandTotalChecked++;

        var empDiffs = [];

        if (!apiRec) {
          empDiffs.push("Hilang pada getAbsensiData(" + pKey + ")");
        } else {
          // 1. Verifikasi identitas & organisasi dari DataKaryawan
          if (apiRec.nama !== emp.nama) empDiffs.push("API nama '" + apiRec.nama + "' !== Master '" + emp.nama + "'");
          if (apiRec.departemen !== emp.departemen) empDiffs.push("API dept '" + apiRec.departemen + "' !== Master '" + emp.departemen + "'");
          if (apiRec.jabatan !== emp.jabatan) empDiffs.push("API jabatan '" + apiRec.jabatan + "' !== Master '" + emp.jabatan + "'");
          if (apiRec.periodeKey !== pKey) empDiffs.push("API periodeKey '" + apiRec.periodeKey + "' !== '" + pKey + "'");
        }

        if (gt) {
          withAttendanceCount++;
          // Verifikasi nilai presensi, ATR & StatusRasio 100% identik dengan LogAbsensi
          var fieldsToCheck = ["hariKerja", "hadir", "off", "cuti", "sakit", "izin", "alpa", "ratio", "ratioDisplay", "statusRasio"];
          if (apiRec) {
            for (var f = 0; f < fieldsToCheck.length; f++) {
              var fld = fieldsToCheck[f];
              if (apiRec[fld] !== gt[fld]) {
                empDiffs.push("API." + fld + " (" + apiRec[fld] + ") !== LogAbsensi." + fld + " (" + gt[fld] + ")");
              }
            }
          }
          if (!dashRec) {
            empDiffs.push("Hilang pada Dashboard allAbsensi(" + pKey + ")");
          } else {
            if (dashRec.nama !== emp.nama) empDiffs.push("Dash nama !== Master");
            if (dashRec.departemen !== emp.departemen) empDiffs.push("Dash dept !== Master");
            if (dashRec.jabatan !== emp.jabatan) empDiffs.push("Dash jabatan !== Master");
            for (var f2 = 0; f2 < fieldsToCheck.length; f2++) {
              var fld2 = fieldsToCheck[f2];
              if (dashRec[fld2] !== gt[fld2]) {
                empDiffs.push("Dash." + fld2 + " (" + dashRec[fld2] + ") !== LogAbsensi." + fld2 + " (" + gt[fld2] + ")");
              }
            }
          }
        } else {
          noDataCount++;
          // Tidak ada baris pada LogAbsensi untuk periode pKey -> WAJIB N/A & Belum Ada Data (NOL fallback periode lain)
          if (dashRec) {
            empDiffs.push("Dashboard allAbsensi tidak boleh berisi record lintas periode untuk " + cKey);
          }
          if (apiRec) {
            if (apiRec.ratio !== null || apiRec.statusRasio !== "Belum Ada Data" || apiRec.hariKerja !== 0 || apiRec.hadir !== 0 || apiRec.alpa !== 0) {
              empDiffs.push("Tanpa data absensi tetapi API mengembalikan ratio=" + apiRec.ratio + ", status=" + apiRec.statusRasio + ", HK=" + apiRec.hariKerja);
            }
          }
        }

        if (empDiffs.length > 0) {
          mismatches.push({
            karyawanId: emp.id,
            nama: emp.nama,
            compositeKey: cKey,
            diffs: empDiffs
          });
        } else {
          matchedCount++;
        }
      }

      // Cek konsistensi agregat departemen & ketiadaan "Umum" palsu
      var deptSum = 0;
      var hasUmum = false;
      for (var ds = 0; ds < (dashData.deptSummary || []).length; ds++) {
        deptSum += (dashData.deptSummary[ds].count || 0);
        if (dashData.deptSummary[ds].name === "Umum" && !master.deptCounts["Umum"]) {
          hasUmum = true;
        }
      }
      var emptyDeptCount = (master.anomalies.emptyDepartments || []).length;
      var deptSumConsistent = (deptSum + emptyDeptCount === master.list.length);
      var genderConsistent = (dashData.manpowerSummary.total === master.list.length);
      var absensiCountConsistent = (absApiList.length === master.list.length);
      var periodKeyMatched = (dashData.activePeriodeKey === pKey);

      if (!deptSumConsistent) mismatches.push({ karyawanId: "AGGREGATE", nama: "DeptSummary", compositeKey: pKey, diffs: ["deptSum (" + deptSum + ") + emptyDept (" + emptyDeptCount + ") !== totalMaster (" + master.list.length + ")"] });
      if (hasUmum) mismatches.push({ karyawanId: "AGGREGATE", nama: "DeptSummary", compositeKey: pKey, diffs: ["Departemen Umum muncul padahal tidak ada di DataKaryawan"] });
      if (!genderConsistent) mismatches.push({ karyawanId: "AGGREGATE", nama: "GenderRatio", compositeKey: pKey, diffs: ["manpowerSummary.total !== totalMaster"] });
      if (!absensiCountConsistent) mismatches.push({ karyawanId: "AGGREGATE", nama: "RekapPresensi", compositeKey: pKey, diffs: ["getAbsensiData.length !== totalMaster"] });
      if (!periodKeyMatched) mismatches.push({ karyawanId: "AGGREGATE", nama: "DashboardPeriode", compositeKey: pKey, diffs: ["activePeriodeKey (" + dashData.activePeriodeKey + ") !== requested (" + pKey + ")"] });

      grandTotalMismatches += mismatches.length;
      periodReports.push({
        periodeKey: pKey,
        periodeLabel: pLabel,
        totalMasterEmployees: master.list.length,
        withAttendanceCount: withAttendanceCount,
        noDataCount: noDataCount,
        matchedCount: matchedCount,
        mismatchCount: mismatches.length,
        avgRatio: dashData.summary.avgRatio,
        belowStandardCount: dashData.summary.countKritis,
        deptCount: (dashData.deptSummary || []).length,
        deptManpowerSum: deptSum,
        emptyDepartmentAnomalies: emptyDeptCount,
        unmatchedLogAbsensiAnomalies: (dashData.dataAnomalies && dashData.dataAnomalies.unmatchedAttendance) ? dashData.dataAnomalies.unmatchedAttendance.length : 0,
        duplicateLogAbsensiAnomalies: (dashData.dataAnomalies && dashData.dataAnomalies.duplicateAttendance) ? dashData.dataAnomalies.duplicateAttendance.length : 0,
        deptSumConsistent: deptSumConsistent,
        hasFabricatedUmum: hasUmum,
        mismatches: mismatches.slice(0, 50)
      });
    }

    return {
      success: true,
      readOnly: true,
      zeroDiscrepancy: (grandTotalMismatches === 0 && !resolvedSources.usedForbiddenRawSheet),
      resolvedSources: resolvedSources,
      totalMasterEmployees: master.list.length,
      grandTotalChecked: grandTotalChecked,
      grandTotalMismatches: grandTotalMismatches,
      periods: periodReports,
      checkedAt: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
    };
  } catch (err) {
    Logger.log("Error reconcilePeriodsReadOnly: " + err.toString());
    return { success: false, readOnly: true, message: err.toString() };
  }
}

/**
 * Helper 1-Klik di Editor Apps Script (Run -> runReconciliationNovDes2026)
 * Melakukan rekonsiliasi READ-ONLY penuh November 2026 & Desember 2026 pada database aktual.
 */
function runReconciliationNovDes2026() {
  var report = reconcilePeriodsReadOnly(["2026-11", "2026-12"]);
  Logger.log("=== LAPORAN REKONSILIASI READ-ONLY HRIS ATR PTBL v4.7.1 ===");
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}
