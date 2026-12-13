// OSIS PrintHub — jembatan aman antara dashboard web dan Windows.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Status printer USB dari main.js (dikirim tiap 10 detik).
  onPrinterStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('printer-status', listener);
    return () => ipcRenderer.removeListener('printer-status', listener);
  },

  // Cetak senyap sebuah file (URL) ke printer EPSON.
  printFile: (fileUrl) => ipcRenderer.invoke('silent-print', fileUrl),

  // Tampilkan notifikasi Windows saat ada antrean cetak baru.
  notifyNewPrint: (payload) => ipcRenderer.invoke('notify-new-print', payload || {}),
});
