import React, { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";
import {
  ensureNotificationPermission,
  notificationPermission,
  notificationsSupported,
  registerServiceWorker,
  showPrintNotification,
} from "./notify.js";
import {
  Badge,
  Button,
  Card,
  Field,
  Notice,
  Progress,
  SectionTitle,
} from "./ui.jsx";
import {
  fmtDateTime,
  fmtTime,
  labelOf,
  quotaState,
  toneOf,
} from "./utils.js";
import QuickSteps from "./QuickSteps.jsx";

const KEY_STORE = "printhub.mejaKey";
const LAST_KEY = "printhub.lastRequest";

function printerBanner(printer) {
  if (!printer)
    return {
      tone: "unknown",
      title: "Menunggu status printer",
      detail: "Petugas belum mengirim laporan status dari PC utama.",
      time: null,
    };

  if (printer.status_koneksi === "online" && printer.kondisi_fisik === "ready")
    return {
      tone: "online",
      title: "Printer Utama Online — Siap Cetak",
      detail: printer.nama_printer || null,
      time: printer.last_heartbeat,
    };

  if (printer.kondisi_fisik === "error")
    return {
      tone: "warn",
      title: "Kendala Teknis pada Printer",
      detail: [printer.nama_printer, printer.status_detail || "Petugas sedang menangani kendala printer."]
        .filter(Boolean)
        .join(" · "),
      time: printer.last_heartbeat,
    };

  return {
    tone: "offline",
    title: "Printer Utama Offline",
    detail: [
      printer.nama_printer,
      printer.status_detail ||
        "Printer mati atau kabel USB terputus dari PC utama.",
    ]
      .filter(Boolean)
      .join(" · "),
    time: printer.last_heartbeat,
  };
}

export default function Pemohon({ state, toast }) {
  const { ekstra } = state;
  const printer = state.printer;
  const banner = printerBanner(printer);

  const [mejaKey, setMejaKey] = useState(
    () => sessionStorage.getItem(KEY_STORE) || ""
  );
  const [unlocked, setUnlocked] = useState(
    () => !!sessionStorage.getItem(KEY_STORE)
  );
  const [autoCheck, setAutoCheck] = useState(false);
  const [lockError, setLockError] = useState("");
  const [manual, setManual] = useState("");
  const [manualBusy, setManualBusy] = useState(false);

  const [form, setForm] = useState({
    nama: "",
    ekstra: "",
    lembar: 1,
    kertas: "A4",
    warna: "Hitam Putih",
    catatan: "",
  });
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState("");
  const [submittedId, setSubmittedId] = useState(
    () => localStorage.getItem(LAST_KEY) || null
  );
  const [perm, setPerm] = useState(() => notificationPermission());
  const lastStatus = useRef({ id: null, status: null });

  // Siapkan service worker agar notifikasi bisa tampil di status bar HP.
  useEffect(() => {
    registerServiceWorker();
    const refresh = () => setPerm(notificationPermission());
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);

  // Validasi otomatis ?key=... dari QR Code meja.
  useEffect(() => {
    if (unlocked) return;
    const urlKey = new URLSearchParams(window.location.search).get("key");
    if (!urlKey) return;

    let alive = true;
    setAutoCheck(true);
    api
      .verifyMeja(urlKey)
      .then(() => {
        if (!alive) return;
        sessionStorage.setItem(KEY_STORE, urlKey);
        setMejaKey(urlKey);
        setUnlocked(true);
        setLockError("");
      })
      .catch(() => {
        if (alive)
          setLockError(
            "Kode akses pada QR sudah tidak berlaku. Minta pengurus OSIS mencetak QR baru."
          );
      })
      .finally(() => alive && setAutoCheck(false));

    return () => {
      alive = false;
    };
  }, [unlocked]);

  function unlockManual(e) {
    e.preventDefault();
    setManualBusy(true);
    setLockError("");
    api
      .verifyMeja(manual)
      .then(() => {
        const k = manual.trim();
        sessionStorage.setItem(KEY_STORE, k);
        setMejaKey(k);
        setUnlocked(true);
        setManual("");
      })
      .catch((err) => setLockError(err.message))
      .finally(() => setManualBusy(false));
  }

  const chosen = ekstra.find((e) => e.nama === form.ekstra);
  const sisa = chosen ? Math.max(0, chosen.batasKuota - chosen.terpakai) : null;
  const quota = chosen ? quotaState(chosen.terpakai, chosen.batasKuota) : null;
  const overQuota = chosen ? Number(form.lembar || 0) > sisa : false;
  const quotaEmpty = chosen ? sisa <= 0 : false;

  const myRequest = useMemo(
    () => state.requests.find((r) => r.id === submittedId) || null,
    [state.requests, submittedId]
  );

  // Kirim notifikasi HP saat status pengajuan milik pemohon berubah.
  useEffect(() => {
    const req = myRequest;
    if (!req) {
      lastStatus.current = { id: null, status: null };
      return;
    }

    const prev = lastStatus.current;
    if (prev.id !== req.id) {
      // Pantauan pertama: jadikan status sekarang sebagai titik awal,
      // supaya tidak ada notifikasi lama saat halaman dibuka.
      lastStatus.current = { id: req.id, status: req.status };
      return;
    }
    if (prev.status === req.status) return;

    lastStatus.current = { id: req.id, status: req.status };
    // Status akhir tidak perlu notifikasi susulan.
    if (prev.status === "selesai" || prev.status === "ditolak") return;

    const fileName = req.file?.name || "dokumen Anda";
    if (req.status === "dicetak") {
      showPrintNotification({
        title: "🖨️ Dokumen Sedang Dicetak",
        body: `File ${fileName} sedang diproses oleh petugas OSIS. Bersiap mengambil hasil cetak.`,
        tag: `printhub-${req.id}-dicetak`,
      });
    } else if (req.status === "selesai") {
      showPrintNotification({
        title: "✅ Print Selesai! Silakan Diambil",
        body: `Dokumen ${fileName} (${req.lembar} lbr) sudah selesai dicetak. Ambil di meja Ruang OSIS.`,
        vibrate: [200, 100, 200],
        tag: `printhub-${req.id}-selesai`,
      });
    } else if (req.status === "ditolak") {
      showPrintNotification({
        title: "❌ Pengajuan Print Ditolak",
        body: `Alasan: ${
          req.alasanTolak || "tidak disebutkan petugas"
        }. Silakan cek kembali di meja OSIS.`,
        tag: `printhub-${req.id}-ditolak`,
      });
    }
  }, [myRequest]);

  const set = (key) => (e) => {
    const v = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: v }));
    setError("");
  };

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!file) return setError("Dokumen wajib diunggah.");
    if (overQuota)
      return setError(
        "Kuota bulanan ekstra habis/tidak mencukupi, hubungi pengurus OSIS."
      );

    const fd = new FormData();
    fd.append("key", mejaKey);
    fd.append("nama", form.nama);
    fd.append("ekstra", form.ekstra);
    fd.append("lembar", String(form.lembar));
    fd.append("kertas", form.kertas);
    fd.append("warna", form.warna);
    fd.append("catatan", form.catatan);
    fd.append("file", file);

    // Minta izin notifikasi HP tepat saat mengirim (popup muncul sekali).
    if (perm === "default") {
      const next = await ensureNotificationPermission();
      setPerm(next);
    } else {
      registerServiceWorker();
    }

    setBusy(true);
    setUploadPct(0);
    try {
      const created = await api.submit(fd, setUploadPct);
      localStorage.setItem(LAST_KEY, created.id);
      setSubmittedId(created.id);
      setForm((f) => ({ ...f, nama: "", lembar: 1, catatan: "" }));
      setFile(null);
      toast(`Pengajuan terkirim — nomor antrean ${created.kode}.`, "success");
    } catch (err) {
      if (/kode akses/i.test(err.message)) setUnlocked(false);
      setError(err.message);
    } finally {
      setBusy(false);
      setUploadPct(0);
    }
  }

  function resetCard() {
    localStorage.removeItem(LAST_KEY);
    setSubmittedId(null);
  }

  async function enableNotifications() {
    const next = await ensureNotificationPermission();
    setPerm(next);
    if (next === "granted")
      toast("Notifikasi HP aktif. Anda akan diberi tahu saat cetak selesai.", "success");
  }

  return (
    <div className="page page-form pemohon">
      <header className="pemohon-head">
        <div className="brand">
          <div className="brand-mark" aria-hidden>
            <span />
          </div>
          <div className="brand-text">
            <strong>OSIS PrintHub</strong>
            <small>Ajukan cetak dari HP · Ruang OSIS</small>
          </div>
        </div>
        <span className="pemohon-chip">Tanpa cabut-pasang kabel</span>
      </header>

      {unlocked ? (
        <div className={`printer-banner pb-${banner.tone}`}>
          <span className="pb-dot" />
          <div className="pb-text">
            <strong>{banner.title}</strong>
            {banner.detail ? <span>{banner.detail}</span> : null}
          </div>
          {banner.time ? (
            <span className="pb-time">diperbarui {fmtTime(banner.time)}</span>
          ) : null}
        </div>
      ) : null}

      {unlocked && !myRequest ? (
        <QuickSteps
          title="Gampang, cuma 3 langkah"
          steps={[
            "Pastikan file sudah PDF atau foto (JPG/PNG).",
            "Isi Nama dan pilih asal Ekstrakurikuler.",
            "Kirim, lalu tunggu notifikasi HP bunyi.",
          ]}
        />
      ) : null}

      {!unlocked ? (
        <Card className="lock-card">
          <div className="pin-icon" aria-hidden>
            🔒
          </div>
          <h1>Akses terbatas</h1>
          <p className="lock-msg">
            Silakan scan QR Code yang tertempel di meja Ruang OSIS untuk
            mengajukan print.
          </p>

          {autoCheck ? (
            <div className="lock-checking">
              <span className="spinner dark" />
              <span>Memeriksa kode akses…</span>
            </div>
          ) : null}

          {lockError ? <Notice tone="danger">{lockError}</Notice> : null}

          <div className="lock-divider">
            <span>Kamera HP bermasalah?</span>
          </div>

          <form onSubmit={unlockManual} className="pin-form">
            <input
              className="input pin-input lock-input"
              value={manual}
              onChange={(e) => {
                setManual(e.target.value);
                setLockError("");
              }}
              placeholder="ketik kode akses"
              autoComplete="off"
              aria-label="Kode akses meja"
            />
            <Button type="submit" loading={manualBusy} disabled={!manual.trim()}>
              Buka Form
            </Button>
          </form>
          <p className="pin-foot">
            Kode akses tertera pada poster di meja Ruang OSIS.
          </p>

          <a className="admin-shortcut" href="/admin">
            Petugas Piket / Admin PC Utama? Masuk di sini →
          </a>
        </Card>
      ) : myRequest ? (
        <Card className="ticket" pad={false}>
          <div className="ticket-head">
            <div>
              <span className="ticket-label">Nomor antrean kamu</span>
              <span className="ticket-code">{myRequest.kode}</span>
            </div>
            <Badge tone={toneOf(myRequest.status)}>
              {labelOf(myRequest.status)}
            </Badge>
          </div>

          <div className="ticket-body">
            <div className="ticket-grid">
              <div>
                <span className="k">Nama</span>
                <span className="v">{myRequest.nama}</span>
              </div>
              <div>
                <span className="k">Ekstra</span>
                <span className="v">{myRequest.ekstra}</span>
              </div>
              <div>
                <span className="k">File</span>
                <span className="v">{myRequest.file?.name || "-"}</span>
              </div>
              <div>
                <span className="k">Spesifikasi</span>
                <span className="v">
                  {myRequest.lembar} lbr · {myRequest.kertas} · {myRequest.warna}
                </span>
              </div>
              <div>
                <span className="k">Masuk</span>
                <span className="v">{fmtDateTime(myRequest.createdAt)}</span>
              </div>
              <div>
                <span className="k">Petugas</span>
                <span className="v">{myRequest.petugas || "Belum diproses"}</span>
              </div>
            </div>

            {myRequest.catatan ? (
              <p className="ticket-note">“{myRequest.catatan}”</p>
            ) : null}

            {myRequest.status === "ditolak" ? (
              <Notice tone="danger">
                <strong>Ditolak.</strong>{" "}
                {myRequest.alasanTolak ||
                  "Hubungi pengurus OSIS untuk info lebih lanjut."}
              </Notice>
            ) : null}

            <div className="ticket-steps">
              {["menunggu", "dicetak", "selesai"].map((s) => {
                const order = ["menunggu", "dicetak", "selesai"];
                const active =
                  myRequest.status !== "ditolak" &&
                  order.indexOf(myRequest.status) >= order.indexOf(s);
                return (
                  <div key={s} className={`step ${active ? "step-on" : ""}`}>
                    <span className="step-dot" />
                    <span>{labelOf(s)}</span>
                  </div>
                );
              })}
            </div>

            <div className={`notif-note ${perm === "granted" ? "is-on" : ""}`}>
              {perm === "granted" ? (
                <span>
                  🔔 Notifikasi aktif — Anda akan diberitahu otomatis saat
                  selesai dicetak.
                </span>
              ) : perm === "unsupported" ? (
                <span>
                  Browser ini belum mendukung notifikasi HP. Status tetap
                  diperbarui otomatis di halaman ini.
                </span>
              ) : (
                <>
                  <span>
                    {perm === "denied"
                      ? "Notifikasi diblokir di pengaturan browser. Izinkan lewat ikon gembok di address bar."
                      : "Nyalakan notifikasi agar HP berbunyi saat dokumen selesai dicetak."}
                  </span>
                  <button
                    type="button"
                    className="notif-btn"
                    onClick={enableNotifications}
                    disabled={!notificationsSupported()}
                  >
                    Aktifkan Notifikasi HP
                  </button>
                </>
              )}
            </div>

            <p className="ticket-hint">
              Status diperbarui otomatis. Halaman ini hanya menampilkan
              pengajuan milikmu.
            </p>

            <div className="ticket-actions">
              <Button variant="ghost" onClick={resetCard}>
                Buat pengajuan lain
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <form onSubmit={submit} className="form-card glass card-pad">
          <SectionTitle
            title="Detail pengajuan"
            desc="Isi data dengan benar agar petugas tidak salah cetak."
            right={<span className="pill-soft">{ekstra.length} ekstra terdaftar</span>}
          />

          <div className="form-grid">
            <Field label="Nama Penanggung Jawab">
              <input
                className="input"
                value={form.nama}
                onChange={set("nama")}
                placeholder="Contoh: Rani Puspita"
                required
              />
            </Field>

            <Field label="Asal Ekstra / Divisi">
              <select
                className="input"
                value={form.ekstra}
                onChange={set("ekstra")}
                required
              >
                <option value="">Pilih ekstrakurikuler…</option>
                {ekstra.map((e) => (
                  <option key={e.id} value={e.nama}>
                    {e.nama}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {chosen ? (
            <div className={`quota-box quota-${quota.tone}`}>
              <div className="quota-row">
                <span>
                  Sisa kuota <strong>{chosen.nama}</strong> bulan ini:{" "}
                  <strong>
                    {sisa} / {chosen.batasKuota} lembar
                  </strong>
                </span>
                <span className="quota-percent">{quota.percent}% terpakai</span>
              </div>
              <Progress percent={quota.percent} tone={quota.tone} slim />
            </div>
          ) : null}

          <Field
            label="Dokumen"
            hint="PDF, JPG, atau PNG · maksimal 15 MB. Gunakan format PDF atau Gambar (JPG/PNG) agar bisa langsung dicetak otomatis tanpa berantakan."
          >
            <div
              className={`drop ${drag ? "drop-on" : ""} ${
                file ? "drop-filled" : ""
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (busy) return;
                const f = e.dataTransfer.files?.[0];
                if (!f) return;
                if (!/^(application\/pdf|image\/(jpeg|png))$/.test(f.type || "") &&
                    !/\.(pdf|jpe?g|png)$/i.test(f.name || ""))
                  return setError("Format file harus PDF, JPG, atau PNG.");
                setError("");
                setFile(f);
              }}
            >
              <input
                id="file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  if (
                    f &&
                    !/^(application\/pdf|image\/(jpeg|png))$/.test(f.type || "") &&
                    !/\.(pdf|jpe?g|png)$/i.test(f.name || "")
                  ) {
                    e.target.value = "";
                    setFile(null);
                    setError("Format file harus PDF, JPG, atau PNG.");
                    return;
                  }
                  setError("");
                  setFile(f);
                }}
              />
              <label htmlFor="file-input" className="drop-label">
                <span className="drop-icon" aria-hidden>
                  {file ? "✓" : "↑"}
                </span>
                <span className="drop-text">
                  {file ? (
                    <>
                      <strong>{file.name}</strong>
                      <small>
                        {Math.max(1, Math.round(file.size / 1024))} KB · klik
                        untuk ganti
                      </small>
                    </>
                  ) : (
                    <>
                      <strong>Pilih file atau tarik ke sini</strong>
                      <small>PDF / JPG / PNG · maksimal 15 MB</small>
                    </>
                  )}
                </span>
              </label>
            </div>
          </Field>

          <div className="form-grid form-grid-3">
            <Field label="Estimasi Lembar / Rangkap">
              <input
                className="input"
                type="number"
                min={1}
                max={999}
                value={form.lembar}
                onChange={set("lembar")}
              />
            </Field>
            <Field label="Ukuran Kertas">
              <div className="seg">
                {["A4", "F4"].map((k) => (
                  <button
                    type="button"
                    key={k}
                    className={`seg-item ${form.kertas === k ? "seg-on" : ""}`}
                    onClick={() => set("kertas")(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Mode Warna">
              <div className="seg">
                {["Hitam Putih", "Full Warna"].map((w) => (
                  <button
                    type="button"
                    key={w}
                    className={`seg-item ${form.warna === w ? "seg-on" : ""}`}
                    onClick={() => set("warna")(w)}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </Field>
          </div>

          <Field label="Keperluan / Catatan Tambahan">
            <textarea
              className="input"
              rows={3}
              value={form.catatan}
              onChange={set("catatan")}
              placeholder="Contoh: Proposal Lomba, print rangkap 2."
            />
          </Field>

          {quotaEmpty ? (
            <Notice tone="danger">
              Kuota bulanan ekstra habis/tidak mencukupi, hubungi pengurus OSIS.
            </Notice>
          ) : overQuota ? (
            <Notice tone="danger">
              Estimasi {form.lembar} lembar melebihi sisa kuota ({sisa} lembar).
              Kuota bulanan ekstra habis/tidak mencukupi, hubungi pengurus OSIS.
            </Notice>
          ) : null}

          {error ? <Notice tone="danger">{error}</Notice> : null}

          {busy ? (
            <div className="upload-progress">
              <div className="quota-row">
                <span>Mengunggah dokumen…</span>
                <span className="quota-percent">{uploadPct}%</span>
              </div>
              <Progress percent={uploadPct} tone="print" slim />
            </div>
          ) : null}

          <div className="form-actions">
            <p className="form-foot">
              Dengan mengirim, dokumen masuk antrean petugas piket hari ini.
            </p>
            <Button
              type="submit"
              loading={busy}
              disabled={busy || overQuota || quotaEmpty || !form.ekstra || !form.nama}
            >
              {busy ? `Mengunggah… ${uploadPct}%` : "Kirim Pengajuan"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
