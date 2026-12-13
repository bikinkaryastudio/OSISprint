import { useEffect, useRef, useState } from "react";

/**
 * Jembatan dashboard web ke aplikasi Windows (Electron).
 * `window.electronAPI` hanya ada bila halaman dibuka dari aplikasi desktop.
 */
export const desktopBridge = () => {
  if (typeof window === "undefined") return null;
  return window.electronAPI || null;
};

/** Aplikasi desktop terdeteksi? (dipakai untuk memilih jalur cetak) */
export const isDesktopApp = () => Boolean(desktopBridge()?.printFile);

/**
 * Cetak senyap lewat aplikasi desktop.
 * main.js mengembalikan { success, printer, error } — bukan boolean — jadi
 * hasilnya dinormalkan di sini. Mengembalikan { ok, printer, error }.
 */
export async function printViaDesktop(url) {
  const bridge = desktopBridge();
  if (!bridge?.printFile)
    return { ok: false, error: "Aplikasi desktop tidak terdeteksi." };

  try {
    const res = await bridge.printFile(url);
    if (res === true) return { ok: true, printer: "" };
    if (res && typeof res === "object") {
      if (res.success === true) return { ok: true, printer: res.printer || "" };
      return { ok: false, error: res.error || "Printer menolak pekerjaan cetak." };
    }
    return { ok: false, error: "Printer menolak pekerjaan cetak." };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Gagal mengirim file ke printer.",
    };
  }
}

/**
 * Status printer USB dari main.js (dipantau tiap 10 detik).
 * null = belum ada kabar, { connected, name, detail } = kabar terakhir.
 */
export function useUsbPrinterStatus() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge?.onPrinterStatus) return undefined;

    const unsubscribe = bridge.onPrinterStatus((data) => {
      if (!data || typeof data !== "object") return;
      setStatus({
        connected: Boolean(data.is_connected),
        name: data.printer_name || "",
        detail: data.status_detail || "",
      });
    });

    return typeof unsubscribe === "function" ? unsubscribe : undefined;
  }, []);

  return status;
}

/**
 * Notifikasi Windows setiap ada permintaan cetak baru (status menunggu).
 * Hanya jalan di aplikasi desktop; browser memakai bunyi notifikasi biasa.
 */
export function useQueueNotifications(requests) {
  const known = useRef(null);

  useEffect(() => {
    if (!Array.isArray(requests)) return;

    const waiting = requests.filter((r) => r.status === "menunggu");
    const ids = waiting.map((r) => r.id);

    if (known.current === null) {
      known.current = new Set(ids);
      return;
    }

    const fresh = waiting.filter((r) => !known.current.has(r.id));
    known.current = new Set(ids);
    if (fresh.length === 0) return;

    const bridge = desktopBridge();
    if (!bridge?.notifyNewPrint) return;

    const first = fresh[0];
    const title =
      fresh.length > 1
        ? `${fresh.length} antrean cetak baru`
        : `Antrean baru ${first.kode || ""}`.trim();
    const body = [
      first.nama,
      first.file?.name || "tanpa file",
      `${first.lembar || 1} lembar`,
    ]
      .filter(Boolean)
      .join(" · ");

    try {
      Promise.resolve(bridge.notifyNewPrint({ title, body })).catch(() => {});
    } catch {
      /* notifikasi gagal tidak boleh mengganggu antrean */
    }
  }, [requests]);
}
