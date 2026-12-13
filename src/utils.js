export const pad = (n) => String(n).padStart(2, "0");

export const dateKey = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const fmtDate = (iso) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export const fmtTime = (iso) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const fmtDateTime = (iso) =>
  iso ? `${fmtDate(iso)} · ${fmtTime(iso)}` : "—";

export const fmtSize = (bytes) => {
  if (!bytes && bytes !== 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export const todayKey = () => dateKey(new Date().toISOString());

export const STATUS = {
  menunggu: { label: "Menunggu", tone: "wait" },
  dicetak: { label: "Sedang Dicetak", tone: "print" },
  selesai: { label: "Selesai", tone: "done" },
  ditolak: { label: "Ditolak", tone: "reject" },
};

export const toneOf = (status) => STATUS[status]?.tone || "wait";
export const labelOf = (status) => STATUS[status]?.label || status;

export const quotaState = (terpakai, batas) => {
  const batasSafe = batas > 0 ? batas : 1;
  const ratio = Math.min(1, terpakai / batasSafe);
  if (terpakai >= batas) return { ratio: 1, tone: "danger", percent: 100 };
  if (terpakai / batasSafe >= 0.75)
    return { ratio, tone: "warning", percent: Math.round(ratio * 100) };
  return { ratio, tone: "safe", percent: Math.round(ratio * 100) };
};

const csvCell = (value) => {
  const s = value === null || value === undefined ? "" : String(value);
  return `"${s.replace(/"/g, '""')}"`;
};

export const buildCSV = (rows) => {
  const header = [
    "ID",
    "Tanggal",
    "Jam",
    "Ekstra",
    "Nama Pemohon",
    "Jalur Layanan",
    "Nama File",
    "Jumlah Lembar",
    "Kertas",
    "Warna",
    "Status",
    "Nama Petugas Jaga",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.kode,
        fmtDate(r.createdAt),
        fmtTime(r.createdAt),
        r.ekstra,
        r.nama,
        r.mode === "mandiri" ? "Cetak Mandiri (Buku Tamu)" : "Via Piket OSIS",
        r.file?.name || "-",
        r.lembar,
        r.kertas,
        r.warna,
        labelOf(r.status),
        r.mode === "mandiri"
          ? `Cetak Mandiri — ${r.nis || "-"} / ${r.kelas || "-"}${
              r.keperluan ? ` — ${r.keperluan}` : ""
            }`
          : r.petugas
          ? `Dilayani Piket: ${r.petugas}`
          : "-",
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\r\n");
};

/** CSV rekap absensi piket dari tabel admin_access_logs. */
export const buildAccessCSV = (logs) => {
  const header = [
    "Tanggal",
    "Jam Masuk",
    "Jam Keluar",
    "Nama Petugas",
    "NIS",
    "Kelas",
    "Tipe Akses",
    "Alasan Darurat",
    "Jumlah Dokumen Dicetak",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const l of logs) {
    lines.push(
      [
        fmtDate(l.waktuMasuk),
        fmtTime(l.waktuMasuk),
        l.waktuKeluar ? fmtTime(l.waktuKeluar) : "Sedang Jaga",
        l.namaPetugas,
        l.nis || "-",
        l.kelas || "-",
        l.tipeAkses === "SUPER_ADMIN"
          ? "Super Admin (Developer)"
          : "Piket Utama",
        l.alasan || "-",
        l.totalDokumenDicetak,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\r\n");
};

export const downloadCSVText = (text, filename) => {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};

export const downloadAccessCSV = (logs, filename) =>
  downloadCSVText(buildAccessCSV(logs), filename);

export const downloadCSV = (rows, filename) =>
  downloadCSVText(buildCSV(rows), filename);
