import React, { useEffect, useMemo, useRef, useState } from "react";
import { api, fileUrl } from "../api.js";
import { isDesktopApp, printViaDesktop, useQueueNotifications } from "../desktop.js";
import { printDocument } from "../printDocument.js";
import {
  Badge,
  Button,
  Card,
  Empty,
  SectionTitle,
  useChime,
} from "../ui.jsx";
import { dateKey, fmtSize, fmtTime, labelOf, todayKey, toneOf } from "../utils.js";

const ORDER = { menunggu: 0, dicetak: 1, selesai: 2, ditolak: 3 };

/** URL absolut file — dibutuhkan Electron & iframe cetak. */
const absoluteFileUrl = (r) =>
  r.file ? new URL(fileUrl(r.file.storedName), window.location.origin).href : "";

export default function Dashboard({ state, petugas, accessLogId, toast }) {
  const { requests } = state;
  const [rejecting, setRejecting] = useState(null);
  const [alasan, setAlasan] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [printingId, setPrintingId] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const chime = useChime();
  const knownIds = useRef(null);
  const desktop = isDesktopApp();

  // Notifikasi Windows (aplikasi desktop) untuk antrean cetak baru.
  useQueueNotifications(requests);

  // Bunyi notifikasi untuk pengajuan baru selama dashboard terbuka.
  useEffect(() => {
    const current = requests.map((r) => r.id);
    if (knownIds.current === null) {
      knownIds.current = new Set(current);
      return;
    }
    if (requests.some((r) => !knownIds.current.has(r.id))) chime();
    knownIds.current = new Set(current);
  }, [requests, chime]);

  const stats = useMemo(() => {
    const today = todayKey();
    const doneToday = requests.filter(
      (r) => r.status === "selesai" && dateKey(r.finishedAt) === today
    );
    return {
      waiting: requests.filter((r) => r.status === "menunggu").length,
      done: doneToday.length,
      sheetsToday: doneToday.reduce((s, r) => s + r.lembar, 0),
      sheetsAll: requests
        .filter((r) => r.status === "selesai")
        .reduce((s, r) => s + r.lembar, 0),
    };
  }, [requests]);

  const active = useMemo(
    () =>
      requests
        .filter((r) =>
          showDone
            ? true
            : r.status !== "selesai" && r.status !== "ditolak"
        )
        .sort((a, b) => {
          const d = (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9);
          if (d !== 0) return d;
          return new Date(b.createdAt) - new Date(a.createdAt);
        }),
    [requests, showDone]
  );

  const finish = async (r) => {
    setBusyId(r.id);
    try {
      await api.finish(r.id, petugas, accessLogId);
      toast(`${r.kode} selesai dicetak oleh ${petugas}.`, "success");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setBusyId(null);
    }
  };

  const start = async (r) => {
    setBusyId(r.id);
    try {
      await api.start(r.id, petugas);
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setBusyId(null);
    }
  };

  /**
   * Print Sekarang 1× klik.
   * - Desktop Windows (Electron): kirim URL file ke printer default secara
   *   silent; bila sukses antrean langsung selesai & kuota ekstra terpotong.
   * - Browser biasa: dokumen disiapkan di lapisan cetak halaman ini (PDF
   *   dirender pdf.js, gambar langsung), lalu dialog cetak dibuka.
   *
   * Kebijakan logbook: antrean TIDAK ditandai selesai otomatis di browser,
   * karena browser tidak bisa memastikan petugas benar-benar mencetak (tombol
   * Cancel / batal juga menutup dialog). Petugas menekan "Selesai Print"
   * sendiri. Auto-selesai hanya di jalur Electron yang mengembalikan true.
   */
  const printNow = async (r) => {
    if (!petugas)
      return toast("Sesi petugas belum aktif. Check-in dahulu.", "danger");
    if (!r.file) return toast("Antrean ini tidak punya file.", "danger");

    const url = absoluteFileUrl(r);

    setPrintingId(r.id);
    try {
      if (desktop) {
        const res = await printViaDesktop(url);
        if (!res.ok) {
          toast(
            res.error || "Gagal mencetak, periksa koneksi kabel USB printer.",
            "danger"
          );
          return;
        }
        await api.finish(r.id, petugas, accessLogId);
        toast(
          `${r.kode} tercetak${res.printer ? ` di ${res.printer}` : ""} — selesai oleh ${petugas}.`,
          "success"
        );
      } else {
        const ok = await printDocument({
          url,
          type: r.file.type,
          name: r.file.name,
          onAfterPrint: () =>
            toast(
              `Periksa kertas ${r.kode} — tekan “Selesai Print” setelah selesai agar logbook tercatat.`,
              "info"
            ),
        });
        if (!ok) {
          toast(
            "Gagal menyiapkan dokumen untuk dicetak. Coba muat ulang halaman.",
            "danger"
          );
          return;
        }
        toast(`${r.kode} dikirim ke dialog cetak browser.`, "info");
      }
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setPrintingId(null);
    }
  };

  const submitReject = async () => {
    if (!alasan.trim()) return toast("Alasan penolakan wajib diisi.", "danger");
    setBusyId(rejecting.id);
    try {
      await api.reject(rejecting.id, alasan.trim(), petugas);
      toast(`${rejecting.kode} ditolak.`, "info");
      setRejecting(null);
      setAlasan("");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page page-wide">
      <div className="stats">
        <Card className="stat">
          <span className="stat-label">Antrean Menunggu</span>
          <span className="stat-value">{stats.waiting}</span>
          <span className="stat-note">dokumen siap diproses</span>
        </Card>
        <Card className="stat">
          <span className="stat-label">Selesai Hari Ini</span>
          <span className="stat-value">{stats.done}</span>
          <span className="stat-note">transaksi tercatat</span>
        </Card>
        <Card className="stat">
          <span className="stat-label">Kertas Terpakai</span>
          <span className="stat-value">{stats.sheetsToday}</span>
          <span className="stat-note">lembar hari ini · {stats.sheetsAll} total</span>
        </Card>
      </div>

      <SectionTitle
        title="Antrean live & direct print"
        desc="Buka file langsung dari PC utama, lalu tandai selesai atau tolak."
        right={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDone((v) => !v)}
          >
            {showDone ? "Sembunyikan selesai" : "Tampilkan selesai & ditolak"}
          </Button>
        }
      />

      {active.length === 0 ? (
        <Empty
          icon="☕"
          title="Belum ada antrean"
          desc="Pengajuan baru dari QR meja akan muncul di sini otomatis, lengkap dengan bunyi notifikasi."
        />
      ) : (
        <div className="queue">
          {active.map((r) => (
            <Card
              key={r.id}
              className={`queue-card queue-${toneOf(r.status)}`}
              pad={false}
            >
              <div className="queue-top">
                <div className="queue-code">
                  <span className="queue-kode">{r.kode}</span>
                  <Badge tone={toneOf(r.status)}>{labelOf(r.status)}</Badge>
                </div>
                <div className="queue-when">
                  <span>{fmtTime(r.createdAt)}</span>
                  <small>masuk</small>
                </div>
              </div>

              <div className="queue-main">
                <div className="queue-person">
                  <h3>{r.nama}</h3>
                  <span className="chip">{r.ekstra}</span>
                  {r.mode === "mandiri" ? (
                    <span className="mode-tag mode-tamu">CETAK MANDIRI</span>
                  ) : null}
                </div>

                <div className="queue-file">
                  <span className="file-name">
                    {r.file?.name || "Tanpa lampiran"}
                  </span>
                  <span className="file-meta">
                    {r.file ? fmtSize(r.file.size) : "—"} · {r.lembar} lembar ·{" "}
                    {r.kertas} · {r.warna}
                  </span>
                </div>

                {r.catatan ? <p className="queue-note">“{r.catatan}”</p> : null}

                {r.status === "ditolak" && r.alasanTolak ? (
                  <p className="queue-note queue-note-danger">
                    Alasan: {r.alasanTolak}
                  </p>
                ) : null}

                {r.status === "selesai" ? (
                  <p className="queue-note queue-note-done">
                    Diselesaikan {fmtTime(r.finishedAt)} oleh {r.petugas || "—"}
                  </p>
                ) : null}

                <div className="queue-actions">
                  {r.file ? (
                    <a
                      className="btn btn-soft btn-sm"
                      href={fileUrl(r.file.storedName)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Buka / Unduh File
                    </a>
                  ) : (
                    <span className="btn btn-disabled btn-sm">Tanpa file</span>
                  )}

                  {r.status === "menunggu" ? (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={printingId === r.id}
                        disabled={printingId === r.id || !r.file}
                        onClick={() => printNow(r)}
                        title={
                          desktop
                            ? "Cetak senyap ke printer USB PC ini lewat aplikasi desktop (antrean langsung selesai bila berhasil)."
                            : "Buka dialog cetak browser. Antrean dicatat selesai setelah Anda menekan Selesai Print."
                        }
                      >
                        {printingId === r.id
                          ? "Mengirim ke Printer..."
                          : "Print Sekarang"}
                      </Button>
                      <Button
                        size="sm"
                        variant="dark"
                        loading={busyId === r.id}
                        onClick={() => start(r)}
                      >
                        Proses
                      </Button>
                    </>
                  ) : null}

                  {r.status !== "selesai" && r.status !== "ditolak" ? (
                    <>
                      <Button
                        size="sm"
                        variant="success"
                        loading={busyId === r.id}
                        onClick={() =>
                          petugas
                            ? finish(r)
                            : toast("Sesi petugas belum aktif. Check-in dahulu.", "danger")
                        }
                      >
                        Selesai Print
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost-danger"
                        onClick={() => {
                          setRejecting(r);
                          setAlasan("");
                        }}
                      >
                        Tolak
                      </Button>
                    </>
                  ) : null}
                </div>

                {rejecting?.id === r.id ? (
                  <div className="reject-box">
                    <input
                      className="input"
                      autoFocus
                      placeholder="Alasan penolakan — mis. format file berantakan / tinta warna habis"
                      value={alasan}
                      onChange={(e) => setAlasan(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && submitReject()}
                    />
                    <div className="reject-actions">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyId === r.id}
                        onClick={submitReject}
                      >
                        Kirim Penolakan
                      </Button>
                      <Button
                        size="sm"
                        variant="plain"
                        onClick={() => setRejecting(null)}
                      >
                        Batal
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
