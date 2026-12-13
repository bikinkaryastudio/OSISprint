/* Notifikasi status cetak di HP pemohon.
   Notifikasi ditampilkan lewat service worker (registration.showNotification)
   agar tetap muncul di status bar HP walau layar terkunci atau pengguna
   berpindah aplikasi. */

const SW_URL = "/sw.js";
const ICON = "/icon-192.png";

let registering = null;

/** Browser ini mendukung Notification? */
export const notificationsSupported = () =>
  typeof window !== "undefined" && "Notification" in window;

/** "granted" | "denied" | "default" | "unsupported" */
export const notificationPermission = () => {
  if (!notificationsSupported()) return "unsupported";
  return Notification.permission;
};

/** Daftarkan service worker sekali saja (aman dipanggil berulang). */
export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator))
    return Promise.resolve(null);
  if (!registering) {
    registering = navigator.serviceWorker
      .register(SW_URL, { scope: "/" })
      .catch(() => {
        registering = null;
        return null;
      });
  }
  return registering;
}

/**
 * Minta izin notifikasi. Kalau izin masih "default", browser HP menampilkan
 * popup izin. Hasil akhir: "granted" | "denied" | "default" | "unsupported".
 */
export async function ensureNotificationPermission() {
  if (!notificationsSupported()) return "unsupported";
  await registerServiceWorker();
  if (Notification.permission !== "default") return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Tampilkan notifikasi sistem. Utamakan service worker; kalau tidak ada,
 * pakai konstruktor Notification.
 */
export async function showPrintNotification({ title, body, vibrate, tag }) {
  if (notificationPermission() !== "granted") return false;

  const options = {
    body,
    icon: ICON,
    lang: "id",
    tag: tag || "printhub-status",
    renotify: Boolean(tag),
    data: { url: "/" },
    ...(vibrate ? { vibrate } : {}),
  };

  try {
    const reg =
      (await navigator.serviceWorker?.getRegistration?.()) ||
      (await registerServiceWorker());
    if (reg?.showNotification) {
      await reg.showNotification(title, options);
      return true;
    }
  } catch {
    /* lanjut ke fallback */
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
