async function handle(res) {
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.error || "Terjadi kesalahan. Coba lagi.");
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Upload dengan progres (XHR) agar bisa menampilkan persentase & spinner. */
function upload(url, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress)
        onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };

    xhr.onload = () => {
      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(data);
      } else {
        const err = new Error(data?.error || "Gagal mengirim pengajuan.");
        err.status = xhr.status;
        reject(err);
      }
    };

    xhr.onerror = () =>
      reject(new Error("Koneksi terputus saat mengunggah file. Coba lagi."));
    xhr.ontimeout = () => reject(new Error("Upload timeout. Coba lagi."));
    xhr.timeout = 120000;

    xhr.send(formData);
  });
}

const post = (url, body) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  }).then(handle);

/**
 * Header otorisasi panel admin.
 * - PIN Admin utama, atau
 * - token sesi piket yang masih aktif.
 */
const authHeaders = (auth) => {
  const h = {};
  const pin = typeof auth === "string" ? auth : auth?.pin;
  const token = typeof auth === "string" ? "" : auth?.token;
  if (pin) h["x-admin-pin"] = pin;
  if (token) h["x-access-token"] = token;
  return h;
};

const sendAuth = (method, url, auth, body) =>
  fetch(url, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...authHeaders(auth),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).then(handle);

export const api = {
  state: () => fetch("/api/state").then(handle),

  // Halaman pemohon
  verifyMeja: (key) => post("/api/verify", { type: "meja", key }),
  submit: (formData, onProgress) => upload("/api/requests", formData, onProgress),
  guestPrint: (formData, onProgress) =>
    upload("/api/guest-print", formData, onProgress),

  // Halaman admin
  verifyAdmin: (pin) => post("/api/verify", { type: "admin", pin }),
  accessLogin: (body) => post("/api/admin/access", body),
  guestUsage: (auth) =>
    fetch("/api/admin/guest-usage", { headers: authHeaders(auth) }).then(handle),
  accessLogs: (auth) =>
    fetch("/api/admin/access-logs", { headers: authHeaders(auth) }).then(
      handle
    ),
  endAccess: (auth, id) =>
    fetch(`/api/admin/access/${id}/end`, {
      method: "POST",
      headers: authHeaders(auth),
    }).then(handle),
  heartbeat: (auth) =>
    fetch("/api/admin/heartbeat", {
      method: "POST",
      headers: authHeaders(auth),
    }).then(handle),
  setPrinterStatus: (auth, body) =>
    fetch("/api/admin/printer", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders(auth) },
      body: JSON.stringify(body || {}),
    }).then(handle),
  start: (id, petugas) => post(`/api/requests/${id}/start`, { petugas }),
  finish: (id, petugas, accessLogId) =>
    post(`/api/requests/${id}/finish`, { petugas, accessLogId }),
  reject: (id, alasan, petugas) =>
    post(`/api/requests/${id}/reject`, { alasan, petugas }),

  getSettings: (pin) =>
    fetch(`/api/settings?pin=${encodeURIComponent(pin)}`).then(handle),
  saveSettings: (body) => post("/api/settings", body),
  resetKey: (pin) => post("/api/settings/reset-key", { pinAdmin: pin }),

  addPetugas: (auth, body) => sendAuth("POST", "/api/petugas", auth, body),
  bulkPetugas: (auth, text) =>
    sendAuth("POST", "/api/petugas/bulk", auth, { text }),
  delPetugas: (auth, id) =>
    sendAuth("DELETE", `/api/petugas/${id}`, auth),
  addEkstra: (auth, body) => sendAuth("POST", "/api/ekstra", auth, body),
  updateEkstra: (auth, id, body) =>
    sendAuth("PATCH", `/api/ekstra/${id}`, auth, body),
  resetEkstra: (auth, id) =>
    sendAuth("POST", `/api/ekstra/${id}/reset`, auth),
  delEkstra: (auth, id) => sendAuth("DELETE", `/api/ekstra/${id}`, auth),
  superReset: (auth) =>
    fetch("/api/admin/super/reset", {
      method: "POST",
      headers: authHeaders(auth),
    }).then(handle),
};

export const fileUrl = (storedName) =>
  `/api/files/${encodeURIComponent(storedName)}`;
