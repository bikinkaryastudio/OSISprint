/**
 * OSIS PrintHub — Watcher status printer (dijalankan di PC Utama Windows).
 *
 * Cara pakai (PowerShell / CMD di PC yang terhubung ke printer):
 *   set PRINTHUB_WEBHOOK_URL=http://IP-PC-SERVER:3000/api/printer-webhook
 *   set PRINTHUB_WEBHOOK_SECRET=rahasia-osis-123
 *   node watcher/printer-watcher.cjs
 *
 * Butuh Node.js 18+ (memakai fetch bawaan).
 * Jalankan juga di server: PRINTER_WEBHOOK_SECRET=... agar secret-nya sama.
 */
const { exec } = require("child_process");

// === KONFIGURASI ===
const WEBHOOK_URL =
  process.env.PRINTHUB_WEBHOOK_URL ||
  "http://localhost:3000/api/printer-webhook";
const WEBHOOK_SECRET =
  process.env.PRINTHUB_WEBHOOK_SECRET || "rahasia-osis-123"; // Samakan dengan secret di backend
const CHECK_INTERVAL_MS = Number(process.env.PRINTHUB_INTERVAL_MS || 10000); // Cek setiap 10 detik

// Nama sebagian dari printer fisik ruang OSIS (kosongkan '' untuk deteksi otomatis)
const TARGET_PRINTER_KEYWORD = process.env.PRINTHUB_PRINTER_KEYWORD || "Epson"; // Contoh: 'Epson', 'Canon', 'Brother', atau ''

// Daftar printer virtual bawaan Windows yang diabaikan
const VIRTUAL_PRINTERS = [
  "Microsoft Print to PDF",
  "Microsoft XPS Document Writer",
  "OneNote",
  "Fax",
  "Send To OneNote",
  "AnyDesk Printer",
];

function checkPrinters() {
  // Mengambil daftar printer beserta status dan port-nya via PowerShell
  const psCommand = `powershell -NoProfile -Command "Get-Printer | Select-Object Name, PrinterStatus, WorkOffline, PortName | ConvertTo-Json"`;

  exec(psCommand, async (error, stdout) => {
    if (error) {
      console.error("[ERROR] Gagal membaca daftar printer Windows:", error.message);
      return;
    }

    try {
      const rawData = JSON.parse(stdout.trim());
      const printers = Array.isArray(rawData) ? rawData : [rawData];

      // Filter hanya printer fisik (bukan PDF/XPS virtual)
      const physicalPrinters = printers.filter(
        (p) =>
          p &&
          p.Name &&
          !VIRTUAL_PRINTERS.some((vp) =>
            p.Name.toLowerCase().includes(vp.toLowerCase())
          )
      );

      // Cari printer yang sesuai keyword atau ambil printer fisik pertama
      const activePrinter = physicalPrinters.find((p) =>
        TARGET_PRINTER_KEYWORD
          ? p.Name.toLowerCase().includes(TARGET_PRINTER_KEYWORD.toLowerCase())
          : true
      );

      let payload;

      if (!activePrinter) {
        payload = {
          printer_name: "Tidak Ada Printer Fisik Terdeteksi",
          is_connected: false,
          status_detail: "Kabel USB printer belum tercolok ke PC Utama",
        };
      } else {
        // Pada Windows: WorkOffline === false dan PrinterStatus === 'Normal' (atau kode 0)
        // menandakan siap cetak
        const isOffline =
          activePrinter.WorkOffline === true ||
          activePrinter.PrinterStatus === "Offline";
        const isError =
          activePrinter.PrinterStatus === "Error" ||
          activePrinter.PrinterStatus === "PaperJam";
        const isConnected = !isOffline && !isError;

        let detail = "Siap Cetak (USB Terhubung)";
        if (isOffline) detail = "Printer Mati atau Kabel USB Terputus";
        if (isError) detail = `Kendala Hardware (${activePrinter.PrinterStatus})`;

        payload = {
          printer_name: activePrinter.Name,
          is_connected: isConnected,
          status_detail: detail,
        };
      }

      console.log(`[${new Date().toLocaleTimeString()}] Mengirim status:`, payload);

      // Kirim ke endpoint OSIS PrintHub
      const response = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": WEBHOOK_SECRET,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        console.warn(`[WARN] Server merespons status ${response.status}`);
      }
    } catch (err) {
      console.error("[ERROR] Gagal memproses/mengirim data:", err.message);
    }
  });
}

console.log("🖨️ OSIS PrintHub Watcher berjalan... Tekan Ctrl+C untuk berhenti.");
checkPrinters();
setInterval(checkPrinters, CHECK_INTERVAL_MS);
