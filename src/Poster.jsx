import React, { useEffect, useRef } from "react";
import { Button } from "./ui.jsx";
import { useQrDataUrl } from "./useQr.js";

const IconScan = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
    <path d="M3.5 12h17" />
  </svg>
);

const IconKeypad = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" {...props}>
    <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4" />
    <g fill="currentColor" stroke="none">
      <circle cx="8.4" cy="9" r="1.05" />
      <circle cx="12" cy="9" r="1.05" />
      <circle cx="15.6" cy="9" r="1.05" />
      <circle cx="8.4" cy="14.6" r="1.05" />
      <circle cx="12" cy="14.6" r="1.05" />
      <circle cx="15.6" cy="14.6" r="1.05" />
    </g>
  </svg>
);

const IconUpload = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M12 16.5V4.5" />
    <path d="M7.8 8.7 12 4.5l4.2 4.2" />
    <path d="M4 15.5v2.6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.6" />
  </svg>
);

const IconPrinter = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M7 8.5V4.2h10v4.3" />
    <rect x="3.6" y="8.5" width="16.8" height="7.6" rx="2.2" />
    <path d="M7 13.6h10v6.2H7z" />
  </svg>
);

const STEPS = [
  { icon: IconScan, title: "Scan QR", desc: "Buka kamera HP dan arahkan ke kode di samping." },
  { icon: IconKeypad, title: "Isi Nama & Pilih Ekstra", desc: "Form langsung terbuka dari QR, pilih ekstrakurikuler kamu." },
  { icon: IconUpload, title: "Upload File", desc: "Unggah PDF, DOCX, JPG, atau PNG dan isi jumlah lembar." },
  { icon: IconPrinter, title: "Tunggu Panggilan Petugas", desc: "Pantau status antrean langsung dari HP." },
];

export default function Poster({ url, kunci, onClose }) {
  const qr = useQrDataUrl(url, 1400);
  const printed = useRef(false);

  // Cetak otomatis sekali setelah QR siap — tombol di toolbar tetap tersedia.
  useEffect(() => {
    if (!qr || printed.current) return;
    printed.current = true;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [qr]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="poster-overlay">
      <div className="poster-toolbar">
        <div className="poster-toolbar-text">
          <strong>Pratinjau Poster A4</strong>
          <small>Pilih “Cetak” lalu aktifkan Background graphics bila perlu.</small>
        </div>
        <div className="poster-toolbar-actions">
          <Button variant="dark" size="sm" onClick={() => window.print()}>
            Cetak Sekarang
          </Button>
          <Button variant="plain" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>

      <div className="poster-sheet" id="poster-sheet">
        <header className="poster-head">
          <div className="poster-brand">
            <span className="poster-brand-mark" />
            <span>OSIS PrintHub</span>
          </div>
          <span className="poster-badge">Layanan Printer Bersama</span>
        </header>

        <div className="poster-title-wrap">
          <h1>
            PRINT DOKUMEN
            <br />
            EKSTRA? SCAN DI SINI!
          </h1>
          <p className="poster-sub">
            Tidak perlu cabut-pasang kabel printer. Kirim file dari HP, petugas
            OSIS siap mencetak.
          </p>
        </div>

        <div className="poster-qr-wrap">
          <div className="poster-qr">
            {qr ? (
              <img src={qr} alt="QR Code menuju halaman Ajukan Print" />
            ) : (
              <div className="qr-loading">
                <span className="spinner dark" />
              </div>
            )}
          </div>
          <span className="poster-qr-caption">Scan dengan kamera HP</span>
        </div>

        <div className="poster-info">
          <div className="poster-info-item">
            <span className="poster-info-label">Alamat Web</span>
            <span className="poster-info-value">{url}</span>
          </div>
          <div className="poster-info-divider" />
          <div className="poster-info-item poster-info-pin">
            <span className="poster-info-label">Kode Akses Meja</span>
            <span className="poster-pin-value poster-key-value">{kunci}</span>
          </div>
        </div>

        <div className="poster-steps">
          {STEPS.map((s, i) => (
            <div className="poster-step" key={s.title}>
              <span className="poster-step-num">{i + 1}</span>
              <span className="poster-step-icon">
                <s.icon width="22" height="22" />
              </span>
              <span className="poster-step-title">{s.title}</span>
              <span className="poster-step-desc">{s.desc}</span>
            </div>
          ))}
        </div>

        <footer className="poster-foot">
          Dikelola oleh Pengurus OSIS — Cek sisa kuota ekstra sebelum mencetak.
        </footer>
      </div>
    </div>
  );
}
