import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui.jsx";
import { downloadDataUrl, useQrDataUrl } from "./useQr.js";

export default function QrMejaModal({ url, kunci, onClose, onPrintPoster, toast }) {
  const qr = useQrDataUrl(url, 900);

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

  // Cetak / simpan PDF: tunggu sebentar agar tata letak cetak siap.
  const printQr = () => {
    if (!qr) {
      toast?.("QR belum siap, coba sesaat lagi.", "danger");
      return;
    }
    setTimeout(() => window.print(), 150);
  };

  const download = () => {
    const ok = downloadDataUrl(qr, "qr-meja-osist-printhub.png");
    if (!ok) toast?.("QR belum siap, coba sesaat lagi.", "danger");
    else toast?.("QR Meja berhasil diunduh sebagai PNG.", "success");
  };

  return createPortal(
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="glass qr-modal printable-area"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="modal-close no-print"
          onClick={onClose}
          aria-label="Tutup"
        >
          ✕
        </button>

        <p className="eyebrow">Akses meja ruang OSIS</p>
        <h2>QR Meja siap dipasang</h2>
        <p className="qr-sub">
          Cetak dan tempel di meja ruang OSIS. Anggota yang scan langsung masuk
          form pengajuan tanpa mengetik kode.
        </p>

        <div className="qr-frame">
          {qr ? (
            <img src={qr} alt="QR Code akses meja OSIS PrintHub" />
          ) : (
            <div className="qr-loading">
              <span className="spinner dark" />
            </div>
          )}
        </div>

        <div className="qr-pin">
          <span className="qr-pin-label">Kode Akses Meja</span>
          <span className="qr-pin-value qr-key-value">{kunci}</span>
        </div>

        <p className="qr-url" title={url}>
          {url}
        </p>

        <div className="qr-actions no-print">
          <Button variant="dark" onClick={printQr} disabled={!qr}>
            Cetak QR / Simpan PDF
          </Button>
          <Button variant="soft" onClick={download} disabled={!qr}>
            Unduh PNG QR
          </Button>
          <Button variant="soft" onClick={onPrintPoster}>
            Cetak Poster Panduan A4
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
