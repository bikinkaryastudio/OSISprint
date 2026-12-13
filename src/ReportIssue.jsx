import React, { useEffect, useState } from "react";
import { Button, Field } from "./ui.jsx";

const STUDIO_EMAIL = "bikinkarya.studio@gmail.com";
const KATEGORI = ["Printer Error", "QR Tidak Terbaca", "Web Bug", "Lainnya"];

function infoPerangkat() {
  const nav = typeof navigator !== "undefined" ? navigator : {};
  const scr = typeof window !== "undefined" ? window.screen : {};
  return [
    `Waktu: ${new Date().toLocaleString("id-ID")}`,
    `Halaman: ${typeof window !== "undefined" ? window.location.href : "-"}`,
    `Perangkat: ${nav.platform || "-"}`,
    `Layar: ${scr?.width || "-"}x${scr?.height || "-"}`,
    `Browser: ${nav.userAgent || "-"}`,
  ].join("\n");
}

/** Modal laporan kendala → membuka email ke Bikin Karya Studio. */
export default function ReportIssue({ onClose }) {
  const [kategori, setKategori] = useState(KATEGORI[0]);
  const [detail, setDetail] = useState("");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const kirim = (e) => {
    e.preventDefault();
    const subject = `[Laporan Teknis OSIS PrintHub] ${kategori} — ${new Date().toLocaleDateString(
      "id-ID"
    )}`;
    const body = [
      `Kategori: ${kategori}`,
      "",
      "Deskripsi kendala:",
      detail.trim() || "(belum diisi)",
      "",
      "--- Info otomatis ---",
      infoPerangkat(),
    ].join("\n");
    window.location.href = `mailto:${STUDIO_EMAIL}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Laporan kendala teknis"
    >
      <form
        className="glass report-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={kirim}
      >
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Tutup"
        >
          ✕
        </button>

        <p className="eyebrow">Bantuan teknis</p>
        <h2>Laporkan Kendala</h2>
        <p className="report-sub">
          Laporan dikirim ke Bikin Karya Studio lewat email. Sertakan detail
          agar cepat diperbaiki.
        </p>

        <Field label="Kategori kendala" tight>
          <select
            className="input"
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
          >
            {KATEGORI.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Deskripsi singkat" tight>
          <textarea
            className="input"
            rows={4}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="Contoh: printer tidak keluar kertas saat klik Print Sekarang."
          />
        </Field>

        <p className="report-note">
          Waktu kejadian dan info perangkat ditambahkan otomatis ke isi email.
        </p>

        <Button type="submit" variant="dark">
          Kirim Laporan ke Bikin Karya Studio
        </Button>
      </form>
    </div>
  );
}
