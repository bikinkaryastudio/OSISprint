/* OSIS PrintHub — service worker ringan untuk notifikasi status cetak di HP.
   Tidak menyimpan cache halaman; hanya menampilkan notifikasi dan
   membuka kembali halaman pemohon saat notifikasi diketuk. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification?.data?.url || "/";

  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of list) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        client.postMessage({ type: "printhub:notification-click", url: target });
        return;
      }
      await self.clients.openWindow(target);
    })()
  );
});
