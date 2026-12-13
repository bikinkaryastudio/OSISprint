import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "./api.js";
import { isDesktopApp, useUsbPrinterStatus } from "./desktop.js";
import { Badge, Button, Card, Field, Notice } from "./ui.jsx";
import { fmtSize, fmtTime } from "./utils.js";
import Dashboard from "./tabs/Dashboard.jsx";
import Riwayat from "./tabs/Riwayat.jsx";
import Pengaturan from "./tabs/Pengaturan.jsx";
import LogAkses from "./tabs/LogAkses.jsx";
import QrMejaModal from "./QrMeja.jsx";
import ManualBook from "./tabs/ManualBook.jsx";
import Tour from "./Tour.jsx";
import GuestPrint from "./GuestPrint.jsx";
import Poster from "./Poster.jsx";
import { pemohonOrigin } from "./hostRouting.js";

const PIN_STORE = "printhub.adminPin";
const SHIFT_KEY = "printhub.shift";
const HEARTBEAT_MS = 15000;
const IDLE_MS = 3 * 60 * 1000; // 3 menit tanpa aktivitas
const IDLE_WARN_SECONDS = 15;

const MENU = [
  { id: "antrean", label: "Antrean Live & Direct Print", icon: "▤" },
  { id: "logbook", label: "Logbook & Rekap Kuota", icon: "◫" },
  { id: "akses", label: "Log Akses Dashboard", icon: "🗝" },
  { id: "sistem", label: "Pengaturan Sistem", icon: "⚙" },
  { id: "manual", label: "Manual Book", icon: "📖" },
];

const TOUR_FLAG = "printhub.tour.admin";
const TOUR_STEPS = [
  {
    selector: ".session-banner",
    title: "Status piketmu ada di sini",
    text: "Ini identitas piket yang sedang aktif. Kalau tiba-tiba dipanggil masuk kelas, klik “Kunci & Akhiri Shift”. Kalau ditinggal 3 menit, sesi terkunci sendiri.",
  },
  {
    selector: ".printer-chip-wrap",
    title: "Cek printer dulu, ya",
    text: "Pastikan lampu indikator ini hijau, alias “Siap Cetak”. Kalau hijau, dokumen langsung keluar di printer EPSON tanpa ribet.",
  },
  {
    selector: ".queue-card",
    fallback: ".page-wide",
    title: "Antrean dari HP anak ekstra",
    text: "Dokumen dari HP anak ekstra muncul otomatis di sini. Cukup klik sekali “Print Sekarang”, kertas langsung keluar tanpa perlu download file.",
  },
  {
    selector: ".qr-btn",
    title: "QR meja & panduan cetak",
    text: "Tombol ini untuk mencetak QR Code meja dan panduan pemakaian, lalu tempel di Ruang OSIS. Panduan lengkap ada juga di menu Manual Book.",
  },
];

const EMPTY_FORM = { nama: "", nis: "", kelas: "", alasan: "", pin: "" };

function readShift() {
  try {
    return JSON.parse(sessionStorage.getItem(SHIFT_KEY) || "null");
  } catch {
    return null;
  }
}

/** Identitas yang dicatat pada logbook dokumen. */
function petugasLabel(shift) {
  if (!shift) return "";
  return shift.nama;
}

/** Label dropdown check-in: "NAMA — KELAS (JABATAN)". */
function labelPetugas(p) {
  return [
    p.nama,
    p.kelas ? `— ${p.kelas}` : "",
    p.jabatan && p.jabatan !== "-" ? `(${p.jabatan})` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function printerState(p) {
  if (!p)
    return {
      tone: "unknown",
      label: "Status printer belum tersedia",
      sub: "Jalankan watcher di PC utama",
    };
  if (p.status_koneksi === "online" && p.kondisi_fisik === "ready")
    return { tone: "online", label: "Printer Online", sub: "Siap cetak" };
  if (p.kondisi_fisik === "error")
    return { tone: "warn", label: "Kendala Teknis", sub: p.status_detail || "Periksa printer" };
  return { tone: "offline", label: "Printer Offline", sub: p.status_detail || "Cek kabel USB" };
}

/** Peringatan bila pemakaian Cetak Mandiri sudah 80% dari batas per jam. */
function guestCapWarnings(usage) {
  if (!usage) return [];
  const pct = (v, cap) => (cap > 0 ? Math.round((v / cap) * 100) : 0);
  const list = [];

  const ipPct = pct(usage.ip.prints, usage.ip.printCap);
  if (ipPct >= 80)
    list.push({
      key: "ip",
      reached: ipPct >= 100,
      text: `Jaringan sekolah: ${usage.ip.prints} dari ${usage.ip.printCap} kiriman per jam (${ipPct}%).`,
    });

  const globalPct = pct(usage.global.prints, usage.global.printCap);
  if (globalPct >= 80)
    list.push({
      key: "global",
      reached: globalPct >= 100,
      text: `Semua jaringan: ${usage.global.prints} dari ${usage.global.printCap} kiriman per jam (${globalPct}%).`,
    });

  const bytesPct = pct(usage.ip.bytes, usage.ip.bytesCap);
  if (bytesPct >= 80)
    list.push({
      key: "bytes",
      reached: bytesPct >= 100,
      text: `Total ukuran file: ${fmtSize(usage.ip.bytes)} dari ${fmtSize(
        usage.ip.bytesCap
      )} per jam (${bytesPct}%).`,
    });

  return list;
}

export default function Admin({ state, toast }) {
  const [pin, setPin] = useState(() => sessionStorage.getItem(PIN_STORE) || "");
  const [shift, setShift] = useState(readShift);
  const [unlocked, setUnlocked] = useState(
    () => !!(readShift() && sessionStorage.getItem(PIN_STORE))
  );

  const [mode, setMode] = useState("piket");
  const [superMode, setSuperMode] = useState(false);
  const [superPin, setSuperPin] = useState("");
  const [superBusy, setSuperBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [petugasQuery, setPetugasQuery] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [endingShift, setEndingShift] = useState(false);

  const [menu, setMenu] = useState("antrean");
  const [tourOpen, setTourOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [printerMenu, setPrinterMenu] = useState(false);
  const [namaDraft, setNamaDraft] = useState("");
  const [savingNama, setSavingNama] = useState(false);
  const [statusBusy, setStatusBusy] = useState("");

  const [hbAt, setHbAt] = useState(null);
  const [hbError, setHbError] = useState(false);
  const [tick, setTick] = useState(0);
  const [guestUsage, setGuestUsage] = useState(null);

  const kunciMeja = state.settings.kunciMeja;
  const namaPrinter = state.printer?.nama_printer || "";
  const isSuper = shift?.tipe === "SUPER_ADMIN";
  const desktop = isDesktopApp();

  // Status printer USB di PC ini, dikirim main.js tiap 10 detik.
  const usbPrinter = useUsbPrinterStatus();

  const auth = useMemo(
    () => ({ pin, token: shift?.token || "" }),
    [pin, shift]
  );

  // QR & poster selalu mengarah ke halaman pemohon, bukan subdomain admin.
  const mejaUrl = useMemo(
    () => `${pemohonOrigin()}/?key=${encodeURIComponent(kunciMeja)}`,
    [kunciMeja]
  );

  // Isi ulang input nama printer saat panel ditutup / nama berubah dari server.
  useEffect(() => {
    if (!printerMenu) setNamaDraft(namaPrinter);
  }, [namaPrinter, printerMenu]);

  // Sinyal hidup PC utama setiap 15 detik.
  useEffect(() => {
    if (!unlocked) return;
    let alive = true;

    const ping = () =>
      api
        .heartbeat(auth)
        .then(() => {
          if (!alive) return;
          setHbAt(Date.now());
          setHbError(false);
        })
        .catch(() => alive && setHbError(true));

    ping();
    const id = setInterval(ping, HEARTBEAT_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [unlocked, auth]);

  // Pantau pemakaian Cetak Mandiri agar petugas tahu sebelum batas tercapai.
  useEffect(() => {
    if (!unlocked) return;
    let alive = true;

    const load = () =>
      api
        .guestUsage(auth)
        .then((res) => alive && setGuestUsage(res))
        .catch(() => {});

    load();
    const id = setInterval(load, 30000);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [unlocked, auth]);

  // Penanda waktu relatif pada chip heartbeat.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, []);

  /* ---------------------------------------- kunci otomatis sesi piket */
  // Pantau aktivitas pengguna di dashboard. Diam 3 menit → hitung mundur
  // 15 detik → sesi piket ditutup otomatis dan jam keluar tercatat.
  const idleRef = useRef({ last: Date.now(), prompted: false });
  const [idlePrompt, setIdlePrompt] = useState(false);
  const [idleCount, setIdleCount] = useState(IDLE_WARN_SECONDS);

  useEffect(() => {
    if (!unlocked || !shift || shift.tipe === "SUPER_ADMIN") return;
    idleRef.current = { last: Date.now(), prompted: false };
    setIdlePrompt(false);

    const mark = () => {
      idleRef.current.last = Date.now();
    };
    const events = [
      "mousemove",
      "mousedown",
      "pointerdown",
      "keydown",
      "touchstart",
      "scroll",
      "wheel",
    ];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));

    const timer = setInterval(() => {
      if (idleRef.current.prompted) return;
      if (Date.now() - idleRef.current.last >= IDLE_MS) {
        idleRef.current.prompted = true;
        setIdleCount(IDLE_WARN_SECONDS);
        setIdlePrompt(true);
      }
    }, 5000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, mark));
      clearInterval(timer);
    };
  }, [unlocked, shift]);

  useEffect(() => {
    if (!idlePrompt) return;
    if (idleCount <= 0) {
      let alive = true;
      (async () => {
        const ok = await endShift({ confirm: false, auto: true });
        if (!alive) return;
        if (!ok) {
          // Gagal menyimpan jam keluar: jangan hapus sesi, ulangi pantauan.
          idleRef.current = { last: Date.now(), prompted: false };
          setIdlePrompt(false);
          setIdleCount(IDLE_WARN_SECONDS);
        }
      })();
      return () => {
        alive = false;
      };
    }
    const t = setTimeout(() => setIdleCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [idlePrompt, idleCount]);

  function stayActive() {
    idleRef.current = { last: Date.now(), prompted: false };
    setIdleCount(IDLE_WARN_SECONDS);
    setIdlePrompt(false);
  }

  // Tur panduan otomatis sekali per perangkat, setelah petugas berhasil masuk.
  useEffect(() => {
    if (!unlocked || !shift) return;
    if (localStorage.getItem(TOUR_FLAG)) return;
    const t = setTimeout(() => setTourOpen(true), 900);
    return () => clearTimeout(t);
  }, [unlocked, shift]);

  const closeTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_FLAG, "1");
    } catch {
      /* localStorage penuh / diblokir: tur tetap bisa diputar manual */
    }
  };

  // Filter cepat daftar pengurus di dropdown check-in.
  const petugasCari = petugasQuery.trim().toLowerCase();
  const petugasList = useMemo(
    () =>
      state.petugas.filter(
        (p) =>
          !petugasCari ||
          `${p.nama} ${p.kelas || ""} ${p.jabatan || ""}`
            .toLowerCase()
            .includes(petugasCari)
      ),
    [state.petugas, petugasCari]
  );

  function updateForm(patch) {
    setForm((f) => ({ ...f, ...patch }));
    setLoginError("");
  }

  function pilihPetugas(nama) {
    const p = state.petugas.find((x) => x.nama === nama);
    updateForm({
      nama: p?.nama || "",
      nis: p?.nis || "",
      kelas: p?.kelas || "",
    });
    setPetugasQuery("");
  }

  async function checkIn(e) {
    e.preventDefault();
    setLoginError("");

    const tipe = "UTAMA";
    const nama = form.nama.trim();
    const nis = form.nis.trim();
    const kelas = form.kelas.trim();

    if (!nama) return setLoginError("Pilih nama petugas piket terlebih dahulu.");
    if (!/^\d{3,20}$/.test(nis))
      return setLoginError("NIS wajib berupa angka (3–20 digit).");
    if (!kelas) return setLoginError("Kelas wajib diisi — mis. XI DKV 2.");
    if (form.pin.length < 4)
      return setLoginError("PIN Pengurus OSIS wajib diisi.");

    setLoginBusy(true);
    try {
      const res = await api.accessLogin({
        tipe,
        pin: form.pin,
        nama,
        nis,
        kelas,
      });

      const session = {
        id: res.log.id,
        token: res.token,
        tipe,
        nama: res.log.namaPetugas,
        nis: res.log.nis,
        kelas: res.log.kelas,
        waktuMasuk: res.log.waktuMasuk,
      };

      sessionStorage.setItem(PIN_STORE, form.pin);
      sessionStorage.setItem(SHIFT_KEY, JSON.stringify(session));
      setPin(form.pin);
      setShift(session);
      setUnlocked(true);
      setForm(EMPTY_FORM);
      setLoginError("");

      toast(
        `Selamat bertugas, ${nama}. Shift dimulai ${fmtTime(session.waktuMasuk)}.`,
        "success"
      );
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoginBusy(false);
    }
  }

  async function superLogin(e) {
    e.preventDefault();
    setLoginError("");
    if (superPin.length < 4)
      return setLoginError("Master PIN Super Admin minimal 4 angka.");

    setSuperBusy(true);
    try {
      const res = await api.accessLogin({ tipe: "SUPER_ADMIN", pin: superPin });
      const session = {
        id: res.log.id,
        token: res.token,
        tipe: "SUPER_ADMIN",
        nama: res.log.namaPetugas,
        nis: "",
        kelas: "Developer",
        waktuMasuk: res.log.waktuMasuk,
      };

      sessionStorage.setItem(PIN_STORE, superPin);
      sessionStorage.setItem(SHIFT_KEY, JSON.stringify(session));
      setPin(superPin);
      setShift(session);
      setUnlocked(true);
      setSuperPin("");
      setSuperMode(false);
      setForm(EMPTY_FORM);
      setLoginError("");

      toast("Super Admin masuk. Akses penuh dashboard aktif.", "success");
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setSuperBusy(false);
    }
  }

  /** Hapus transaksi uji coba & log piket. Khusus sesi Super Admin. */
  async function resetDataUji() {
    if (resetText.trim() !== "RESET") return;

    setResetBusy(true);
    try {
      const res = await api.superReset(auth);
      toast(
        `${res.deletedRequests || 0} pengajuan uji dihapus. Kuota ekstra dan log piket sudah direset.`,
        "success"
      );
      setResetOpen(false);
      setResetText("");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setResetBusy(false);
    }
  }

  /**
   * Tutup sesi piket dan catat waktu_keluar.
   * Mengembalikan true hanya bila server berhasil menyimpan jam keluar.
   * `auto` dipakai oleh kunci otomatis, `quiet` menyembunyikan toast biasa.
   */
  async function endShift(opts = {}) {
    if (!shift || endingShift) return false;
    if (
      opts.confirm !== false &&
      !window.confirm(`Akhiri shift ${shift.nama} sekarang?`)
    )
      return false;

    setEndingShift(true);
    try {
      await api.endAccess(auth, shift.id);
    } catch (err) {
      // Jangan logout bila jam keluar gagal tersimpan — kalau sesi dihapus,
      // log akan tertinggal sebagai "Sedang Jaga" tanpa cara memperbaikinya.
      toast(
        `Gagal menyimpan jam keluar: ${err.message} Sesi Anda tetap aktif — periksa koneksi lalu tekan “Kunci & Akhiri Shift” lagi.`,
        "danger"
      );
      setEndingShift(false);
      return false;
    }

    sessionStorage.removeItem(PIN_STORE);
    sessionStorage.removeItem(SHIFT_KEY);
    setUnlocked(false);
    setShift(null);
    setPin("");
    setMenu("antrean");
    setMode("piket");
    setEndingShift(false);
    setIdlePrompt(false);
    setIdleCount(IDLE_WARN_SECONDS);
    if (!opts.quiet)
      toast(
        opts.auto
          ? "Sesi piket dikunci otomatis karena tidak ada aktivitas selama 3 menit."
          : shift.tipe === "SUPER_ADMIN"
          ? "Sesi Super Admin ditutup."
          : "Shift diakhiri. Silakan check-in petugas berikutnya.",
        "info"
      );
    return true;
  }

  // "Petugas Sudah Pergi?" → tutup sesi lalu buka form Buku Tamu tanpa PIN.
  async function pindahKeTamu() {
    const ok = await endShift({ confirm: false, quiet: true });
    if (!ok) return;
    setMode("tamu");
    toast(
      "Sesi petugas sebelumnya sudah ditutup. Silakan isi Buku Tamu untuk mencetak.",
      "info"
    );
  }

  async function pilihStatusPrinter(status) {
    setStatusBusy(status);
    try {
      await api.setPrinterStatus(auth, { status });
      toast(
        status === "online"
          ? "Status printer: Online — siap cetak."
          : status === "kendala"
          ? "Status printer: Kendala kertas / tinta."
          : "Status printer: Offline — ditutup.",
        status === "online" ? "success" : "info"
      );
      setPrinterMenu(false);
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setStatusBusy("");
    }
  }

  async function simpanNamaPrinter(e) {
    e.preventDefault();
    const nama = namaDraft.trim();
    if (!nama) return toast("Nama printer wajib diisi.", "danger");
    setSavingNama(true);
    try {
      await api.setPrinterStatus(auth, { namaPrinter: nama });
      toast(`Nama printer disimpan: ${nama}.`, "success");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setSavingNama(false);
    }
  }

  if (!unlocked || !shift) {
    return (
      <div className="page page-form admin-lock">
        <div className="brand admin-lock-brand">
          <div className="brand-mark" aria-hidden>
            <span />
          </div>
          <div className="brand-text">
            <strong>OSIS PrintHub</strong>
            <small>Panel Admin & Petugas Jaga</small>
          </div>
        </div>

        <Card className="lock-card lock-card-admin lock-card-shift">
          <button
            type="button"
            className={`super-entry ${superMode ? "is-on" : ""}`}
            onClick={() => {
              setSuperMode((v) => !v);
              setLoginError("");
              setSuperPin("");
            }}
          >
            {superMode ? "← Login Petugas" : "Super Admin (Developer)"}
          </button>

          <div className="pin-icon" aria-hidden>
            {superMode ? "👑" : "🛡️"}
          </div>
          <h1>{superMode ? "Akses Super Admin" : "Akses PC Utama OSIS"}</h1>
          <p className="lock-msg">
            {superMode
              ? "Khusus developer Bikin Karya Studio × IMAJEFLIX. Masukkan Master PIN Super Admin."
              : "Dua jalur pemakaian printer: petugas piket yang membuka dashboard, atau siapa saja yang mengisi Buku Tamu lalu langsung mencetak."}
          </p>

          {superMode ? (
            <form className="shift-form" onSubmit={superLogin}>
              <Field
                label="Master PIN Super Admin"
                hint="PIN bawaan: 0812 — bisa diubah di Pengaturan Sistem."
                tight
              >
                <input
                  className="input"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={superPin}
                  autoComplete="off"
                  placeholder="••••"
                  onChange={(e) => {
                    setSuperPin(e.target.value.replace(/\D/g, ""));
                    setLoginError("");
                  }}
                  required
                />
              </Field>

              {loginError ? <Notice tone="danger">{loginError}</Notice> : null}

              <Button type="submit" loading={superBusy} disabled={superBusy}>
                Masuk sebagai Super Admin
              </Button>
            </form>
          ) : (
          <>
          <div className="access-tabs" role="tablist" aria-label="Jalur akses">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "piket"}
              className={`access-tab ${mode === "piket" ? "is-on" : ""}`}
              onClick={() => {
                setMode("piket");
                setLoginError("");
              }}
            >
              Petugas Piket OSIS
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "tamu"}
              className={`access-tab ${mode === "tamu" ? "is-on" : ""}`}
              onClick={() => {
                setMode("tamu");
                setLoginError("");
              }}
            >
              Cetak Mandiri (Buku Tamu)
            </button>
          </div>

          {mode === "piket" ? (
            <form className="shift-form" onSubmit={checkIn}>
              {state.petugas.length === 0 ? (
                <Notice tone="warn">
                  Daftar pengurus OSIS belum diisi. Isi daftar pengurus di menu{" "}
                  <strong>Pengaturan Sistem</strong>, atau pakai tab{" "}
                  <strong>Cetak Mandiri (Buku Tamu)</strong>.
                </Notice>
              ) : (
                <Field
                  label="Pilih Nama Petugas Piket"
                  hint={`${petugasList.length} dari ${state.petugas.length} pengurus`}
                  tight
                >
                  <div className="petugas-picker">
                    <input
                      className="input"
                      value={petugasQuery}
                      onChange={(e) => setPetugasQuery(e.target.value)}
                      placeholder="Cari nama, kelas, atau jabatan…"
                      aria-label="Cari pengurus OSIS"
                    />
                    {petugasList.length === 0 ? (
                      <div className="petugas-empty">
                        Tidak ada pengurus yang cocok dengan “{petugasQuery}”.
                      </div>
                    ) : (
                      <select
                        className="input"
                        value={form.nama}
                        onChange={(e) => pilihPetugas(e.target.value)}
                        aria-label="Daftar pengurus OSIS"
                      >
                        <option value="">— Pilih dari daftar pengurus —</option>
                        {petugasList.map((p) => (
                          <option key={p.id} value={p.nama}>
                            {labelPetugas(p)}
                          </option>
                        ))}
                      </select>
                    )}
                    {(() => {
                      const dipilih = state.petugas.find(
                        (p) => p.nama === form.nama
                      );
                      return dipilih ? (
                        <div className="petugas-picked">
                          {labelPetugas(dipilih)}
                        </div>
                      ) : null;
                    })()}
                  </div>
                </Field>
              )}

              <Field label="Nama Lengkap Petugas" tight>
                <input
                  className="input"
                  value={form.nama}
                  maxLength={80}
                  placeholder="Nama lengkap"
                  onChange={(e) => updateForm({ nama: e.target.value })}
                  required
                />
              </Field>

              <div className="shift-form-row">
                <Field label="NIS / Nomor Induk Siswa" tight>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={form.nis}
                    maxLength={20}
                    placeholder="12345"
                    onChange={(e) =>
                      updateForm({ nis: e.target.value.replace(/\D/g, "") })
                    }
                    required
                  />
                </Field>
                <Field label="Kelas" tight>
                  <input
                    className="input"
                    value={form.kelas}
                    maxLength={20}
                    placeholder="XI DKV 2"
                    onChange={(e) => updateForm({ kelas: e.target.value })}
                    required
                  />
                </Field>
              </div>

              <Field
                label="PIN Pengurus OSIS"
                hint="PIN bawaan: 2000 — dapat diubah di Pengaturan Sistem."
                tight
              >
                <input
                  className="input"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={form.pin}
                  autoComplete="off"
                  placeholder="••••"
                  onChange={(e) =>
                    updateForm({ pin: e.target.value.replace(/\D/g, "") })
                  }
                  required
                />
              </Field>

              {loginError ? <Notice tone="danger">{loginError}</Notice> : null}

              <Button type="submit" loading={loginBusy} disabled={loginBusy}>
                Masuk & Mulai Piket
              </Button>
            </form>
          ) : (
            <GuestPrint state={state} toast={toast} />
          )}

          </>
          )}

          <p className="pin-foot">
            {superMode
              ? "Sesi Super Admin tercatat terpisah sebagai SUPER_ADMIN dan tidak dihitung sebagai jam piket siswa OSIS."
              : "Sesi petugas tersimpan di tab browser ini sampai Anda menekan “Ganti Petugas / Akhiri Shift”. Jalur Buku Tamu tidak membuka dashboard."}
          </p>
        </Card>
      </div>
    );
  }

  const serverPr = printerState(state.printer);
  // Di aplikasi desktop, status printer dibaca langsung dari USB PC ini.
  const pr =
    desktop && usbPrinter
      ? usbPrinter.connected
        ? {
            tone: "online",
            label: "Printer Online",
            sub: `${usbPrinter.name || "Printer USB"} · USB lokal`,
          }
        : {
            tone: "offline",
            label: "Printer Offline",
            sub: usbPrinter.detail || "Cek kabel USB printer",
          }
      : serverPr;
  const statusAktif =
    desktop && usbPrinter
      ? usbPrinter.connected
        ? "online"
        : "offline"
      : !state.printer
      ? "offline"
      : state.printer.kondisi_fisik === "error"
      ? "kendala"
      : state.printer.status_koneksi === "online"
      ? "online"
      : "offline";
  const hbAge = hbAt ? Math.max(0, Math.round((Date.now() - hbAt) / 1000)) : null;
  const hbTone = hbError ? "offline" : hbAge === null ? "unknown" : hbAge > 30 ? "warn" : "online";
  const hbText =
    hbAge === null
      ? "mengirim sinyal…"
      : hbAge < 5
      ? "baru saja"
      : `${hbAge} detik lalu`;

  return (
    <div className="admin-page">
      <div className={`session-banner ${isSuper ? "is-super" : "is-piket"}`}>
        <div className="session-identity">
          <span
            className={`session-dot ${isSuper ? "is-super" : "is-piket"}`}
            aria-hidden
          />
          <div className="session-text">
            <div className="session-line">
              <strong>
                {isSuper
                  ? shift.nama
                  : `Petugas Piket Aktif: ${shift.nama} (${shift.kelas})`}
              </strong>
              <span className={`session-pill ${isSuper ? "is-super" : "is-piket"}`}>
                {isSuper ? "Super Admin" : "Piket OSIS"}
              </span>
            </div>
            <small>
              {isSuper
                ? `Mulai ${fmtTime(shift.waktuMasuk)} • Sesi developer terpisah dari log piket`
                : `Mulai ${fmtTime(shift.waktuMasuk)} • NIS ${shift.nis} • Terkunci otomatis setelah 3 menit tanpa aktivitas`}
            </small>
          </div>
        </div>
        <div className="session-actions">
          {isSuper ? (
            <button
              type="button"
              className="session-btn session-btn-reset"
              disabled={resetBusy}
              onClick={() => {
                setResetText("");
                setResetOpen(true);
              }}
            >
              {resetBusy ? <span className="spinner" aria-hidden /> : null}
              Reset Data Uji Coba
            </button>
          ) : (
            <button
              type="button"
              className="session-btn session-btn-soft"
              disabled={endingShift}
              onClick={pindahKeTamu}
            >
              {endingShift ? <span className="spinner" aria-hidden /> : null}
              Petugas Sudah Pergi? Cetak Mandiri
            </button>
          )}
          <button
            type="button"
            className="session-btn session-btn-dark"
            disabled={endingShift}
            onClick={() => endShift()}
          >
            {endingShift ? <span className="spinner" aria-hidden /> : null}
            {isSuper ? "Kunci Sesi" : "Kunci & Akhiri Shift"}
          </button>
        </div>
      </div>

      <header className="admin-bar">
        <div className="admin-bar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden>
              <span />
            </div>
            <div className="brand-text">
              <strong>OSIS PrintHub</strong>
              <small>Panel Petugas · PC Utama</small>
            </div>
          </div>

          <div className="admin-tools">
            <div className="printer-chip-wrap">
              <button
                type="button"
                className={`hb-chip printer-chip hb-${pr.tone}`}
                onClick={() => setPrinterMenu((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={printerMenu}
                title={
                  desktop
                    ? "Status printer USB dibaca aplikasi desktop. Klik untuk mengatur status & nama printer di server."
                    : "Atur status & nama printer"
                }
              >
                <span className="hb-dot" />
                <div className="hb-text">
                  <strong>{pr.label}</strong>
                  <small>{pr.sub}</small>
                </div>
                <span className="printer-chip-caret" aria-hidden>
                  ▾
                </span>
              </button>

              {printerMenu ? (
                <>
                  <div
                    className="printer-menu-backdrop"
                    onClick={() => setPrinterMenu(false)}
                  />
                  <div className="printer-menu" role="menu">
                    <span className="printer-menu-title">Status Printer</span>
                    {[
                      { id: "online", label: "Online — Siap Cetak" },
                      { id: "kendala", label: "Kendala — Kertas / Tinta Habis" },
                      { id: "offline", label: "Offline — Tutup" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={statusAktif === opt.id}
                        className={`printer-option opt-${opt.id} ${
                          statusAktif === opt.id ? "is-active" : ""
                        }`}
                        disabled={statusBusy !== ""}
                        onClick={() => pilihStatusPrinter(opt.id)}
                      >
                        <span className="printer-option-dot" />
                        <span>{opt.label}</span>
                        {statusAktif === opt.id ? (
                          <span className="printer-option-check" aria-hidden>
                            ✓
                          </span>
                        ) : null}
                      </button>
                    ))}

                    <form
                      className="printer-name-form"
                      onSubmit={simpanNamaPrinter}
                    >
                      <label htmlFor="printer-name">Nama model printer</label>
                      <input
                        id="printer-name"
                        className="input"
                        value={namaDraft}
                        maxLength={80}
                        placeholder="EPSON L360 Series"
                        onChange={(e) => setNamaDraft(e.target.value)}
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="dark"
                        loading={savingNama}
                      >
                        Simpan Nama
                      </Button>
                    </form>

                    <p className="printer-menu-foot">
                      Status “Online” otomatis dipulihkan tiap heartbeat 15 detik
                      selama dashboard ini terbuka.
                    </p>
                  </div>
                </>
              ) : null}
            </div>

            <div className={`hb-chip hb-${hbTone}`}>
              <span className="hb-dot" />
              <div className="hb-text">
                <strong>Heartbeat PC</strong>
                <small>
                  {hbTone === "offline" ? "gagal terkirim" : hbText} ·{" "}
                  {fmtTime(new Date().toISOString())}
                  {desktop && usbPrinter
                    ? ` · USB ${usbPrinter.connected ? "siap" : "terputus"}`
                    : ""}
                </small>
              </div>
            </div>

            <button className="qr-btn" onClick={() => setQrOpen(true)}>
              <span className="qr-btn-icon" aria-hidden>
                ▦
              </span>
              <span className="qr-btn-text">Tampilkan QR Meja</span>
            </button>

            <button
              className="qr-btn guide-btn"
              onClick={() => {
                setMenu("manual");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <span className="qr-btn-icon" aria-hidden>
                📖
              </span>
              <span className="qr-btn-text">Panduan Cetak (PDF)</span>
            </button>

            <button
              className="guide-help"
              onClick={() => setTourOpen(true)}
              aria-label="Panduan UI"
              title="Putar ulang panduan UI"
            >
              ?
            </button>
          </div>
        </div>

        <nav className="admin-nav" aria-label="Menu admin">
          {MENU.map((m) => (
            <button
              key={m.id}
              className={`admin-nav-item ${menu === m.id ? "admin-nav-on" : ""}`}
              onClick={() => setMenu(m.id)}
              aria-current={menu === m.id ? "page" : undefined}
            >
              <span aria-hidden>{m.icon}</span>
              {m.label}
            </button>
          ))}
        </nav>

      </header>

      {(() => {
        const warns = guestCapWarnings(guestUsage);
        if (!warns.length) return null;
        const full = warns.some((w) => w.reached);
        return (
          <div className={`guest-cap-alert ${full ? "is-full" : ""}`} role="alert">
            <span className="guest-cap-icon" aria-hidden>
              {full ? "⛔" : "⚠️"}
            </span>
            <div className="guest-cap-text">
              <strong>
                {full
                  ? "Cetak Mandiri sudah mencapai batas per jam"
                  : "Cetak Mandiri hampir mencapai batas per jam"}
              </strong>
              {warns.map((w) => (
                <span key={w.key}>{w.text}</span>
              ))}
              <small>
                Batas berlaku per jam untuk semua meja. Bila penuh, cetak
                mandiri berhenti otomatis sampai jendela jam berikutnya —
                arahkan siswa ke petugas piket.
              </small>
            </div>
          </div>
        );
      })()}

      {menu === "antrean" ? (
        <Dashboard
          state={state}
          petugas={isSuper ? "Super Admin (Developer)" : petugasLabel(shift)}
          accessLogId={shift.id}
          toast={toast}
        />
      ) : null}

      {menu === "logbook" ? <Riwayat state={state} toast={toast} /> : null}

      {menu === "akses" ? <LogAkses auth={auth} toast={toast} /> : null}

      {menu === "manual" ? <ManualBook toast={toast} /> : null}

      {menu === "sistem" ? (
        <Pengaturan
          state={state}
          toast={toast}
          adminPin={pin}
          auth={auth}
          isSuper={isSuper}
          canChangePin={!isSuper}
          onPinChange={(newPin) => {
            sessionStorage.setItem(PIN_STORE, newPin);
            setPin(newPin);
          }}
        />
      ) : null}

      {qrOpen ? (
        <QrMejaModal
          url={mejaUrl}
          kunci={kunciMeja}
          onClose={() => setQrOpen(false)}
          onPrintPoster={() => {
            setQrOpen(false);
            setPosterOpen(true);
          }}
          toast={toast}
        />
      ) : null}

      {tourOpen ? <Tour steps={TOUR_STEPS} onClose={closeTour} /> : null}

      {resetOpen ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus data uji coba"
          onClick={() => !resetBusy && setResetOpen(false)}
        >
          <div
            className="glass reset-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => !resetBusy && setResetOpen(false)}
              aria-label="Tutup"
            >
              ✕
            </button>

            <p className="eyebrow">Konfirmasi</p>
            <h2>Hapus data uji coba?</h2>
            <p className="reset-sub">
              Semua pengajuan cetak, file tersimpan, kuota ekstra, dan log akses
              akan dihapus. Data yang dihapus tidak bisa dikembalikan.
            </p>

            <Field label="Ketik RESET untuk melanjutkan" tight>
              <input
                className="input"
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder="RESET"
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
            </Field>

            <div className="reset-actions">
              <Button
                variant="plain"
                onClick={() => setResetOpen(false)}
                disabled={resetBusy}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                loading={resetBusy}
                disabled={resetText.trim() !== "RESET"}
                onClick={resetDataUji}
              >
                Hapus Permanen
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {idlePrompt ? (
        <div className="idle-overlay" role="dialog" aria-modal="true">
          <div className="idle-card">
            <span className="idle-icon" aria-hidden>
              ⏳
            </span>
            <h2>Sesi piket akan dikunci</h2>
            <p>
              Tidak ada aktivitas terdeteksi. Sesi piket akan dikunci otomatis
              dalam <strong>{idleCount} detik</strong>…
            </p>
            <div className="idle-count" aria-live="polite">
              {idleCount}
            </div>
            <Button onClick={stayActive}>Saya Masih di Sini</Button>
          </div>
        </div>
      ) : null}

      {posterOpen
        ? createPortal(
            <Poster
              url={mejaUrl}
              kunci={kunciMeja}
              onClose={() => setPosterOpen(false)}
            />,
            document.body
          )
        : null}
    </div>
  );
}
