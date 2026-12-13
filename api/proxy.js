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

/**
 * Fail-Closed Environment Readers (TANPA fallback default hardcoded)
 * Seluruh akses ditolak apabila HRIS_BACKEND_SECRET atau HRIS_ACCESS_PIN belum disetel di Vercel Environment Variables.
 */
function getBackendSecret() {
  return (process.env.HRIS_BACKEND_SECRET || '').trim();
}

function getAccessPin() {
  return (process.env.HRIS_ACCESS_PIN || '').trim();
}

function timingSafeEqualsStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  try {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch (e) {
    return false;
  }
}

/**
 * Membuat Token Sesi HMAC Bertanda Tangan Waktu (Validitas 30 Hari)
 */
function createSessionToken() {
  const secret = getBackendSecret();
  if (!secret) return null;
  const timestamp = Date.now().toString();
  const signature = crypto.createHmac('sha256', secret).update(timestamp).digest('hex');
  return `${timestamp}.${signature}`;
}

/**
 * Memvalidasi Token Sesi HMAC (Fail-Closed jika HRIS_BACKEND_SECRET belum disetel)
 */
function verifySessionToken(token) {
  const secret = getBackendSecret();
  if (!secret) return false;
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [timestampStr, providedSig] = parts;
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) return false;

  // Cek masa berlaku sesi (30 Hari)
  const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
  if (Date.now() - timestamp > maxAgeMs) return false;

  const expectedSig = crypto.createHmac('sha256', secret).update(timestampStr).digest('hex');
  return timingSafeEqualsStr(providedSig, expectedSig);
}

/**
 * Main Handler Serverless Vercel
 */
module.exports = async (req, res) => {
  // 1. Set Security, Anti-Cache & CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-hris-auth');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const action = (url.searchParams.get('action') || (req.body && req.body.action) || '').trim();

    // 2. Health Check / Status Ping
    if (action === 'ping' || action === 'status') {
      const hasAppsScriptUrl = !!(process.env.APPS_SCRIPT_URL || '').trim();
      const hasPinConfigured = !!getAccessPin();
      const hasSecretConfigured = !!getBackendSecret();
      return res.status(200).json({
        success: true,
        message: 'HRIS Vercel Serverless Proxy is online.',
        serverTime: new Date().toISOString(),
        configured: hasAppsScriptUrl && hasPinConfigured && hasSecretConfigured,
        pinProtected: hasPinConfigured && hasSecretConfigured
      });
    }

    // 3. Endpoint Login / Autentikasi Pengguna (Layer 2 — Fail-Closed)
    if (action === 'auth' || action === 'login') {
      const validPin = getAccessPin();
      const backendSecret = getBackendSecret();
      if (!validPin || !backendSecret) {
        return res.status(503).json({
          success: false,
          configured: false,
          message: 'Akses ditolak: Konfigurasi keamanan server (HRIS_ACCESS_PIN / HRIS_BACKEND_SECRET) belum disetel di Vercel Environment Variables.'
        });
      }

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

      if (timingSafeEqualsStr(inputPin, validPin)) {
        const token = createSessionToken();
        if (!token) {
          return res.status(503).json({
            success: false,
            configured: false,
            message: 'Akses ditolak: Gagal membuat token sesi karena HRIS_BACKEND_SECRET tidak valid.'
          });
        }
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

    // 4. Fail-Closed Security Check & Verifikasi Sesi Pengguna untuk Seluruh Operasi Data
    const configuredPin = getAccessPin();
    const backendSecret = getBackendSecret();
    if (!configuredPin || !backendSecret) {
      return res.status(503).json({
        success: false,
        configured: false,
        authRequired: true,
        message: 'Akses ditolak: Konfigurasi keamanan server (HRIS_ACCESS_PIN / HRIS_BACKEND_SECRET) belum disetel di Vercel Environment Variables.'
      });
    }

    const authHeader = req.headers['x-hris-auth'] || req.headers['authorization'] || url.searchParams.get('auth_token') || '';
    const cleanToken = authHeader.replace(/^Bearer\s+/i, '').trim();

    if (!verifySessionToken(cleanToken)) {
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
        cache: 'no-store',
        headers: {
          'Accept': 'application/json',
          'Cache-Control': 'no-cache'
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
