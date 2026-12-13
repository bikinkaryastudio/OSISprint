import React, { useState } from "react";
import { api, fileUrl } from "./api.js";
import { isDesktopApp, printViaDesktop } from "./desktop.js";
import { printDocument } from "./printDocument.js";
import { Button, Card, Field, Notice, Progress } from "./ui.jsx";
import { fmtTime } from "./utils.js";
import QuickSteps from "./QuickSteps.jsx";

const UMUM = "Umum / Kelas";

const EMPTY = {
  nama: "",
  nis: "",
  kelas: "",
  ekstra: "",
  keperluan: "",
  lembar: 1,
  kertas: "A4",
  warna: "Hitam Putih",
};

/**
 * Jalur 2: Cetak Mandiri (Buku Tamu).
 * Dipakai siapa saja di PC utama saat petugas piket tidak ada. Tidak memakai
 * PIN, tidak membuka dashboard, dan langsung mencetak dokumen yang diunggah.
 */
export default function GuestPrint({ state, toast }) {
  const { ekstra } = state;
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [done, setDone] = useState(null);

  const set = (key) => (e) => {
    const v = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: v }));
    setError("");
  };

  function pilihFile(f) {
    setError("");
    if (!f) return setFile(null);
    if (
      !/^(application\/pdf|image\/(jpeg|png))$/.test(f.type || "") &&
      !/\.(pdf|jpe?g|png)$/i.test(f.name || "")
    ) {
      setFile(null);
      return setError("Format file harus PDF, JPG, atau PNG.");
    }
    if (f.size > 15 * 1024 * 1024) {
      setFile(null);
      return setError("Ukuran file terlalu besar. Maksimal 15 MB.");
    }
    setFile(f);
  }

  async function cetak(rec) {
    const url = new URL(fileUrl(rec.file.storedName), window.location.origin).href;
    setPrinting(true);
    try {
      if (isDesktopApp()) {
        const res = await printViaDesktop(url);
        if (!res.ok)
          toast(
            res.error || "Gagal mencetak. Periksa koneksi kabel USB printer.",
            "danger"
          );
      } else {
        const ok = await printDocument({
          url,
          type: rec.file.type,
          name: rec.file.name,
        });
        if (!ok)
          toast(
            "Gagal menyiapkan dokumen untuk dicetak. Coba muat ulang halaman.",
            "danger"
          );
      }
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setPrinting(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!form.nama.trim()) return setError("Nama lengkap wajib diisi.");
    if (!/^\d{3,20}$/.test(form.nis))
      return setError("NIS wajib berupa angka (3–20 digit).");
    if (!form.kelas.trim())
      return setError("Kelas wajib diisi — contoh: XI DKV 2.");
    if (!form.ekstra)
      return setError("Pilih asal ekstrakurikuler, panitia, atau umum.");
    if (!form.keperluan.trim())
      return setError("Keperluan cetak wajib diisi.");
    if (!file) return setError("Dokumen PDF / JPG / PNG wajib diunggah.");

    const fd = new FormData();
    fd.append("nama", form.nama.trim());
    fd.append("nis", form.nis);
    fd.append("kelas", form.kelas.trim());
    fd.append("ekstra", form.ekstra);
    fd.append("keperluan", form.keperluan.trim());
    fd.append("lembar", String(form.lembar));
    fd.append("kertas", form.kertas);
    fd.append("warna", form.warna);
    fd.append("file", file);

    setBusy(true);
    setPct(0);
    try {
      const rec = await api.guestPrint(fd, setPct);
      setForm(EMPTY);
      setFile(null);
      setDone(rec);
      cetak(rec);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setPct(0);
    }
  }

  if (done) {
    return (
      <Card className="guest-done">
        <div className="guest-done-icon" aria-hidden>
          ✅
        </div>
        <h2>Terima kasih, pemakaian printer sudah tercatat di Buku Tamu OSIS</h2>
        <p className="guest-done-sub">
          {printing
            ? "Mengirim dokumen ke printer…"
            : "Periksa hasil cetak di baki printer sebelum meninggalkan meja."}
        </p>

        <div className="guest-summary">
          <div>
            <span>Nomor bukti</span>
            <strong>{done.kode}</strong>
          </div>
          <div>
            <span>Nama</span>
            <strong>{done.nama}</strong>
          </div>
          <div>
            <span>NIS / Kelas</span>
            <strong>
              {done.nis} · {done.kelas}
            </strong>
          </div>
          <div>
            <span>Ekstra / Umum</span>
            <strong>{done.ekstra}</strong>
          </div>
          <div>
            <span>Keperluan</span>
            <strong>{done.keperluan}</strong>
          </div>
          <div>
            <span>Jam cetak</span>
            <strong>
              {fmtTime(done.finishedAt)} · {done.lembar} lbr · {done.kertas}
            </strong>
          </div>
        </div>

        <Button
          className="guest-done-btn"
          loading={printing}
          onClick={() => setDone(null)}
        >
          Selesai / Kembali
        </Button>
      </Card>
    );
  }

  return (
    <form className="shift-form guest-form" onSubmit={submit}>
      <QuickSteps
        title="Panduan cepat cetak mandiri"
        steps={[
          "Isi Buku Tamu terlebih dahulu (nama, NIS, kelas, keperluan).",
          "Upload file PDF, JPG, atau PNG yang mau dicetak.",
          "Klik Cetak — dokumen langsung keluar di printer.",
        ]}
      />

      <div className="guest-hint">
        Isi buku tamu ini bila petugas piket tidak berada di tempat. Tidak perlu
        PIN — dokumen langsung dicetak dari PC utama dan tercatat di logbook.
      </div>

      <Field label="Nama Lengkap" tight>
        <input
          className="input"
          value={form.nama}
          maxLength={80}
          placeholder="Nama lengkap Anda"
          onChange={set("nama")}
          required
        />
      </Field>

      <div className="shift-form-row">
        <Field label="NIS" tight>
          <input
            className="input"
            inputMode="numeric"
            value={form.nis}
            maxLength={20}
            placeholder="12345"
            onChange={(e) => set("nis")(e.target.value.replace(/\D/g, ""))}
            required
          />
        </Field>
        <Field label="Kelas" tight>
          <input
            className="input"
            value={form.kelas}
            maxLength={20}
            placeholder="XI DKV 2"
            onChange={set("kelas")}
            required
          />
        </Field>
      </div>

      <Field label="Asal Ekstrakurikuler / Panitia / Umum" tight>
        <select
          className="input"
          value={form.ekstra}
          onChange={set("ekstra")}
          required
        >
          <option value="">— Pilih asal —</option>
          {ekstra.map((e) => (
            <option key={e.id} value={e.nama}>
              {e.nama}
            </option>
          ))}
          <option value={UMUM}>{UMUM}</option>
        </select>
      </Field>

      <Field label="Keperluan Cetak" tight>
        <textarea
          className="input"
          rows={2}
          maxLength={200}
          value={form.keperluan}
          placeholder="Contoh: Print surat izin kegiatan"
          onChange={set("keperluan")}
          required
        />
      </Field>

      <Field
        label="Dokumen PDF / JPG / PNG"
        hint="Maksimal 15 MB. File dicetak langsung dari PC ini."
        tight
      >
        <input
          className="input file-input"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          disabled={busy}
          onChange={(e) => pilihFile(e.target.files?.[0] || null)}
        />
        {file ? (
          <span className="guest-file">
            {file.name} · {Math.max(1, Math.round(file.size / 1024))} KB
          </span>
        ) : null}
      </Field>

      <div className="shift-form-row">
        <Field label="Jumlah Lembar" tight>
          <input
            className="input"
            type="number"
            min={1}
            max={999}
            value={form.lembar}
            onChange={(e) => set("lembar")(e.target.value)}
          />
        </Field>
        <Field label="Kertas" tight>
          <select className="input" value={form.kertas} onChange={set("kertas")}>
            <option>A4</option>
            <option>F4</option>
          </select>
        </Field>
        <Field label="Warna" tight>
          <select className="input" value={form.warna} onChange={set("warna")}>
            <option>Hitam Putih</option>
            <option>Full Warna</option>
          </select>
        </Field>
      </div>

      {busy ? (
        <div className="upload-progress">
          <div className="quota-row">
            <span>Mengunggah & mencatat buku tamu…</span>
            <span className="quota-percent">{pct}%</span>
          </div>
          <Progress percent={pct} tone="print" slim />
        </div>
      ) : null}

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Button type="submit" loading={busy} disabled={busy}>
        Simpan Buku Tamu & Cetak Sekarang
      </Button>
    </form>
  );
}
