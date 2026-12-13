import React from "react";

function Step({ icon, text }) {
  return (
    <div className="mb-step">
      <span className="mb-ico" aria-hidden>
        {icon}
      </span>
      <span className="mb-step-text">{text}</span>
    </div>
  );
}

function Flow({ tone, label, title, steps }) {
  return (
    <section className={`mb-flow mb-${tone}`}>
      <div className="mb-flow-head">
        <span className="mb-tag">{label}</span>
        <h3>{title}</h3>
      </div>
      <div className="mb-steps">
        {steps.map((s, i) => (
          <React.Fragment key={i}>
            <div className="mb-step-wrap">
              <span className="mb-num" aria-hidden>
                {i + 1}
              </span>
              <Step {...s} />
            </div>
            {i < steps.length - 1 ? (
              <span className="mb-arrow" aria-hidden>
                ➜
              </span>
            ) : null}
          </React.Fragment>
        ))}
      </div>
    </section>
  );
}

/** Dokumen 1 — poster meja untuk pengunjung / ekstrakurikuler. */
export function DocPengguna() {
  return (
    <div className="mb-page">
      <div className="mb-brand">
        <span className="mb-logo" aria-hidden>
          ▣
        </span>
        <div>
          <strong>OSIS PrintHub</strong>
          <small>Ruang OSIS · SMK Negeri 1 Kendal</small>
        </div>
      </div>

      <h1 className="mb-title">
        CARA PRINT GRATIS DI RUANG OSIS
        <span>(TANPA COLOK KABEL)</span>
      </h1>
      <p className="mb-lede">
        Cetak dari HP atau dari PC ruang OSIS. Pilih jalur sesuai keadaan.
      </p>

      <Flow
        tone="a"
        label="JALUR A"
        title="Ada petugas piket — pakai HP kamu"
        steps={[
          { icon: "📷", text: "Scan QR Code yang tertempel di meja OSIS" },
          { icon: "📄", text: "Siapkan file: PDF, JPG, atau PNG (maks 15 MB)" },
          { icon: "✍️", text: "Isi Nama, Kelas, dan asal Ekstrakurikuler" },
          { icon: "🔔", text: "Klik Kirim, lalu duduk tunggu notifikasi HP bunyi" },
        ]}
      />

      <Flow
        tone="b"
        label="JALUR B"
        title="Ruang OSIS kosong — pakai PC utama"
        steps={[
          { icon: "🖥️", text: 'Klik tab "Cetak Mandiri (Buku Tamu)" di layar PC' },
          { icon: "🧾", text: "Isi Nama, NIS, Kelas, dan Keperluan cetak" },
          { icon: "📤", text: "Upload file PDF atau foto dokumen" },
          { icon: "🖨️", text: "Klik Cetak — kertas langsung keluar" },
        ]}
      />

      <div className="mb-rules">
        <strong>Info penting</strong>
        <ul>
          <li>Wajib format PDF, JPG, atau PNG. File lain tidak bisa dicetak.</li>
          <li>Jangan mencabut kabel printer. Biarkan petugas yang mengatur.</li>
          <li>Ambil hasil cetak di meja OSIS. Jangan tinggalkan sampah kertas.</li>
        </ul>
      </div>

      <p className="mb-foot">
        Ada kendala? Tanya petugas piket OSIS. Kami siap bantu. 🙌
      </p>
    </div>
  );
}

/** Dokumen 2 — panduan untuk petugas piket di dekat PC utama. */
export function DocPetugas() {
  return (
    <div className="mb-page">
      <div className="mb-brand">
        <span className="mb-logo" aria-hidden>
          ▣
        </span>
        <div>
          <strong>OSIS PrintHub</strong>
          <small>Panel Petugas · PC Utama Ruang OSIS</small>
        </div>
      </div>

      <h1 className="mb-title">
        PANDUAN PETUGAS PIKET OSIS
        <span>(TEMPEL DI DEKAT MONITOR PC UTAMA)</span>
      </h1>
      <p className="mb-lede">
        Tiga hal saja: mulai piket, proses antrean, lalu kunci sebelum masuk
        kelas.
      </p>

      <Flow
        tone="a"
        label="LANGKAH 1"
        title="Mulai piket"
        steps={[
          { icon: "💻", text: "Buka halaman OSIS PrintHub Admin di PC utama" },
          { icon: "👤", text: "Pilih namamu di daftar pengurus" },
          { icon: "🔑", text: "Masukkan PIN OSIS (bawaan: 2000)" },
        ]}
      />

      <Flow
        tone="b"
        label="LANGKAH 2"
        title="Proses antrean masuk"
        steps={[
          { icon: "🟢", text: "Pastikan indikator printer hijau: Siap Cetak" },
          { icon: "🔔", text: "Tunggu notifikasi antrean dari HP siswa" },
          { icon: "🖨️", text: 'Klik 1x "Print Sekarang" — langsung cetak, tanpa download' },
        ]}
      />

      <div className="mb-rules mb-rules-warn">
        <strong>Wajib sebelum meninggalkan meja</strong>
        <ul>
          <li>
            Tiba-tiba dipanggil masuk kelas? Klik{" "}
            <b>“Kunci &amp; Akhiri Shift”</b> di banner paling atas.
          </li>
          <li>
            Lupa mengunci? Dashboard terkunci otomatis setelah{" "}
            <b>3 menit tanpa aktivitas</b> dan jam keluar tetap tercatat.
          </li>
          <li>
            Pengunjung datang saat petugas tidak ada? Klik{" "}
            <b>“Petugas Sudah Pergi?”</b> untuk membuka Buku Tamu tanpa PIN.
          </li>
        </ul>
      </div>

      <p className="mb-foot">
        Sudah selesai? Tekan “Kunci &amp; Akhiri Shift”. Terima kasih sudah
        menjaga ruang OSIS. 🙌
      </p>
    </div>
  );
}
