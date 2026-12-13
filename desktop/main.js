// OSIS PrintHub — aplikasi desktop Windows untuk PC petugas cetak.
const {
  app,
  BrowserWindow,
  ipcMain,
  Notification,
  shell,
} = require('electron');
const { exec } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');

const APP_ID = 'id.my.galleryarkan.osisprinthub';
// Aplikasi PC Utama selalu membuka halaman admin (login Petugas Piket / Super Admin).
const ADMIN_URL = 'https://printerosis.galleryarkan.my.id/admin';
const PRINTER_POLL_MS = 10000;
const MAX_ADMIN_REDIRECTS = 5;
let adminRedirects = 0;

// URL dianggap benar hanya bila pathname-nya /admin.
function isAdminUrl(rawUrl) {
  try {
    const { pathname } = new URL(rawUrl);
    return pathname.replace(/\/+$/, '') === '/admin';
  } catch (_) {
    return false;
  }
}

function ensureAdminPage() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const currentUrl = mainWindow.webContents.getURL();
  if (isAdminUrl(currentUrl)) {
    adminRedirects = 0;
    return;
  }
  if (adminRedirects >= MAX_ADMIN_REDIRECTS) return;
  adminRedirects += 1;
  mainWindow.loadURL(ADMIN_URL);
}

app.setAppUserModelId(APP_ID);

let mainWindow = null;
let printerTimer = null;
let lastPrinterStatus = '';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    title: 'OSIS PrintHub — Admin',
    autoHideMenuBar: true,
    backgroundColor: '#F4F5F7',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true,
    },
  });

  mainWindow.loadURL(ADMIN_URL);

  // Link luar dibuka di browser, bukan di dalam jendela aplikasi.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-finish-load', () => {
    // Bila halaman bukan /admin (misal layar "Akses Terbatas" pemohon), paksa ulang.
    ensureAdminPage();
    checkUsbPrinter();
  });

  // Cegah halaman lain menggantikan halaman admin di jendela yang sama.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const sameSite = url.startsWith(new URL(ADMIN_URL).origin);
    if (!sameSite) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function sendPrinterStatus(payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const serialized = JSON.stringify(payload);
  if (serialized === lastPrinterStatus) return;
  lastPrinterStatus = serialized;
  mainWindow.webContents.send('printer-status', payload);
}

function listPrinters() {
  return new Promise((resolve) => {
    if (!mainWindow || mainWindow.isDestroyed()) return resolve([]);
    mainWindow.webContents
      .getPrintersAsync()
      .then((printers) => resolve(Array.isArray(printers) ? printers : []))
      .catch(() => resolve([]));
  });
}

// Pilih printer EPSON lebih dulu, lalu printer default Windows.
function pickPrinter(printers) {
  const usable = printers.filter(
    (p) => p && !/pdf|xps|onenote|fax|microsoft print to/i.test(p.name || '')
  );
  const epson = usable.find((p) => /epson/i.test(p.name || ''));
  if (epson) return epson;
  const fallback = usable.find((p) => p.isDefault) || usable[0] || null;
  return fallback;
}

async function checkUsbPrinter() {
  try {
    const printers = await listPrinters();
    const printer = pickPrinter(printers);

    if (!printer) {
      sendPrinterStatus({
        printer_name: '',
        is_connected: false,
        status_detail: 'Printer USB tidak ditemukan',
      });
      return;
    }

    const printerStatus = String(printer.status || 0);
    const isConnected = !/offline/i.test(printerStatus);
    sendPrinterStatus({
      printer_name: printer.name || '',
      is_connected: isConnected,
      status_detail: isConnected
        ? 'Siap Cetak (USB Terhubung)'
        : 'Printer Offline / Kabel Terputus',
      is_default: Boolean(printer.isDefault),
    });
  } catch (_) {
    // Diamkan: status lama tetap dipakai sampai percobaan berikutnya.
  }
}

function startPrinterPolling() {
  if (printerTimer) clearInterval(printerTimer);
  printerTimer = setInterval(checkUsbPrinter, PRINTER_POLL_MS);
}

// Ambil printer default Windows lewat PowerShell (cadangan bila daftar kosong).
function getDefaultWindowsPrinter() {
  return new Promise((resolve) => {
    const cmd =
      'powershell -NoProfile -Command "(Get-CimInstance Win32_Printer | Where-Object { $_.Default -eq $true } | Select-Object -First 1).Name"';
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve('');
      const name = stdout.trim().split(/\r?\n/).filter(Boolean).pop() || '';
      resolve(name);
    });
  });
}

function downloadFile(url, targetPath) {
  return new Promise((resolve, reject) => {
    const client = String(url).startsWith('http:') ? http : https;
    const request = client.get(url, { timeout: 30000 }, (response) => {
      if (
        response.statusCode >= 300 &&
        response.statusCode < 400 &&
        response.headers.location
      ) {
        response.resume();
        return downloadFile(response.headers.location, targetPath)
          .then(resolve)
          .catch(reject);
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`Unduhan gagal (HTTP ${response.statusCode})`));
      }
      const file = fs.createWriteStream(targetPath);
      response.pipe(file);
      file.on('finish', () => file.close(() => resolve(targetPath)));
      file.on('error', reject);
    });
    request.on('timeout', () => request.destroy(new Error('Unduhan timeout')));
    request.on('error', reject);
  });
}

function safeExtension(fileUrl, contentType) {
  const fromUrl = path.extname(String(fileUrl).split('?')[0]).toLowerCase();
  if (['.pdf', '.jpg', '.jpeg', '.png'].includes(fromUrl)) return fromUrl;
  const type = String(contentType || '').toLowerCase();
  if (type.includes('pdf')) return '.pdf';
  if (type.includes('png')) return '.png';
  return '.jpg';
}

async function resolvePrinterName() {
  const printers = await listPrinters();
  const printer = pickPrinter(printers);
  if (printer && printer.name) return printer.name;
  return getDefaultWindowsPrinter();
}

// Cetak senyap: unduh file ke folder sementara, buka di jendela tersembunyi, cetak.
ipcMain.handle('silent-print', async (_event, fileUrl) => {
  let tempFile = '';
  let printWin = null;

  try {
    if (!fileUrl || typeof fileUrl !== 'string') {
      return { success: false, error: 'URL file tidak valid' };
    }

    const ext = safeExtension(fileUrl);
    tempFile = path.join(
      os.tmpdir(),
      `osis-printhub-${Date.now()}${ext}`
    );
    await downloadFile(fileUrl, tempFile);

    const printerName = await resolvePrinterName();
    if (!printerName) {
      return { success: false, error: 'Printer EPSON tidak ditemukan' };
    }

    const printOptions = {
      silent: true,
      printBackground: true,
      deviceName: printerName,
    };
    if (ext === '.pdf') {
      printOptions.margins = { marginType: 'default' };
      printOptions.scaleFactor = 100;
    }

    const success = await new Promise((resolve) => {
      printWin = new BrowserWindow({
        show: false,
        webPreferences: { plugins: true, offscreen: false },
      });

      const finish = (ok, reason) => {
        if (!ok && reason) console.error('Gagal print:', reason);
        resolve(ok);
      };

      printWin.webContents.on('did-fail-load', (_e, code, desc) => {
        finish(false, desc || String(code));
      });

      printWin.webContents.on('did-finish-load', () => {
        // Beri jeda agar viewer PDF / gambar selesai dirender.
        setTimeout(() => {
          printWin.webContents.print(printOptions, (ok, reason) => {
            finish(ok, reason);
          });
        }, 1200);
      });

      printWin.loadFile(tempFile);
    });

    return {
      success,
      printer: printerName,
      error: success ? undefined : 'Printer menolak pekerjaan cetak',
    };
  } catch (error) {
    return { success: false, error: error.message || 'Gagal mencetak file' };
  } finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy();
    if (tempFile) {
      fs.unlink(tempFile, () => {});
    }
  }
});

// Notifikasi Windows (pojok kanan bawah) untuk antrean cetak baru.
ipcMain.handle('notify-new-print', (_event, payload) => {
  try {
    if (!Notification.isSupported()) {
      return { success: false, error: 'Notifikasi tidak didukung' };
    }
    const data = payload && typeof payload === 'object' ? payload : {};
    const title = data.title || 'Antrean cetak baru';
    const body =
      data.body ||
      data.message ||
      (data.nama
        ? `${data.nama} mengirim permintaan cetak.`
        : 'Ada permintaan cetak baru di OSIS PrintHub.');

    const notification = new Notification({
      title: String(title),
      body: String(body),
      silent: false,
      timeoutType: 'default',
    });

    notification.on('click', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });

    notification.show();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message || 'Gagal menampilkan notifikasi' };
  }
});

app.whenReady().then(() => {
  createWindow();
  startPrinterPolling();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (printerTimer) clearInterval(printerTimer);
  if (process.platform !== 'darwin') app.quit();
});
