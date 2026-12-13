import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Card, SectionTitle } from "../ui.jsx";
import { DocPengguna, DocPetugas } from "../ManualDocs.jsx";

const DOCS = [
  {
    id: "pengguna",
    tone: "a",
    icon: "📌",
    title: "Manual Book Pengguna & Ekstrakurikuler",
    place: "Untuk ditempel di meja OSIS",
    desc: "Alur print dari HP lewat QR, plus alur cetak mandiri di PC utama saat ruang OSIS kosong.",
    Doc: DocPengguna,
  },
  {
    id: "petugas",
    tone: "b",
    icon: "🖥️",
    title: "Manual Book Admin & Petugas Piket",
    place: "Untuk ditempel di dekat PC utama",
    desc: "Cara mulai piket, memproses antrean dengan 1 klik, dan kunci shift sebelum masuk kelas.",
    Doc: DocPetugas,
  },
];

export default function ManualBook({ toast }) {
  const [preview, setPreview] = useState(null);
  const [printDoc, setPrintDoc] = useState(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - 72) / 794));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e) => e.key === "Escape" && setPreview(null);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [preview]);

  // Cetak dokumen terpilih: lapisan khusus #manual-print-root tampil di @media print.
  useEffect(() => {
    if (!printDoc) return;
    const clear = () => setPrintDoc(null);
    window.addEventListener("afterprint", clear);
    const t = setTimeout(() => {
      try {
        window.print();
      } catch {
        clear();
        toast?.("Browser gagal membuka dialog cetak. Coba lagi.", "danger");
      }
    }, 150);
    const guard = setTimeout(clear, 120000);
    return () => {
      window.removeEventListener("afterprint", clear);
      clearTimeout(t);
      clearTimeout(guard);
    };
  }, [printDoc, toast]);

  const active = DOCS.find((d) => d.id === preview);

  const doPrint = (id) => {
    setPreview(null);
    setPrintDoc(id);
  };

  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <p className="eyebrow">Menu admin</p>
          <h1>Manual Book</h1>
          <p className="lede">
            Dua poster panduan siap lihat dan siap cetak. Ukuran A4, bahasa
            sehari-hari, aman ditempel di ruang OSIS.
          </p>
        </div>
      </div>

      <SectionTitle
        title="Pilih dokumen panduan"
        desc="Lihat pratinjau dulu, lalu cetak atau simpan sebagai PDF lewat dialog cetak."
      />

      <div className="manual-grid">
        {DOCS.map((d) => (
          <Card key={d.id} className={`manual-card manual-${d.tone}`}>
            <span className="manual-icon" aria-hidden>
              {d.icon}
            </span>
            <h2>{d.title}</h2>
            <span className="manual-place">{d.place}</span>
            <p>{d.desc}</p>
            <div className="manual-actions">
              <Button variant="soft" onClick={() => setPreview(d.id)}>
                Lihat Pratinjau
              </Button>
              <Button variant="dark" onClick={() => doPrint(d.id)}>
                Print / Simpan PDF
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Card className="manual-note">
        <strong>Tips simpan PDF:</strong> saat dialog cetak terbuka, pilih
        tujuan <em>“Save as PDF”</em> di Windows, lalu simpan filenya. Hasil
        cetak sudah pas ukuran A4 tanpa potongan.
      </Card>

      {active
        ? createPortal(
            <div
              className="modal-backdrop manual-preview-backdrop"
              onClick={() => setPreview(null)}
              role="dialog"
              aria-modal="true"
              aria-label="Pratinjau manual book"
            >
              <div
                className="manual-preview"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="manual-preview-bar">
                  <div>
                    <strong>{active.title}</strong>
                    <small>A4 · 1 halaman · siap cetak</small>
                  </div>
                  <div className="manual-preview-actions">
                    <Button size="sm" variant="soft" onClick={() => setPreview(null)}>
                      Tutup
                    </Button>
                    <Button size="sm" variant="dark" onClick={() => doPrint(active.id)}>
                      Print / Simpan PDF
                    </Button>
                  </div>
                </div>

                <div
                  className="manual-preview-scroll"
                  style={{ height: `${Math.min(1123 * scale, window.innerHeight - 210)}px` }}
                >
                  <div
                    className="manual-preview-scale"
                    style={{ transform: `scale(${scale})` }}
                  >
                    <active.Doc />
                  </div>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {printDoc
        ? createPortal(
            <div className="manual-print-root printable-area">
              {printDoc === "pengguna" ? <DocPengguna /> : <DocPetugas />}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
