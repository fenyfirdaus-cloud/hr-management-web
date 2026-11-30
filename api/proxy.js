/**
 * ================================================================================
 * VERCEL SERVERLESS API PROXY & TWO-LAYER SECURITY GATEWAY
 * api/proxy.js
 * ================================================================================
 * Arsitektur: ZettBOT v4.2
 * 
 * Fungsi Utama:
 * 1. Zero-Config Client: Menyediakan relative endpoint (/api/proxy) bagi frontend.
 * 2. Secret Protection: Menjaga kerahasiaan URL Apps Script di server Vercel (process.env.APPS_SCRIPT_URL).
 * 3. Layer 1 Auth Guard: Menyuntikkan token bersama (HRIS_BACKEND_SECRET) ke Google Apps Script.
 * 4. Layer 2 User Auth: Memvalidasi PIN Akses Pengguna (HRIS_ACCESS_PIN) dengan HMAC session token.
 */

const crypto = require('crypto');

// Default secret salt jika HRIS_BACKEND_SECRET belum diset
const BACKEND_SECRET = (process.env.HRIS_BACKEND_SECRET || 'ptbl-hris-backend-secret-2026').trim();
const ACCESS_PIN = (process.env.HRIS_ACCESS_PIN || '2026').trim(); // Default PIN jika belum di-set di Vercel

/**
 * Membuat Token Sesi HMAC Bertanda Tangan Waktu (Validitas 30 Hari)
 */
function createSessionToken() {
  const timestamp = Date.now().toString();
  const signature = crypto.createHmac('sha256', BACKEND_SECRET).update(timestamp).digest('hex');
  return `${timestamp}.${signature}`;
}

/**
 * Memvalidasi Token Sesi HMAC
 */
function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [timestampStr, providedSig] = parts;
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) return false;

  // Cek masa berlaku sesi (30 Hari)
  const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
  if (Date.now() - timestamp > maxAgeMs) return false;

  const expectedSig = crypto.createHmac('sha256', BACKEND_SECRET).update(timestampStr).digest('hex');
  
  // Timing-safe comparison untuk mencegah timing attacks
  try {
    const bufProvided = Buffer.from(providedSig);
    const bufExpected = Buffer.from(expectedSig);
    if (bufProvided.length !== bufExpected.length) return false;
    return crypto.timingSafeEqual(bufProvided, bufExpected);
  } catch (e) {
    return false;
  }
}

/**
 * Main Handler Serverless Vercel
 */
module.exports = async (req, res) => {
  // 1. Set Security & CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-hris-auth');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const action = (url.searchParams.get('action') || (req.body && req.body.action) || '').trim();

    // 2. Health Check / Status Ping
    if (action === 'ping' || action === 'status') {
      const hasAppsScriptUrl = !!process.env.APPS_SCRIPT_URL;
      const hasPinConfigured = !!process.env.HRIS_ACCESS_PIN;
      return res.status(200).json({
        success: true,
        message: 'HRIS Vercel Serverless Proxy is online.',
        serverTime: new Date().toISOString(),
        configured: hasAppsScriptUrl,
        pinProtected: hasPinConfigured
      });
    }

    // 3. Endpoint Login / Autentikasi Pengguna (Layer 2)
    if (action === 'auth' || action === 'login') {
      let inputPin = '';
      if (req.body) {
        let bodyData = req.body;
        if (typeof bodyData === 'string') {
          try { bodyData = JSON.parse(bodyData); } catch (e) { bodyData = {}; }
        }
        inputPin = (bodyData.pin || '').toString().trim();
      }

      if (!inputPin) {
        return res.status(400).json({
          success: false,
          message: 'PIN Akses wajib diisi.'
        });
      }

      const validPin = (process.env.HRIS_ACCESS_PIN || ACCESS_PIN).trim();
      if (inputPin === validPin) {
        const token = createSessionToken();
        return res.status(200).json({
          success: true,
          message: 'Autentikasi berhasil. Selamat datang di Portal HRIS ATR.',
          token: token
        });
      } else {
        return res.status(401).json({
          success: false,
          message: 'PIN Akses salah. Silakan periksa kembali kredensial Anda.'
        });
      }
    }

    // 4. Verifikasi Sesi Pengguna untuk Seluruh Operasi Data
    const authHeader = req.headers['x-hris-auth'] || req.headers['authorization'] || url.searchParams.get('auth_token') || '';
    const cleanToken = authHeader.replace(/^Bearer\s+/i, '').trim();

    // Jika HRIS_ACCESS_PIN diset dan token tidak valid -> Tolak request
    const isPinActive = !!process.env.HRIS_ACCESS_PIN || ACCESS_PIN !== '';
    if (isPinActive && !verifySessionToken(cleanToken)) {
      return res.status(401).json({
        success: false,
        authRequired: true,
        message: 'Akses ditolak: Sesi Anda belum terautentikasi atau telah kedaluwarsa. Silakan masukkan PIN Akses HRD.'
      });
    }

    // 5. Cek Ketersediaan URL Google Apps Script di Environment Variables
    const appsScriptUrl = (process.env.APPS_SCRIPT_URL || '').trim();
    if (!appsScriptUrl) {
      return res.status(503).json({
        success: false,
        configured: false,
        message: 'Konfigurasi APPS_SCRIPT_URL belum disetel di Vercel Environment Variables. Silakan buka dashboard Vercel > Settings > Environment Variables.'
      });
    }

    // 6. Forward Request ke Google Apps Script Web App (Layer 1 Backend Security)
    const backendSecret = (process.env.HRIS_BACKEND_SECRET || BACKEND_SECRET).trim();

    if (req.method === 'GET') {
      // Susun query parameters lengkap termasuk secret token
      const targetUrl = new URL(appsScriptUrl);
      url.searchParams.forEach((value, key) => {
        if (key !== 'auth_token') {
          targetUrl.searchParams.set(key, value);
        }
      });
      // Suntikkan Layer 1 Backend Secret
      targetUrl.searchParams.set('token', backendSecret);
      targetUrl.searchParams.set('_proxy_t', Date.now().toString());

      const gasResponse = await fetch(targetUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'Accept': 'application/json'
        }
      });

      const responseText = await gasResponse.text();
      try {
        const jsonData = JSON.parse(responseText);
        return res.status(200).json(jsonData);
      } catch (e) {
        return res.status(gasResponse.status >= 400 ? gasResponse.status : 502).json({
          success: false,
          message: 'Apps Script mengembalikan respon non-JSON. Pastikan Web App disetel ke "Who has access: Anyone".',
          rawSnippet: responseText.slice(0, 300)
        });
      }
    } else if (req.method === 'POST') {
      // Parse body klien
      let clientBody = req.body || {};
      if (typeof clientBody === 'string') {
        try { clientBody = JSON.parse(clientBody); } catch (e) { clientBody = {}; }
      }

      // Suntikkan secret token ke payload
      const forwardedBody = {
        ...clientBody,
        token: backendSecret
      };

      const targetUrl = new URL(appsScriptUrl);
      targetUrl.searchParams.set('token', backendSecret);

      const gasResponse = await fetch(targetUrl.toString(), {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8' // Hindari preflight CORS Google Apps Script
        },
        body: JSON.stringify(forwardedBody)
      });

      const responseText = await gasResponse.text();
      try {
        const jsonData = JSON.parse(responseText);
        return res.status(200).json(jsonData);
      } catch (e) {
        return res.status(gasResponse.status >= 400 ? gasResponse.status : 502).json({
          success: false,
          message: 'Apps Script mengembalikan respon non-JSON pada POST. Pastikan Web App disetel ke "Who has access: Anyone".',
          rawSnippet: responseText.slice(0, 300)
        });
      }
    } else {
      return res.status(405).json({
        success: false,
        message: `HTTP method ${req.method} tidak didukung.`
      });
    }
  } catch (error) {
    console.error('Proxy Error:', error);
    return res.status(500).json({
      success: false,
      message: `Terjadi kesalahan pada Serverless API Proxy: ${error.message}`
    });
  }
};
